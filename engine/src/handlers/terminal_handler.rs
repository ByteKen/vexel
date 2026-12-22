use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State};
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::file_export::{decode_base64_bytes, save_exported_bytes};
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::adapters::mt5_discovery::{discover_mt5_terminals_with_roots, expand_user_path, scan_mt5_folder_path};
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

fn fit_window_to_work_area(
    win: &tauri::WebviewWindow,
    desired_w: f64,
    desired_h: f64,
    desired_min_w: f64,
    desired_min_h: f64,
    resizable: bool,
) {
    let monitor = win.current_monitor().ok().flatten().or_else(|| win.primary_monitor().ok().flatten());
    if let Some(mon) = monitor {
        let scale = mon.scale_factor().max(1.0);
        let work = mon.work_area();
        let margin = (24.0 * scale).round() as u32;
        let max_pw = work.size.width.saturating_sub(margin).max((640.0 * scale) as u32);
        let max_ph = work.size.height.saturating_sub(margin).max((420.0 * scale) as u32);
        let pw = ((desired_w * scale).round() as u32).min(max_pw);
        let ph = ((desired_h * scale).round() as u32).min(max_ph);
        let min_pw = ((desired_min_w * scale).round() as u32).min(pw);
        let min_ph = ((desired_min_h * scale).round() as u32).min(ph);
        let px = work.position.x + ((work.size.width.saturating_sub(pw)) / 2) as i32;
        let py = work.position.y + ((work.size.height.saturating_sub(ph)) / 2) as i32;

        if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
        }
        let _ = win.set_resizable(resizable);
        let _ = win.set_min_size(Some(PhysicalSize::new(min_pw, min_ph)));
        let _ = win.set_size(PhysicalSize::new(pw, ph));
        let _ = win.set_position(PhysicalPosition::new(px, py));
    } else {
        if win.is_maximized().unwrap_or(false) {
            let _ = win.unmaximize();
        }
        let _ = win.set_resizable(resizable);
        let _ = win.set_min_size(Some(LogicalSize::new(desired_min_w, desired_min_h)));
        let _ = win.set_size(LogicalSize::new(desired_w, desired_h));
        let _ = win.center();
    }
}

#[tauri::command]
pub fn set_window_mode(app: AppHandle, mode: String) -> Result<(), ApiError> {
    let Some(win) = app.get_webview_window("main") else { return Ok(()); };
    match mode.as_str() {
        "splash" => fit_window_to_work_area(&win, 740.0, 456.0, 700.0, 420.0, false),
        "splash_locate" => fit_window_to_work_area(&win, 740.0, 560.0, 700.0, 480.0, false),
        _ => {
            let was_visible = win.is_visible().unwrap_or(true);
            fit_window_to_work_area(&win, 1440.0, 900.0, 1100.0, 680.0, true);
            if was_visible {
                let _ = win.maximize();
                let _ = win.set_focus();
            }
        }
    }
    Ok(())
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
            save_custom_mt5_dir(&app_dir, &expand_user_path(&folder_path));
        }
        Ok(found)
    })
    .await
    .map_err(|e| ApiError::new("SCAN_TASK_ERROR", format!("Folder scan interrupted: {e}")))?
}

#[tauri::command]
pub async fn save_exported_file(default_name: String, content_base64: String) -> Result<Option<String>, ApiError> {
    tokio::task::spawn_blocking(move || {
        let bytes = decode_base64_bytes(&content_base64)?;
        save_exported_bytes(&default_name, &bytes)
    })
    .await
    .map_err(|e| ApiError::new("EXPORT_TASK_ERR", format!("Export task failed: {e}")))?
}
