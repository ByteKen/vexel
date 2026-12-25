use std::time::Duration;
use serde_json::{json, Value};
use crate::adapters::mcp_plan_tools::{handle_plan_tool_call, plan_tool_definitions};
use crate::adapters::mcp_server::{build_warm_context_json, McpDeps};
use crate::adapters::mcp_wave_a_tools::{handle_wave_a_tool_call, wave_a_tool_definitions};
use crate::adapters::mcp_wave_b_tools::{handle_wave_b_tool_call, wave_b_tool_definitions};
use crate::domain::context_v2::ContextSchemaVersion;
use crate::domain::market::OrderSide;
use crate::use_cases::market_context::{build_validated_ghost_setup, extract_pinned_drawings, now_iso_utc};

pub fn tool_definitions() -> Value {
    let mut list = vec![
        json!({
            "name": "get_market_context",
            "description": "Read-only: returns live tavi.market_context.v2 (or v1) JSON with quote, compact OHLCV tuples, MTF htfSummary (1D/4H/1H/15m), alternating swings, quality-scored BOS/CHoCH, FVGs/OBs/EQH-EQL pools/sweeps, named sessions, ER20 regime, eventContext, pinned drawings, and MT5 exposure.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "properties": {
                    "symbol": { "type": "string", "description": "Optional symbol code (e.g. GOLD, XAUUSD, EURUSD, NAS100)" },
                    "timeframe": { "type": "string", "description": "Optional timeframe (1m, 5m, 15m, 1H, 4H, 1D, 1W)" },
                    "feeds": { "type": "array", "items": { "type": "string" } },
                    "schema_version": { "type": "string", "enum": ["v1", "v2"], "description": "Schema version ('v2' enriched deterministic engine or 'v1' legacy)." }
                }
            }
        }),
        json!({
            "name": "get_pinned_drawings",
            "description": "Read-only: returns user chart drawings explicitly pinned to the agent (order blocks, FVGs, trendlines, horizontal levels, Fibs).",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": { "type": "object", "properties": { "symbol": { "type": "string" } } }
        }),
        json!({
            "name": "capture_chart_snapshot",
            "description": "Read-only: captures a PNG screenshot of the annotated live Tavi chart canvas (candles + indicators + user drawings).",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
            "inputSchema": { "type": "object", "properties": { "symbol": { "type": "string" } } }
        }),
        json!({
            "name": "propose_ghost_setup",
            "description": "Non-executing: plots a dashed Ghost Setup on the Tavi chart for manual human review and ticket pre-fill. NEVER executes a live MT5 order. Optionally pass `cited_ids`, `entry_ref_id`, `sl_ref_id`, or `tp_ref_id` to record v2 context IDs for grounding.",
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
            "inputSchema": {
                "type": "object", "required": ["symbol", "side", "entry", "sl", "tp"],
                "properties": {
                    "symbol": { "type": "string" }, "side": { "type": "string", "enum": ["LONG", "SHORT"] },
                    "order_type": { "type": "string", "enum": ["LIMIT", "STOP"] },
                    "entry": { "type": "number" }, "sl": { "type": "number" }, "tp": { "type": "number" },
                    "lots": { "type": "number" }, "rationale": { "type": "string" },
                    "cited_ids": { "type": "array", "items": { "type": "string" } },
                    "entry_ref_id": { "type": "string" }, "sl_ref_id": { "type": "string" }, "tp_ref_id": { "type": "string" }
                }
            }
        }),
    ];
    list.extend(plan_tool_definitions());
    list.extend(wave_a_tool_definitions());
    list.extend(wave_b_tool_definitions());
    Value::Array(list)
}

fn collect_arg_citations(args: &Value) -> Vec<String> {
    let mut ids = Vec::new();
    if let Some(arr) = args.get("cited_ids").or_else(|| args.get("citedIds")).and_then(Value::as_array) {
        for item in arr.iter().filter_map(Value::as_str) { ids.push(item.to_string()); }
    }
    for key in ["entry_ref_id", "sl_ref_id", "tp_ref_id", "entryRefId", "slRefId", "tpRefId"] {
        if let Some(v) = args.get(key).and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
            ids.push(v.to_string());
        }
    }
    ids
}

pub async fn handle_tool_call(deps: &McpDeps, name: &str, args: &Value) -> Value {
    handle_tool_call_with_source(deps, name, args, None, "mcp").await
}

pub async fn handle_tool_call_with_source(
    deps: &McpDeps,
    name: &str,
    args: &Value,
    default_tz_offset_min: Option<i32>,
    ghost_source: &str,
) -> Value {
    if let Some(res) = handle_plan_tool_call(deps, name, args, default_tz_offset_min).await {
        return res;
    }
    if let Some(res) = handle_wave_a_tool_call(deps, name, args).await {
        return res;
    }
    if let Some(res) = handle_wave_b_tool_call(deps, name, args).await {
        return res;
    }
    match name {
        "get_market_context" => {
            let sym = args.get("symbol").and_then(Value::as_str);
            let tf = args.get("timeframe").and_then(Value::as_str);
            let feeds: Option<Vec<String>> = args.get("feeds").and_then(Value::as_array)
                .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect());
            let schema_raw = args.get("schema_version").or_else(|| args.get("schemaVersion")).and_then(Value::as_str);
            let (snap, ver) = build_warm_context_json(deps, sym, tf, feeds.as_deref(), ContextSchemaVersion::parse_opt(schema_raw)).await;
            let text = if ver == ContextSchemaVersion::V2 {
                serde_json::to_string(&snap).unwrap_or_default()
            } else {
                serde_json::to_string_pretty(&snap).unwrap_or_default()
            };
            json!({ "content": [{ "type": "text", "text": text }] })
        }
        "get_pinned_drawings" => {
            let all_drawings = deps.repo.load_drawings().unwrap_or_default();
            let pinned = extract_pinned_drawings(&all_drawings, args.get("symbol").and_then(Value::as_str));
            json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&pinned).unwrap_or_default() }] })
        }
        "capture_chart_snapshot" => {
            let sym = args.get("symbol").and_then(Value::as_str).map(str::to_string);
            match deps.hub.request_live_snapshot(sym, Duration::from_secs(4)).await {
                Ok(meta) => {
                    let b64 = meta.data_url.split(',').nth(1).unwrap_or(&meta.data_url);
                    json!({
                        "content": [
                            { "type": "image", "data": b64, "mimeType": "image/png" },
                            { "type": "text", "text": json!({ "symbol": meta.symbol, "timeframe": meta.timeframe, "width": meta.width, "height": meta.height, "savedPath": meta.saved_path, "capturedAtUtc": meta.captured_at_utc }).to_string() }
                        ]
                    })
                }
                Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
            }
        }
        "propose_ghost_setup" => {
            let symbol = args.get("symbol").and_then(Value::as_str).unwrap_or("").to_string();
            let side = match args.get("side").and_then(Value::as_str).unwrap_or("LONG").to_ascii_uppercase().as_str() {
                "SHORT" => OrderSide::Short, _ => OrderSide::Long,
            };
            let order_type = args.get("order_type").and_then(Value::as_str).unwrap_or("LIMIT").to_string();
            let entry = args.get("entry").and_then(Value::as_f64).unwrap_or(0.0);
            let sl = args.get("sl").and_then(Value::as_f64).unwrap_or(0.0);
            let tp = args.get("tp").and_then(Value::as_f64).unwrap_or(0.0);
            let lots = args.get("lots").and_then(Value::as_f64).unwrap_or(0.25);
            let rationale = args.get("rationale").and_then(Value::as_str).unwrap_or("Proposed via local MCP").to_string();
            let cited = collect_arg_citations(args);
            match build_validated_ghost_setup(deps.hub.next_id("ghost"), symbol, side, order_type, entry, sl, tp, lots, rationale, ghost_source.into(), now_iso_utc()) {
                Ok(mut prop) => {
                    let report = (!cited.is_empty()).then(|| deps.hub.validate_ghost_citations(&prop.symbol, &cited)).flatten();
                    if let Some(ref rep) = report {
                        prop.cited_ids = rep.cited_ids.clone();
                        prop.grounding_verified = Some(rep.grounded);
                    } else if !cited.is_empty() {
                        prop.cited_ids = cited;
                    }
                    deps.hub.set_ghost_setup(Some(prop.clone()));
                    json!({ "content": [{ "type": "text", "text": json!({ "status": "proposed_for_manual_review", "executed": false, "ghost": prop, "citationReport": report }).to_string() }] })
                }
                Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
            }
        }
        _ => json!({ "isError": true, "content": [{ "type": "text", "text": format!("Unknown tool: {name}") }] }),
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use serde_json::Value;
    use super::tool_definitions;
    use crate::adapters::web_research::web_tool_definitions;

    #[test]
    fn every_mcp_and_web_tool_declares_all_four_boolean_annotation_hints() {
        let mut all: Vec<Value> = tool_definitions().as_array().cloned().unwrap_or_default();
        all.extend(web_tool_definitions());

        let expected: HashSet<&str> = [
            "get_market_context",
            "get_pinned_drawings",
            "capture_chart_snapshot",
            "propose_ghost_setup",
            "get_session_window_stats",
            "get_volume_profile",
            "get_trade_history_analytics",
            "validate_pine_script",
            "get_multi_symbol_context",
            "get_economic_calendar",
            "draw_chart_plan",
            "search_web",
            "fetch_webpage",
        ].into_iter().collect();

        let mut seen = HashSet::new();
        for tool in &all {
            let name = tool.get("name").and_then(Value::as_str).expect("tool name");
            assert!(tool.get("description").and_then(Value::as_str).is_some_and(|d| !d.trim().is_empty()), "{name} missing description");
            assert_eq!(tool.pointer("/inputSchema/type").and_then(Value::as_str), Some("object"), "{name} invalid inputSchema");
            let ann = tool.get("annotations").and_then(Value::as_object).unwrap_or_else(|| panic!("{name} missing annotations"));
            for hint in ["readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint"] {
                assert!(ann.get(hint).and_then(Value::as_bool).is_some(), "{name} missing boolean hint {hint}");
            }
            assert_eq!(ann.get("destructiveHint").and_then(Value::as_bool), Some(false), "{name} must be non-destructive");
            if matches!(name, "search_web" | "fetch_webpage") {
                assert_eq!(ann.get("openWorldHint").and_then(Value::as_bool), Some(true));
                assert_eq!(ann.get("readOnlyHint").and_then(Value::as_bool), Some(true));
            } else {
                assert_eq!(ann.get("openWorldHint").and_then(Value::as_bool), Some(false));
            }
            seen.insert(name);
        }
        assert_eq!(seen, expected);
    }
}
