use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtSwingPoint {
    pub price: f64,
    pub time: i64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SymbolSmtSnapshot {
    pub symbol: String,
    pub bar_count: usize,
    pub data_ready: bool,
    pub last_close: Option<f64>,
    pub last_bar_time: Option<i64>,
    pub change_pct: Option<f64>,
    pub bias: String,
    pub recent_swing_high: Option<SmtSwingPoint>,
    pub prior_swing_high: Option<SmtSwingPoint>,
    pub recent_swing_low: Option<SmtSwingPoint>,
    pub prior_swing_low: Option<SmtSwingPoint>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairCorrelationSnapshot {
    pub primary: String,
    pub secondary: String,
    pub aligned_bars: usize,
    pub correlation: Option<f64>,
    pub relationship: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtDivergence {
    pub primary: String,
    pub secondary: String,
    pub relationship: String,
    pub direction: String,
    pub detail: String,
    pub primary_swing_time: i64,
    pub secondary_swing_time: i64,
    pub bar_lag: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiSymbolSmtReport {
    pub schema: String,
    pub timeframe: String,
    pub lookback_bars: usize,
    pub primary_symbol: String,
    pub symbols: Vec<SymbolSmtSnapshot>,
    pub pairs: Vec<PairCorrelationSnapshot>,
    pub smt_divergences: Vec<SmtDivergence>,
}
