pub mod adapters;
pub mod domain;
pub mod handlers;
pub mod ports;
pub mod use_cases;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use adapters::agent_hub::AgentHub;
use adapters::mcp_server::{spawn_mcp_server, McpDeps};
use adapters::mt5_bridge::Mt5BridgeServer;
use adapters::mt5_listeners::spawn_bridge_listeners;
use adapters::mt5_log_tail::spawn_log_watcher;
use adapters::mt5_supervisor::WindowsMt5Supervisor;
use adapters::sqlite_repo::SqliteWorkspaceRepo;
use adapters::tray::setup_system_tray;
use adapters::win_autostart::WindowsAutostartAdapter;
use adapters::win_credentials::WindowsCredentialStore;
use adapters::ws_server::spawn_ws_server;
use domain::bridge_protocol::EaInboundMsg;
use domain::market::RiskGuardConfig;
use handlers::agent_handler::{
    clear_ghost_setup, emit_test_trigger, get_agent_telemetry, get_latest_snapshot,
    get_market_context, propose_ghost_setup, submit_chart_snapshot, update_agent_config,
};
use handlers::bridge_handler::{
    connect_mt5_account, delete_mt5_credentials, disconnect_mt5_account, fetch_economic_calendar,
    fetch_mt5_history, get_autostart_enabled, get_bridge_telemetry, get_mt5_symbols,
    get_risk_guards, install_mt5_ea, minimize_mt5_window, ping_mt5_bridge, search_mt5_symbols,
    set_autostart_enabled, show_mt5_window, subscribe_mt5_stream, update_risk_guards,
};
use handlers::order_handler::{
    cancel_broker_order, close_broker_position, modify_broker_position, submit_broker_order,
    sync_mt5_deals,
};
use handlers::terminal_handler::{
    calculate_lot_size, detect_mt5_terminals, pick_mt5_folder, scan_mt5_folder, set_close_to_tray,
    AppState,
};
use handlers::workspace_handler::{
    clear_symbol_drawings, delete_drawing, delete_journal_entry, insert_trade_history,
    load_workspace_snapshot, upsert_drawing, upsert_journal_entry,
};
use ports::repository::WorkspaceRepositoryPort;
use ports::supervisor::TerminalSupervisorPort;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_hidden = std::env::args().any(|a| a == "--background");

    tauri::Builder::default()
        .setup(move |app| {
            let app_dir = app.path().app_data_dir().unwrap_or_else(|_| std::path::PathBuf::from("."));
            let repo: Arc<dyn WorkspaceRepositoryPort> = Arc::new(
                SqliteWorkspaceRepo::open(&app_dir.join("vexel.db"))
                    .or_else(|_| SqliteWorkspaceRepo::open_in_memory())
                    .expect("failed to initialize VEXEL SQLite database"),
            );

            let supervisor = Arc::new(WindowsMt5Supervisor::with_state_dir(app_dir.clone()));
            let bridge = Arc::new(Mt5BridgeServer::default());
            let agent_hub = Arc::new(AgentHub::default());
            agent_hub.set_snapshot_dir(app_dir.join("snapshots"));
            if let Ok(snap) = repo.load_snapshot() {
                agent_hub.sync_drawings(snap.drawings);
            }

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
            let tap_repo = Arc::clone(&repo);
            bridge.set_inbound_tap(Arc::new(move |msg| match msg {
                EaInboundMsg::Tick { symbol, bid, ask, spread_pips, ts_ms, bar } => {
                    tap_hub.record_tick(symbol, *bid, *ask, *spread_pips, *ts_ms, bar);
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

            let mcp_deps = Arc::new(McpDeps {
                hub: Arc::clone(&agent_hub),
                bridge: Arc::clone(&bridge),
                repo: Arc::clone(&repo),
            });
            spawn_mcp_server(Arc::clone(&mcp_deps));
            spawn_ws_server(mcp_deps);

            let log_bridge = Arc::clone(&bridge);
            spawn_log_watcher(
                Arc::clone(&supervisor),
                Arc::new(move |level, message| {
                    log_bridge.emit("vexel://bridge-log", serde_json::json!({ "level": level, "message": message }));
                }),
            );

            app.manage(AppState {
                app_dir,
                supervisor,
                repo,
                credentials: Arc::new(WindowsCredentialStore),
                autostart: Arc::new(WindowsAutostartAdapter),
                bridge,
                agent_hub,
                risk_guards: Mutex::new(RiskGuardConfig::default()),
                close_to_tray: AtomicBool::new(true),
            });

            let _ = setup_system_tray(app);
            if start_hidden {
                if let Some(win) = app.get_webview_window("main") { let _ = win.hide(); }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let hide = window
                        .try_state::<AppState>()
                        .map(|s| s.close_to_tray.load(Ordering::Relaxed))
                        .unwrap_or(true);
                    if hide {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            calculate_lot_size,
            detect_mt5_terminals,
            pick_mt5_folder,
            scan_mt5_folder,
            set_close_to_tray,
            get_bridge_telemetry,
            get_mt5_symbols,
            search_mt5_symbols,
            fetch_economic_calendar,
            fetch_mt5_history,
            subscribe_mt5_stream,
            connect_mt5_account,
            disconnect_mt5_account,
            delete_mt5_credentials,
            install_mt5_ea,
            show_mt5_window,
            minimize_mt5_window,
            ping_mt5_bridge,
            get_risk_guards,
            update_risk_guards,
            get_autostart_enabled,
            set_autostart_enabled,
            submit_broker_order,
            modify_broker_position,
            close_broker_position,
            cancel_broker_order,
            sync_mt5_deals,
            load_workspace_snapshot,
            upsert_drawing,
            delete_drawing,
            clear_symbol_drawings,
            insert_trade_history,
            upsert_journal_entry,
            delete_journal_entry,
            get_market_context,
            get_agent_telemetry,
            update_agent_config,
            propose_ghost_setup,
            clear_ghost_setup,
            submit_chart_snapshot,
            get_latest_snapshot,
            emit_test_trigger,
        ])
        .build(tauri::generate_context!())
        .expect("error while building VEXEL desktop shell")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<AppState>() {
                    state.supervisor.stop_if_managed();
                }
            }
        });
}
