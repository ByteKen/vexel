use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use serde_json::Value;
use tokio::sync::broadcast;
use crate::adapters::agent_snapshot::SnapshotStore;
use crate::adapters::mt5_bridge::EventSink;
use crate::domain::market::{AccountSnapshot, ApiError, Bar, Position};
use crate::domain::structure::{
    AgentServerTelemetry, AgentStreamConfig, AgentTriggerEvent, GhostSetupProposal,
    LiveQuoteSnapshot, MarketContextSnapshot, SnapshotMeta, DEFAULT_MCP_ADDR, DEFAULT_WS_ADDR,
};
use crate::use_cases::market_context::{
    build_market_context, find_touched_pinned_levels, now_iso_utc, ContextBuildInput,
};
use crate::use_cases::structure::{analyze_structure, symbol_pip_size, symbol_precision};

struct HubInner {
    active_symbol: String,
    active_timeframe: String,
    quotes: HashMap<String, LiveQuoteSnapshot>,
    bars: HashMap<String, Vec<Bar>>,
    last_bar_time: HashMap<String, i64>,
    last_bos_time: HashMap<String, i64>,
    touch_cooldowns: HashMap<String, Instant>,
    last_spread_alert: HashMap<String, Instant>,
    account: Option<AccountSnapshot>,
    positions: Vec<Position>,
    cached_drawings: Vec<Value>,
    config: AgentStreamConfig,
    active_ghost: Option<GhostSetupProposal>,
    recent_triggers: VecDeque<AgentTriggerEvent>,
    last_tokens: u32,
    last_build_ms: f64,
}

impl Default for HubInner {
    fn default() -> Self {
        Self {
            active_symbol: "XAUUSD".into(), active_timeframe: "15m".into(),
            quotes: HashMap::new(), bars: HashMap::new(),
            last_bar_time: HashMap::new(), last_bos_time: HashMap::new(),
            touch_cooldowns: HashMap::new(), last_spread_alert: HashMap::new(),
            account: None, positions: Vec::new(), cached_drawings: Vec::new(),
            config: AgentStreamConfig::default(), active_ghost: None,
            recent_triggers: VecDeque::with_capacity(25), last_tokens: 0, last_build_ms: 0.0,
        }
    }
}

pub struct AgentHub {
    inner: Mutex<HubInner>,
    ws_tx: broadcast::Sender<String>,
    sink: Mutex<Option<EventSink>>,
    snapshots: SnapshotStore,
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
            ws_tx, sink: Mutex::new(None), snapshots: SnapshotStore::default(),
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

    fn emit_ui(&self, event: &str, payload: Value) {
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
        self.emit_ui("vexel://agent-trigger", serde_json::json!(ev));
    }

    pub fn set_active_stream(&self, symbol: Option<&str>, timeframe: &str) {
        if let Ok(mut g) = self.inner.lock() {
            if let Some(s) = symbol { g.active_symbol = s.to_string(); }
            g.active_timeframe = timeframe.to_string();
        }
    }

    pub fn record_history(&self, symbol: &str, timeframe: &str, bars: &[Bar]) {
        if let Ok(mut g) = self.inner.lock() {
            let key = format!("{symbol}:{timeframe}");
            let mut copy = bars.to_vec();
            copy.sort_by_key(|b| b.time);
            copy.dedup_by_key(|b| b.time);
            if copy.len() > 500 { copy.drain(0..copy.len() - 500); }
            if let Some(last) = copy.last() { g.last_bar_time.insert(key.clone(), last.time); }
            g.bars.insert(key, copy);
        }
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
        let mid = (bid + ask) / 2.0;
        let mut to_emit: Vec<(&'static str, String, String, Value)> = Vec::new();
        {
            let Ok(mut guard) = self.inner.lock() else { return };
            let g = &mut *guard;
            let tf = g.active_timeframe.clone();
            let key = format!("{symbol}:{tf}");
            g.quotes.insert(symbol.to_string(), LiveQuoteSnapshot { bid, ask, mid, spread_pips, ts_ms });

            let prev_t = g.last_bar_time.get(&key).copied();
            let series = g.bars.entry(key.clone()).or_default();
            let mut closed_bar: Option<Bar> = None;
            if let Some(last) = series.last_mut() {
                if bar.time == last.time { *last = bar.clone(); }
                else if bar.time > last.time { closed_bar = Some(last.clone()); series.push(bar.clone()); if series.len() > 500 { series.remove(0); } }
            } else if bar.time > 0 { series.push(bar.clone()); }

            if bar.time > prev_t.unwrap_or(0) { g.last_bar_time.insert(key.clone(), bar.time); }

            if let (Some(prev), Some(closed)) = (prev_t, closed_bar) {
                if bar.time > prev && g.config.on_bar_close {
                    to_emit.push(("on_bar_close", tf.clone(), format!("{symbol} {tf} bar closed @ {}", closed.close), serde_json::json!({ "closedBar": closed })));
                }
                if g.config.on_bos {
                    let st = analyze_structure(series, symbol_precision(symbol));
                    if let Some(bos) = st.last_bos.or(st.last_choch) {
                        if g.last_bos_time.get(&key).copied() != Some(bos.time) {
                            g.last_bos_time.insert(key.clone(), bos.time);
                            to_emit.push(("on_bos", tf.clone(), format!("{symbol} {tf} {} {} @ {}", bos.kind, bos.direction, bos.level), serde_json::json!(bos)));
                        }
                    }
                }
            }

            if g.config.on_level_touch && !g.cached_drawings.is_empty() {
                let hits = find_touched_pinned_levels(&g.cached_drawings, symbol, mid, symbol_pip_size(symbol) * 3.0);
                for (id, label, level) in hits {
                    if g.touch_cooldowns.get(&id).map(|t| t.elapsed() > Duration::from_secs(60)).unwrap_or(true) {
                        g.touch_cooldowns.insert(id.clone(), Instant::now());
                        to_emit.push(("on_level_touch", tf.clone(), format!("{symbol} touched pinned \"{label}\" ({level})"), serde_json::json!({ "drawingId": id, "label": label, "level": level, "price": mid })));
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
        for (trig, tf, summary, detail) in to_emit { self.push_trigger(trig, symbol, &tf, summary, detail); }
    }

    pub fn build_context(&self, connected: bool, rtt_ms: f64, drawings: &[Value], symbol: Option<&str>, timeframe: Option<&str>, feeds_override: Option<&[String]>) -> MarketContextSnapshot {
        let t0 = Instant::now();
        let mut g = self.inner.lock().expect("agent hub lock");
        let sym = symbol.filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| g.active_symbol.clone());
        let tf = timeframe.filter(|s| !s.is_empty()).map(str::to_string).unwrap_or_else(|| g.active_timeframe.clone());
        let feeds = feeds_override.map(|f| f.to_vec()).unwrap_or_else(|| g.config.enabled_feeds.clone());
        let bars = g.bars.get(&format!("{sym}:{tf}")).cloned().unwrap_or_default();
        let snap = build_market_context(ContextBuildInput {
            symbol: &sym, timeframe: &tf, connected, rtt_ms,
            quote: g.quotes.get(&sym).cloned(), bars: &bars, enabled_feeds: &feeds,
            all_drawings: drawings, account: g.account.as_ref(), positions: &g.positions,
            proposed_ghost: g.active_ghost.clone(), has_snapshot: self.snapshots.has_latest(),
            ts_utc: now_iso_utc(), build_ms: t0.elapsed().as_secs_f64() * 1000.0,
        });
        g.last_tokens = snap.estimated_tokens;
        g.last_build_ms = snap.build_ms;
        snap
    }

    pub fn set_config(&self, config: AgentStreamConfig) -> AgentStreamConfig { if let Ok(mut g) = self.inner.lock() { g.config = config.clone(); } config }
    pub fn latest_snapshot(&self) -> Option<SnapshotMeta> { self.snapshots.latest() }

    pub fn set_ghost_setup(&self, proposal: Option<GhostSetupProposal>) {
        if let Ok(mut g) = self.inner.lock() { g.active_ghost = proposal.clone(); }
        self.emit_ui("vexel://ghost-setup", serde_json::json!(proposal));
        if let Some(p) = proposal {
            self.push_trigger("ghost_proposed", &p.symbol, "active", format!("Ghost {:?} {} @ {} (R:R 1:{:.2}) — awaiting manual confirm", p.side, p.symbol, p.entry, p.risk_reward), serde_json::json!(p));
        }
    }

    pub fn store_snapshot(&self, req_id: Option<String>, symbol: String, timeframe: String, data_url: String, width: u32, height: u32) -> Result<SnapshotMeta, ApiError> {
        self.snapshots.store(req_id, symbol, timeframe, data_url, width, height)
    }

    pub async fn request_live_snapshot(&self, symbol: Option<String>, timeout: Duration) -> Result<SnapshotMeta, ApiError> {
        let req_id = self.next_id("snap");
        let rx = self.snapshots.register_waiter(req_id.clone());
        self.emit_ui("vexel://snapshot-req", serde_json::json!({ "reqId": req_id, "symbol": symbol }));
        self.snapshots.await_or_cached(&req_id, rx, timeout).await
    }

    pub fn telemetry(&self) -> AgentServerTelemetry {
        let g = self.inner.lock().expect("agent hub lock");
        AgentServerTelemetry {
            mcp_url: format!("http://{DEFAULT_MCP_ADDR}/mcp"), mcp_listening: self.mcp_listening.load(Ordering::Relaxed), mcp_requests: self.mcp_requests.load(Ordering::Relaxed),
            ws_url: format!("ws://{DEFAULT_WS_ADDR}/context/v1"), ws_listening: self.ws_listening.load(Ordering::Relaxed), ws_clients: self.ws_clients.load(Ordering::Relaxed),
            cached_series: g.bars.len(), last_tokens: g.last_tokens, last_build_ms: g.last_build_ms,
            config: g.config.clone(), active_ghost: g.active_ghost.clone(), recent_triggers: g.recent_triggers.iter().cloned().collect(),
        }
    }
}
