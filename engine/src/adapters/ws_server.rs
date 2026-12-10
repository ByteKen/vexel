use std::sync::Arc;
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use crate::adapters::mcp_http::{
    extract_http_header, is_allowed_host, is_allowed_origin, HTTP_IO_TIMEOUT,
};
use crate::adapters::mcp_server::{build_warm_context_json, McpDeps};
use crate::adapters::ws_codec::{compute_ws_accept_key, encode_ws_frame, read_ws_frame, WsFrame};
use crate::domain::context_v2::ContextSchemaVersion;
use crate::domain::structure::DEFAULT_WS_ADDR;

async fn read_ws_handshake(stream: &mut TcpStream) -> Option<String> {
    let mut buf = Vec::with_capacity(1024);
    let mut tmp = [0u8; 1024];
    loop {
        let n = stream.read(&mut tmp).await.ok()?;
        if n == 0 { return None; }
        buf.extend_from_slice(&tmp[..n]);
        if buf.windows(4).any(|w| w == b"\r\n\r\n") {
            return Some(String::from_utf8_lossy(&buf).into_owned());
        }
        if buf.len() > 8192 { return None; }
    }
}

async fn handle_ws_client(mut stream: TcpStream, deps: Arc<McpDeps>) {
    let Ok(Some(req)) = tokio::time::timeout(HTTP_IO_TIMEOUT, read_ws_handshake(&mut stream)).await else {
        return;
    };
    if !is_allowed_host(extract_http_header(&req, "host")) || !is_allowed_origin(extract_http_header(&req, "origin")) {
        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n").await;
        return;
    }
    let Some(client_key) = extract_http_header(&req, "sec-websocket-key").map(str::to_string) else {
        let _ = stream.write_all(b"HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\n\r\n").await;
        return;
    };

    let accept = compute_ws_accept_key(&client_key);
    let handshake = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"
    );
    if stream.write_all(handshake.as_bytes()).await.is_err() {
        return;
    }

    deps.hub.add_ws_client(1);
    let mut rx = deps.hub.subscribe_ws();
    let (mut reader, mut writer) = stream.into_split();

    // Push immediate initial context snapshot on connect
    let (initial, _) = build_warm_context_json(&deps, None, None, None, None).await;
    let welcome = json!({ "type": "context_snapshot", "data": initial }).to_string();
    if writer.write_all(&encode_ws_frame(0x1, welcome.as_bytes())).await.is_err() {
        deps.hub.add_ws_client(-1);
        return;
    }

    let writer_shared = Arc::new(tokio::sync::Mutex::new(writer));
    let w_push = Arc::clone(&writer_shared);
    let push_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            let mut w = w_push.lock().await;
            if w.write_all(&encode_ws_frame(0x1, msg.as_bytes())).await.is_err() {
                break;
            }
        }
    });

    while let Ok(frame) = read_ws_frame(&mut reader).await {
        match frame {
            WsFrame::Close => {
                let mut w = writer_shared.lock().await;
                let _ = w.write_all(&encode_ws_frame(0x8, &[])).await;
                break;
            }
            WsFrame::Ping(data) => {
                let mut w = writer_shared.lock().await;
                if w.write_all(&encode_ws_frame(0xA, &data)).await.is_err() { break; }
            }
            WsFrame::Text(txt) => {
                let Ok(cmd) = serde_json::from_str::<Value>(&txt) else { continue };
                match cmd.get("type").and_then(Value::as_str).unwrap_or("") {
                    "ping" => {
                        let pong = json!({ "type": "pong", "seq": cmd.get("seq").cloned().unwrap_or(Value::Null) }).to_string();
                        let mut w = writer_shared.lock().await;
                        if w.write_all(&encode_ws_frame(0x1, pong.as_bytes())).await.is_err() { break; }
                    }
                    "get_context" => {
                        let schema_ov = ContextSchemaVersion::parse_opt(
                            cmd.get("schemaVersion").or_else(|| cmd.get("schema_version")).and_then(Value::as_str),
                        );
                        let (snap, _) = build_warm_context_json(
                            &deps,
                            cmd.get("symbol").and_then(Value::as_str),
                            cmd.get("timeframe").and_then(Value::as_str),
                            None,
                            schema_ov,
                        ).await;
                        let payload = json!({ "type": "context_snapshot", "data": snap }).to_string();
                        let mut w = writer_shared.lock().await;
                        if w.write_all(&encode_ws_frame(0x1, payload.as_bytes())).await.is_err() { break; }
                    }
                    _ => {}
                }
            }
            WsFrame::Other => {}
        }
    }

    push_task.abort();
    deps.hub.add_ws_client(-1);
}

pub fn spawn_ws_server(deps: Arc<McpDeps>) {
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = TcpListener::bind(DEFAULT_WS_ADDR).await else {
            deps.hub.set_ws_listening(false);
            deps.bridge.emit("vexel://bridge-log", json!({ "level": "WARN", "message": format!("WebSocket stream failed to bind {DEFAULT_WS_ADDR}") }));
            return;
        };
        deps.hub.set_ws_listening(true);
        deps.bridge.emit("vexel://bridge-log", json!({ "level": "INFO", "message": format!("Agent WebSocket stream listening on ws://{DEFAULT_WS_ADDR}/context/v1") }));
        loop {
            if let Ok((stream, _)) = listener.accept().await {
                let _ = stream.set_nodelay(true);
                let d = Arc::clone(&deps);
                tokio::spawn(async move { handle_ws_client(stream, d).await; });
            }
        }
    });
}
