use std::time::Duration;
use serde_json::{json, Value};
use crate::adapters::agent_hub_context::now_utc_secs;
pub use crate::adapters::mcp_wave_a_schemas::wave_a_tool_definitions;
use crate::adapters::mcp_server::McpDeps;
use crate::domain::trade_analytics::TradeAnalyticsQuery;
use crate::use_cases::structure_indicators::normalize_timeframe;
use crate::use_cases::trade_history_analytics::compute_trade_history_analytics;

const VALIDATE_TIMEOUT: Duration = Duration::from_secs(25);

pub async fn handle_wave_a_tool_call(deps: &McpDeps, name: &str, args: &Value) -> Option<Value> {
    match name {
        "get_trade_history_analytics" => Some(run_trade_analytics_tool(deps, args)),
        "validate_pine_script" => Some(run_validate_pine_tool(deps, args).await),
        _ => None,
    }
}

fn run_trade_analytics_tool(deps: &McpDeps, args: &Value) -> Value {
    let snap = match deps.repo.load_snapshot() {
        Ok(s) => s,
        Err(e) => return json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
    };
    let symbol = args.get("symbol").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
    let side = args.get("side").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
    let days = args.get("days").and_then(Value::as_u64).unwrap_or(90).clamp(1, 365) as u32;
    let recent_limit = args.get("recent_limit").or_else(|| args.get("recentLimit")).and_then(Value::as_u64).unwrap_or(10).min(25) as usize;
    let journal_limit = args.get("journal_limit").or_else(|| args.get("journalLimit")).and_then(Value::as_u64).unwrap_or(8).min(15) as usize;

    let report = compute_trade_history_analytics(
        &snap.history,
        &snap.journal,
        &TradeAnalyticsQuery {
            symbol,
            side,
            days,
            recent_limit,
            journal_limit,
            now_utc_sec: now_utc_secs(),
        },
    );
    json!({ "content": [{ "type": "text", "text": serde_json::to_string(&report).unwrap_or_default() }] })
}

async fn run_validate_pine_tool(deps: &McpDeps, args: &Value) -> Value {
    let code = args.get("code").and_then(Value::as_str).unwrap_or("").to_string();
    if code.trim().is_empty() {
        return json!({ "isError": true, "content": [{ "type": "text", "text": "Missing required `code` string." }] });
    }
    let (active_sym, active_tf) = deps.hub.active_stream();
    let sym = args.get("symbol").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).unwrap_or(&active_sym).to_string();
    let tf = normalize_timeframe(args.get("timeframe").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).unwrap_or(&active_tf)).to_string();
    let run_backtest = args.get("run_backtest").or_else(|| args.get("runBacktest")).and_then(Value::as_bool).unwrap_or(true);
    let max_bars = args.get("max_bars").or_else(|| args.get("maxBars")).and_then(Value::as_u64).map(|n| n.clamp(200, 200_000));
    let sizing_mode = args.get("sizing_mode").or_else(|| args.get("sizingMode")).and_then(Value::as_str)
        .filter(|m| matches!(*m, "lots" | "risk" | "units")).map(str::to_string);
    let risk_pct = args.get("risk_pct").or_else(|| args.get("riskPct")).and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v >= 0.05 && *v <= 20.0);
    let spread_pips = args.get("spread_pips").or_else(|| args.get("spreadPips")).and_then(Value::as_f64)
        .filter(|v| v.is_finite() && *v >= 0.0 && *v <= 50.0);
    let oos_pct = args.get("oos_pct").or_else(|| args.get("oosPct")).and_then(Value::as_u64).map(|n| n.clamp(10, 50));
    let run_stress_test = args.get("run_stress_test").or_else(|| args.get("runStressTest")).and_then(Value::as_bool).unwrap_or(false);

    let payload = json!({
        "code": code,
        "symbol": sym,
        "timeframe": tf,
        "runBacktest": run_backtest,
        "maxBars": max_bars,
        "sizingMode": sizing_mode,
        "riskPct": risk_pct,
        "spreadPips": spread_pips,
        "oosPct": oos_pct,
        "runStressTest": run_stress_test,
    });
    let res = deps.hub.request_script_validation(payload, VALIDATE_TIMEOUT).await;
    json!({ "content": [{ "type": "text", "text": serde_json::to_string(&res).unwrap_or_default() }] })
}
