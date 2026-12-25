use serde::Deserialize;
use serde_json::Value;
use tauri::State;
use crate::adapters::mtf_cache::ensure_mtf_warm;
use crate::domain::context_v2::{ContextSchemaVersion, HTF_TIMEFRAMES};
use crate::domain::market::{ApiError, OrderSide};
use crate::domain::structure::{
    AgentServerTelemetry, AgentStreamConfig, GhostSetupProposal, SnapshotMeta,
};
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::market_context::{build_validated_ghost_setup, now_iso_utc};
use crate::use_cases::structure_indicators::normalize_timeframe;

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
    pub cited_ids: Option<Vec<String>>,
}

#[tauri::command]
pub async fn get_market_context(
    state: State<'_, AppState>,
    symbol: Option<String>,
    timeframe: Option<String>,
    feeds: Option<Vec<String>>,
    schema_version: Option<String>,
    broker_offset_sec: Option<i64>,
) -> Result<Value, ApiError> {
    if let Some(offset) = broker_offset_sec {
        state.agent_hub.seed_broker_offset(offset);
    }
    if let (Some(sym), Some(tf)) = (symbol.as_deref(), timeframe.as_deref()) {
        state.agent_hub.set_active_stream(Some(sym), tf);
    }
    let (active_sym, active_tf) = state.agent_hub.active_stream();
    let eff_sym = symbol.as_deref().filter(|s| !s.is_empty()).unwrap_or(&active_sym).to_string();
    let eff_tf = normalize_timeframe(timeframe.as_deref().filter(|s| !s.is_empty()).unwrap_or(&active_tf));
    let version = ContextSchemaVersion::parse_opt(schema_version.as_deref())
        .unwrap_or_else(|| state.agent_hub.schema_version());

    let mut targets: Vec<&str> = vec![eff_tf];
    if version == ContextSchemaVersion::V2 {
        targets.extend_from_slice(&HTF_TIMEFRAMES);
    }
    ensure_mtf_warm(&state.agent_hub, &state.bridge, &eff_sym, &targets).await;

    let drawings = state.repo.load_drawings().unwrap_or_default();
    let stats = state.bridge.stats();
    let digits = state.bridge.symbol_digits(&eff_sym);
    Ok(state.agent_hub.build_context_json(
        stats.connected,
        stats.rtt_ms,
        &drawings,
        Some(&eff_sym),
        Some(eff_tf),
        feeds.as_deref(),
        Some(version),
        digits,
    ))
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
    let mut proposal = build_validated_ghost_setup(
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
    if let Some(cited) = input.cited_ids.filter(|v| !v.is_empty()) {
        if let Some(report) = state.agent_hub.validate_ghost_citations(&proposal.symbol, &cited) {
            proposal.cited_ids = report.cited_ids;
            proposal.grounding_verified = Some(report.grounded);
        } else {
            proposal.cited_ids = cited;
        }
    }
    state.agent_hub.set_ghost_setup(Some(proposal.clone()));
    Ok(proposal)
}

#[tauri::command]
pub fn clear_ghost_setup(state: State<'_, AppState>) {
    state.agent_hub.set_ghost_setup(None);
}

#[tauri::command]
pub fn clear_ai_chart_plan(state: State<'_, AppState>) {
    state.agent_hub.set_chart_plan(None);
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
pub fn submit_script_validation(state: State<'_, AppState>, req_id: String, result: Value) -> bool {
    state.agent_hub.submit_script_validation(&req_id, result)
}

#[tauri::command]
pub fn get_latest_snapshot(state: State<'_, AppState>, symbol: Option<String>) -> Option<SnapshotMeta> {
    state.agent_hub.latest_snapshot(symbol.as_deref())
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
