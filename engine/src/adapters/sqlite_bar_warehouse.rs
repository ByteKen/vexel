use std::path::Path;
use std::sync::Mutex;
use rusqlite::{params, Connection};
use crate::domain::backtest::BarWarehouseStats;
use crate::domain::market::{ApiError, Bar};

const WAREHOUSE_SCHEMA_SQL: &str = "
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -16000;

CREATE TABLE IF NOT EXISTS ohlcv_bars (
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    bar_time INTEGER NOT NULL,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (symbol, timeframe, bar_time)
) WITHOUT ROWID;
";

/// Dedicated SQLite OHLCV candle warehouse (`bars_warehouse.db`) isolating deep backtest
/// history (up to 200k+ bars per series) from the workspace DB (`tavi.db`).
pub struct SqliteBarWarehouse {
    conn: Mutex<Connection>,
}

fn wh_err(ctx: &str, err: rusqlite::Error) -> ApiError {
    ApiError::new("WAREHOUSE_DB_ERR", format!("{ctx}: {err}"))
}

fn norm_key(raw: &str) -> String {
    raw.trim().to_uppercase()
}

fn norm_tf(raw: &str) -> String {
    raw.trim().to_string()
}

impl SqliteBarWarehouse {
    pub fn open(path: &Path) -> Result<Self, ApiError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| ApiError::new("WAREHOUSE_DIR_ERR", format!("Create warehouse dir failed: {e}")))?;
        }
        let conn = Connection::open(path).map_err(|e| wh_err("open bars_warehouse.db", e))?;
        Self::init(conn)
    }

    pub fn open_in_memory() -> Result<Self, ApiError> {
        let conn = Connection::open_in_memory().map_err(|e| wh_err("open in-memory warehouse", e))?;
        Self::init(conn)
    }

    fn init(conn: Connection) -> Result<Self, ApiError> {
        conn.execute_batch(WAREHOUSE_SCHEMA_SQL)
            .map_err(|e| wh_err("initialize bars_warehouse schema", e))?;
        Ok(Self { conn: Mutex::new(conn) })
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, ApiError> {
        self.conn.lock().map_err(|_| ApiError::new("WAREHOUSE_LOCK_ERR", "Warehouse SQLite lock poisoned."))
    }

    pub fn upsert_bars(&self, symbol: &str, timeframe: &str, bars: &[Bar]) -> Result<BarWarehouseStats, ApiError> {
        let sym = norm_key(symbol);
        let tf = norm_tf(timeframe);
        let mut conn = self.lock()?;
        if !bars.is_empty() {
            let tx = conn.transaction().map_err(|e| wh_err("begin upsert_bars tx", e))?;
            {
                let mut stmt = tx
                    .prepare_cached(
                        "INSERT OR REPLACE INTO ohlcv_bars (symbol, timeframe, bar_time, open, high, low, close, volume)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    )
                    .map_err(|e| wh_err("prepare upsert_bars", e))?;
                for b in bars {
                    if b.time <= 0 || !b.open.is_finite() || !b.close.is_finite() {
                        continue;
                    }
                    stmt.execute(params![sym, tf, b.time, b.open, b.high, b.low, b.close, b.volume as i64])
                        .map_err(|e| wh_err("execute upsert_bars", e))?;
                }
            }
            tx.commit().map_err(|e| wh_err("commit upsert_bars tx", e))?;
        }
        query_stats(&conn, &sym, &tf)
    }

    pub fn stats(&self, symbol: &str, timeframe: &str) -> Result<BarWarehouseStats, ApiError> {
        let conn = self.lock()?;
        query_stats(&conn, &norm_key(symbol), &norm_tf(timeframe))
    }

    /// Loads bars in ascending chronological order. When `max_bars` is provided without a lower
    /// `from_time`, returns the most recent `max_bars` candles cleanly.
    pub fn load_bars(
        &self,
        symbol: &str,
        timeframe: &str,
        from_time: Option<i64>,
        to_time: Option<i64>,
        max_bars: Option<usize>,
    ) -> Result<Vec<Bar>, ApiError> {
        let sym = norm_key(symbol);
        let tf = norm_tf(timeframe);
        let conn = self.lock()?;
        let lo = from_time.unwrap_or(i64::MIN);
        let hi = to_time.unwrap_or(i64::MAX);
        let cap = max_bars.unwrap_or(250_000).clamp(1, 500_000) as i64;

        let mut stmt = conn
            .prepare_cached(
                "SELECT bar_time, open, high, low, close, volume
                 FROM ohlcv_bars
                 WHERE symbol = ?1 AND timeframe = ?2 AND bar_time >= ?3 AND bar_time <= ?4
                 ORDER BY bar_time DESC
                 LIMIT ?5",
            )
            .map_err(|e| wh_err("prepare load_bars", e))?;

        let mut rows: Vec<Bar> = stmt
            .query_map(params![sym, tf, lo, hi, cap], |r| {
                Ok(Bar {
                    time: r.get(0)?,
                    open: r.get(1)?,
                    high: r.get(2)?,
                    low: r.get(3)?,
                    close: r.get(4)?,
                    volume: r.get::<_, i64>(5)?.max(0) as u64,
                })
            })
            .map_err(|e| wh_err("query load_bars", e))?
            .filter_map(Result::ok)
            .collect();

        rows.reverse();
        Ok(rows)
    }

    pub fn clear_series(&self, symbol: &str, timeframe: &str) -> Result<(), ApiError> {
        self.lock()?
            .execute(
                "DELETE FROM ohlcv_bars WHERE symbol = ?1 AND timeframe = ?2",
                params![norm_key(symbol), norm_tf(timeframe)],
            )
            .map_err(|e| wh_err("clear_series", e))?;
        Ok(())
    }
}

fn query_stats(conn: &Connection, sym: &str, tf: &str) -> Result<BarWarehouseStats, ApiError> {
    let (count, earliest, latest): (i64, Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT COUNT(*), MIN(bar_time), MAX(bar_time) FROM ohlcv_bars WHERE symbol = ?1 AND timeframe = ?2",
            params![sym, tf],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|e| wh_err("query warehouse stats", e))?;

    Ok(BarWarehouseStats {
        symbol: sym.to_string(),
        timeframe: tf.to_string(),
        bar_count: count.max(0) as usize,
        earliest_time: earliest,
        latest_time: latest,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_bar(time: i64, close: f64) -> Bar {
        Bar { time, open: close - 1.0, high: close + 2.0, low: close - 2.0, close, volume: 120 }
    }

    #[test]
    fn upserts_deduplicates_and_loads_ordered_slices_from_sqlite_warehouse() {
        let wh = SqliteBarWarehouse::open_in_memory().expect("open warehouse");
        let batch1: Vec<Bar> = (0..500).map(|i| mk_bar(1_700_000_000 + i * 900, 2000.0 + i as f64)).collect();
        let st1 = wh.upsert_bars("gold", "15m", &batch1).expect("upsert 1");
        assert_eq!(st1.bar_count, 500);
        assert_eq!(st1.earliest_time, Some(1_700_000_000));

        // Overlapping upsert updates existing bars without duplicating rows
        let batch2 = vec![mk_bar(1_700_000_000 + 499 * 900, 2999.5), mk_bar(1_700_000_000 + 500 * 900, 3001.0)];
        let st2 = wh.upsert_bars("GOLD", "15m", &batch2).expect("upsert 2");
        assert_eq!(st2.bar_count, 501);

        let latest_10 = wh.load_bars("GOLD", "15m", None, None, Some(10)).expect("load latest 10");
        assert_eq!(latest_10.len(), 10);
        assert!(latest_10[0].time < latest_10[9].time);
        assert!((latest_10[8].close - 2999.5).abs() < 1e-9);
        assert!((latest_10[9].close - 3001.0).abs() < 1e-9);

        wh.clear_series("GOLD", "15m").expect("clear");
        assert_eq!(wh.stats("GOLD", "15m").expect("stats").bar_count, 0);
    }
}
