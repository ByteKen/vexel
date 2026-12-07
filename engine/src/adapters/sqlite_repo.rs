use std::path::Path;
use std::sync::Mutex;
use rusqlite::{params, Connection};
use serde_json::Value;
use crate::domain::market::ApiError;
use crate::domain::workspace::{
    DrawingRecord, JournalEntryRecord, TradeHistoryRecord, WorkspaceSnapshot,
};
use crate::ports::repository::WorkspaceRepositoryPort;

pub struct SqliteWorkspaceRepo {
    conn: Mutex<Connection>,
}

const SCHEMA_VERSION: i32 = 2;
const SCHEMA_SQL: &str = include_str!("sqlite_schema.sql");
const JOURNAL_MIGRATION_COLS: &[(&str, &str)] = &[
    ("title", "TEXT"), ("outcome", "TEXT"), ("screenshot_data_url", "TEXT"), ("updated_at_utc", "TEXT"),
];

impl SqliteWorkspaceRepo {
    pub fn open(path: &Path) -> Result<Self, ApiError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| ApiError::new("DB_DIR_ERROR", format!("Create db dir failed: {e}")))?;
        }
        let conn = Connection::open(path).map_err(|e| ApiError::new("DB_OPEN_ERROR", format!("Open SQLite failed: {e}")))?;
        Self::init(conn)
    }

    pub fn open_in_memory() -> Result<Self, ApiError> {
        let conn = Connection::open_in_memory().map_err(|e| ApiError::new("DB_OPEN_ERROR", format!("Open memory SQLite failed: {e}")))?;
        Self::init(conn)
    }

    fn init(conn: Connection) -> Result<Self, ApiError> {
        let ver: i32 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap_or(0);
        if ver < SCHEMA_VERSION {
            conn.execute_batch(SCHEMA_SQL)
                .map_err(|e| ApiError::new("DB_SCHEMA_ERROR", format!("Migrate SQLite failed: {e}")))?;
            migrate_journal_columns(&conn)?;
            let _ = conn.execute_batch(
                "DELETE FROM drawings WHERE id LIKE 'drw-seed-%';
                 DELETE FROM trade_history WHERE id LIKE 'trd-seed-%';
                 DELETE FROM journal_entries WHERE id LIKE 'jrn-seed-%';
                 PRAGMA user_version = 2;",
            );
        } else {
            let _ = conn.execute_batch("PRAGMA synchronous = NORMAL;");
        }
        Ok(Self { conn: Mutex::new(conn) })
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, ApiError> {
        self.conn.lock().map_err(|_| ApiError::new("DB_LOCK_ERROR", "SQLite connection lock poisoned."))
    }
}

fn migrate_journal_columns(conn: &Connection) -> Result<(), ApiError> {
    let mut stmt = conn.prepare("PRAGMA table_info(journal_entries)").map_err(|e| db_err("inspect journal_entries", e))?;
    let existing: Vec<String> = stmt
        .query_map([], |r| r.get::<_, String>(1)).map_err(|e| db_err("read journal_entries columns", e))?
        .filter_map(Result::ok).collect();
    for (col, ty) in JOURNAL_MIGRATION_COLS {
        if !existing.iter().any(|c| c.eq_ignore_ascii_case(col)) {
            conn.execute(&format!("ALTER TABLE journal_entries ADD COLUMN {col} {ty}"), [])
                .map_err(|e| db_err(&format!("add journal_entries.{col}"), e))?;
        }
    }
    Ok(())
}

fn db_err(context: &str, err: rusqlite::Error) -> ApiError { ApiError::new("DB_QUERY_ERROR", format!("{context}: {err}")) }

fn query_drawings(conn: &Connection) -> Result<Vec<Value>, ApiError> {
    let mut stmt = conn.prepare("SELECT payload_json FROM drawings ORDER BY updated_at_ms ASC").map_err(|e| db_err("prepare drawings", e))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0)).map_err(|e| db_err("query drawings", e))?
        .filter_map(Result::ok).filter_map(|raw| serde_json::from_str::<Value>(&raw).ok()).collect();
    Ok(rows)
}

impl WorkspaceRepositoryPort for SqliteWorkspaceRepo {
    fn load_drawings(&self) -> Result<Vec<Value>, ApiError> {
        let conn = self.lock()?; query_drawings(&conn)
    }

    fn load_snapshot(&self) -> Result<WorkspaceSnapshot, ApiError> {
        let conn = self.lock()?;
        let drawings = query_drawings(&conn)?;

        let mut h_stmt = conn
            .prepare("SELECT id, symbol, side, lots, entry, exit, realized_pnl, r_multiple, closed_at_utc, note FROM trade_history ORDER BY rowid DESC LIMIT 500")
            .map_err(|e| db_err("prepare history", e))?;
        let history = h_stmt
            .query_map([], |r| {
                Ok(TradeHistoryRecord {
                    id: r.get(0)?, symbol: r.get(1)?, side: r.get(2)?, lots: r.get(3)?,
                    entry: r.get(4)?, exit: r.get(5)?, realized_pnl: r.get(6)?,
                    r_multiple: r.get(7)?, closed_at_utc: r.get(8)?, note: r.get(9)?,
                })
            })
            .map_err(|e| db_err("query history", e))?
            .filter_map(Result::ok)
            .collect();

        let mut j_stmt = conn
            .prepare("SELECT id, symbol, timeframe, tag, grade, bias, note, pinned_drawings, created_at_utc, title, outcome, screenshot_data_url, updated_at_utc FROM journal_entries ORDER BY created_at_utc DESC, rowid DESC LIMIT 500")
            .map_err(|e| db_err("prepare journal", e))?;
        let journal = j_stmt
            .query_map([], |r| {
                Ok(JournalEntryRecord {
                    id: r.get(0)?, symbol: r.get(1)?, timeframe: r.get(2)?, tag: r.get(3)?,
                    grade: r.get(4)?, bias: r.get(5)?, note: r.get(6)?, pinned_drawings: r.get(7)?,
                    created_at_utc: r.get(8)?, title: r.get(9)?, outcome: r.get(10)?,
                    screenshot_data_url: r.get(11)?, updated_at_utc: r.get(12)?,
                })
            })
            .map_err(|e| db_err("query journal", e))?
            .filter_map(Result::ok)
            .collect();

        Ok(WorkspaceSnapshot { drawings, history, journal })
    }

    fn upsert_drawing(&self, r: &DrawingRecord) -> Result<(), ApiError> {
        self.lock()?
            .execute(
                "INSERT INTO drawings (id, symbol, timeframe, kind, pinned, payload_json, updated_at_ms)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   symbol = excluded.symbol, timeframe = excluded.timeframe, kind = excluded.kind,
                   pinned = excluded.pinned, payload_json = excluded.payload_json, updated_at_ms = excluded.updated_at_ms",
                params![r.id, r.symbol, r.timeframe, r.kind, r.pinned as i64, r.payload_json, r.updated_at_ms],
            )
            .map_err(|e| db_err("upsert drawing", e))?;
        Ok(())
    }

    fn delete_drawing(&self, id: &str) -> Result<(), ApiError> {
        self.lock()?.execute("DELETE FROM drawings WHERE id = ?1", params![id]).map_err(|e| db_err("delete drawing", e))?;
        Ok(())
    }

    fn clear_symbol_drawings(&self, symbol: &str) -> Result<(), ApiError> {
        self.lock()?.execute("DELETE FROM drawings WHERE symbol = ?1", params![symbol]).map_err(|e| db_err("clear drawings", e))?;
        Ok(())
    }

    fn insert_trade_history(&self, e: &TradeHistoryRecord) -> Result<(), ApiError> {
        self.insert_trade_history_batch(std::slice::from_ref(e))
    }

    fn insert_trade_history_batch(&self, entries: &[TradeHistoryRecord]) -> Result<(), ApiError> {
        if entries.is_empty() { return Ok(()); }
        let mut conn = self.lock()?;
        let tx = conn.transaction().map_err(|err| db_err("begin trade_history tx", err))?;
        {
            let mut stmt = tx
                .prepare_cached(
                    "INSERT OR REPLACE INTO trade_history (id, symbol, side, lots, entry, exit, realized_pnl, r_multiple, closed_at_utc, note)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                )
                .map_err(|err| db_err("prepare trade_history batch", err))?;
            for e in entries {
                stmt.execute(params![e.id, e.symbol, e.side, e.lots, e.entry, e.exit, e.realized_pnl, e.r_multiple, e.closed_at_utc, e.note])
                    .map_err(|err| db_err("insert trade_history row", err))?;
            }
        }
        tx.commit().map_err(|err| db_err("commit trade_history tx", err))?;
        Ok(())
    }

    fn upsert_journal_entry(&self, e: &JournalEntryRecord) -> Result<(), ApiError> {
        self.lock()?
            .execute(
                "INSERT INTO journal_entries (id, symbol, timeframe, tag, grade, bias, note, pinned_drawings, created_at_utc, title, outcome, screenshot_data_url, updated_at_utc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                 ON CONFLICT(id) DO UPDATE SET
                   symbol = excluded.symbol, timeframe = excluded.timeframe, tag = excluded.tag,
                   grade = excluded.grade, bias = excluded.bias, note = excluded.note,
                   pinned_drawings = excluded.pinned_drawings, title = excluded.title,
                   outcome = excluded.outcome, screenshot_data_url = excluded.screenshot_data_url,
                   updated_at_utc = excluded.updated_at_utc",
                params![e.id, e.symbol, e.timeframe, e.tag, e.grade, e.bias, e.note, e.pinned_drawings, e.created_at_utc, e.title, e.outcome, e.screenshot_data_url, e.updated_at_utc],
            )
            .map_err(|err| db_err("upsert journal", err))?;
        Ok(())
    }

    fn delete_journal_entry(&self, id: &str) -> Result<(), ApiError> {
        self.lock()?.execute("DELETE FROM journal_entries WHERE id = ?1", params![id]).map_err(|e| db_err("delete journal", e))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persists_drawings_history_and_journal_with_screenshot() {
        let repo = SqliteWorkspaceRepo::open_in_memory().expect("open memory db");
        repo.upsert_drawing(&DrawingRecord {
            id: "drw-1".into(), symbol: "XAUUSD".into(), timeframe: "15m".into(), kind: "order-block".into(),
            pinned: true, payload_json: r#"{"id":"drw-1","kind":"order-block","pinnedToAgent":true}"#.into(), updated_at_ms: 100,
        }).expect("upsert drawing");
        repo.insert_trade_history(&TradeHistoryRecord {
            id: "trd-1".into(), symbol: "XAUUSD".into(), side: "LONG".into(), lots: 0.5, entry: 3728.0,
            exit: 3740.0, realized_pnl: 600.0, r_multiple: 2.0, closed_at_utc: "14:00:00".into(), note: Some("Clean BOS".into()),
        }).expect("insert history");
        repo.upsert_journal_entry(&JournalEntryRecord {
            id: "jrn-1".into(), symbol: "XAUUSD".into(), timeframe: "15m".into(), tag: "OB Retest".into(),
            grade: "A+".into(), bias: "BULLISH".into(), note: "Held demand zone".into(), pinned_drawings: 1,
            created_at_utc: "2026-12-06T14:05:00Z".into(), title: Some("NY Open Sweep".into()),
            outcome: Some("WIN".into()), screenshot_data_url: Some("data:image/png;base64,AAAA".into()),
            updated_at_utc: None,
        }).expect("upsert journal");

        let snap = repo.load_snapshot().expect("load snapshot");
        assert_eq!(repo.load_drawings().expect("load drawings").len(), 1);
        assert_eq!(snap.drawings.len(), 1);
        assert_eq!(snap.history.len(), 1);
        assert_eq!(snap.journal[0].title.as_deref(), Some("NY Open Sweep"));
        assert_eq!(snap.journal[0].outcome.as_deref(), Some("WIN"));
        assert_eq!(snap.journal[0].screenshot_data_url.as_deref(), Some("data:image/png;base64,AAAA"));

        repo.clear_symbol_drawings("XAUUSD").expect("clear");
        assert_eq!(repo.load_snapshot().expect("reload").drawings.len(), 0);
    }

    #[test]
    fn migrates_legacy_journal_table_preserving_rows() {
        let conn = Connection::open_in_memory().expect("open");
        conn.execute_batch(
            "CREATE TABLE journal_entries (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, timeframe TEXT NOT NULL,
             tag TEXT NOT NULL, grade TEXT NOT NULL, bias TEXT NOT NULL, note TEXT NOT NULL,
             pinned_drawings INTEGER NOT NULL DEFAULT 0, created_at_utc TEXT NOT NULL);
             INSERT INTO journal_entries VALUES ('j1','BTCUSD','5m','FVG','A','BULLISH','Old note',0,'2026-12-01T00:00:00Z');",
        ).expect("seed legacy");
        let repo = SqliteWorkspaceRepo::init(conn).expect("migrate");
        let snap = repo.load_snapshot().expect("load");
        assert_eq!(snap.journal.len(), 1);
        assert_eq!(snap.journal[0].note, "Old note");
        assert!(snap.journal[0].screenshot_data_url.is_none());
    }
}
