use std::time::Duration;
use serde_json::{json, Value};
pub use crate::adapters::mcp_plan_schemas::plan_tool_definitions;
use crate::adapters::mcp_server::McpDeps;
use crate::use_cases::ai_chart_plan_anchor::anchor_chart_plan_to_bars;
use crate::use_cases::ai_chart_plan_parse::parse_and_validate_chart_plan;
use crate::use_cases::market_context::now_iso_utc;
use crate::use_cases::session_window_stats::compute_session_window_stats;
use crate::use_cases::structure_indicators::{normalize_timeframe, timeframe_seconds};
use crate::use_cases::volume_profile::{compute_volume_profile_stats, resolve_vp_intrabar_timeframe};

const WINDOW_HISTORY_BARS: u32 = 1_800;
const WINDOW_HISTORY_TIMEOUT: Duration = Duration::from_millis(2_500);

pub async fn handle_plan_tool_call(
    deps: &McpDeps,
    name: &str,
    args: &Value,
    default_tz_offset_min: Option<i32>,
) -> Option<Value> {
    match name {
        "get_session_window_stats" => Some(run_window_stats_tool(deps, args, default_tz_offset_min).await),
        "get_volume_profile" => Some(run_volume_profile_tool(deps, args).await),
        "draw_chart_plan" => Some(run_draw_plan_tool(deps, args)),
        _ => None,
    }
}

fn read_opt_unix_sec(args: &Value, keys: &[&str]) -> Option<i64> {
    keys.iter().find_map(|k| {
        let v = args.get(*k)?;
        let raw = v.as_i64()
            .or_else(|| v.as_f64().filter(|f| f.is_finite()).map(|f| f.round() as i64))
            .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok().filter(|f| f.is_finite()).map(|f| f.round() as i64)))?;
        if raw <= 0 { return None; }
        Some(if raw > 10_000_000_000 { raw / 1_000 } else { raw })
    })
}

async fn run_window_stats_tool(deps: &McpDeps, args: &Value, default_tz_offset_min: Option<i32>) -> Value {
    let (active_sym, _) = deps.hub.active_stream();
    let sym = args.get("symbol").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(&active_sym).trim().to_string();
    let start_hhmm = args.get("start_hhmm").or_else(|| args.get("startHhmm")).and_then(Value::as_str).unwrap_or("");
    let end_hhmm = args.get("end_hhmm").or_else(|| args.get("endHhmm")).and_then(Value::as_str).unwrap_or("");
    let tf = normalize_timeframe(args.get("timeframe").and_then(Value::as_str).unwrap_or("15m"));
    let sample_tf = if matches!(tf, "5m" | "15m" | "30m") { tf } else { "15m" };
    let lookback = args.get("lookback_days").or_else(|| args.get("lookbackDays")).and_then(Value::as_u64).unwrap_or(15) as usize;
    let broker_off = deps.hub.broker_offset_sec();
    let tz_min = args.get("tz_offset_min").or_else(|| args.get("tzOffsetMin")).and_then(Value::as_i64)
        .map(|v| v.clamp(-720, 840) as i32)
        .or(default_tz_offset_min)
        .unwrap_or((broker_off / 60) as i32);

    let mut bars = deps.hub.cached_bars(&sym, sample_tf);
    if bars.len() < 900 && deps.bridge.is_connected() {
        if let Ok(fetched) = deps.bridge.request_history(sym.clone(), sample_tf.to_string(), WINDOW_HISTORY_BARS, None, WINDOW_HISTORY_TIMEOUT).await {
            if fetched.len() > bars.len() {
                bars = fetched;
            }
        }
    }

    match compute_session_window_stats(&sym, sample_tf, &bars, start_hhmm, end_hhmm, tz_min, broker_off, lookback) {
        Ok(stats) => json!({ "content": [{ "type": "text", "text": serde_json::to_string(&stats).unwrap_or_default() }] }),
        Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
    }
}

async fn run_volume_profile_tool(deps: &McpDeps, args: &Value) -> Value {
    let (active_sym, active_tf) = deps.hub.active_stream();
    let sym = args.get("symbol").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(&active_sym).trim().to_string();
    let tf = normalize_timeframe(args.get("timeframe").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(&active_tf));
    let start_time = read_opt_unix_sec(args, &["start_time", "startTime"]);
    let end_time = read_opt_unix_sec(args, &["end_time", "endTime"]);
    let lookback = args.get("lookback_bars").or_else(|| args.get("lookbackBars")).and_then(Value::as_u64).unwrap_or(120) as usize;

    let mut bars = deps.hub.cached_bars(&sym, tf);
    let need_more = bars.len() < lookback.min(600)
        || start_time.is_some_and(|st| bars.first().is_none_or(|b| b.time > st));
    if need_more && deps.bridge.is_connected() {
        if let Ok(fetched) = deps.bridge.request_history(sym.clone(), tf.to_string(), WINDOW_HISTORY_BARS, None, WINDOW_HISTORY_TIMEOUT).await {
            if fetched.len() > bars.len() {
                bars = fetched;
            }
        }
    }

    let step_sec = timeframe_seconds(tf);
    let (eff_start, eff_end) = match (start_time, end_time) {
        (Some(st), Some(et)) => (Some(st.min(et)), Some(st.max(et))),
        (Some(st), None) => (Some(st), bars.last().map(|b| b.time)),
        _ => {
            let n = lookback.clamp(10, 1_500);
            let from_idx = bars.len().saturating_sub(n);
            (bars.get(from_idx).map(|b| b.time), bars.last().map(|b| b.time))
        }
    };

    // Upgrade to lower-timeframe intrabars when available and covering the exact requested window
    let mut use_tf = tf;
    let mut use_bars = bars;
    let mut use_end = end_time;
    if let (Some(intra_tf), Some(win_start), Some(win_end)) = (resolve_vp_intrabar_timeframe(tf), eff_start, eff_end) {
        let intra_end = win_end + step_sec - 1;
        let mut intra = deps.hub.cached_bars(&sym, intra_tf);
        let covers = |list: &[crate::domain::market::Bar]| {
            list.first().is_some_and(|b| b.time <= win_start + step_sec)
                && list.last().is_some_and(|b| b.time >= win_end - step_sec)
        };
        if !covers(&intra) && deps.bridge.is_connected() {
            let intra_step = timeframe_seconds(intra_tf).max(60);
            let span_bars = ((intra_end - win_start).max(step_sec) / intra_step + 40).clamp(300, 4_000) as u32;
            if let Ok(fetched) = deps.bridge.request_history(sym.clone(), intra_tf.to_string(), span_bars, None, WINDOW_HISTORY_TIMEOUT).await {
                if fetched.len() > intra.len() { intra = fetched; }
            }
        }
        if covers(&intra) {
            use_tf = intra_tf;
            use_bars = intra;
            use_end = Some(intra_end);
        }
    }

    let use_lookback = if use_tf != tf { 4_000 } else { lookback };
    match compute_volume_profile_stats(&sym, use_tf, &use_bars, eff_start, use_end, use_lookback, 24, 0.7) {
        Ok(stats) => json!({ "content": [{ "type": "text", "text": serde_json::to_string(&stats).unwrap_or_default() }] }),
        Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
    }
}

fn run_draw_plan_tool(deps: &McpDeps, args: &Value) -> Value {
    let (active_sym, active_tf) = deps.hub.active_stream();
    let sym_hint = args.get("symbol").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(&active_sym);
    let tf_hint = normalize_timeframe(args.get("timeframe").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(&active_tf));
    let last_bar_t = deps.hub.latest_bar_time(sym_hint, tf_hint);
    let step = timeframe_seconds(tf_hint);

    match parse_and_validate_chart_plan(
        deps.hub.next_id("plan"), args, &active_sym, tf_hint, last_bar_t, step, now_iso_utc(),
    ) {
        Ok(mut plan) => {
            let primary_bars = deps.hub.cached_bars(&plan.symbol, &plan.timeframe);
            let htf_bars = deps.hub.cached_htf_bars(&plan.symbol);
            let plan_step = timeframe_seconds(&plan.timeframe);
            anchor_chart_plan_to_bars(&mut plan, &primary_bars, &htf_bars, plan_step);
            if let Some(ref mut tb) = plan.trade_box {
                if !tb.cited_ids.is_empty() {
                    if let Some(rep) = deps.hub.validate_ghost_citations(&plan.symbol, &tb.cited_ids) {
                        tb.cited_ids = rep.cited_ids;
                        tb.grounding_verified = Some(rep.grounded);
                    }
                }
            }
            deps.hub.set_chart_plan(Some(plan.clone()));
            json!({ "content": [{ "type": "text", "text": json!({ "status": "drawn_on_chart", "executed": false, "editable": true, "plan": plan }).to_string() }] })
        }
        Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
    }
}
