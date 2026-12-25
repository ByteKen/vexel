use serde::Serialize;
use crate::domain::workspace::TradeHistoryRecord;

#[derive(Debug, Clone)]
pub struct TradeAnalyticsQuery {
    pub symbol: Option<String>,
    pub side: Option<String>,
    pub days: u32,
    pub recent_limit: usize,
    pub journal_limit: usize,
    pub now_utc_sec: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyticsBucket {
    pub key: String,
    pub trades: usize,
    pub wins: usize,
    pub losses: usize,
    pub win_rate_pct: f64,
    pub net_pnl: f64,
    pub avg_r: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalTagBucket {
    pub tag: String,
    pub entries: usize,
    pub wins: usize,
    pub losses: usize,
    pub breakeven: usize,
    pub a_grade_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompactJournalItem {
    pub created_at_utc: String,
    pub symbol: String,
    pub timeframe: String,
    pub tag: String,
    pub grade: String,
    pub bias: String,
    pub outcome: Option<String>,
    pub title: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BehavioralStats {
    pub after_win_trades: usize,
    pub after_win_win_rate_pct: Option<f64>,
    pub after_win_avg_pnl: Option<f64>,
    pub after_loss_trades: usize,
    pub after_loss_win_rate_pct: Option<f64>,
    pub after_loss_avg_pnl: Option<f64>,
    pub best_session: Option<String>,
    pub worst_session: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TradeHistoryAnalyticsReport {
    pub days: u32,
    pub symbol_filter: Option<String>,
    pub side_filter: Option<String>,
    pub trade_count: usize,
    pub wins: usize,
    pub losses: usize,
    pub breakeven: usize,
    pub win_rate_pct: f64,
    pub net_pnl: f64,
    pub gross_profit: f64,
    pub gross_loss: f64,
    pub profit_factor: Option<f64>,
    pub expectancy_usd: f64,
    pub avg_win_usd: f64,
    pub avg_loss_usd: f64,
    pub avg_r: f64,
    pub max_win_streak: usize,
    pub max_loss_streak: usize,
    pub max_drawdown_usd: f64,
    pub total_lots: f64,
    pub by_symbol: Vec<AnalyticsBucket>,
    pub by_side: Vec<AnalyticsBucket>,
    pub by_session: Vec<AnalyticsBucket>,
    pub by_weekday: Vec<AnalyticsBucket>,
    pub behavioral: BehavioralStats,
    pub journal_count: usize,
    pub by_journal_tag: Vec<JournalTagBucket>,
    pub recent_trades: Vec<TradeHistoryRecord>,
    pub recent_journal_entries: Vec<CompactJournalItem>,
}
