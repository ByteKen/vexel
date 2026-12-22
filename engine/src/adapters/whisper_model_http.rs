use std::collections::hash_map::RandomState;
use std::fs::{self, File};
use std::hash::{BuildHasher, Hasher};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::http::{Method, Request, Response};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use crate::adapters::whisper_model_store::whisper_store_root;

const MAX_HEADER_BYTES: usize = 16 * 1024;
const STREAM_CHUNK_BYTES: usize = 64 * 1024;
static TOKEN_SEQ: AtomicU64 = AtomicU64::new(1);

pub fn sanitize_model_rel_path(uri_path: &str) -> Option<PathBuf> {
    let clean = uri_path.split('?').next().unwrap_or(uri_path).trim_start_matches('/');
    if clean.is_empty() || clean.contains('\\') || clean.contains('\0') { return None; }
    let mut out = PathBuf::new();
    for seg in clean.split('/') {
        if seg.is_empty() || seg == "." || seg == ".."
            || !seg.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
        { return None; }
        out.push(seg);
    }
    Some(out)
}

fn content_type_for(path: &Path) -> &'static str {
    if path.extension().and_then(|e| e.to_str()) == Some("json") { "application/json" } else { "application/octet-stream" }
}

fn build_cors_response(status: u16, ct: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        .header("Access-Control-Allow-Headers", "*")
        .header("Cross-Origin-Resource-Policy", "cross-origin")
        .header("Content-Type", ct)
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

pub fn serve_whisper_model_request(app_dir: &Path, req: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    if req.method() == Method::OPTIONS { return build_cors_response(204, "text/plain", Vec::new()); }
    if req.method() != Method::GET && req.method() != Method::HEAD { return build_cors_response(405, "text/plain", Vec::new()); }
    let Some(rel) = sanitize_model_rel_path(req.uri().path()) else { return build_cors_response(400, "text/plain", Vec::new()); };
    let full = whisper_store_root(app_dir).join(rel);
    let Some(meta) = fs::metadata(&full).ok().filter(|m| m.is_file()) else { return build_cors_response(404, "text/plain", Vec::new()); };
    let (ct, len) = (content_type_for(&full), meta.len());
    let body = if req.method() == Method::HEAD { Vec::new() } else {
        match fs::read(&full) { Ok(b) => b, Err(_) => return build_cors_response(500, "text/plain", Vec::new()) }
    };
    Response::builder()
        .status(200)
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        .header("Access-Control-Allow-Headers", "*")
        .header("Cross-Origin-Resource-Policy", "cross-origin")
        .header("Content-Type", ct)
        .header("Content-Length", len.to_string())
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn generate_session_token() -> String {
    let mut parts = [0u64; 2];
    for (idx, slot) in parts.iter_mut().enumerate() {
        let mut h = RandomState::new().build_hasher();
        h.write_u64(TOKEN_SEQ.fetch_add(1, Ordering::Relaxed));
        h.write_u32(std::process::id());
        h.write_usize(idx);
        if let Ok(d) = SystemTime::now().duration_since(UNIX_EPOCH) {
            h.write_u128(d.as_nanos());
        }
        *slot = h.finish();
    }
    format!("{:016x}{:016x}", parts[0], parts[1])
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() { return false; }
    a.iter().zip(b.iter()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub fn parse_byte_range(header: &str, total: u64) -> Option<(u64, u64)> {
    let spec = header.trim().strip_prefix("bytes=")?.split(',').next()?.trim();
    let (start_s, end_s) = spec.split_once('-')?;
    if total == 0 { return None; }
    if start_s.is_empty() {
        let suffix: u64 = end_s.trim().parse().ok()?;
        if suffix == 0 { return None; }
        Some((total.saturating_sub(suffix), total - 1))
    } else {
        let start: u64 = start_s.trim().parse().ok()?;
        if start >= total { return None; }
        let end = if end_s.trim().is_empty() {
            total - 1
        } else {
            end_s.trim().parse::<u64>().ok()?.min(total - 1)
        };
        (start <= end).then_some((start, end))
    }
}

fn format_http_headers(status: &str, ct: &str, len: u64, content_range: Option<String>) -> String {
    let mut out = format!(
        "HTTP/1.1 {status}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
         Access-Control-Allow-Headers: *\r\n\
         Cross-Origin-Resource-Policy: cross-origin\r\n\
         Accept-Ranges: bytes\r\n\
         Cache-Control: no-store\r\n\
         Content-Type: {ct}\r\n\
         Content-Length: {len}\r\n"
    );
    if let Some(cr) = content_range {
        out.push_str(&format!("Content-Range: {cr}\r\n"));
    }
    out.push_str("Connection: close\r\n\r\n");
    out
}

async fn write_empty_status(stream: &mut TcpStream, status: &str, content_range: Option<String>) {
    let hdr = format_http_headers(status, "text/plain", 0, content_range);
    let _ = stream.write_all(hdr.as_bytes()).await;
}

async fn handle_http_conn(mut stream: TcpStream, app_dir: PathBuf, token: String) {
    let mut buf = Vec::with_capacity(1024);
    let mut tmp = [0u8; 1024];
    loop {
        match tokio::time::timeout(Duration::from_secs(5), stream.read(&mut tmp)).await {
            Ok(Ok(0)) | Err(_) => return,
            Ok(Ok(n)) => {
                buf.extend_from_slice(&tmp[..n]);
                if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() >= MAX_HEADER_BYTES { break; }
            }
            Ok(Err(_)) => return,
        }
    }
    let req_text = String::from_utf8_lossy(&buf);
    let Some(first_line) = req_text.lines().next() else { return; };
    let mut parts = first_line.split_whitespace();
    let (Some(method), Some(target)) = (parts.next(), parts.next()) else {
        write_empty_status(&mut stream, "400 Bad Request", None).await; return;
    };
    if method == "OPTIONS" { write_empty_status(&mut stream, "204 No Content", None).await; return; }
    if method != "GET" && method != "HEAD" { write_empty_status(&mut stream, "405 Method Not Allowed", None).await; return; }
    let trimmed = target.split('?').next().unwrap_or(target).trim_start_matches('/');
    let Some((req_tok, rel_raw)) = trimmed.split_once('/') else {
        write_empty_status(&mut stream, "403 Forbidden", None).await; return;
    };
    if !ct_eq(req_tok.as_bytes(), token.as_bytes()) { write_empty_status(&mut stream, "403 Forbidden", None).await; return; }
    let Some(rel) = sanitize_model_rel_path(rel_raw) else { write_empty_status(&mut stream, "400 Bad Request", None).await; return; };
    let full = whisper_store_root(&app_dir).join(rel);
    let Some(meta) = fs::metadata(&full).ok().filter(|m| m.is_file()) else {
        write_empty_status(&mut stream, "404 Not Found", None).await; return;
    };
    let total = meta.len();
    let ct = content_type_for(&full);
    let range_hdr = req_text.lines().skip(1).find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.trim().eq_ignore_ascii_case("range").then_some(v.trim())
    });
    let (status, start, len, content_range) = if let Some(rh) = range_hdr {
        match parse_byte_range(rh, total) {
            Some((s, e)) => ("206 Partial Content", s, e - s + 1, Some(format!("bytes {s}-{e}/{total}"))),
            None => {
                write_empty_status(&mut stream, "416 Range Not Satisfiable", Some(format!("bytes */{total}"))).await;
                return;
            }
        }
    } else {
        ("200 OK", 0, total, None)
    };
    let hdr = format_http_headers(status, ct, len, content_range);
    if stream.write_all(hdr.as_bytes()).await.is_err() || method == "HEAD" || len == 0 {
        return;
    }
    let (tx, mut rx) = tokio::sync::mpsc::channel::<Vec<u8>>(4);
    tokio::task::spawn_blocking(move || {
        let Ok(mut file) = File::open(&full) else { return; };
        if start > 0 && file.seek(SeekFrom::Start(start)).is_err() { return; }
        let mut remaining = len;
        while remaining > 0 {
            let want = (remaining as usize).min(STREAM_CHUNK_BYTES);
            let mut chunk = vec![0u8; want];
            match file.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    chunk.truncate(n);
                    remaining = remaining.saturating_sub(n as u64);
                    if tx.blocking_send(chunk).is_err() { break; }
                }
            }
        }
    });
    while let Some(chunk) = rx.recv().await {
        if stream.write_all(&chunk).await.is_err() { break; }
    }
}

/// Binds an ephemeral loopback listener (`127.0.0.1:0`) with a per-session secret token
/// for streaming ONNX voice model files cleanly under WKWebView / WebKitGTK / WebView2 COEP.
pub fn spawn_whisper_model_server(app_dir: PathBuf) -> Option<String> {
    let std_listener = std::net::TcpListener::bind("127.0.0.1:0").ok()?;
    std_listener.set_nonblocking(true).ok()?;
    let port = std_listener.local_addr().ok()?.port();
    let token = generate_session_token();
    let base_url = format!("http://127.0.0.1:{port}/{token}/");
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = TcpListener::from_std(std_listener) else { return; };
        serve_whisper_http_loop(listener, app_dir, token).await;
    });
    Some(base_url)
}

pub async fn serve_whisper_http_loop(listener: TcpListener, app_dir: PathBuf, token: String) {
    while let Ok((stream, _)) = listener.accept().await {
        let (dir, tok) = (app_dir.clone(), token.clone());
        tokio::spawn(async move { handle_http_conn(stream, dir, tok).await });
    }
}
