use std::sync::Arc;
use serde_json::{json, Value};
use tokio::net::{TcpListener, TcpStream};
use crate::adapters::agent_hub::AgentHub;
use crate::adapters::mcp_http::{
    is_allowed_host, is_allowed_origin, read_http_request, write_http,
};
use crate::adapters::mcp_tools::{handle_tool_call, tool_definitions};
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::adapters::mtf_cache::ensure_mtf_warm;
use crate::domain::context_v2::{ContextSchemaVersion, HTF_TIMEFRAMES};
use crate::domain::structure::DEFAULT_MCP_ADDR;
use crate::ports::repository::WorkspaceRepositoryPort;
use crate::use_cases::agent_prompts::{get_mcp_prompt, mcp_prompt_definitions, MCP_SERVER_INSTRUCTIONS};
use crate::use_cases::structure_indicators::normalize_timeframe;

const SUPPORTED_PROTOCOL_VERSIONS: &[&str] = &["2025-06-18", "2025-03-26", "2024-11-05"];

pub struct McpDeps {
    pub hub: Arc<AgentHub>,
    pub bridge: Arc<Mt5BridgeServer>,
    pub repo: Arc<dyn WorkspaceRepositoryPort>,
}

fn negotiate_protocol_version(requested: Option<&str>) -> &'static str {
    requested.and_then(|req| SUPPORTED_PROTOCOL_VERSIONS.iter().find(|&&v| v == req).copied()).unwrap_or("2025-03-26")
}

pub async fn build_warm_context_json(
    deps: &McpDeps,
    symbol: Option<&str>,
    timeframe: Option<&str>,
    feeds: Option<&[String]>,
    schema_override: Option<ContextSchemaVersion>,
) -> (Value, ContextSchemaVersion) {
    let (active_sym, active_tf) = deps.hub.active_stream();
    let eff_sym = symbol.filter(|s| !s.trim().is_empty()).unwrap_or(&active_sym).to_string();
    let eff_tf = normalize_timeframe(timeframe.filter(|s| !s.trim().is_empty()).unwrap_or(&active_tf));
    let version = schema_override.unwrap_or_else(|| deps.hub.schema_version());

    let mut targets: Vec<&str> = vec![eff_tf];
    if version == ContextSchemaVersion::V2 {
        targets.extend_from_slice(&HTF_TIMEFRAMES);
    }
    ensure_mtf_warm(&deps.hub, &deps.bridge, &eff_sym, &targets).await;

    let drawings = deps.repo.load_drawings().unwrap_or_default();
    let stats = deps.bridge.stats();
    let digits = deps.bridge.symbol_digits(&eff_sym);
    let snap = deps.hub.build_context_json(
        stats.connected, stats.rtt_ms, &drawings,
        Some(&eff_sym), Some(eff_tf), feeds, Some(version), digits,
    );
    (snap, version)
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
                "capabilities": { "tools": { "listChanged": false }, "prompts": { "listChanged": false } },
                "serverInfo": { "name": "vexel-mcp", "version": "2.0.0" },
                "instructions": MCP_SERVER_INSTRUCTIONS
            })
        }
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tool_definitions() }),
        "resources/list" => json!({ "resources": [] }),
        "prompts/list" => json!({ "prompts": mcp_prompt_definitions() }),
        "prompts/get" => {
            let pname = req.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            let sym = req.pointer("/params/arguments/symbol").and_then(Value::as_str);
            let tf = req.pointer("/params/arguments/timeframe").and_then(Value::as_str);
            match get_mcp_prompt(pname, sym, tf) {
                Some(p) => p,
                None => return Some(json!({ "jsonrpc": "2.0", "id": rpc_id, "error": { "code": -32602, "message": format!("Unknown prompt: {pname}") } })),
            }
        }
        "tools/call" => {
            let name = req.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            let args = req.pointer("/params/arguments").cloned().unwrap_or_else(|| json!({}));
            handle_tool_call(deps, name, &args).await
        }
        _ => return Some(json!({ "jsonrpc": "2.0", "id": rpc_id, "error": { "code": -32601, "message": format!("Method not found: {method}") } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": rpc_id, "result": result }))
}

fn query_param<'a>(query: &'a str, key: &str) -> Option<&'a str> {
    query.split('&').find_map(|pair| {
        let (k, v) = pair.split_once('=')?;
        (k.eq_ignore_ascii_case(key) && !v.is_empty()).then_some(v)
    })
}

async fn handle_http_conn(mut stream: TcpStream, deps: Arc<McpDeps>) {
    let Some(req) = read_http_request(&mut stream).await else { return; };
    if !is_allowed_host(req.host.as_deref()) || !is_allowed_origin(req.origin.as_deref()) {
        write_http(
            &mut stream, "403 Forbidden", "application/json", "", None,
            r#"{"error":true,"code":"FORBIDDEN_ORIGIN","message":"Cross-origin or non-loopback requests are rejected."}"#,
        ).await;
        return;
    }
    let cors_origin = req.origin.as_deref().filter(|s| !s.trim().is_empty());
    match (req.method.as_str(), req.path.as_str()) {
        ("OPTIONS", _) | ("DELETE", "/mcp" | "/") => write_http(&mut stream, "204 No Content", "application/json", "", cors_origin, "").await,
        ("HEAD", "/mcp" | "/" | "/health") => write_http(&mut stream, "200 OK", "application/json", "", cors_origin, "").await,
        ("GET", "/health") => {
            let body = json!({ "status": "ok", "server": "vexel-mcp", "version": "2.0.0", "mt5Connected": deps.bridge.is_connected(), "executionMode": "READ_ONLY_GHOST_ONLY" }).to_string();
            write_http(&mut stream, "200 OK", "application/json", "", cors_origin, &body).await;
        }
        ("GET", "/context") => {
            let sym = query_param(&req.query, "symbol");
            let tf = query_param(&req.query, "timeframe");
            let schema_ov = ContextSchemaVersion::parse_opt(query_param(&req.query, "schema").or_else(|| query_param(&req.query, "schemaVersion")));
            let (snap, _) = build_warm_context_json(&deps, sym, tf, None, schema_ov).await;
            write_http(&mut stream, "200 OK", "application/json", "", cors_origin, &serde_json::to_string(&snap).unwrap_or_default()).await;
        }
        ("GET", "/mcp" | "/") => {
            write_http(&mut stream, "405 Method Not Allowed", "application/json", "Allow: POST, DELETE, OPTIONS\r\n", cors_origin, r#"{"error":true,"code":"SSE_NOT_SUPPORTED","message":"Send JSON-RPC 2.0 via POST /mcp"}"#).await;
        }
        ("POST", "/mcp" | "/") => match dispatch_mcp_json_rpc(&deps, &req.body).await {
            Some(v) => {
                let payload = v.to_string();
                let sse_only = req.accept.contains("text/event-stream") && !req.accept.contains("application/json");
                if sse_only {
                    write_http(&mut stream, "200 OK", "text/event-stream", "", cors_origin, &format!("event: message\ndata: {payload}\n\n")).await;
                } else {
                    write_http(&mut stream, "200 OK", "application/json", "", cors_origin, &payload).await;
                }
            }
            None => write_http(&mut stream, "202 Accepted", "application/json", "", cors_origin, "").await,
        },
        _ => write_http(&mut stream, "404 Not Found", "application/json", "", cors_origin, r#"{"error":true,"code":"NOT_FOUND","message":"Use POST /mcp, GET /context, or GET /health"}"#).await,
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
