use serde::{Deserialize, Serialize};
use crate::domain::market::OrderSide;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTimeWindow {
    pub start_time: i64,
    pub end_time: i64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPriceLevel {
    pub price: f64,
    pub label: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_time: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeframe: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPriceZone {
    pub start_time: i64,
    pub end_time: i64,
    pub low: f64,
    pub high: f64,
    pub label: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeframe: Option<String>,
    #[serde(skip)]
    pub start_time_explicit: bool,
    #[serde(skip)]
    pub end_time_explicit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiPathPoint {
    pub time: i64,
    pub price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiScenarioPath {
    pub points: Vec<AiPathPoint>,
    pub label: String,
    pub tone: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTradeBox {
    pub side: OrderSide,
    pub order_type: String,
    pub entry: f64,
    pub sl: f64,
    pub tp: f64,
    pub lots: f64,
    pub risk_reward: f64,
    pub start_time: i64,
    pub end_time: i64,
    #[serde(default)]
    pub cited_ids: Vec<String>,
    #[serde(default)]
    pub grounding_verified: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiExtraDrawing {
    pub kind: String,
    pub p1: AiPathPoint,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub p2: Option<AiPathPoint>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub p3: Option<AiPathPoint>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<Vec<AiPathPoint>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel_price: Option<f64>,
    #[serde(default)]
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeframe: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line_style: Option<String>,
    #[serde(default)]
    pub extend_right: bool,
    #[serde(default)]
    pub closed: bool,
}

fn default_replace_existing() -> bool { true }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChartPlan {
    pub id: String,
    pub symbol: String,
    pub timeframe: String,
    pub title: String,
    pub bias: String,
    pub verdict: String,
    pub summary: String,
    pub bull_case: Option<String>,
    pub bear_case: Option<String>,
    pub time_window: Option<AiTimeWindow>,
    pub levels: Vec<AiPriceLevel>,
    pub zones: Vec<AiPriceZone>,
    pub paths: Vec<AiScenarioPath>,
    #[serde(default)]
    pub drawings: Vec<AiExtraDrawing>,
    pub trade_box: Option<AiTradeBox>,
    #[serde(default = "default_replace_existing")]
    pub replace_existing: bool,
    pub created_at_utc: String,
}
