use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, Manager};
use crate::handlers::terminal_handler::AppState;

pub fn setup_system_tray(app: &App) -> tauri::Result<()> {
    let open_item = MenuItem::with_id(app, "open_vexel", "Open VEXEL", true, None::<&str>)?;
    let show_mt5 = MenuItem::with_id(app, "show_mt5", "Show MT5 Window", true, None::<&str>)?;
    let hide_mt5 = MenuItem::with_id(app, "min_mt5", "Hide MT5 (No Taskbar)", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit VEXEL", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&open_item, &show_mt5, &hide_mt5, &sep, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id("vexel-tray")
        .menu(&menu)
        .tooltip("VEXEL — MT5 Darkroom Terminal")
        .on_menu_event(|app_handle, event| match event.id().as_ref() {
            "open_vexel" => {
                if let Some(win) = app_handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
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
                if let Some(state) = app_handle.try_state::<AppState>() {
                    state.supervisor.stop_if_managed();
                }
                app_handle.exit(0);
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
                if let Some(win) = tray.app_handle().get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _ = builder.build(app)?;
    Ok(())
}
