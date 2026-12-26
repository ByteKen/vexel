use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use serde_json::Value;
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::agent_script_validator::static_pine_fallback;
use crate::adapters::econ_calendar::cached_macro_items;
use crate::domain::ai_chart_plan::AiChartPlan;
use crate::domain::context_v2::{
    CitationValidationReport, ContextSchemaVersion, MarketContextV2Snapshot,
};
use crate::domain::structure::MarketContextSnapshot;
use crate::use_cases::market_context::{build_market_context, now_iso_utc, ContextBuildInput};
use crate::use_cases::market_context_v2::{
    build_market_context_v2, collect_groundable_ids, validate_citations, ContextBuildInputV2,
};
use crate::use_cases::structure::analyze_structure;
use crate::use_cases::structure_indicators::{compute_atr14_series, normalize_timeframe};
use crate::use_cases::structure_v2::analyze_structure_v2;

pub(crate) fn now_utc_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

const MAX_BROKER_OFFSET_SEC: i64 = 14 * 3_600;

pub(crate) fn snap_broker_offset(offset_sec: i64) -> Option<i64> {
    if offset_sec.abs() > MAX_BROKER_OFFSET_SEC {
        return None;
    }
    Some(((offset_sec as f64 / 1800.0).round() as i64) * 1800)
}

pub(crate) fn load_broker_offset_file(path: &Path) -> Option<i64> {
    let raw = std::fs::read_to_string(path).ok()?;
    let val: Value = serde_json::from_str(&raw).ok()?;
    val.get("brokerOffsetSec")?.as_i64().and_then(snap_broker_offset)
}

pub(crate) fn save_broker_offset_file(path: &Path, offset_sec: i64) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let body = serde_json::json!({ "brokerOffsetSec": offset_sec }).to_string();
    let _ = std::fs::write(path, body);
}

pub(crate) fn estimate_broker_offset(prev: Option<(i64, i64)>, broker_ms: i64, utc_ms: i64) -> Option<i64> {
    let (prev_b, prev_u) = prev?;
    let db = broker_ms - prev_b;
    let du = utc_ms - prev_u;
    if db <= 0 || du <= 0 || (db - du).abs() > 15_000 {
        return None;
    }
    snap_broker_offset((broker_ms - utc_ms) / 1000)
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn detect_bos_trigger(
    version: ContextSchemaVersion, symbol: &str, tf: &str, bars: &[crate::domain::market::Bar],
    bid_px: f64, spread: f64, broker_offset_sec: i64, prec: u32,
) -> Option<(i64, String, Value)> {
    if version == ContextSchemaVersion::V2 {
        let atr = compute_atr14_series(bars);
        let st = analyze_structure_v2(bars, &atr, bid_px, spread, broker_offset_sec, prec);
        let ev = st.structure.last_external_event.or(st.structure.last_internal_event)?;
        return Some((ev.time, format!("{symbol} {tf} {} {} ({:?}) @ {}", ev.kind, ev.direction, ev.quality, ev.level), serde_json::json!(ev)));
    }
    let st = analyze_structure(bars, prec);
    let bos = st.last_bos.or(st.last_choch)?;
    Some((bos.time, format!("{symbol} {tf} {} {} @ {}", bos.kind, bos.direction, bos.level), serde_json::json!(bos)))
}

impl AgentHub {
    pub fn build_context(
        &self, connected: bool, rtt_ms: f64, drawings: &[Value],
        symbol: Option<&str>, timeframe: Option<&str>, feeds_override: Option<&[String]>,
    ) -> MarketContextSnapshot {
        let t0 = std::time::Instant::now();
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let sym = symbol.filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| g.active_symbol.clone());
        let tf = timeframe.filter(|s| !s.is_empty()).map(normalize_timeframe).map(str::to_string).unwrap_or_else(|| g.active_timeframe.clone());
        let feeds = feeds_override.map(|f| f.to_vec()).unwrap_or_else(|| g.config.enabled_feeds.clone());
        let bars = g.mtf.get_bars(&sym, &tf);
        let snap = build_market_context(ContextBuildInput {
            symbol: &sym, timeframe: &tf, connected, rtt_ms,
            quote: g.quotes.get(&sym).cloned(), bars: &bars, enabled_feeds: &feeds,
            all_drawings: drawings, account: g.account.as_ref(), positions: &g.positions,
            proposed_ghost: g.active_ghost.as_ref().filter(|p| p.symbol.eq_ignore_ascii_case(&sym)).cloned(), has_snapshot: self.snapshots.has_for_symbol(&sym),
            ts_utc: now_iso_utc(), build_ms: t0.elapsed().as_secs_f64() * 1000.0,
        });
        g.last_tokens = snap.estimated_tokens;
        g.last_build_ms = snap.build_ms;
        snap
    }

    #[allow(clippy::too_many_arguments)]
    pub fn build_context_v2(
        &self, connected: bool, rtt_ms: f64, drawings: &[Value],
        symbol: Option<&str>, timeframe: Option<&str>, feeds_override: Option<&[String]>,
        precision_override: Option<u32>,
    ) -> MarketContextV2Snapshot {
        let t0 = std::time::Instant::now();
        let econ_events = cached_macro_items();
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let sym = symbol.filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| g.active_symbol.clone());
        let tf = timeframe.filter(|s| !s.is_empty()).map(normalize_timeframe).map(str::to_string).unwrap_or_else(|| g.active_timeframe.clone());
        let feeds = feeds_override.map(|f| f.to_vec()).unwrap_or_else(|| g.config.enabled_feeds.clone());
        let bars = g.mtf.get_bars(&sym, &tf);
        let htf_bars = g.mtf.get_htf_map(&sym);
        let snap = build_market_context_v2(ContextBuildInputV2 {
            symbol: &sym, timeframe: &tf, connected, rtt_ms,
            quote: g.quotes.get(&sym).cloned(), bars: &bars, htf_bars: &htf_bars,
            enabled_feeds: &feeds, all_drawings: drawings, account: g.account.as_ref(),
            positions: &g.positions, proposed_ghost: g.active_ghost.as_ref().filter(|p| p.symbol.eq_ignore_ascii_case(&sym)).cloned(),
            has_snapshot: self.snapshots.has_for_symbol(&sym), econ_events: &econ_events,
            broker_offset_sec: g.broker_offset_sec, ref_utc_sec: now_utc_secs(),
            precision_override, ts_utc: now_iso_utc(), build_ms: t0.elapsed().as_secs_f64() * 1000.0,
        });
        g.groundable_ids.insert(sym.to_ascii_uppercase(), collect_groundable_ids(&snap));
        g.last_tokens = snap.estimated_tokens;
        g.last_build_ms = snap.build_ms;
        snap
    }

    #[allow(clippy::too_many_arguments)]
    pub fn build_context_json(
        &self, connected: bool, rtt_ms: f64, drawings: &[Value],
        symbol: Option<&str>, timeframe: Option<&str>, feeds_override: Option<&[String]>,
        schema_override: Option<ContextSchemaVersion>, precision_override: Option<u32>,
    ) -> Value {
        let version = schema_override.unwrap_or_else(|| self.schema_version());
        match version {
            ContextSchemaVersion::V1 => serde_json::to_value(
                self.build_context(connected, rtt_ms, drawings, symbol, timeframe, feeds_override),
            ).unwrap_or(Value::Null),
            ContextSchemaVersion::V2 => serde_json::to_value(
                self.build_context_v2(connected, rtt_ms, drawings, symbol, timeframe, feeds_override, precision_override),
            ).unwrap_or(Value::Null),
        }
    }

    pub fn validate_ghost_citations(&self, symbol: &str, cited_ids: &[String]) -> Option<CitationValidationReport> {
        let g = self.inner.lock().ok()?;
        let valid = g.groundable_ids.get(&symbol.trim().to_ascii_uppercase())?;
        Some(validate_citations(valid, cited_ids))
    }

    pub async fn request_live_snapshot(&self, symbol: Option<String>, timeout: Duration) -> Result<crate::domain::structure::SnapshotMeta, crate::domain::market::ApiError> {
        let req_id = self.next_id("snap");
        let rx = self.snapshots.register_waiter(req_id.clone());
        let expected = symbol.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
        self.emit_ui("tavi://snapshot-req", serde_json::json!({ "reqId": req_id, "symbol": expected }));
        self.snapshots.await_or_cached(&req_id, expected.as_deref(), rx, timeout).await
    }

    pub async fn request_script_validation(&self, mut payload: Value, timeout: Duration) -> Value {
        let req_id = self.next_id("sval");
        let code = payload.get("code").and_then(Value::as_str).unwrap_or("").to_string();
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("reqId".into(), serde_json::json!(req_id));
        }
        let rx = self.script_validator.register_waiter(req_id.clone());
        self.emit_ui("tavi://script-validate-req", payload);
        self.script_validator.await_result(&req_id, rx, timeout).await.unwrap_or_else(|| static_pine_fallback(&code))
    }

    pub fn submit_script_validation(&self, req_id: &str, result: Value) -> bool {
        self.script_validator.submit(req_id, result)
    }

    pub fn set_chart_plan(&self, plan: Option<AiChartPlan>) {
        if let Ok(mut g) = self.inner.lock() {
            g.active_chart_plan = plan.clone();
        }
        self.emit_ui("tavi://ai-chart-plan", serde_json::json!(plan));
    }

    pub fn active_chart_plan(&self) -> Option<AiChartPlan> {
        self.inner.lock().ok().and_then(|g| g.active_chart_plan.clone())
    }

    pub fn cached_bars(&self, symbol: &str, timeframe: &str) -> Vec<crate::domain::market::Bar> {
        self.inner.lock().map(|g| g.mtf.get_bars(symbol, timeframe)).unwrap_or_default()
    }

    pub fn cached_htf_bars(&self, symbol: &str) -> std::collections::HashMap<String, Vec<crate::domain::market::Bar>> {
        self.inner.lock().map(|g| g.mtf.get_htf_map(symbol)).unwrap_or_default()
    }

    pub fn init_broker_offset_store(&self, path: PathBuf) {
        let loaded = load_broker_offset_file(&path);
        if let Ok(mut g) = self.inner.lock() {
            g.broker_offset_path = Some(path);
            if !g.broker_offset_calibrated {
                if let Some(off) = loaded {
                    g.broker_offset_sec = off;
                }
            }
        }
    }

    /// Seeds `broker_offset_sec` from a persisted frontend cache when live tick calibration
    /// has not yet observed two advancing weekday ticks (e.g. cold weekend startup).
    pub fn seed_broker_offset(&self, offset_sec: i64) {
        let Some(snapped) = snap_broker_offset(offset_sec) else { return };
        let mut persist: Option<PathBuf> = None;
        if let Ok(mut g) = self.inner.lock() {
            if !g.broker_offset_calibrated && g.broker_offset_sec != snapped {
                g.broker_offset_sec = snapped;
                persist = g.broker_offset_path.clone();
            }
        }
        if let Some(path) = persist {
            save_broker_offset_file(&path, snapped);
        }
    }

    pub fn broker_offset_sec(&self) -> i64 {
        self.inner.lock().map(|g| g.broker_offset_sec).unwrap_or(0)
    }

    pub fn latest_bar_time(&self, symbol: &str, timeframe: &str) -> i64 {
        self.inner.lock().ok()
            .and_then(|g| g.mtf.get_bars(symbol, timeframe).last().map(|b| b.time))
            .unwrap_or(0)
    }
}
