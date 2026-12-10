use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::mpsc;
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::domain::bridge_protocol::{decode_inbound_frame, DEFAULT_TCP_ADDR};
#[cfg(windows)]
use crate::domain::bridge_protocol::DEFAULT_PIPE_NAME;

const MAX_BRIDGE_FRAME_BYTES: usize = 4 * 1024 * 1024;

async fn read_bounded_line<R: AsyncRead + Unpin>(reader: &mut BufReader<R>, out: &mut Vec<u8>) -> std::io::Result<bool> {
    out.clear();
    loop {
        let avail = reader.fill_buf().await?;
        if avail.is_empty() { return Ok(!out.is_empty()); }
        if let Some(pos) = avail.iter().position(|&b| b == b'\n') {
            if out.len().saturating_add(pos + 1) > MAX_BRIDGE_FRAME_BYTES {
                return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "bridge frame exceeds 4 MiB"));
            }
            out.extend_from_slice(&avail[..pos]);
            reader.consume(pos + 1);
            if out.last() == Some(&b'\r') { out.pop(); }
            return Ok(true);
        }
        let n = avail.len();
        if out.len().saturating_add(n) > MAX_BRIDGE_FRAME_BYTES {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "bridge frame exceeds 4 MiB"));
        }
        out.extend_from_slice(avail);
        reader.consume(n);
    }
}

pub async fn serve_stream<S>(bridge: Arc<Mt5BridgeServer>, transport: &str, stream: S)
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    let (reader, mut writer) = tokio::io::split(stream);
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let session_id = bridge.attach_session(transport, tx);

    let write_task = tokio::spawn(async move {
        while let Some(line) = rx.recv().await {
            if writer.write_all(line.as_bytes()).await.is_err() || writer.flush().await.is_err() {
                break;
            }
        }
    });

    let mut buf_reader = BufReader::new(reader);
    let mut line_buf = Vec::with_capacity(4096);
    while let Ok(true) = read_bounded_line(&mut buf_reader, &mut line_buf).await {
        if let Ok(line) = std::str::from_utf8(&line_buf) {
            if !line.trim().is_empty() {
                if let Ok(msg) = decode_inbound_frame(line) {
                    bridge.handle_inbound(msg);
                }
            }
        }
    }

    write_task.abort();
    bridge.detach_session(Some(session_id));
}

pub fn spawn_bridge_listeners(bridge: Arc<Mt5BridgeServer>) {
    // 1. Local TCP fallback listener (127.0.0.1:7410)
    let tcp_bridge = Arc::clone(&bridge);
    tauri::async_runtime::spawn(async move {
        let listener = match TcpListener::bind(DEFAULT_TCP_ADDR).await {
            Ok(l) => l,
            Err(err) => {
                tcp_bridge.emit("vexel://bridge-log", serde_json::json!({
                    "level": "WARN", "message": format!("TCP listener {DEFAULT_TCP_ADDR} failed: {err}"),
                }));
                return;
            }
        };
        loop {
            if let Ok((stream, _)) = listener.accept().await {
                let _ = stream.set_nodelay(true);
                let b = Arc::clone(&tcp_bridge);
                tokio::spawn(async move {
                    serve_stream(b, "LOCAL_TCP", stream).await;
                });
            }
        }
    });

    // 2. Windows Named Pipe primary listener (\\.\pipe\vexel-mt5-bridge)
    #[cfg(windows)]
    {
        let pipe_bridge = Arc::clone(&bridge);
        tauri::async_runtime::spawn(async move {
            use tokio::net::windows::named_pipe::{PipeMode, ServerOptions};
            let mut server = match ServerOptions::new()
                .first_pipe_instance(true)
                .pipe_mode(PipeMode::Byte)
                .access_inbound(true)
                .access_outbound(true)
                .in_buffer_size(262_144)
                .out_buffer_size(65_536)
                .create(DEFAULT_PIPE_NAME)
            {
                Ok(s) => s,
                Err(err) => {
                    pipe_bridge.emit("vexel://bridge-log", serde_json::json!({
                        "level": "WARN", "message": format!("Named Pipe {DEFAULT_PIPE_NAME} bind warning: {err}"),
                    }));
                    return;
                }
            };
            loop {
                if server.connect().await.is_err() {
                    tokio::time::sleep(Duration::from_millis(300)).await;
                    continue;
                }
                let connected = server;
                server = match ServerOptions::new()
                    .first_pipe_instance(false)
                    .pipe_mode(PipeMode::Byte)
                    .access_inbound(true)
                    .access_outbound(true)
                    .in_buffer_size(262_144)
                    .out_buffer_size(65_536)
                    .create(DEFAULT_PIPE_NAME)
                {
                    Ok(next) => next,
                    Err(_) => break,
                };
                let b = Arc::clone(&pipe_bridge);
                tokio::spawn(async move {
                    serve_stream(b, "NAMED_PIPE", connected).await;
                });
            }
        });
    }

    // 3. Watchdog + 1s tick-rate roller + 2s RTT ping probe
    let wd_bridge = Arc::clone(&bridge);
    tauri::async_runtime::spawn(async move {
        let mut secs: u64 = 0;
        let mut interval = tokio::time::interval(Duration::from_secs(1));
        loop {
            interval.tick().await;
            secs += 1;
            wd_bridge.roll_tick_counter();
            if wd_bridge.is_connected() {
                if !wd_bridge.detach_if_stale(Duration::from_secs(15)) && secs % 2 == 0 {
                    let _ = wd_bridge.send_ping();
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapters::mt5_bridge::OrderReply;
    use crate::domain::bridge_protocol::EaOutboundMsg;

    #[tokio::test]
    async fn duplex_stream_handles_hello_ping_and_order_ack() {
        let bridge = Arc::new(Mt5BridgeServer::default());
        let (server_io, client_io) = tokio::io::duplex(4096);

        let srv_bridge = Arc::clone(&bridge);
        tokio::spawn(async move {
            serve_stream(srv_bridge, "NAMED_PIPE", server_io).await;
        });

        let (cr, mut cw) = tokio::io::split(client_io);
        let mut clines = BufReader::new(cr).lines();

        // Expect Welcome
        let welcome = clines.next_line().await.unwrap().unwrap();
        assert!(welcome.contains("welcome"));

        // Send Hello
        cw.write_all(b"{\"type\":\"hello\",\"protocol\":\"vexel.bridge.v1\",\"ea_version\":\"1.00\",\"transport\":\"NAMED_PIPE\",\"login\":\"12345\",\"server\":\"Demo\"}\n")
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;
        assert!(bridge.is_connected());

        // Ping -> Pong RTT
        let seq = bridge.send_ping().expect("ping");
        let ping_line = clines.next_line().await.unwrap().unwrap();
        assert!(ping_line.contains(&format!("\"seq\":{seq}")));
        cw.write_all(format!("{{\"type\":\"pong\",\"seq\":{seq},\"ea_ts_ms\":1000}}\n").as_bytes())
            .await
            .unwrap();

        // OrderSend -> OrderAck correlation
        let req_id = bridge.next_req_id("ord");
        let ord_bridge = Arc::clone(&bridge);
        let rid_clone = req_id.clone();
        let wait_handle = tokio::spawn(async move {
            ord_bridge
                .send_order_and_wait(
                    rid_clone.clone(),
                    EaOutboundMsg::OrderSend {
                        req_id: rid_clone,
                        symbol: "XAUUSD".into(),
                        side: "LONG".into(),
                        order_type: "MARKET".into(),
                        lots: 0.5,
                        price: 3736.5,
                        sl: 3730.0,
                        tp: 3750.0,
                        comment: "Vexel".into(),
                    },
                    Duration::from_secs(2),
                )
                .await
        });

        let ord_line = clines.next_line().await.unwrap().unwrap();
        assert!(ord_line.contains(&req_id));
        cw.write_all(
            format!("{{\"type\":\"order_ack\",\"req_id\":\"{req_id}\",\"ticket\":\"900123\",\"price\":3736.52,\"lots\":0.5}}\n")
                .as_bytes(),
        )
        .await
        .unwrap();

        let reply = wait_handle.await.unwrap().expect("ack");
        match reply {
            OrderReply::Ack { ticket, price, lots } => {
                assert_eq!(ticket, "900123");
                assert!((price - 3736.52).abs() < 1e-6);
                assert!((lots - 0.5).abs() < 1e-6);
            }
            OrderReply::Err { message, .. } => panic!("unexpected err: {message}"),
        }
        assert!(bridge.stats().rtt_ms >= 0.0);
    }
}
