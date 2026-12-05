use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::State;
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::adapters::mt5_discovery::{discover_mt5_terminals_with_roots, scan_mt5_folder_path};
use crate::adapters::mt5_scanner::{load_custom_mt5_dirs, save_custom_mt5_dir};
use crate::adapters::win_folder_picker::pick_folder_dialog;
use crate::domain::market::{ApiError, RiskGuardConfig};
use crate::domain::supervisor::Mt5TerminalInfo;
use crate::ports::repository::WorkspaceRepositoryPort;
use crate::ports::secrets::{AutostartPort, CredentialStorePort};
use crate::ports::supervisor::TerminalSupervisorPort;
use crate::use_cases::risk::{compute_position_size, PositionSizeInput, PositionSizeOutput};

pub struct AppState {
    pub app_dir: PathBuf,
    pub supervisor: Arc<dyn TerminalSupervisorPort>,
    pub repo: Arc<dyn WorkspaceRepositoryPort>,
    pub credentials: Arc<dyn CredentialStorePort>,
    pub autostart: Arc<dyn AutostartPort>,
    pub bridge: Arc<Mt5BridgeServer>,
    pub agent_hub: Arc<AgentHub>,
    pub risk_guards: Mutex<RiskGuardConfig>,
    pub close_to_tray: AtomicBool,
}

#[tauri::command]
pub fn set_close_to_tray(state: State<'_, AppState>, enabled: bool) -> bool {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
    enabled
}

#[tauri::command]
pub fn calculate_lot_size(input: PositionSizeInput) -> Result<PositionSizeOutput, ApiError> {
    compute_position_size(&input)
}

#[tauri::command]
pub fn detect_mt5_terminals(state: State<'_, AppState>) -> Vec<Mt5TerminalInfo> {
    let custom_roots = load_custom_mt5_dirs(&state.app_dir);
    discover_mt5_terminals_with_roots(&custom_roots)
}

#[tauri::command]
pub async fn pick_mt5_folder() -> Option<String> {
    tokio::task::spawn_blocking(|| pick_folder_dialog("Select MetaTrader 5 Folder"))
        .await
        .ok()
        .flatten()
}

#[tauri::command]
pub async fn scan_mt5_folder(
    state: State<'_, AppState>,
    folder_path: String,
    remember: Option<bool>,
) -> Result<Vec<Mt5TerminalInfo>, ApiError> {
    let app_dir = state.app_dir.clone();
    let keep = remember.unwrap_or(true);
    tokio::task::spawn_blocking(move || {
        let found = scan_mt5_folder_path(&folder_path)?;
        if keep && !found.is_empty() {
            save_custom_mt5_dir(&app_dir, Path::new(folder_path.trim().trim_matches('"')));
        }
        Ok(found)
    })
    .await
    .map_err(|e| ApiError::new("SCAN_TASK_ERROR", format!("Folder scan interrupted: {e}")))?
}
