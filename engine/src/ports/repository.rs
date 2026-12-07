use serde_json::Value;
use crate::domain::market::ApiError;
use crate::domain::workspace::{
    DrawingRecord, JournalEntryRecord, TradeHistoryRecord, WorkspaceSnapshot,
};

pub trait WorkspaceRepositoryPort: Send + Sync {
    fn load_snapshot(&self) -> Result<WorkspaceSnapshot, ApiError>;
    fn load_drawings(&self) -> Result<Vec<Value>, ApiError> {
        Ok(self.load_snapshot()?.drawings)
    }
    fn upsert_drawing(&self, record: &DrawingRecord) -> Result<(), ApiError>;
    fn delete_drawing(&self, id: &str) -> Result<(), ApiError>;
    fn clear_symbol_drawings(&self, symbol: &str) -> Result<(), ApiError>;
    fn insert_trade_history(&self, entry: &TradeHistoryRecord) -> Result<(), ApiError>;
    fn insert_trade_history_batch(&self, entries: &[TradeHistoryRecord]) -> Result<(), ApiError>;
    fn upsert_journal_entry(&self, entry: &JournalEntryRecord) -> Result<(), ApiError>;
    fn delete_journal_entry(&self, id: &str) -> Result<(), ApiError>;
}
