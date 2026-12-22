use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use crate::handlers::terminal_handler::AppState;

const TRAY_ID: &str = "vexel-tray";
static QUITTING: AtomicBool = AtomicBool::new(false);

fn is_local_app_url(url: &tauri::Url) -> bool {
    matches!(url.scheme(), "tauri" | "http" | "https")
        && matches!(url.host_str(), Some("localhost" | "tauri.localhost" | "127.0.0.1"))
}

/// Creates the `main` WebView window lazily on demand (after tray registration) and optionally shows it.
pub fn ensure_main_window(app: &AppHandle, show: bool) -> tauri::Result<()> {
    let win = if let Some(existing) = app.get_webview_window("main") {
        existing
    } else {
        let built = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
            .title("Vexel")
            .inner_size(740.0, 456.0)
            .min_inner_size(700.0, 420.0)
            .center()
            .resizable(false)
            .decorations(false)
            .visible(false)
            .shadow(true)
            .disable_drag_drop_handler()
            .background_color(Color(0, 0, 0, 255))
            .on_permission_request(|webview, kind| {
                if matches!(kind, PermissionKind::Microphone)
                    && webview.url().ok().is_some_and(|u| is_local_app_url(&u))
                {
                    return PermissionResponse::Allow;
                }
                PermissionResponse::Default
            })
            .build()?;
        #[cfg(target_os = "linux")]
        let _ = built.with_webview(|wv| {
            use webkit2gtk::{SettingsExt, WebViewExt};
            if let Some(settings) = wv.inner().settings() {
                settings.set_enable_media_stream(true);
            }
        });
        built
    };
    if show {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
    Ok(())
}

pub fn setup_system_tray(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }
    let open_item = MenuItem::with_id(app, "open_vexel", "Open Vexel", true, None::<&str>)?;
    let show_mt5 = MenuItem::with_id(app, "show_mt5", "Show MT5 Window", true, None::<&str>)?;
    let hide_mt5 = MenuItem::with_id(app, "min_mt5", "Hide MT5 Window", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Vexel", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&open_item, &show_mt5, &hide_mt5, &sep, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("Vexel — MetaTrader 5 Terminal")
        .on_menu_event(|app_handle, event| match event.id().as_ref() {
            "open_vexel" => {
                let _ = ensure_main_window(app_handle, true);
            }
            "show_mt5" => {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    let _ = state.supervisor.show_window();
                }
            }
            "min_mt5" => {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    let _ = state.supervisor.minimize_window();
                }
            }
            "quit" => {
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.hide();
                }
                if QUITTING.swap(true, Ordering::SeqCst) {
                    return;
                }
                let handle = app_handle.clone();
                std::thread::spawn(move || {
                    if let Some(state) = handle.try_state::<AppState>() {
                        state.supervisor.stop_if_managed();
                    }
                    handle.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = ensure_main_window(tray.app_handle(), true);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _ = builder.build(app)?;
    Ok(())
}

/// Registers the tray icon immediately; if Explorer's notification area isn't ready yet at logon, retries in background.
pub fn setup_system_tray_with_retry(app: &AppHandle) {
    if setup_system_tray(app).is_ok() {
        return;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        for wait_secs in [1_u64, 2, 3, 4, 5] {
            std::thread::sleep(Duration::from_secs(wait_secs));
            if handle.tray_by_id(TRAY_ID).is_some() {
                return;
            }
            let inner = handle.clone();
            let _ = handle.run_on_main_thread(move || {
                let _ = setup_system_tray(&inner);
            });
        }
    });
}
