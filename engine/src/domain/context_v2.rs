use serde::{Deserialize, Serialize};
use serde_json::Value;
use crate::domain::structure::{AccountExposureSnapshot, GhostSetupProposal, TradingSession};

pub use crate::domain::context_v2_pois::{
    CitationValidationReport, FvgPoi, LiquidityPoolPoi, MacroCalendarItem, OrderBlockPoi,
    PoisSnapshot, SweepPoi,
};
pub use crate::domain::context_v2_structure::{
    DealingRange, DealingZone, HtfSummary, HtfTimeframeSummary, SessionRange, SessionsSnapshot,
    StructureEventV2, StructureQuality, StructureV2, SwingScope, SwingV2,
};

pub const MARKET_CONTEXT_V2_SCHEMA: &str = "vexel.market_context.v2";
pub const MIN_BARS_FOR_READY: usize = 30;
pub const HTF_TIMEFRAMES: [&str; 4] = ["1D", "4H", "1H", "15m"];
pub const CORE_MTF_TIMEFRAMES: [&str; 5] = ["5m", "15m", "1H", "4H", "1D"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ContextSchemaVersion {
    V1,
    #[default]
    V2,
}

impl ContextSchemaVersion {
    pub fn parse_opt(raw: Option<&str>) -> Option<Self> {
        match raw.map(str::trim).map(str::to_ascii_lowercase).as_deref() {
            Some("v1" | "1" | "vexel.market_context.v1") => Some(Self::V1),
            Some("v2" | "2" | "vexel.market_context.v2") => Some(Self::V2),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::V1 => "v1",
            Self::V2 => "v2",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EventMode {
    Normal,
    PreEvent,
    PostEventExpansion,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketStatusSnapshot {
    pub is_open: bool,
    pub state: String,
    pub day_of_week_utc: String,
    pub now_utc: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_quote_age_sec: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_bar_age_sec: Option<i64>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuoteV2 {
    pub bid: f64,
    pub ask: f64,
    pub mid: f64,
    pub spread: f64,
    pub spread_pips: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spread_to_atr_pct: Option<f64>,
    pub ts_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegimeSnapshot {
    pub state: String,
    pub trend_state: String,
    pub efficiency_ratio_20: f64,
    pub atr_14: Option<f64>,
    pub atr_percentile_60: u32,
    pub volume_ratio: f64,
    pub session: TradingSession,
    pub tradability_flags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroEventDetail {
    pub name: String,
    pub currency: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minutes_until: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minutes_since: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub forecast: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub previous: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_bar_high: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_bar_low: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reaction_pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventContextSnapshot {
    pub mode: EventMode,
    pub next_high_impact: Option<MacroEventDetail>,
    pub recent_high_impact: Option<MacroEventDetail>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pre_event_range: Option<[f64; 2]>,
}

/// Compact `[t, o, h, l, c, v]` bar tuple saving ~55% of JSON tokens.
pub type CompactBarTuple = (i64, f64, f64, f64, f64, u64);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketContextV2Snapshot {
    pub schema: String,
    pub ts_utc: String,
    pub symbol: String,
    pub timeframe: String,
    pub data_ready: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    pub connected: bool,
    pub mt5_bridge_rtt_ms: f64,
    pub execution_mode: String,
    pub estimated_tokens: u32,
    pub build_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub market_status: Option<MarketStatusSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quote: Option<QuoteV2>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub regime: Option<RegimeSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub event_context: Option<EventContextSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub htf_summary: Option<HtfSummary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sessions: Option<SessionsSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub structure: Option<StructureV2>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pois: Option<PoisSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recent_bars_columns: Option<[String; 6]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recent_bars: Option<Vec<CompactBarTuple>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pinned_drawings: Option<Vec<Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_exposure: Option<AccountExposureSnapshot>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proposed_ghost: Option<GhostSetupProposal>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snapshot_available: Option<bool>,
}
