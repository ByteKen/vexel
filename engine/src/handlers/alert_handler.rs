use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use crate::adapters::alert_engine::AlertEngine;
use crate::adapters::win_notify::show_desktop_notification;
#[cfg(windows)]
use crate::adapters::win_notify::flash_window_taskbar;
use crate::domain::alert::{format_alert_notification, AlertsSnapshot, PriceAlert};
use crate::domain::market::ApiError;

pub struct AlertEngineState(pub Arc<AlertEngine>);

pub fn make_restore_callback(app: &AppHandle) -> Arc<dyn Fn() + Send + Sync> {
    let handle = app.clone();
    Arc::new(move || {
        if let Some(win) = handle.get_webview_window("main") {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
    })
}

pub fn dispatch_fired_alerts(
    app: &AppHandle,
    engine: &AlertEngine,
    symbol: &str,
    price: f64,
    bar_time: i64,
) {
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let (fired, updated_snap) = engine.on_tick(symbol, price, bar_time, now_ms);
    if fired.is_empty() {
        if let Some(snap) = updated_snap {
            let _ = app.emit("vexel://alerts-updated", snap);
        }
        return;
    }

    let focused = app
        .get_webview_window("main")
        .and_then(|w| w.is_focused().ok())
        .unwrap_or(false);

    for (alert, log) in &fired {
        if alert.desktop_notify {
            let (title, body) = format_alert_notification(alert, log.triggered_price);
            let _ = show_desktop_notification(title, body, !alert.sound, Some(make_restore_callback(app)));
        }
        let _ = app.emit(
            "vexel://alert-triggered",
            serde_json::json!({
                "alert": alert,
                "log": log,
                "snapshot": updated_snap,
            }),
        );
    }

    if !focused {
        #[cfg(windows)]
        if let Some(win) = app.get_webview_window("main") {
            if let Ok(hwnd) = win.hwnd() {
                flash_window_taskbar(hwnd.0 as isize);
            }
        }
        #[cfg(not(windows))]
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.request_user_attention(Some(tauri::UserAttentionType::Informational));
        }
    }
}

#[tauri::command]
pub fn load_price_alerts(state: State<'_, AlertEngineState>) -> AlertsSnapshot {
    state.0.snapshot()
}

#[tauri::command]
pub fn upsert_price_alert(state: State<'_, AlertEngineState>, alert: PriceAlert) -> Result<AlertsSnapshot, ApiError> {
    if alert.symbol.trim().is_empty() || !alert.target_price.is_finite() || alert.target_price <= 0.0 {
        return Err(ApiError::new("INVALID_ALERT", "Symbol and positive target price are required."));
    }
    Ok(state.0.upsert(alert))
}

#[tauri::command]
pub fn delete_price_alert(state: State<'_, AlertEngineState>, id: String) -> AlertsSnapshot {
    state.0.delete(&id)
}

#[tauri::command]
pub fn toggle_price_alert(state: State<'_, AlertEngineState>, id: String, enabled: bool) -> AlertsSnapshot {
    state.0.set_enabled(&id, enabled)
}

#[tauri::command]
pub fn clear_alert_logs(state: State<'_, AlertEngineState>) -> AlertsSnapshot {
    state.0.clear_logs()
}

#[tauri::command]
pub fn test_desktop_alert(
    app: AppHandle,
    title: Option<String>,
    body: Option<String>,
    sound: Option<bool>,
) -> Result<(), ApiError> {
    let t = title.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| "Vexel · Test Price Alert".into());
    let b = body
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Desktop notifications are active — alerts will fire even when Vexel is minimized or in the tray.".into());
    show_desktop_notification(t, b, !sound.unwrap_or(true), Some(make_restore_callback(&app)))
}
