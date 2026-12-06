use std::sync::Arc;
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use crate::adapters::mcp_server::{build_warm_context_json, McpDeps};
use crate::adapters::ws_codec::{compute_ws_accept_key, encode_ws_frame, read_ws_frame, WsFrame};
use crate::domain::context_v2::ContextSchemaVersion;
use crate::domain::structure::DEFAULT_WS_ADDR;

async fn handle_ws_client(mut stream: TcpStream, deps: Arc<McpDeps>) {
    let mut buf = [0u8; 4096];
    let n = match stream.read(&mut buf).await {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req = String::from_utf8_lossy(&buf[..n]);
    let key = req.lines().find_map(|line| {
        let (k, v) = line.split_once(':')?;
        k.eq_ignore_ascii_case("sec-websocket-key").then(|| v.trim().to_string())
    });
    let Some(client_key) = key else {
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
