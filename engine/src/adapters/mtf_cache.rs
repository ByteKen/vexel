use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::task::JoinSet;
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::domain::context_v2::{CORE_MTF_TIMEFRAMES, HTF_TIMEFRAMES, MIN_BARS_FOR_READY};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::{normalize_timeframe, timeframe_seconds};

pub const MTF_RPC_TIMEOUT: Duration = Duration::from_millis(1_500);
const FAILURE_COOLDOWN: Duration = Duration::from_secs(5);
const MIN_REFRESH_GAP: Duration = Duration::from_secs(10);
const MAX_RING_BARS: usize = 500;
const MTF_FETCH_COUNT: u32 = 300;

fn cache_key(symbol: &str, timeframe: &str) -> String {
    format!("{}:{}", symbol.trim().to_ascii_uppercase(), normalize_timeframe(timeframe))
}

#[derive(Default)]
pub struct MtfBarCache {
    bars: HashMap<String, Vec<Bar>>,
    last_bar_time: HashMap<String, i64>,
    fetched_at: HashMap<String, Instant>,
    failed_at: HashMap<String, Instant>,
    needs_refresh: HashMap<String, bool>,
}

impl MtfBarCache {
    pub fn record_series(&mut self, symbol: &str, timeframe: &str, bars: &[Bar]) {
        let key = cache_key(symbol, timeframe);
        let mut copy = bars.to_vec();
        copy.sort_by_key(|b| b.time);
        copy.dedup_by_key(|b| b.time);
        if copy.len() > MAX_RING_BARS {
            copy.drain(0..copy.len() - MAX_RING_BARS);
        }
        if let Some(last) = copy.last() {
            self.last_bar_time.insert(key.clone(), last.time);
        }
        self.fetched_at.insert(key.clone(), Instant::now());
        self.failed_at.remove(&key);
        self.needs_refresh.remove(&key);
        self.bars.insert(key, copy);
    }

    pub fn mark_failed(&mut self, symbol: &str, timeframe: &str) {
        self.failed_at.insert(cache_key(symbol, timeframe), Instant::now());
    }

    pub fn get_bars(&self, symbol: &str, timeframe: &str) -> Vec<Bar> {
        self.bars.get(&cache_key(symbol, timeframe)).cloned().unwrap_or_default()
    }

    pub fn get_htf_map(&self, symbol: &str) -> HashMap<String, Vec<Bar>> {
        let mut map = HashMap::with_capacity(HTF_TIMEFRAMES.len());
        for tf in HTF_TIMEFRAMES {
            if let Some(series) = self.bars.get(&cache_key(symbol, tf)) {
                map.insert(tf.to_string(), series.clone());
            }
        }
        map
    }

    pub fn series_count(&self) -> usize {
        self.bars.len()
    }

    pub fn stale_timeframes(&self, symbol: &str, targets: &[&str], now_broker_sec: Option<i64>) -> Vec<&'static str> {
        let mut out = Vec::new();
        for &raw_tf in targets {
            let tf = normalize_timeframe(raw_tf);
            if out.contains(&tf) { continue; }
            let key = cache_key(symbol, tf);
            if self.failed_at.get(&key).map(|t| t.elapsed() < FAILURE_COOLDOWN).unwrap_or(false) {
                continue;
            }
            let len = self.bars.get(&key).map(Vec::len).unwrap_or(0);
            if len < MIN_BARS_FOR_READY {
                out.push(tf);
                continue;
            }
            let flagged = self.needs_refresh.get(&key).copied().unwrap_or(false);
            let fetched_recently = self.fetched_at.get(&key).map(|t| t.elapsed() < MIN_REFRESH_GAP).unwrap_or(false);
            if flagged && !fetched_recently {
                out.push(tf);
                continue;
            }
            if let (Some(now_s), Some(&last_t)) = (now_broker_sec, self.last_bar_time.get(&key)) {
                if now_s >= last_t + timeframe_seconds(tf) && !fetched_recently {
                    out.push(tf);
                }
            }
        }
        out
    }

    /// Updates active timeframe series with the live bar and rolls forming HTF bars from live bid.
    /// Returns `(prev_bar_time, closed_bar)` for the active timeframe when a candle closes.
    pub fn record_tick_update(
        &mut self,
        symbol: &str,
        active_tf: &str,
        bid: f64,
        ts_ms: u64,
        bar: &Bar,
    ) -> (Option<i64>, Option<Bar>, Vec<Bar>) {
        let norm_active = normalize_timeframe(active_tf);
        let active_key = cache_key(symbol, norm_active);
        let prev_t = self.last_bar_time.get(&active_key).copied();
        let series = self.bars.entry(active_key.clone()).or_default();
        let mut closed_bar = None;

        if let Some(last) = series.last_mut() {
            if bar.time == last.time {
                *last = bar.clone();
            } else if bar.time > last.time {
                closed_bar = Some(last.clone());
                series.push(bar.clone());
                if series.len() > MAX_RING_BARS { series.remove(0); }
            }
        } else if bar.time > 0 {
            series.push(bar.clone());
        }
        if bar.time > prev_t.unwrap_or(0) {
            self.last_bar_time.insert(active_key.clone(), bar.time);
        }
        let active_snapshot = series.clone();

        // Update forming last candle of other cached MTF rings with live Bid (MT5 OHLC candles are Bid-based)
        let tick_sec = if ts_ms > 0 { (ts_ms / 1000) as i64 } else { bar.time };
        if tick_sec > 0 && bid > 0.0 {
            for &tf in &CORE_MTF_TIMEFRAMES {
                if tf == norm_active { continue; }
                let key = cache_key(symbol, tf);
                let Some(ring) = self.bars.get_mut(&key) else { continue };
                let Some(last) = ring.last_mut() else { continue };
                let tf_sec = timeframe_seconds(tf);
                if tick_sec >= last.time && tick_sec < last.time + tf_sec {
                    last.high = last.high.max(bid);
                    last.low = last.low.min(bid);
                    last.close = bid;
                } else if tick_sec >= last.time + tf_sec {
                    let bucket = (tick_sec / tf_sec) * tf_sec;
                    ring.push(Bar { time: bucket, open: bid, high: bid, low: bid, close: bid, volume: 1 });
                    if ring.len() > MAX_RING_BARS { ring.remove(0); }
                    self.last_bar_time.insert(key.clone(), bucket);
                    self.needs_refresh.insert(key, true);
                }
            }
        }

        (prev_t, closed_bar, active_snapshot)
    }
}

/// Fetches missing or stale timeframes concurrently from MT5 with a hard `1500ms` RPC timeout.
pub async fn ensure_mtf_warm(
    hub: &Arc<AgentHub>,
    bridge: &Arc<Mt5BridgeServer>,
    symbol: &str,
    targets: &[&str],
) {
    if !bridge.is_connected() || symbol.trim().is_empty() {
        return;
    }
    let sym = symbol.trim().to_string();
    let stale = hub.stale_timeframes(&sym, targets);
    if stale.is_empty() {
        return;
    }

    let mut set = JoinSet::new();
    for tf in stale {
        let b = Arc::clone(bridge);
        let s = sym.clone();
        set.spawn(async move {
            let res = b.request_history(s, tf.to_string(), MTF_FETCH_COUNT, None, MTF_RPC_TIMEOUT).await;
            (tf, res)
        });
    }

    while let Some(joined) = set.join_next().await {
        if let Ok((tf, res)) = joined {
            match res {
                Ok(bars) if !bars.is_empty() => hub.record_history(&sym, tf, &bars),
                _ => hub.mark_tf_failed(&sym, tf),
            }
        }
    }
}

/// Spawns a non-blocking background pre-warm of the 5 core timeframes (`5m`, `15m`, `1H`, `4H`, `1D`).
pub fn spawn_mtf_prewarm(hub: Arc<AgentHub>, bridge: Arc<Mt5BridgeServer>, symbol: String) {
    if symbol.trim().is_empty() || !bridge.is_connected() {
        return;
    }
    tauri::async_runtime::spawn(async move {
        ensure_mtf_warm(&hub, &bridge, &symbol, &CORE_MTF_TIMEFRAMES).await;
    });
}
