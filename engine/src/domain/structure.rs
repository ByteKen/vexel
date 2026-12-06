use serde::{Deserialize, Serialize};
use serde_json::Value;
use crate::domain::market::{Bar, OrderSide, Position};

pub const MARKET_CONTEXT_SCHEMA: &str = "vexel.market_context.v1";
pub const DEFAULT_MCP_ADDR: &str = "127.0.0.1:7420";
pub const DEFAULT_WS_ADDR: &str = "127.0.0.1:7421";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum MarketBias {
    Bullish,
    Bearish,
    Ranging,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TradingSession {
    Asia,
    London,
    LdnNyOverlap,
    NewYork,
    Rollover,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingPoint {
    pub kind: String, // "HIGH" | "LOW"
    pub time: i64,
    pub price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructureBreak {
    pub kind: String,      // "BOS" | "CHOCH"
    pub direction: String, // "UP" | "DOWN"
    pub level: f64,
    pub close_price: f64,
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiquiditySweep {
    pub kind: String, // "PDH_SWEEP" | "PDL_SWEEP" | "SWING_HIGH_SWEEP" | "SWING_LOW_SWEEP"
    pub level: f64,
    pub wick_extreme: f64,
    pub close_price: f64,
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DerivedStructure {
    pub bias: MarketBias,
    pub session: TradingSession,
    pub bar_count: usize,
    pub atr_14: f64,
    pub ema_21: f64,
    pub vwap_session: f64,
    pub pdh: Option<f64>,
    pub pdl: Option<f64>,
    pub session_high: Option<f64>,
    pub session_low: Option<f64>,
    pub last_bos: Option<StructureBreak>,
    pub last_choch: Option<StructureBreak>,
    pub recent_swings: Vec<SwingPoint>,
    pub sweeps: Vec<LiquiditySweep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GhostSetupProposal {
    pub id: String,
    pub symbol: String,
    pub side: OrderSide,
    pub order_type: String, // "LIMIT" | "STOP" | "MARKET"
    pub entry: f64,
    pub sl: f64,
    pub tp: f64,
    pub lots: f64,
    pub risk_reward: f64,
    pub rationale: String,
    pub source: String,
    pub created_at_utc: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cited_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub grounding_verified: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStreamConfig {
    pub enabled_feeds: Vec<String>,
    pub on_bar_close: bool,
    pub on_level_touch: bool,
    pub on_fill: bool,
    pub on_spread_spike: bool,
    pub spread_spike_pips: f64,
    pub on_bos: bool,
    #[serde(default)]
    pub schema_version: crate::domain::context_v2::ContextSchemaVersion,
}

impl Default for AgentStreamConfig {
    fn default() -> Self {
        Self {
            enabled_feeds: vec![
                "ohlcv".into(),
                "ticks".into(),
                "drawings".into(),
                "structure".into(),
                "account".into(),
                "vision".into(),
            ],
            on_bar_close: true,
            on_level_touch: true,
            on_fill: true,
            on_spread_spike: false,
            spread_spike_pips: 4.0,
            on_bos: true,
            schema_version: crate::domain::context_v2::ContextSchemaVersion::V2,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentTriggerEvent {
    pub id: String,
    pub trigger: String, // "on_bar_close" | "on_level_touch" | "on_fill" | "on_spread_spike" | "on_bos" | "ghost_proposed"
    pub symbol: String,
    pub timeframe: String,
    pub summary: String,
    pub ts_utc: String,
    pub detail: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotMeta {
    pub symbol: String,
    pub timeframe: String,
    pub width: u32,
    pub height: u32,
    pub bytes: usize,
    pub captured_at_utc: String,
    pub saved_path: Option<String>,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveQuoteSnapshot {
    pub bid: f64,
    pub ask: f64,
    pub mid: f64,
    pub spread_pips: f64,
    pub ts_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountExposureSnapshot {
    pub login: String,
    pub server: String,
    pub balance: f64,
    pub equity: f64,
    pub free_margin: f64,
    pub open_positions: usize,
    pub total_lots: f64,
    pub positions: Vec<Position>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketContextSnapshot {
    pub schema: String,
    pub ts_utc: String,
    pub symbol: String,
    pub timeframe: String,
    pub data_ready: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub connected: bool,
    pub mt5_bridge_rtt_ms: f64,
    pub execution_mode: String, // Always "READ_ONLY_GHOST_ONLY"
    pub estimated_tokens: u32,
    pub build_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quote: Option<LiveQuoteSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recent_bars: Option<Vec<Bar>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub structure: Option<DerivedStructure>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pinned_drawings: Option<Vec<Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_exposure: Option<AccountExposureSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proposed_ghost: Option<GhostSetupProposal>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot_available: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentServerTelemetry {
    pub mcp_url: String,
    pub mcp_listening: bool,
    pub mcp_requests: u64,
    pub ws_url: String,
    pub ws_listening: bool,
    pub ws_clients: usize,
    pub cached_series: usize,
    pub last_tokens: u32,
    pub last_build_ms: f64,
    pub config: AgentStreamConfig,
    pub active_ghost: Option<GhostSetupProposal>,
    pub recent_triggers: Vec<AgentTriggerEvent>,
}
