use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use tokio::sync::{mpsc, oneshot};
use crate::adapters::mt5_bridge::Mt5BridgeServer;
use crate::domain::bridge_protocol::{decode_inbound_frame, EaInboundMsg, DEFAULT_TCP_ADDR};
#[cfg(windows)]
use crate::domain::bridge_protocol::DEFAULT_PIPE_NAME;

const MAX_BRIDGE_FRAME_BYTES: usize = 4 * 1024 * 1024;
const WAKE_JUMP_THRESHOLD: Duration = Duration::from_secs(4);
const STALE_SILENCE_LIMIT: Duration = Duration::from_secs(15);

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
    let (session_id, cancel) = bridge.attach_session(transport, tx);
    let (write_done_tx, mut write_done_rx) = oneshot::channel::<()>();

    let write_task = tokio::spawn(async move {
        while let Some(line) = rx.recv().await {
            if writer.write_all(line.as_bytes()).await.is_err() || writer.flush().await.is_err() {
                break;
            }
        }
        let _ = write_done_tx.send(());
    });

    let mut buf_reader = BufReader::new(reader);
    let mut line_buf = Vec::with_capacity(4096);
    loop {
        tokio::select! {
            _ = cancel.notified() => break,
            _ = &mut write_done_rx => break,
            res = read_bounded_line(&mut buf_reader, &mut line_buf) => {
                match res {
                    Ok(true) => {
                        if let Ok(line) = std::str::from_utf8(&line_buf) {
                            if !line.trim().is_empty() {
                                if let Ok(msg) = decode_inbound_frame(line) {
                                    bridge.handle_inbound(msg);
                                }
                            }
                        }
                    }
                    _ => break,
                }
            }
        }
    }

    write_task.abort();
    // Dropping buf_reader + write_task closes both halves of the Named Pipe / TCP socket immediately,
    // guaranteeing the MT5 EA sees EOF and auto-reconnects instead of staying stuck on a half-open pipe.
    drop(buf_reader);
    bridge.detach_session(Some(session_id));
}

async fn serve_tcp_guarded<S>(bridge: Arc<Mt5BridgeServer>, stream: S)
where
    S: AsyncRead + AsyncWrite + Unpin + Send + 'static,
{
    if !bridge.is_connected() {
        serve_stream(bridge, "LOCAL_TCP", stream).await;
        return;
    }
    // Defer session eviction when an active MT5 session exists until the peer proves itself with a valid Hello frame.
    let (reader, writer) = tokio::io::split(stream);
    let mut buf_reader = BufReader::new(reader);
    let mut first_buf = Vec::with_capacity(512);
    let Ok(Ok(true)) = tokio::time::timeout(Duration::from_secs(3), read_bounded_line(&mut buf_reader, &mut first_buf)).await else {
        return;
    };
    let Ok(line) = std::str::from_utf8(&first_buf) else { return; };
    let Ok(hello @ EaInboundMsg::Hello { .. }) = decode_inbound_frame(line) else { return; };
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let (session_id, cancel) = bridge.attach_session("LOCAL_TCP", tx);
    bridge.handle_inbound(hello);
    let (write_done_tx, mut write_done_rx) = oneshot::channel::<()>();
    let mut w = writer;
    let write_task = tokio::spawn(async move {
        while let Some(out) = rx.recv().await {
            if w.write_all(out.as_bytes()).await.is_err() || w.flush().await.is_err() { break; }
        }
        let _ = write_done_tx.send(());
    });
    let mut line_buf = Vec::with_capacity(4096);
    loop {
        tokio::select! {
            _ = cancel.notified() => break,
            _ = &mut write_done_rx => break,
            res = read_bounded_line(&mut buf_reader, &mut line_buf) => match res {
                Ok(true) => if let Ok(s) = std::str::from_utf8(&line_buf) {
                    if !s.trim().is_empty() { if let Ok(msg) = decode_inbound_frame(s) { bridge.handle_inbound(msg); } }
                },
                _ => break,
            }
        }
    }
    write_task.abort();
    drop(buf_reader);
    bridge.detach_session(Some(session_id));
}

pub fn spawn_bridge_listeners(bridge: Arc<Mt5BridgeServer>) {
    // 1. Local TCP fallback listener (127.0.0.1:7410) with retry backoff
    let tcp_bridge = Arc::clone(&bridge);
    tauri::async_runtime::spawn(async move {
        let mut listener = None;
        let mut last_err = None;
        for delay_ms in [0_u64, 300, 800, 1500, 3000] {
            if delay_ms > 0 { tokio::time::sleep(Duration::from_millis(delay_ms)).await; }
            match TcpListener::bind(DEFAULT_TCP_ADDR).await {
                Ok(l) => { listener = Some(l); break; }
                Err(e) => last_err = Some(e),
            }
        }
        let Some(listener) = listener else {
            let err = last_err.map(|e| e.to_string()).unwrap_or_else(|| "port in use".into());
            tcp_bridge.emit("vexel://bridge-log", serde_json::json!({
                "level": "WARN", "message": format!("TCP listener {DEFAULT_TCP_ADDR} failed after retries: {err}"),
            }));
            return;
        };
        loop {
            if let Ok((stream, _)) = listener.accept().await {
                let _ = stream.set_nodelay(true);
                let b = Arc::clone(&tcp_bridge);
                tokio::spawn(async move { serve_tcp_guarded(b, stream).await; });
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

    // 3. Sleep-safe watchdog + 1s tick-rate roller + 2s RTT ping probe
    let wd_bridge = Arc::clone(&bridge);
    tauri::async_runtime::spawn(async move {
        let mut secs: u64 = 0;
        let mut prev_tick = Instant::now();
        let mut interval = tokio::time::interval(Duration::from_secs(1));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            interval.tick().await;
            let wall_gap = prev_tick.elapsed();
            prev_tick = Instant::now();
            secs += 1;
            wd_bridge.roll_tick_counter();
            if !wd_bridge.is_connected() {
                continue;
            }
            if wall_gap > WAKE_JUMP_THRESHOLD {
                // OS resumed from Sleep / Modern Standby: grant a fresh grace window and probe live pipe first.
                wd_bridge.touch_rx();
                let _ = wd_bridge.send_ping();
                wd_bridge.emit("vexel://bridge-log", serde_json::json!({
                    "level": "INFO",
                    "message": format!("System resume detected ({}s pause) — verifying live MT5 bridge session…", wall_gap.as_secs()),
                }));
                continue;
            }
            if !wd_bridge.detach_if_stale(STALE_SILENCE_LIMIT) && secs % 2 == 0 {
                let _ = wd_bridge.send_ping();
            }
        }
    });
}
