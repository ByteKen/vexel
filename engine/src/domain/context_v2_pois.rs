use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FvgPoi {
    pub id: String,
    pub side: String, // "BULLISH" | "BEARISH"
    pub low: f64,
    pub high: f64,
    pub ce: f64,
    pub size_atr: f64,
    pub status: String, // "UNMITIGATED" | "PARTIAL" | "INVERTED"
    pub filled_pct: f64,
    pub remaining_low: f64,
    pub remaining_high: f64,
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderBlockPoi {
    pub id: String,
    pub side: String, // "BULLISH" | "BEARISH"
    pub low: f64,
    pub high: f64,
    pub status: String, // "UNMITIGATED" | "BREAKER"
    pub linked_break_id: String,
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiquidityPoolPoi {
    pub id: String,
    pub kind: String, // "EQH" | "EQL"
    pub side: String, // "BSL" | "SSL"
    pub level: f64,
    pub cluster_range: [f64; 2],
    pub touches: usize,
    pub status: String, // "INTACT" | "SWEPT" | "SWEPT_AND_BROKEN"
    pub first_touch_time: i64,
    pub last_touch_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SweepPoi {
    pub id: String,
    pub kind: String,
    pub level: f64,
    pub wick_extreme: f64,
    pub penetration_atr: f64,
    pub rejection_close_strength: f64,
    pub bars_ago: usize,
    pub time: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PoisSnapshot {
    pub fvgs: Vec<FvgPoi>,
    pub order_blocks: Vec<OrderBlockPoi>,
    pub liquidity_pools: Vec<LiquidityPoolPoi>,
    pub recent_sweeps: Vec<SweepPoi>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CitationValidationReport {
    pub grounded: bool,
    pub cited_ids: Vec<String>,
    pub matched_ids: Vec<String>,
    pub unmatched_ids: Vec<String>,
}

/// Pure domain macro calendar input (mapped from adapters/econ_calendar at the edge).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroCalendarItem {
    pub title: String,
    pub currency: String,
    pub utc_sec: i64,
    pub impact: String,
    pub forecast: String,
    pub previous: String,
}
