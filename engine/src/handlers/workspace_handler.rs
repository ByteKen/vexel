use tauri::State;
use crate::domain::market::ApiError;
use crate::domain::workspace::{
    DrawingRecord, JournalEntryRecord, TradeHistoryRecord, WorkspaceSnapshot,
};
use crate::handlers::terminal_handler::AppState;

#[tauri::command]
pub fn load_workspace_snapshot(state: State<'_, AppState>) -> Result<WorkspaceSnapshot, ApiError> {
    state.repo.load_snapshot()
}

fn refresh_hub_drawings(state: &State<'_, AppState>) {
    if let Ok(snap) = state.repo.load_snapshot() {
        state.agent_hub.sync_drawings(snap.drawings);
    }
}

#[tauri::command]
pub fn upsert_drawing(state: State<'_, AppState>, record: DrawingRecord) -> Result<(), ApiError> {
    state.repo.upsert_drawing(&record)?;
    refresh_hub_drawings(&state);
    Ok(())
}

#[tauri::command]
pub fn delete_drawing(state: State<'_, AppState>, id: String) -> Result<(), ApiError> {
    state.repo.delete_drawing(&id)?;
    refresh_hub_drawings(&state);
    Ok(())
}

#[tauri::command]
pub fn clear_symbol_drawings(state: State<'_, AppState>, symbol: String) -> Result<(), ApiError> {
    state.repo.clear_symbol_drawings(&symbol)?;
    refresh_hub_drawings(&state);
    Ok(())
}

#[tauri::command]
pub fn insert_trade_history(
    state: State<'_, AppState>,
    entry: TradeHistoryRecord,
) -> Result<(), ApiError> {
    state.repo.insert_trade_history(&entry)
}

#[tauri::command]
pub fn upsert_journal_entry(
    state: State<'_, AppState>,
    entry: JournalEntryRecord,
) -> Result<(), ApiError> {
    state.repo.upsert_journal_entry(&entry)
}

#[tauri::command]
pub fn delete_journal_entry(state: State<'_, AppState>, id: String) -> Result<(), ApiError> {
    state.repo.delete_journal_entry(&id)
}
