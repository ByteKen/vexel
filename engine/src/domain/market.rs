use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum OrderSide {
    Long,
    Short,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TransportKind {
    NamedPipe,
    LocalTcp,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Quote {
    pub symbol: String,
    pub bid: f64,
    pub ask: f64,
    pub spread_pips: f64,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bar {
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderIntent {
    pub symbol: String,
    pub side: OrderSide,
    pub order_type: String,
    pub lots: f64,
    pub entry: f64,
    pub stop_loss: f64,
    pub take_profit: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub id: String,
    pub symbol: String,
    pub side: OrderSide,
    pub lots: f64,
    pub entry: f64,
    pub stop_loss: f64,
    pub take_profit: f64,
    #[serde(default)]
    pub profit: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingOrder {
    pub id: String,
    pub symbol: String,
    pub side: OrderSide,
    pub order_type: String,
    pub lots: f64,
    pub price: f64,
    pub sl: f64,
    pub tp: f64,
    #[serde(default)]
    pub created_at_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSnapshot {
    pub login: String,
    pub server: String,
    pub balance: f64,
    pub equity: f64,
    pub free_margin: f64,
    pub currency: String,
    pub leverage: u32,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskGuardConfig {
    pub max_lots: f64,
    pub max_spread_pips: f64,
    #[serde(default = "default_true")]
    pub spread_guard_enabled: bool,
    pub max_daily_drawdown_pct: f64,
    pub require_confirmation: bool,
}

impl Default for RiskGuardConfig {
    fn default() -> Self {
        Self {
            max_lots: 10.0,
            max_spread_pips: 50.0,
            spread_guard_enabled: true,
            max_daily_drawdown_pct: 3.0,
            require_confirmation: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeTelemetry {
    pub connected: bool,
    pub transport: String,
    pub rtt_ms: f64,
    pub p99_rtt_ms: f64,
    pub recent_rtts: Vec<f64>,
    pub ticks_per_sec: u32,
    pub account_label: String,
    pub server_name: String,
    pub ea_version: Option<String>,
    pub bundled_ea_version: String,
    pub supervisor_state: String,
    pub supervisor_error: Option<String>,
    pub managed_pid: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrokerSymbolInfo {
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub path: String,
    #[serde(default)]
    pub digits: u32,
    #[serde(default)]
    pub point: f64,
    #[serde(default)]
    pub tick_size: f64,
    #[serde(default)]
    pub tick_value: f64,
    #[serde(default)]
    pub contract_size: f64,
    #[serde(default)]
    pub vol_min: f64,
    #[serde(default)]
    pub vol_max: f64,
    #[serde(default)]
    pub vol_step: f64,
    #[serde(default)]
    pub selected: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BrokerSymbolsCatalog {
    pub server: String,
    pub total: u32,
    #[serde(default)]
    pub aliases: std::collections::HashMap<String, String>,
    pub symbols: Vec<BrokerSymbolInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiError {
    pub error: bool,
    pub message: String,
    pub code: String,
}

impl ApiError {
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            error: true,
            message: message.into(),
            code: code.into(),
        }
    }
}
