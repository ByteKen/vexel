use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawingRecord {
    pub id: String,
    pub symbol: String,
    pub timeframe: String,
    pub kind: String,
    pub pinned: bool,
    pub payload_json: String,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TradeHistoryRecord {
    pub id: String,
    pub symbol: String,
    pub side: String,
    pub lots: f64,
    pub entry: f64,
    pub exit: f64,
    pub realized_pnl: f64,
    pub r_multiple: f64,
    pub closed_at_utc: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalEntryRecord {
    pub id: String,
    pub symbol: String,
    pub timeframe: String,
    pub tag: String,
    pub grade: String,
    pub bias: String,
    pub note: String,
    pub pinned_drawings: i64,
    pub created_at_utc: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub outcome: Option<String>,
    #[serde(default)]
    pub screenshot_data_url: Option<String>,
    #[serde(default)]
    pub updated_at_utc: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceSnapshot {
    pub drawings: Vec<Value>,
    pub history: Vec<TradeHistoryRecord>,
    pub journal: Vec<JournalEntryRecord>,
}
