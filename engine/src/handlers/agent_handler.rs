use serde::Deserialize;
use tauri::State;
use crate::domain::market::{ApiError, OrderSide};
use crate::domain::structure::{
    AgentServerTelemetry, AgentStreamConfig, GhostSetupProposal, MarketContextSnapshot,
    SnapshotMeta,
};
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::market_context::{build_validated_ghost_setup, now_iso_utc};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GhostProposalInput {
    pub symbol: String,
    pub side: OrderSide,
    pub order_type: Option<String>,
    pub entry: f64,
    pub sl: f64,
    pub tp: f64,
    pub lots: Option<f64>,
    pub rationale: Option<String>,
    pub source: Option<String>,
}

#[tauri::command]
pub fn get_market_context(
    state: State<'_, AppState>,
    symbol: Option<String>,
    timeframe: Option<String>,
    feeds: Option<Vec<String>>,
) -> MarketContextSnapshot {
    if let (Some(sym), Some(tf)) = (symbol.as_deref(), timeframe.as_deref()) {
        state.agent_hub.set_active_stream(Some(sym), tf);
    }
    let drawings = state.repo.load_snapshot().map(|s| s.drawings).unwrap_or_default();
    let stats = state.bridge.stats();
    state.agent_hub.build_context(
        stats.connected,
        stats.rtt_ms,
        &drawings,
        symbol.as_deref(),
        timeframe.as_deref(),
        feeds.as_deref(),
    )
}

#[tauri::command]
pub fn get_agent_telemetry(state: State<'_, AppState>) -> AgentServerTelemetry {
    state.agent_hub.telemetry()
}

#[tauri::command]
pub fn update_agent_config(
    state: State<'_, AppState>,
    config: AgentStreamConfig,
) -> AgentStreamConfig {
    state.agent_hub.set_config(config)
}

#[tauri::command]
pub fn propose_ghost_setup(
    state: State<'_, AppState>,
    input: GhostProposalInput,
) -> Result<GhostSetupProposal, ApiError> {
    let proposal = build_validated_ghost_setup(
        state.agent_hub.next_id("ghost"),
        input.symbol,
        input.side,
        input.order_type.unwrap_or_else(|| "LIMIT".into()),
        input.entry,
        input.sl,
        input.tp,
        input.lots.unwrap_or(0.25),
        input.rationale.unwrap_or_else(|| "Proposed scenario — manual confirmation required".into()),
        input.source.unwrap_or_else(|| "analyst-dock".into()),
        now_iso_utc(),
    )?;
    state.agent_hub.set_ghost_setup(Some(proposal.clone()));
    Ok(proposal)
}

#[tauri::command]
pub fn clear_ghost_setup(state: State<'_, AppState>) {
    state.agent_hub.set_ghost_setup(None);
}

#[tauri::command]
pub fn submit_chart_snapshot(
    state: State<'_, AppState>,
    req_id: Option<String>,
    symbol: String,
    timeframe: String,
    data_url: String,
    width: u32,
    height: u32,
) -> Result<SnapshotMeta, ApiError> {
    state
        .agent_hub
        .store_snapshot(req_id, symbol, timeframe, data_url, width, height)
}

#[tauri::command]
pub fn get_latest_snapshot(state: State<'_, AppState>) -> Option<SnapshotMeta> {
    state.agent_hub.latest_snapshot()
}

#[tauri::command]
pub fn emit_test_trigger(state: State<'_, AppState>, symbol: String, timeframe: String) {
    state.agent_hub.push_trigger(
        "test_snapshot",
        &symbol,
        &timeframe,
        format!("Manual test push for {symbol} {timeframe} → WebSocket clients"),
        serde_json::json!({ "source": "bridge-studio" }),
    );
}
