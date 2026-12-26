pub mod adapters;
pub mod domain;
pub mod handlers;
pub mod ports;
pub mod use_cases;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use adapters::agent_hub::AgentHub;
use adapters::alert_engine::AlertEngine;
use adapters::mcp_server::{spawn_mcp_server, McpDeps};
use adapters::mt5_bridge::Mt5BridgeServer;
use adapters::mt5_listeners::spawn_bridge_listeners;
use adapters::mt5_log_tail::spawn_log_watcher;
use adapters::mt5_supervisor::WindowsMt5Supervisor;
use adapters::mtf_cache::spawn_mtf_prewarm;
use adapters::single_instance::{acquire_single_instance, SingleInstanceOutcome, SingleInstanceState};
use adapters::sqlite_bar_warehouse::SqliteBarWarehouse;
use adapters::sqlite_repo::SqliteWorkspaceRepo;
use adapters::tray::{ensure_main_window, setup_system_tray_with_retry};
use adapters::whisper_model_http::{serve_whisper_model_request, spawn_whisper_model_server};
use adapters::win_autostart::WindowsAutostartAdapter;
use adapters::win_credentials::WindowsCredentialStore;
use adapters::ws_server::spawn_ws_server;
use domain::bridge_protocol::EaInboundMsg;
use domain::market::RiskGuardConfig;
use handlers::agent_handler::{
    clear_ai_chart_plan, clear_ghost_setup, emit_test_trigger, get_agent_telemetry,
    get_latest_snapshot, get_market_context, propose_ghost_setup, submit_chart_snapshot,
    submit_script_validation, update_agent_config,
};
use handlers::alert_handler::{clear_alert_logs, delete_price_alert, dispatch_fired_alerts, load_price_alerts, test_desktop_alert, toggle_price_alert, upsert_price_alert, AlertEngineState};
use handlers::backtest_handler::{backtest_clear_warehouse, backtest_load_warehouse_bars, backtest_match_prop_firms, backtest_prop_firm_presets, backtest_run_stress_test, backtest_save_warehouse_bars, backtest_sync_mt5_history, backtest_warehouse_stats, BacktestWarehouseState};
use handlers::backtest_loop_handler::{backtest_loop_cancel, backtest_loop_propose_strategy, BacktestLoopRuntimeState};
use handlers::bridge_handler::{
    connect_mt5_account, delete_mt5_credentials, disconnect_mt5_account, fetch_economic_calendar,
    fetch_mt5_history, get_autostart_enabled, get_bridge_telemetry, get_mt5_symbols, get_risk_guards,
    install_mt5_ea, minimize_mt5_window, ping_mt5_bridge, search_mt5_symbols, set_autostart_enabled,
    show_mt5_window, subscribe_mt5_stream, update_risk_guards,
};
use handlers::chat_handler::{
    cancel_ai_chat_stream, delete_ai_api_key, get_ai_chat_settings, save_ai_api_key, save_ai_chat_config,
    send_ai_chat_message, submit_ai_chat_question_answer, test_ai_connection, ChatRuntimeState,
};
use handlers::order_handler::{cancel_broker_order, close_broker_position, modify_broker_position, submit_broker_order, sync_mt5_deals};
use handlers::terminal_handler::{calculate_lot_size, detect_mt5_terminals, pick_mt5_folder, save_exported_file, scan_mt5_folder, set_close_to_tray, set_window_mode, AppState};
use handlers::updater_handler::{check_app_update, install_app_update, open_external_url, PendingUpdateState};
use handlers::voice_handler::{cancel_local_whisper_download, delete_local_whisper_model, download_local_whisper_model, get_local_whisper_status, VoiceDownloadState};
use handlers::workspace_handler::{clear_symbol_drawings, delete_drawing, delete_journal_entry, insert_trade_history, load_workspace_snapshot, upsert_drawing, upsert_journal_entry};
use ports::repository::WorkspaceRepositoryPort;
use ports::supervisor::TerminalSupervisorPort;

#[cfg(target_os = "linux")]
fn has_linux_tray_host() -> bool {
    const TRAY_HOSTS: &[&str] = &[
        "kde", "plasma", "xfce", "cinnamon", "x-cinnamon", "mate", "lxqt", "lxde", "budgie",
        "ubuntu", "pop", "zorin", "deepin", "dde", "pantheon", "unity", "cosmic", "flashback",
        "gnome-flashback", "enlightenment", "tde", "trinity",
    ];
    ["XDG_CURRENT_DESKTOP", "DESKTOP_SESSION"].iter().any(|var| {
        std::env::var(var).ok().is_some_and(|raw| {
            raw.split(':').any(|p| {
                TRAY_HOSTS.contains(&p.rsplit('/').next().unwrap_or(p).trim().to_ascii_lowercase().as_str())
            })
        })
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_hidden = std::env::args().any(|a| a == "--background");
    let instance_guard = match acquire_single_instance(start_hidden) {
        SingleInstanceOutcome::Primary(guard) => Some(guard),
        SingleInstanceOutcome::SecondaryNotified => return,
        SingleInstanceOutcome::Unavailable => None,
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("tavi-model", |ctx, req, responder| {
            let dir = ctx.app_handle().path().app_data_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
            tauri::async_runtime::spawn_blocking(move || responder.respond(serve_whisper_model_request(&dir, &req)));
        })
        .setup(move |app| {
            // Register system tray icon first so `--background` boot appears in the notification area immediately,
            // before SQLite I/O or Chromium WebView2 initialization.
            setup_system_tray_with_retry(app.handle());
            let instance_handle = instance_guard.map(|guard| {
                let wake_handle = app.handle().clone();
                guard.spawn_listener(move || {
                    let inner = wake_handle.clone();
                    let _ = wake_handle.run_on_main_thread(move || { let _ = ensure_main_window(&inner, true); });
                })
            });
            app.manage(SingleInstanceState(Mutex::new(instance_handle)));

            let app_dir = app.path().app_data_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
            let repo: Arc<dyn WorkspaceRepositoryPort> = Arc::new(
                SqliteWorkspaceRepo::open(&app_dir.join("tavi.db"))
                    .or_else(|_| SqliteWorkspaceRepo::open_in_memory())
                    .expect("failed to initialize Tavi SQLite database"),
            );

            let supervisor = Arc::new(WindowsMt5Supervisor::with_state_dir(app_dir.clone()));
            let bridge = Arc::new(Mt5BridgeServer::default());
            let agent_hub = Arc::new(AgentHub::default());
            let alert_engine = Arc::new(AlertEngine::open(app_dir.join("alerts.json")));
            agent_hub.set_snapshot_dir(app_dir.join("snapshots"));
            agent_hub.init_broker_offset_store(app_dir.join("broker_offset.json"));
            let (bg_repo, bg_hub) = (Arc::clone(&repo), Arc::clone(&agent_hub));
            std::thread::spawn(move || { if let Ok(d) = bg_repo.load_drawings() { bg_hub.sync_drawings(d); } });

            let handle = app.handle().clone();
            let sink: Arc<dyn Fn(&str, serde_json::Value) + Send + Sync> = Arc::new(move |event, payload| {
                let _ = handle.emit(event, payload);
            });
            bridge.set_event_sink(Arc::clone(&sink));
            agent_hub.set_event_sink(sink);

            let sup_hello = Arc::clone(&supervisor);
            let sup_disc = Arc::clone(&supervisor);
            bridge.set_lifecycle_hooks(
                Arc::new(move || sup_hello.notify_bridge_connected()),
                Arc::new(move || sup_disc.mark_disconnected(Some("EA stream disconnected".into()))),
            );

            let tap_hub = Arc::clone(&agent_hub);
            let tap_bridge = Arc::clone(&bridge);
            let tap_repo = Arc::clone(&repo);
            let tap_alerts = Arc::clone(&alert_engine);
            let tap_app = app.handle().clone();
            bridge.set_inbound_tap(Arc::new(move |msg| match msg {
                EaInboundMsg::Hello { .. } => {
                    let (sym, _) = tap_hub.active_stream();
                    spawn_mtf_prewarm(Arc::clone(&tap_hub), Arc::clone(&tap_bridge), sym);
                }
                EaInboundMsg::Tick { symbol, bid, ask, spread_pips, ts_ms, bar } => {
                    tap_hub.record_tick(symbol, *bid, *ask, *spread_pips, *ts_ms, bar);
                    dispatch_fired_alerts(&tap_app, &tap_alerts, symbol, *bid, bar.time);
                }
                EaInboundMsg::AccountState { account } => tap_hub.record_account(account.clone()),
                EaInboundMsg::PositionsSnapshot { positions } => tap_hub.record_positions(positions.clone()),
                EaInboundMsg::DealsSnapshot { deals } => {
                    let _ = tap_repo.insert_trade_history_batch(deals);
                }
                EaInboundMsg::OrderAck { ticket, price, lots, .. } if *lots > 0.0 => {
                    tap_hub.record_fill(ticket, *price, *lots);
                }
                _ => {}
            }));

            spawn_bridge_listeners(Arc::clone(&bridge));

            let (mcp_deps, log_bridge) = (
                Arc::new(McpDeps { hub: Arc::clone(&agent_hub), bridge: Arc::clone(&bridge), repo: Arc::clone(&repo) }),
                Arc::clone(&bridge),
            );
            spawn_mcp_server(Arc::clone(&mcp_deps));
            spawn_ws_server(mcp_deps);
            spawn_log_watcher(
                Arc::clone(&supervisor),
                Arc::new(move |level, message| {
                    log_bridge.emit("tavi://bridge-log", serde_json::json!({ "level": level, "message": message }));
                }),
            );

            let autostart = Arc::new(WindowsAutostartAdapter);
            let bg_autostart = Arc::clone(&autostart);
            std::thread::spawn(move || bg_autostart.refresh_if_registered());
            let warehouse = Arc::new(SqliteBarWarehouse::open(&app_dir.join("bars_warehouse.db")).or_else(|_| SqliteBarWarehouse::open_in_memory()).expect("failed to initialize Tavi bar warehouse"));
            let voice_base_url = spawn_whisper_model_server(app_dir.clone());
            app.manage(BacktestWarehouseState(warehouse));
            app.manage(BacktestLoopRuntimeState::default());
            app.manage(AppState {
                app_dir, supervisor, repo, credentials: Arc::new(WindowsCredentialStore), autostart,
                bridge, agent_hub, risk_guards: Mutex::new(RiskGuardConfig::default()), close_to_tray: AtomicBool::new(true),
            });
            app.manage(PendingUpdateState::default()); app.manage(AlertEngineState(alert_engine));
            app.manage(ChatRuntimeState::default()); app.manage(VoiceDownloadState::with_base_url(voice_base_url));

            if start_hidden {
                let win_handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    let inner = win_handle.clone();
                    let _ = win_handle.run_on_main_thread(move || { let _ = ensure_main_window(&inner, false); });
                });
            } else {
                ensure_main_window(app.handle(), true)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let wants_tray = window
                        .try_state::<AppState>()
                        .map(|s| s.close_to_tray.load(Ordering::Relaxed))
                        .unwrap_or(true);
                    #[cfg(target_os = "linux")]
                    let hide = wants_tray
                        && window.app_handle().tray_by_id("tavi-tray").is_some()
                        && has_linux_tray_host();
                    #[cfg(not(target_os = "linux"))]
                    let hide = wants_tray;
                    if hide {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            calculate_lot_size, detect_mt5_terminals, pick_mt5_folder, save_exported_file, scan_mt5_folder, set_close_to_tray, set_window_mode,
            check_app_update, install_app_update, open_external_url,
            load_price_alerts, upsert_price_alert, delete_price_alert, toggle_price_alert, clear_alert_logs, test_desktop_alert,
            get_bridge_telemetry, get_mt5_symbols, search_mt5_symbols, fetch_economic_calendar, fetch_mt5_history,
            subscribe_mt5_stream, connect_mt5_account, disconnect_mt5_account, delete_mt5_credentials, install_mt5_ea,
            show_mt5_window, minimize_mt5_window, ping_mt5_bridge, get_risk_guards, update_risk_guards,
            get_autostart_enabled, set_autostart_enabled,
            submit_broker_order, modify_broker_position, close_broker_position, cancel_broker_order, sync_mt5_deals,
            load_workspace_snapshot, upsert_drawing, delete_drawing, clear_symbol_drawings,
            insert_trade_history, upsert_journal_entry, delete_journal_entry,
            get_market_context, get_agent_telemetry, update_agent_config, propose_ghost_setup, clear_ghost_setup,
            clear_ai_chart_plan, submit_chart_snapshot, submit_script_validation, get_latest_snapshot, emit_test_trigger,
            get_ai_chat_settings, save_ai_chat_config, save_ai_api_key, delete_ai_api_key,
            test_ai_connection, send_ai_chat_message, submit_ai_chat_question_answer, cancel_ai_chat_stream,
            get_local_whisper_status, download_local_whisper_model, cancel_local_whisper_download, delete_local_whisper_model,
            backtest_warehouse_stats, backtest_load_warehouse_bars, backtest_save_warehouse_bars, backtest_clear_warehouse,
            backtest_sync_mt5_history, backtest_prop_firm_presets, backtest_run_stress_test, backtest_match_prop_firms,
            backtest_loop_propose_strategy, backtest_loop_cancel,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Tavi desktop shell")
        .run(|app_handle, event| match event {
            tauri::RunEvent::Exit => {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    state.supervisor.stop_if_managed();
                }
            }
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { has_visible_windows: false, .. } => {
                let _ = ensure_main_window(app_handle, true);
            }
            _ => {}
        });
}
