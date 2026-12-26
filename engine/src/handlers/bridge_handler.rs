use std::sync::Arc;
use std::time::Duration;
use tauri::State;
use crate::adapters::econ_calendar::{
    get_fresh_cached_calendar, get_stale_cached_calendar, now_epoch_ms, store_calendar_cache,
    week_utc_bounds, EconomicCalendarResponse,
};
use crate::adapters::mtf_cache::spawn_mtf_prewarm;
use crate::domain::bridge_protocol::{EaOutboundMsg, BUNDLED_EA_VERSION};
use crate::domain::market::{ApiError, Bar, BridgeTelemetry, BrokerSymbolsCatalog, RiskGuardConfig};
use crate::domain::supervisor::{Mt5AccountProfile, SupervisorStatus};
use crate::handlers::backtest_handler::BacktestWarehouseState;
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::risk::validate_risk_guard_config;

#[tauri::command]
pub fn get_bridge_telemetry(state: State<'_, AppState>) -> BridgeTelemetry {
    let live = state.bridge.stats();
    let sup = state.supervisor.status();
    BridgeTelemetry {
        connected: live.connected,
        transport: if live.connected { live.transport } else { "disconnected".into() },
        rtt_ms: if live.connected { live.rtt_ms } else { 0.0 },
        p99_rtt_ms: if live.connected { live.p99_rtt_ms } else { 0.0 },
        recent_rtts: if live.connected { live.recent_rtts } else { Vec::new() },
        ticks_per_sec: if live.connected { live.ticks_per_sec } else { 0 },
        account_label: if !live.connected || live.login.is_empty() { "Not connected".into() } else { format!("MT5 #{}", live.login) },
        server_name: if !live.connected || live.server.is_empty() { "MT5 offline".into() } else { live.server },
        ea_version: if live.connected { live.ea_version } else { None },
        bundled_ea_version: BUNDLED_EA_VERSION.into(),
        supervisor_state: sup.state.as_str().into(),
        supervisor_error: sup.last_error,
        managed_pid: sup.managed_pid,
    }
}

#[tauri::command]
pub async fn fetch_mt5_history(
    state: State<'_, AppState>, warehouse: State<'_, BacktestWarehouseState>,
    symbol: String, timeframe: String, count: Option<u32>, before_time: Option<i64>,
) -> Result<Vec<Bar>, ApiError> {
    let req_count = count.unwrap_or(1_500);
    let timeout = Duration::from_secs(if before_time.is_some() || req_count > 1_000 { 10 } else { 6 });
    let bars = state.bridge.request_history(symbol.clone(), timeframe.clone(), req_count, before_time, timeout).await?;
    if !bars.is_empty() {
        let (wh, s_wh, tf_wh, b_wh) = (Arc::clone(&warehouse.0), symbol.clone(), timeframe.clone(), bars.clone());
        tokio::task::spawn_blocking(move || { let _ = wh.upsert_bars(&s_wh, &tf_wh, &b_wh); });
    }
    if before_time.is_none() {
        state.agent_hub.record_history(&symbol, &timeframe, &bars);
        spawn_mtf_prewarm(Arc::clone(&state.agent_hub), Arc::clone(&state.bridge), symbol);
    }
    Ok(bars)
}

#[tauri::command]
pub fn subscribe_mt5_stream(
    state: State<'_, AppState>,
    symbols: Vec<String>,
    timeframe: String,
) -> Result<(), ApiError> {
    state.agent_hub.set_active_stream(symbols.first().map(String::as_str), &timeframe);
    if let Some(first_sym) = symbols.first() {
        spawn_mtf_prewarm(std::sync::Arc::clone(&state.agent_hub), std::sync::Arc::clone(&state.bridge), first_sym.clone());
    }
    state.bridge.send_raw(&EaOutboundMsg::Subscribe { symbols, timeframe })
}

#[tauri::command]
pub async fn connect_mt5_account(
    state: State<'_, AppState>,
    profile: Mt5AccountProfile,
    password: Option<String>,
    force_reconnect: Option<bool>,
    update_autostart: Option<bool>,
) -> Result<SupervisorStatus, ApiError> {
    if update_autostart.unwrap_or(true) {
        let _ = state.autostart.set_enabled(profile.auto_start_on_boot);
    }

    let has_new_password = password.as_ref().map(|s| !s.is_empty()).unwrap_or(false);
    let creds = Arc::clone(&state.credentials);
    let (srv_key, log_key) = (profile.server.clone(), profile.login.clone());
    let (effective_password, cred_warn) = tokio::task::spawn_blocking(move || match password {
        Some(pwd) if !pwd.is_empty() => {
            let warn = if !log_key.trim().is_empty() && !srv_key.trim().is_empty() {
                match creds.save_password(&srv_key, &log_key, &pwd) {
                    Ok(()) => None,
                    Err(err) if matches!(err.code.as_str(), "CRED_TOOL_MISSING" | "CRED_WRITE_FAILED") => Some(err.message),
                    Err(err) => return Err(err),
                }
            } else { None };
            Ok((Some(pwd), warn))
        }
        _ => match creds.load_password(&srv_key, &log_key) {
            Ok(p) => Ok((p, None)),
            Err(err) if matches!(err.code.as_str(), "CRED_TOOL_MISSING" | "CRED_READ_FAILED") => Ok((None, Some(err.message))),
            Err(err) => Err(err),
        },
    })
    .await
    .map_err(|e| ApiError::new("CRED_TASK_ERR", format!("Credential task failed: {e}")))??;
    if let Some(msg) = cred_warn {
        state.bridge.emit("tavi://bridge-log", serde_json::json!({ "level": "WARN", "message": msg }));
    }

    let live = state.bridge.stats();
    let req_login = profile.login.trim();
    let req_server = profile.server.trim();
    let same_session = live.connected
        && !force_reconnect.unwrap_or(false)
        && !has_new_password
        && (req_login.is_empty() || live.login.eq_ignore_ascii_case(req_login))
        && (req_server.is_empty() || live.server.eq_ignore_ascii_case(req_server));

    if same_session {
        state.supervisor.notify_bridge_connected();
        return Ok(state.supervisor.status());
    }

    let was_connected = live.connected;
    let (sup, bridge) = (Arc::clone(&state.supervisor), Arc::clone(&state.bridge));
    tokio::task::spawn_blocking(move || {
        if was_connected {
            let _ = sup.stop_managed();
            bridge.detach_session(None);
        }
        sup.launch_background(&profile, effective_password.as_deref())
    })
    .await
    .map_err(|e| ApiError::new("SPAWN_JOIN_ERR", format!("Supervisor task failed: {e}")))?
}

#[tauri::command]
pub async fn disconnect_mt5_account(state: State<'_, AppState>, stop_terminal: bool) -> Result<(), ApiError> {
    if stop_terminal {
        let (sup, bridge) = (Arc::clone(&state.supervisor), Arc::clone(&state.bridge));
        tokio::task::spawn_blocking(move || {
            sup.stop_managed()?;
            bridge.detach_session(None);
            Ok::<(), ApiError>(())
        })
        .await
        .map_err(|e| ApiError::new("DISCONNECT_TASK_ERR", format!("Disconnect task failed: {e}")))??;
    }
    Ok(())
}

#[tauri::command]
pub async fn delete_mt5_credentials(state: State<'_, AppState>, server: String, login: String) -> Result<(), ApiError> {
    let creds = Arc::clone(&state.credentials);
    tokio::task::spawn_blocking(move || creds.delete_password(&server, &login)).await.map_err(|e| ApiError::new("CRED_TASK_ERR", format!("{e}")))?
}

#[tauri::command]
pub fn install_mt5_ea(state: State<'_, AppState>, terminal_path: String) -> Result<String, ApiError> { state.supervisor.install_bridge_ea(&terminal_path) }

#[tauri::command]
pub async fn show_mt5_window(state: State<'_, AppState>) -> Result<bool, ApiError> {
    let sup = Arc::clone(&state.supervisor);
    tokio::task::spawn_blocking(move || sup.show_window()).await.map_err(|e| ApiError::new("WINDOW_TASK_ERR", format!("{e}")))?
}

#[tauri::command]
pub async fn minimize_mt5_window(state: State<'_, AppState>) -> Result<bool, ApiError> {
    let sup = Arc::clone(&state.supervisor);
    tokio::task::spawn_blocking(move || sup.minimize_window()).await.map_err(|e| ApiError::new("WINDOW_TASK_ERR", format!("{e}")))?
}

#[tauri::command]
pub fn ping_mt5_bridge(state: State<'_, AppState>) -> Result<f64, ApiError> { state.bridge.send_ping()?; Ok(state.bridge.stats().rtt_ms) }

#[tauri::command]
pub fn get_risk_guards(state: State<'_, AppState>) -> RiskGuardConfig { state.risk_guards.lock().map(|g| g.clone()).unwrap_or_default() }

#[tauri::command]
pub fn update_risk_guards(
    state: State<'_, AppState>,
    config: RiskGuardConfig,
) -> Result<RiskGuardConfig, ApiError> {
    validate_risk_guard_config(&config)?;
    let mut g = state.risk_guards.lock().map_err(|_| ApiError::new("LOCK_ERR", "Guard lock poisoned."))?;
    *g = config.clone();
    Ok(config)
}

#[tauri::command]
pub fn get_autostart_enabled(state: State<'_, AppState>) -> Result<bool, ApiError> { state.autostart.is_enabled() }

#[tauri::command]
pub fn set_autostart_enabled(state: State<'_, AppState>, enabled: bool) -> Result<bool, ApiError> { state.autostart.set_enabled(enabled)?; Ok(enabled) }

#[tauri::command]
pub fn get_mt5_symbols(state: State<'_, AppState>, refresh: Option<bool>) -> BrokerSymbolsCatalog {
    let cached = state.bridge.cached_symbols();
    if refresh.unwrap_or(false) || cached.symbols.is_empty() {
        let _ = state.bridge.send_raw(&EaOutboundMsg::SymbolsReq);
    }
    cached
}

#[tauri::command]
pub async fn search_mt5_symbols(
    state: State<'_, AppState>,
    query: String,
    limit: Option<u32>,
) -> Result<BrokerSymbolsCatalog, ApiError> {
    let (total, symbols) = state
        .bridge
        .request_symbol_search(query, limit.unwrap_or(60), Duration::from_secs(3))
        .await?;
    let server = state.bridge.stats().server;
    Ok(BrokerSymbolsCatalog { server, total, aliases: Default::default(), symbols })
}

#[tauri::command]
pub async fn fetch_economic_calendar(
    state: State<'_, AppState>,
    week: Option<String>,
    force: Option<bool>,
) -> Result<EconomicCalendarResponse, ApiError> {
    let force_refresh = force.unwrap_or(false);
    let (week_key, from_ts, to_ts) = week_utc_bounds(week.as_deref().unwrap_or("this"), (now_epoch_ms() / 1000) as i64);
    if !force_refresh {
        if let Some(hit) = get_fresh_cached_calendar(week_key) {
            return Ok(hit);
        }
    }
    if !state.bridge.is_connected() {
        let msg = "Connect MetaTrader 5 to load the economic calendar.";
        return get_stale_cached_calendar(week_key, "MT5 offline — showing cached calendar snapshot.".into())
            .ok_or_else(|| ApiError::new("MT5_NOT_CONNECTED", msg));
    }
    match state.bridge.request_calendar(week_key, from_ts, to_ts, Duration::from_secs(4)).await {
        Ok(events) => Ok(store_calendar_cache(week_key, events)),
        Err(err) => {
            let msg = if err.code == "CALENDAR_TIMEOUT" {
                format!("TaviBridge EA v{BUNDLED_EA_VERSION} did not respond in time. Restart Tavi if an older EA is still attached.")
            } else {
                err.message.clone()
            };
            get_stale_cached_calendar(week_key, format!("{msg} Showing cached snapshot."))
                .ok_or_else(|| ApiError::new(&err.code, msg))
        }
    }
}
