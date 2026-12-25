use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use serde_json::Value;
use tokio::sync::broadcast;
use crate::adapters::agent_hub_context::{detect_bos_trigger, estimate_broker_offset, now_utc_secs, save_broker_offset_file};
use crate::adapters::agent_script_validator::ScriptValidationStore;
use crate::adapters::agent_snapshot::SnapshotStore;
use crate::adapters::mt5_bridge::EventSink;
use crate::adapters::mtf_cache::MtfBarCache;
use crate::domain::ai_chart_plan::AiChartPlan;
use crate::domain::context_v2::ContextSchemaVersion;
use crate::domain::market::{AccountSnapshot, ApiError, Bar, Position};
use crate::domain::structure::{
    AgentServerTelemetry, AgentStreamConfig, AgentTriggerEvent, GhostSetupProposal,
    LiveQuoteSnapshot, SnapshotMeta, DEFAULT_MCP_ADDR, DEFAULT_WS_ADDR,
};
use crate::use_cases::market_context::{find_touched_pinned_levels, now_iso_utc};
use crate::use_cases::structure::symbol_pip_size;
use crate::use_cases::structure_indicators::{normalize_timeframe, round_prec, symbol_precision};

pub(crate) struct HubInner {
    pub(crate) active_symbol: String, pub(crate) active_timeframe: String,
    pub(crate) quotes: HashMap<String, LiveQuoteSnapshot>, pub(crate) mtf: MtfBarCache,
    pub(crate) broker_offset_sec: i64, pub(crate) broker_offset_calibrated: bool,
    pub(crate) broker_offset_path: Option<PathBuf>, prev_tick_clock: HashMap<String, (i64, i64)>,
    last_bos_time: HashMap<String, i64>, touch_cooldowns: HashMap<String, Instant>,
    last_spread_alert: HashMap<String, Instant>, pub(crate) groundable_ids: HashMap<String, HashSet<String>>,
    pub(crate) account: Option<AccountSnapshot>, pub(crate) positions: Vec<Position>,
    cached_drawings: Vec<Value>, pub(crate) config: AgentStreamConfig,
    pub(crate) active_ghost: Option<GhostSetupProposal>, pub(crate) active_chart_plan: Option<AiChartPlan>, recent_triggers: VecDeque<AgentTriggerEvent>,
    pub(crate) last_tokens: u32, pub(crate) last_build_ms: f64,
}

impl Default for HubInner {
    fn default() -> Self {
        Self {
            active_symbol: "XAUUSD".into(), active_timeframe: "15m".into(),
            quotes: HashMap::new(), mtf: MtfBarCache::default(),
            broker_offset_sec: 0, broker_offset_calibrated: false, broker_offset_path: None,
            prev_tick_clock: HashMap::new(),
            last_bos_time: HashMap::new(), touch_cooldowns: HashMap::new(),
            last_spread_alert: HashMap::new(), groundable_ids: HashMap::new(),
            account: None, positions: Vec::new(), cached_drawings: Vec::new(),
            config: AgentStreamConfig::default(), active_ghost: None, active_chart_plan: None,
            recent_triggers: VecDeque::with_capacity(25), last_tokens: 0, last_build_ms: 0.0,
        }
    }
}

pub struct AgentHub {
    pub(crate) inner: Mutex<HubInner>,
    ws_tx: broadcast::Sender<String>,
    sink: Mutex<Option<EventSink>>,
    pub(crate) snapshots: SnapshotStore,
    pub(crate) script_validator: ScriptValidationStore,
    seq: AtomicU64,
    mcp_requests: AtomicU64,
    ws_clients: AtomicUsize,
    mcp_listening: AtomicBool,
    ws_listening: AtomicBool,
}

impl Default for AgentHub {
    fn default() -> Self {
        let (ws_tx, _) = broadcast::channel(128);
        Self {
            inner: Mutex::new(HubInner::default()),
            ws_tx, sink: Mutex::new(None), snapshots: SnapshotStore::default(), script_validator: ScriptValidationStore::default(),
            seq: AtomicU64::new(0), mcp_requests: AtomicU64::new(0), ws_clients: AtomicUsize::new(0),
            mcp_listening: AtomicBool::new(false), ws_listening: AtomicBool::new(false),
        }
    }
}

impl AgentHub {
    pub fn set_event_sink(&self, sink: EventSink) { if let Ok(mut g) = self.sink.lock() { *g = Some(sink); } }
    pub fn set_snapshot_dir(&self, dir: PathBuf) { self.snapshots.set_dir(dir); }
    pub fn set_mcp_listening(&self, v: bool) { self.mcp_listening.store(v, Ordering::Relaxed); }
    pub fn set_ws_listening(&self, v: bool) { self.ws_listening.store(v, Ordering::Relaxed); }
    pub fn inc_mcp_requests(&self) { self.mcp_requests.fetch_add(1, Ordering::Relaxed); }
    pub fn subscribe_ws(&self) -> broadcast::Receiver<String> { self.ws_tx.subscribe() }
    pub fn next_id(&self, prefix: &str) -> String { format!("{prefix}-{}", self.seq.fetch_add(1, Ordering::Relaxed) + 1) }

    pub fn add_ws_client(&self, delta: isize) {
        if delta > 0 { self.ws_clients.fetch_add(delta as usize, Ordering::Relaxed); }
        else { self.ws_clients.fetch_sub((-delta) as usize, Ordering::Relaxed); }
    }

    pub(crate) fn emit_ui(&self, event: &str, payload: Value) {
        if let Ok(g) = self.sink.lock() { if let Some(s) = g.as_ref() { s(event, payload); } }
    }

    pub fn push_trigger(&self, trigger: &str, symbol: &str, timeframe: &str, summary: String, detail: Value) {
        let ev = AgentTriggerEvent {
            id: self.next_id("trg"), trigger: trigger.into(), symbol: symbol.into(),
            timeframe: timeframe.into(), summary, ts_utc: now_iso_utc(), detail,
        };
        if let Ok(mut g) = self.inner.lock() {
            if g.recent_triggers.len() >= 25 { g.recent_triggers.pop_back(); }
            g.recent_triggers.push_front(ev.clone());
        }
        if let Ok(frame) = serde_json::to_string(&serde_json::json!({ "type": "trigger", "event": ev })) {
            let _ = self.ws_tx.send(frame);
        }
        self.emit_ui("tavi://agent-trigger", serde_json::json!(ev));
    }

    pub fn set_active_stream(&self, symbol: Option<&str>, timeframe: &str) {
        if let Ok(mut g) = self.inner.lock() {
            if let Some(s) = symbol { g.active_symbol = s.to_string(); }
            g.active_timeframe = normalize_timeframe(timeframe).into();
        }
    }

    pub fn active_stream(&self) -> (String, String) {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        (g.active_symbol.clone(), g.active_timeframe.clone())
    }

    pub fn latest_spread_pips(&self, symbol: &str) -> Option<f64> {
        let target = symbol.trim();
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.quotes.iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(target))
            .map(|(_, q)| q.spread_pips)
            .filter(|v| v.is_finite() && *v >= 0.0)
    }

    pub fn floating_drawdown_pct(&self) -> Option<f64> {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let a = g.account.as_ref()?;
        if !a.balance.is_finite() || !a.equity.is_finite() || a.balance <= 0.0 { return None; }
        Some(if a.equity < a.balance { ((a.balance - a.equity) / a.balance) * 100.0 } else { 0.0 })
    }

    pub fn schema_version(&self) -> ContextSchemaVersion {
        self.inner.lock().map(|g| g.config.schema_version).unwrap_or_default()
    }

    pub fn record_history(&self, symbol: &str, timeframe: &str, bars: &[Bar]) { if let Ok(mut g) = self.inner.lock() { g.mtf.record_series(symbol, timeframe, bars); } }
    pub fn mark_tf_failed(&self, symbol: &str, timeframe: &str) { if let Ok(mut g) = self.inner.lock() { g.mtf.mark_failed(symbol, timeframe); } }
    pub fn stale_timeframes(&self, symbol: &str, targets: &[&str]) -> Vec<&'static str> {
        let Ok(g) = self.inner.lock() else { return Vec::new(); };
        let now_broker = (now_utc_secs() > 0).then(|| now_utc_secs() + g.broker_offset_sec);
        g.mtf.stale_timeframes(symbol, targets, now_broker)
    }
    pub fn record_account(&self, acct: AccountSnapshot) { if let Ok(mut g) = self.inner.lock() { g.account = Some(acct); } }
    pub fn record_positions(&self, positions: Vec<Position>) { if let Ok(mut g) = self.inner.lock() { g.positions = positions; } }
    pub fn sync_drawings(&self, drawings: Vec<Value>) { if let Ok(mut g) = self.inner.lock() { g.cached_drawings = drawings; } }

    pub fn record_fill(&self, ticket: &str, price: f64, lots: f64) {
        let Ok(g) = self.inner.lock() else { return };
        let (enabled, sym, tf) = (g.config.on_fill, g.active_symbol.clone(), g.active_timeframe.clone());
        drop(g);
        if enabled {
            self.push_trigger("on_fill", &sym, &tf, format!("MT5 fill #{ticket} · {lots:.2} lots @ {price:.2}"), serde_json::json!({ "ticket": ticket, "price": price, "lots": lots }));
        }
    }

    pub fn record_tick(&self, symbol: &str, bid: f64, ask: f64, spread_pips: f64, ts_ms: u64, bar: &Bar) {
        let prec = symbol_precision(symbol);
        let bid_px = round_prec(bid, prec);
        let mid = round_prec((bid + ask) * 0.5, prec);
        let mut to_emit: Vec<(&'static str, String, String, Value)> = Vec::new();
        let mut persist_offset: Option<(PathBuf, i64)> = None;
        {
            let Ok(mut guard) = self.inner.lock() else { return };
            let g = &mut *guard;
            let tf = g.active_timeframe.clone();
            let key = format!("{}:{tf}", symbol.trim().to_ascii_uppercase());
            g.quotes.insert(symbol.to_string(), LiveQuoteSnapshot { bid: bid_px, ask: round_prec(ask, prec), mid, spread_pips: round_prec(spread_pips, 2), ts_ms });

            if ts_ms > 0 {
                let utc_ms = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
                let prev = g.prev_tick_clock.insert(symbol.to_string(), (ts_ms as i64, utc_ms));
                if let Some(off) = estimate_broker_offset(prev, ts_ms as i64, utc_ms) {
                    let changed = !g.broker_offset_calibrated || g.broker_offset_sec != off;
                    g.broker_offset_sec = off;
                    g.broker_offset_calibrated = true;
                    if changed { if let Some(p) = &g.broker_offset_path { persist_offset = Some((p.clone(), off)); } }
                }
            }

            let (prev_t, closed_bar, series) = g.mtf.record_tick_update(symbol, &tf, bid_px, ts_ms, bar);
            if let (Some(prev), Some(closed)) = (prev_t, closed_bar) {
                if bar.time > prev && g.config.on_bar_close {
                    to_emit.push(("on_bar_close", tf.clone(), format!("{symbol} {tf} bar closed @ {}", closed.close), serde_json::json!({ "closedBar": closed })));
                }
                if g.config.on_bos {
                    let closed_series = if bar.time > prev && series.len() > 1 { &series[..series.len() - 1] } else { &series[..] };
                    if let Some((ev_time, summary, detail)) = detect_bos_trigger(
                        g.config.schema_version, symbol, &tf, closed_series, bid_px, (ask - bid).max(0.0), g.broker_offset_sec, prec,
                    ) {
                        if g.last_bos_time.get(&key).copied() != Some(ev_time) {
                            g.last_bos_time.insert(key.clone(), ev_time);
                            to_emit.push(("on_bos", tf.clone(), summary, detail));
                        }
                    }
                }
            }

            if g.config.on_level_touch && !g.cached_drawings.is_empty() {
                for (id, label, level) in find_touched_pinned_levels(&g.cached_drawings, symbol, bid_px, symbol_pip_size(symbol) * 3.0) {
                    if g.touch_cooldowns.get(&id).map(|t| t.elapsed() > Duration::from_secs(60)).unwrap_or(true) {
                        g.touch_cooldowns.insert(id.clone(), Instant::now());
                        to_emit.push(("on_level_touch", tf.clone(), format!("{symbol} touched pinned \"{label}\" ({level})"), serde_json::json!({ "drawingId": id, "label": label, "level": level, "price": bid_px })));
                    }
                }
            }

            if g.config.on_spread_spike && spread_pips > g.config.spread_spike_pips
                && g.last_spread_alert.get(symbol).map(|t| t.elapsed() > Duration::from_secs(45)).unwrap_or(true)
            {
                g.last_spread_alert.insert(symbol.to_string(), Instant::now());
                to_emit.push(("on_spread_spike", tf, format!("{symbol} spread spike: {spread_pips:.1} pips"), serde_json::json!({ "spreadPips": spread_pips })));
            }
        }
        if let Some((path, off)) = persist_offset { save_broker_offset_file(&path, off); }
        for (trig, tf, summary, detail) in to_emit { self.push_trigger(trig, symbol, &tf, summary, detail); }
    }

    pub fn set_config(&self, config: AgentStreamConfig) -> AgentStreamConfig { if let Ok(mut g) = self.inner.lock() { g.config = config.clone(); } config }
    pub fn latest_snapshot(&self, symbol: Option<&str>) -> Option<SnapshotMeta> { self.snapshots.latest_for_symbol(symbol) }

    pub fn set_ghost_setup(&self, proposal: Option<GhostSetupProposal>) {
        if let Ok(mut g) = self.inner.lock() { g.active_ghost = proposal.clone(); }
        self.emit_ui("tavi://ghost-setup", serde_json::json!(proposal));
        if let Some(p) = proposal {
            self.push_trigger("ghost_proposed", &p.symbol, "active", format!("Ghost {:?} {} @ {} (R:R 1:{:.2}) — awaiting manual confirm", p.side, p.symbol, p.entry, p.risk_reward), serde_json::json!(p));
        }
    }

    pub fn store_snapshot(&self, req_id: Option<String>, symbol: String, timeframe: String, data_url: String, width: u32, height: u32) -> Result<SnapshotMeta, ApiError> {
        self.snapshots.store(req_id, symbol, timeframe, data_url, width, height)
    }

    pub fn telemetry(&self) -> AgentServerTelemetry {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        AgentServerTelemetry {
            mcp_url: format!("http://{DEFAULT_MCP_ADDR}/mcp"), mcp_listening: self.mcp_listening.load(Ordering::Relaxed), mcp_requests: self.mcp_requests.load(Ordering::Relaxed),
            ws_url: format!("ws://{DEFAULT_WS_ADDR}/context/v1"), ws_listening: self.ws_listening.load(Ordering::Relaxed), ws_clients: self.ws_clients.load(Ordering::Relaxed),
            cached_series: g.mtf.series_count(), last_tokens: g.last_tokens, last_build_ms: g.last_build_ms,
            config: g.config.clone(), active_ghost: g.active_ghost.clone(), recent_triggers: g.recent_triggers.iter().cloned().collect(),
        }
    }
}
