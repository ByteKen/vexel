use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::{mpsc, oneshot, Notify};
use crate::domain::bridge_protocol::{
    encode_frame, EaInboundMsg, EaOutboundMsg, EconomicCalendarEvent, BRIDGE_PROTOCOL_VERSION,
};
use crate::domain::market::{
    AccountSnapshot, ApiError, Bar, BrokerSymbolInfo, BrokerSymbolsCatalog, PendingOrder, Position,
};
use crate::domain::workspace::TradeHistoryRecord;
use crate::use_cases::rtt_tracker::RttTracker;

pub type EventSink = Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>;

#[derive(Debug, Clone)]
pub enum OrderReply {
    Ack { ticket: String, price: f64, lots: f64 },
    Err { retcode: i32, message: String },
}

#[derive(Default)]
struct SessionState {
    session_id: u64, connected: bool, transport: String, ea_version: Option<String>,
    login: String, server: String, outbound_tx: Option<mpsc::UnboundedSender<String>>,
    disconnect_notify: Option<Arc<Notify>>, last_rx: Option<Instant>, rtt: RttTracker,
    last_account: Option<AccountSnapshot>, last_positions: Vec<Position>,
    last_orders: Vec<PendingOrder>, last_deals: Vec<TradeHistoryRecord>, last_symbols: BrokerSymbolsCatalog,
}

#[derive(Debug, Clone)]
pub struct LiveBridgeStats {
    pub connected: bool, pub transport: String, pub ea_version: Option<String>,
    pub login: String, pub server: String, pub rtt_ms: f64, pub p99_rtt_ms: f64,
    pub recent_rtts: Vec<f64>, pub ticks_per_sec: u32,
}

#[derive(Default)]
pub struct Mt5BridgeServer {
    state: Mutex<SessionState>,
    pending_orders: Mutex<HashMap<String, oneshot::Sender<OrderReply>>>,
    pending_history: Mutex<HashMap<String, oneshot::Sender<Vec<Bar>>>>,
    pending_symbols: Mutex<HashMap<String, oneshot::Sender<(u32, Vec<BrokerSymbolInfo>)>>>,
    pending_calendar: Mutex<HashMap<String, oneshot::Sender<Vec<EconomicCalendarEvent>>>>,
    pending_pings: Mutex<HashMap<u64, Instant>>,
    seq: AtomicU64,
    session_seq: AtomicU64,
    ticks_window: AtomicU32,
    ticks_per_sec: AtomicU32,
    sink: Mutex<Option<EventSink>>,
    on_hello: Mutex<Option<Arc<dyn Fn() + Send + Sync>>>,
    on_disconnect: Mutex<Option<Arc<dyn Fn() + Send + Sync>>>,
    on_inbound: Mutex<Option<Arc<dyn Fn(&EaInboundMsg) + Send + Sync>>>,
}

impl Mt5BridgeServer {
    pub fn set_event_sink(&self, sink: EventSink) { if let Ok(mut g) = self.sink.lock() { *g = Some(sink); } }
    pub fn set_inbound_tap(&self, cb: Arc<dyn Fn(&EaInboundMsg) + Send + Sync>) { if let Ok(mut g) = self.on_inbound.lock() { *g = Some(cb); } }
    pub fn set_lifecycle_hooks(&self, on_hello: Arc<dyn Fn() + Send + Sync>, on_disconnect: Arc<dyn Fn() + Send + Sync>) {
        if let Ok(mut g) = self.on_hello.lock() { *g = Some(on_hello); }
        if let Ok(mut g) = self.on_disconnect.lock() { *g = Some(on_disconnect); }
    }
    pub fn emit(&self, event: &str, payload: serde_json::Value) {
        if let Ok(g) = self.sink.lock() { if let Some(sink) = g.as_ref() { sink(event, payload); } }
    }

    pub fn attach_session(&self, transport: &str, tx: mpsc::UnboundedSender<String>) -> (u64, Arc<Notify>) {
        let sid = self.session_seq.fetch_add(1, Ordering::Relaxed) + 1;
        let cancel = Arc::new(Notify::new());
        let prev_cancel = {
            let mut g = self.state.lock().unwrap_or_else(|e| e.into_inner());
            g.session_id = sid; g.connected = true; g.transport = transport.to_string();
            g.outbound_tx = Some(tx); g.last_rx = Some(Instant::now());
            g.disconnect_notify.replace(Arc::clone(&cancel))
        };
        if let Some(old) = prev_cancel { old.notify_waiters(); }
        let _ = self.send_raw(&EaOutboundMsg::Welcome { protocol: BRIDGE_PROTOCOL_VERSION.into(), server_version: env!("CARGO_PKG_VERSION").into() });
        (sid, cancel)
    }

    pub fn touch_rx(&self) { if let Ok(mut g) = self.state.lock() { if g.connected { g.last_rx = Some(Instant::now()); } } }

    pub fn detach_session(&self, expected_session_id: Option<u64>) -> bool {
        let cancel = {
            let mut g = self.state.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(sid) = expected_session_id { if g.session_id != sid { return false; } }
            if !g.connected && g.outbound_tx.is_none() { return false; }
            g.connected = false; g.outbound_tx = None; g.transport = "none".into();
            g.last_orders.clear(); g.last_symbols = BrokerSymbolsCatalog::default();
            g.disconnect_notify.take()
        };
        if let Some(n) = cancel { n.notify_waiters(); }
        self.clear_pending_and_notify();
        true
    }

    pub fn detach_if_stale(&self, max_silence: Duration) -> bool {
        let stale_sid = {
            let g = self.state.lock().unwrap_or_else(|e| e.into_inner());
            (g.connected && g.last_rx.map(|t| t.elapsed() > max_silence).unwrap_or(false)).then_some(g.session_id)
        };
        stale_sid.map(|sid| self.detach_session(Some(sid))).unwrap_or(false)
    }

    fn clear_pending_and_notify(&self) {
        if let Ok(mut m) = self.pending_orders.lock() { m.clear(); }
        if let Ok(mut m) = self.pending_history.lock() { m.clear(); }
        if let Ok(mut m) = self.pending_symbols.lock() { m.clear(); }
        if let Ok(mut m) = self.pending_calendar.lock() { m.clear(); }
        if let Ok(mut m) = self.pending_pings.lock() { m.clear(); }
        if let Ok(g) = self.on_disconnect.lock() { if let Some(cb) = g.as_ref() { cb(); } }
        self.emit("vexel://bridge-status", serde_json::json!({ "connected": false }));
    }

    pub fn roll_tick_counter(&self) { self.ticks_per_sec.store(self.ticks_window.swap(0, Ordering::Relaxed), Ordering::Relaxed); }
    pub fn is_connected(&self) -> bool { self.state.lock().map(|g| g.connected).unwrap_or(false) }
    pub fn cached_orders(&self) -> Vec<PendingOrder> { self.state.lock().map(|g| g.last_orders.clone()).unwrap_or_default() }
    pub fn cached_deals(&self) -> Vec<TradeHistoryRecord> { self.state.lock().map(|g| g.last_deals.clone()).unwrap_or_default() }
    pub fn cached_symbols(&self) -> BrokerSymbolsCatalog { self.state.lock().map(|g| g.last_symbols.clone()).unwrap_or_default() }
    pub fn symbol_digits(&self, symbol: &str) -> Option<u32> {
        let g = self.state.lock().ok()?;
        let target = symbol.trim();
        let resolved = g.last_symbols.aliases.get(&target.to_ascii_uppercase()).map(String::as_str).unwrap_or(target);
        g.last_symbols.symbols.iter()
            .find(|s| s.name.eq_ignore_ascii_case(resolved) || s.name.eq_ignore_ascii_case(target))
            .map(|s| s.digits)
    }

    pub fn stats(&self) -> LiveBridgeStats {
        let g = self.state.lock().unwrap_or_else(|e| e.into_inner());
        LiveBridgeStats {
            connected: g.connected,
            transport: if g.transport.is_empty() { "none".into() } else { g.transport.clone() },
            ea_version: g.ea_version.clone(), login: g.login.clone(), server: g.server.clone(),
            rtt_ms: g.rtt.last(), p99_rtt_ms: g.rtt.p99(), recent_rtts: g.rtt.recent(24),
            ticks_per_sec: self.ticks_per_sec.load(Ordering::Relaxed),
        }
    }

    pub fn send_raw(&self, msg: &EaOutboundMsg) -> Result<(), ApiError> {
        let line = encode_frame(msg).map_err(|e| ApiError::new("BRIDGE_ENCODE_ERR", format!("Encode frame failed: {e}")))?;
        let tx = self.state.lock().map_err(|_| ApiError::new("BRIDGE_LOCK_ERR", "Bridge state lock poisoned."))?
            .outbound_tx.clone().ok_or_else(|| ApiError::new("MT5_NOT_CONNECTED", "No active MT5 bridge EA session."))?;
        tx.send(line).map_err(|_| ApiError::new("BRIDGE_SEND_ERR", "MT5 bridge channel closed."))
    }

    pub fn next_req_id(&self, prefix: &str) -> String { format!("{prefix}-{}", self.seq.fetch_add(1, Ordering::Relaxed) + 1) }

    pub fn send_ping(&self) -> Result<u64, ApiError> {
        let seq = self.seq.fetch_add(1, Ordering::Relaxed) + 1;
        if let Ok(mut map) = self.pending_pings.lock() { if map.len() > 32 { map.clear(); } map.insert(seq, Instant::now()); }
        self.send_raw(&EaOutboundMsg::Ping { seq })?;
        Ok(seq)
    }

    async fn await_request<T>(&self, bucket: &Mutex<HashMap<String, oneshot::Sender<T>>>, req_id: String, msg: &EaOutboundMsg, timeout: Duration, timeout_code: &str, timeout_msg: &str) -> Result<T, ApiError> {
        let (tx, rx) = oneshot::channel();
        bucket.lock().map_err(|_| ApiError::new("BRIDGE_LOCK_ERR", "Pending map poisoned."))?.insert(req_id.clone(), tx);
        if let Err(err) = self.send_raw(msg) { if let Ok(mut m) = bucket.lock() { m.remove(&req_id); } return Err(err); }
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(reply)) => Ok(reply),
            Ok(Err(_)) => Err(ApiError::new("BRIDGE_DROPPED", "MT5 bridge closed before reply.")),
            Err(_) => { if let Ok(mut m) = bucket.lock() { m.remove(&req_id); } Err(ApiError::new(timeout_code, timeout_msg)) }
        }
    }

    pub async fn send_order_and_wait(&self, req_id: String, msg: EaOutboundMsg, timeout: Duration) -> Result<OrderReply, ApiError> {
        self.await_request(&self.pending_orders, req_id, &msg, timeout, "ORDER_TIMEOUT", "MT5 bridge did not reply within timeout.").await
    }
    pub async fn request_history(&self, symbol: String, timeframe: String, count: u32, before_time: Option<i64>, timeout: Duration) -> Result<Vec<Bar>, ApiError> {
        let req_id = self.next_req_id("hist");
        let msg = EaOutboundMsg::HistoryReq { req_id: req_id.clone(), symbol, timeframe, count: count.clamp(1, 5_000), before_time: before_time.filter(|&t| t > 0) };
        self.await_request(&self.pending_history, req_id, &msg, timeout, "HISTORY_TIMEOUT", "MT5 bridge did not return historical bars in time.").await
    }
    pub async fn request_symbol_search(&self, query: String, limit: u32, timeout: Duration) -> Result<(u32, Vec<BrokerSymbolInfo>), ApiError> {
        let req_id = self.next_req_id("sym");
        let msg = EaOutboundMsg::SymbolsSearch { req_id: req_id.clone(), query, limit: limit.clamp(1, 100) };
        self.await_request(&self.pending_symbols, req_id, &msg, timeout, "SYMBOLS_TIMEOUT", "MT5 bridge did not return symbol search results in time.").await
    }
    pub async fn request_calendar(&self, week: &str, from_time: i64, to_time: i64, timeout: Duration) -> Result<Vec<EconomicCalendarEvent>, ApiError> {
        let req_id = self.next_req_id("cal");
        let msg = EaOutboundMsg::CalendarReq { req_id: req_id.clone(), week: week.to_string(), from_time, to_time };
        self.await_request(&self.pending_calendar, req_id, &msg, timeout, "CALENDAR_TIMEOUT", "MT5 bridge did not return calendar events in time.").await
    }

    pub fn handle_inbound(&self, msg: EaInboundMsg) {
        if let Ok(mut g) = self.state.lock() { g.last_rx = Some(Instant::now()); }
        if let Ok(tap) = self.on_inbound.lock() { if let Some(f) = tap.as_ref() { f(&msg); } }
        match msg {
            EaInboundMsg::Hello { ea_version, transport, login, server, .. } => {
                if let Ok(mut g) = self.state.lock() {
                    g.ea_version = Some(ea_version); g.transport = transport;
                    g.login = login.clone(); g.server = server.clone(); g.connected = true;
                }
                if let Ok(cb) = self.on_hello.lock() { if let Some(f) = cb.as_ref() { f(); } }
                self.emit("vexel://bridge-status", serde_json::json!({ "connected": true }));
                self.emit("vexel://bridge-log", serde_json::json!({ "level": "INFO", "message": format!("VexelBridge EA connected · #{login} ({server})") }));
            }
            EaInboundMsg::Tick { symbol, bid, ask, spread_pips, ts_ms, bar } => {
                self.ticks_window.fetch_add(1, Ordering::Relaxed);
                self.emit("vexel://tick", serde_json::json!({ "symbol": symbol, "bid": bid, "ask": ask, "spreadPips": spread_pips, "timestampMs": ts_ms, "bar": bar }));
            }
            EaInboundMsg::AccountState { account } => {
                if let Ok(mut g) = self.state.lock() { g.last_account = Some(account.clone()); }
                self.emit("vexel://account", serde_json::json!(account));
            }
            EaInboundMsg::PositionsSnapshot { positions } => {
                if let Ok(mut g) = self.state.lock() { g.last_positions = positions.clone(); }
                self.emit("vexel://positions", serde_json::json!(positions));
            }
            EaInboundMsg::OrdersSnapshot { orders } => {
                if let Ok(mut g) = self.state.lock() { g.last_orders = orders.clone(); }
                self.emit("vexel://orders", serde_json::json!(orders));
            }
            EaInboundMsg::DealsSnapshot { deals } => {
                if let Ok(mut g) = self.state.lock() { g.last_deals = deals.clone(); }
                self.emit("vexel://deals", serde_json::json!(deals));
            }
            EaInboundMsg::SymbolsSnapshot { server, total, aliases, symbols } => {
                let catalog = BrokerSymbolsCatalog { server, total, aliases, symbols };
                if let Ok(mut g) = self.state.lock() { g.last_symbols = catalog.clone(); }
                self.emit("vexel://symbols", serde_json::json!(catalog));
            }
            EaInboundMsg::SymbolsRes { req_id, total, symbols } => {
                if let Some(tx) = self.pending_symbols.lock().ok().and_then(|mut m| m.remove(&req_id)) { let _ = tx.send((total, symbols)); }
            }
            EaInboundMsg::HistoryRes { req_id, bars, .. } => {
                if let Some(tx) = self.pending_history.lock().ok().and_then(|mut m| m.remove(&req_id)) { let _ = tx.send(bars); }
            }
            EaInboundMsg::CalendarRes { req_id, events, .. } => {
                if let Some(tx) = self.pending_calendar.lock().ok().and_then(|mut m| m.remove(&req_id)) { let _ = tx.send(events); }
            }
            EaInboundMsg::OrderAck { req_id, ticket, price, lots } => {
                if let Some(tx) = self.pending_orders.lock().ok().and_then(|mut m| m.remove(&req_id)) { let _ = tx.send(OrderReply::Ack { ticket, price, lots }); }
            }
            EaInboundMsg::OrderErr { req_id, retcode, message } => {
                if let Some(tx) = self.pending_orders.lock().ok().and_then(|mut m| m.remove(&req_id)) { let _ = tx.send(OrderReply::Err { retcode, message }); }
            }
            EaInboundMsg::Pong { seq, .. } => {
                if let Some(sent) = self.pending_pings.lock().ok().and_then(|mut m| m.remove(&seq)) {
                    if let Ok(mut g) = self.state.lock() { g.rtt.record(sent.elapsed().as_secs_f64() * 1000.0); }
                }
            }
            EaInboundMsg::Heartbeat { .. } => {}
        }
    }
}
