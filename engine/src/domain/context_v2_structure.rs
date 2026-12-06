use serde::{Deserialize, Serialize};
use crate::domain::structure::MarketBias;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SwingScope {
    Internal,
    External,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StructureQuality {
    Strong,
    Moderate,
    Weak,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DealingZone {
    ExtremeDiscount,
    Discount,
    Equilibrium,
    Premium,
    ExtremePremium,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HtfTimeframeSummary {
    pub data_ready: bool,
    pub bias: MarketBias,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub range_low: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub range_high: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub price_pos_pct: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub zone: Option<DealingZone>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HtfSummary {
    #[serde(rename = "1D")]
    pub d1: HtfTimeframeSummary,
    #[serde(rename = "4H")]
    pub h4: HtfTimeframeSummary,
    #[serde(rename = "1H")]
    pub h1: HtfTimeframeSummary,
    #[serde(rename = "15m")]
    pub m15: HtfTimeframeSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRange {
    pub high: f64,
    pub low: f64,
    pub high_status: String,
    pub low_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionsSnapshot {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdh: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdl: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdh_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pdl_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pwh: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pwl: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pwh_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pwl_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub daily_open: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weekly_open: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub asia: Option<SessionRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub london: Option<SessionRange>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ny: Option<SessionRange>,
    pub vwap_session: f64,
    pub ema_21: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DealingRange {
    pub low: f64,
    pub high: f64,
    pub equilibrium: f64,
    pub price_pos_pct: f64,
    pub zone: DealingZone,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructureEventV2 {
    pub id: String,
    pub kind: String,
    pub scope: SwingScope,
    pub direction: String,
    pub level: f64,
    pub close_price: f64,
    pub time: i64,
    pub break_margin_atr: f64,
    pub displacement_atr: f64,
    pub close_strength: f64,
    pub volume_ratio: f64,
    pub quality: StructureQuality,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingV2 {
    pub id: String,
    pub scope: SwingScope,
    pub kind: String,
    pub label: String,
    pub time: i64,
    pub price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructureV2 {
    pub bias: MarketBias,
    pub bar_count: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dealing_range: Option<DealingRange>,
    pub last_external_event: Option<StructureEventV2>,
    pub last_internal_event: Option<StructureEventV2>,
    pub swings: Vec<SwingV2>,
}
