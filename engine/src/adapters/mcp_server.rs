use std::sync::Arc;
use std::time::Duration;
use serde_json::{json, Value};
use tokio::net::{TcpListener, TcpStream};
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::mcp_http::{read_http_request, write_http};
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::domain::market::OrderSide;
use crate::domain::structure::DEFAULT_MCP_ADDR;
use crate::ports::repository::WorkspaceRepositoryPort;
use crate::use_cases::market_context::{build_validated_ghost_setup, extract_pinned_drawings, now_iso_utc};

const SUPPORTED_PROTOCOL_VERSIONS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];

pub struct McpDeps {
    pub hub: Arc<AgentHub>,
    pub bridge: Arc<Mt5BridgeServer>,
    pub repo: Arc<dyn WorkspaceRepositoryPort>,
}

fn tool_definitions() -> Value {
    json!([
        {
            "name": "get_market_context",
            "description": "Read-only: returns live vexel.market_context.v1 JSON (quote, recent OHLCV bars, derived swings/BOS/CHoCH/ATR-14/VWAP/sessions/sweeps, pinned drawings, read-only MT5 exposure).",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "properties": {
                    "symbol": { "type": "string", "description": "Optional symbol code (e.g. XAUUSD, EURUSD, NAS100, GBPJPY)" },
                    "timeframe": { "type": "string", "description": "Optional timeframe (1m, 5m, 15m, 1H, 4H, 1D, 1W)" },
                    "feeds": { "type": "array", "items": { "type": "string" } }
                }
            }
        },
        {
            "name": "get_pinned_drawings",
            "description": "Read-only: returns user chart drawings explicitly pinned to the agent (order blocks, FVGs, trendlines, horizontal levels, Fibs).",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": { "type": "object", "properties": { "symbol": { "type": "string" } } }
        },
        {
            "name": "capture_chart_snapshot",
            "description": "Read-only: captures a PNG screenshot of the annotated live VEXEL chart canvas (candles + indicators + user drawings).",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
            "inputSchema": { "type": "object", "properties": { "symbol": { "type": "string" } } }
        },
        {
            "name": "propose_ghost_setup",
            "description": "Non-executing: plots a dashed Ghost Setup on the VEXEL chart for manual human review and ticket pre-fill. NEVER executes a live MT5 order.",
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
            "inputSchema": {
                "type": "object", "required": ["symbol", "side", "entry", "sl", "tp"],
                "properties": {
                    "symbol": { "type": "string" }, "side": { "type": "string", "enum": ["LONG", "SHORT"] },
                    "order_type": { "type": "string", "enum": ["LIMIT", "STOP"] },
                    "entry": { "type": "number" }, "sl": { "type": "number" }, "tp": { "type": "number" },
                    "lots": { "type": "number" }, "rationale": { "type": "string" }
                }
            }
        }
    ])
}

fn negotiate_protocol_version(requested: Option<&str>) -> &'static str {
    requested.and_then(|req| SUPPORTED_PROTOCOL_VERSIONS.iter().find(|&&v| v == req).copied()).unwrap_or("2025-03-26")
}

pub async fn dispatch_mcp_json_rpc(deps: &McpDeps, body: &str) -> Option<Value> {
    deps.hub.inc_mcp_requests();
    let req: Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(e) => return Some(json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": format!("Invalid JSON: {e}") } })),
    };
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(Value::as_str).unwrap_or("");
    if method.starts_with("notifications/") || (id.is_none() && method.is_empty()) {
        return None;
    }
    let rpc_id = id.unwrap_or(Value::Null);

    let result = match method {
        "initialize" => {
            let negotiated = negotiate_protocol_version(req.pointer("/params/protocolVersion").and_then(Value::as_str));
            json!({
                "protocolVersion": negotiated,
                "capabilities": { "tools": { "listChanged": false } },
                "serverInfo": { "name": "vexel-mcp", "version": "1.0.0" },
                "instructions": "Strictly read-only market context + non-executing ghost setup proposals."
            })
        }
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tool_definitions() }),
        "resources/list" => json!({ "resources": [] }),
        "prompts/list" => json!({ "prompts": [] }),
        "tools/call" => {
            let name = req.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            let args = req.pointer("/params/arguments").cloned().unwrap_or_else(|| json!({}));
            handle_tool_call(deps, name, &args).await
        }
        _ => return Some(json!({ "jsonrpc": "2.0", "id": rpc_id, "error": { "code": -32601, "message": format!("Method not found: {method}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": rpc_id, "result": result }))
}

async fn handle_tool_call(deps: &McpDeps, name: &str, args: &Value) -> Value {
    let all_drawings = deps.repo.load_snapshot().map(|s| s.drawings).unwrap_or_default();
    let stats = deps.bridge.stats();
    match name {
        "get_market_context" => {
            let sym = args.get("symbol").and_then(Value::as_str);
            let tf = args.get("timeframe").and_then(Value::as_str);
            let feeds: Option<Vec<String>> = args.get("feeds").and_then(Value::as_array)
                .map(|arr| arr.iter().filter_map(Value::as_str).map(str::to_string).collect());
            let snap = deps.hub.build_context(stats.connected, stats.rtt_ms, &all_drawings, sym, tf, feeds.as_deref());
            json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&snap).unwrap_or_default() }] })
        }
        "get_pinned_drawings" => {
            let sym = args.get("symbol").and_then(Value::as_str);
            let pinned = extract_pinned_drawings(&all_drawings, sym);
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
            match build_validated_ghost_setup(deps.hub.next_id("ghost"), symbol, side, order_type, entry, sl, tp, lots, rationale, "mcp".into(), now_iso_utc()) {
                Ok(prop) => {
                    deps.hub.set_ghost_setup(Some(prop.clone()));
                    json!({ "content": [{ "type": "text", "text": json!({ "status": "proposed_for_manual_review", "executed": false, "ghost": prop }).to_string() }] })
                }
                Err(e) => json!({ "isError": true, "content": [{ "type": "text", "text": e.message }] }),
            }
        }
        _ => json!({ "isError": true, "content": [{ "type": "text", "text": format!("Unknown tool: {name}") }] }),
    }
}

async fn handle_http_conn(mut stream: TcpStream, deps: Arc<McpDeps>) {
    let Some(req) = read_http_request(&mut stream).await else { return; };
    match (req.method.as_str(), req.path.as_str()) {
        ("OPTIONS", _) | ("DELETE", "/mcp" | "/") => write_http(&mut stream, "204 No Content", "application/json", "", "").await,
        ("HEAD", "/mcp" | "/" | "/health") => write_http(&mut stream, "200 OK", "application/json", "", "").await,
        ("GET", "/health") => {
            let body = json!({ "status": "ok", "server": "vexel-mcp", "mt5Connected": deps.bridge.is_connected(), "executionMode": "READ_ONLY_GHOST_ONLY" }).to_string();
            write_http(&mut stream, "200 OK", "application/json", "", &body).await;
        }
        ("GET", "/context") => {
            let drawings = deps.repo.load_snapshot().map(|s| s.drawings).unwrap_or_default();
            let stats = deps.bridge.stats();
            let snap = deps.hub.build_context(stats.connected, stats.rtt_ms, &drawings, None, None, None);
            write_http(&mut stream, "200 OK", "application/json", "", &serde_json::to_string(&snap).unwrap_or_default()).await;
        }
        // MCP Streamable HTTP spec: servers without GET SSE must return 405 Method Not Allowed
        ("GET", "/mcp" | "/") => {
            write_http(&mut stream, "405 Method Not Allowed", "application/json", "Allow: POST, DELETE, OPTIONS\r\n", r#"{"error":true,"code":"SSE_NOT_SUPPORTED","message":"Send JSON-RPC 2.0 via POST /mcp"}"#).await;
        }
        ("POST", "/mcp" | "/") => match dispatch_mcp_json_rpc(&deps, &req.body).await {
            Some(v) => {
                let payload = v.to_string();
                let sse_only = req.accept.contains("text/event-stream") && !req.accept.contains("application/json");
                if sse_only {
                    let frame = format!("event: message\ndata: {payload}\n\n");
                    write_http(&mut stream, "200 OK", "text/event-stream", "", &frame).await;
                } else {
                    write_http(&mut stream, "200 OK", "application/json", "", &payload).await;
                }
            }
            None => write_http(&mut stream, "202 Accepted", "application/json", "", "").await,
        },
        _ => write_http(&mut stream, "404 Not Found", "application/json", "", r#"{"error":true,"code":"NOT_FOUND","message":"Use POST /mcp, GET /context, or GET /health"}"#).await,
    }
}

pub fn spawn_mcp_server(deps: Arc<McpDeps>) {
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = TcpListener::bind(DEFAULT_MCP_ADDR).await else {
            deps.hub.set_mcp_listening(false);
            deps.bridge.emit("vexel://bridge-log", json!({ "level": "WARN", "message": format!("MCP server failed to bind {DEFAULT_MCP_ADDR}") }));
            return;
        };
        deps.hub.set_mcp_listening(true);
        deps.bridge.emit("vexel://bridge-log", json!({ "level": "INFO", "message": format!("Read-only MCP server listening on http://{DEFAULT_MCP_ADDR}/mcp") }));
        loop {
            if let Ok((stream, _)) = listener.accept().await {
                let d = Arc::clone(&deps);
                tokio::spawn(async move { handle_http_conn(stream, d).await; });
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapters::sqlite_repo::SqliteWorkspaceRepo;

    #[tokio::test]
    async fn lists_read_only_tools_and_proposes_non_executing_ghost() {
        let deps = McpDeps {
            hub: Arc::new(AgentHub::default()),
            bridge: Arc::new(Mt5BridgeServer::default()),
            repo: Arc::new(SqliteWorkspaceRepo::open_in_memory().unwrap()),
        };
        let init = dispatch_mcp_json_rpc(&deps, r#"{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}"#).await.unwrap();
        assert_eq!(init.pointer("/result/protocolVersion").and_then(Value::as_str), Some("2025-06-18"));

        let list = dispatch_mcp_json_rpc(&deps, r#"{"jsonrpc":"2.0","id":1,"method":"tools/list"}"#).await.unwrap();
        assert_eq!(list.pointer("/result/tools").unwrap().as_array().unwrap().len(), 4);

        let ghost_req = r#"{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"propose_ghost_setup","arguments":{"symbol":"XAUUSD","side":"LONG","entry":3675,"sl":3668,"tp":3696,"lots":0.25}}}"#;
        let res = dispatch_mcp_json_rpc(&deps, ghost_req).await.unwrap();
        let txt = res.pointer("/result/content/0/text").unwrap().as_str().unwrap();
        assert!(txt.contains(r#""executed":false"#));
        assert!(deps.hub.telemetry().active_ghost.is_some());
    }
}
