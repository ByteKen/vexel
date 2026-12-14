use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use futures_util::StreamExt;
use reqwest::{Client, Response, StatusCode};
use serde_json::Value;
use crate::domain::market::ApiError;

#[derive(Debug, Clone, Copy)]
pub enum LlmStreamChunk<'a> {
    Text(&'a str),
    Thinking(&'a str),
}

pub fn build_http_client() -> Result<Client, ApiError> {
    Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(120))
        .tcp_keepalive(Duration::from_secs(30))
        .user_agent("Vexel-Terminal/1.0")
        .build()
        .map_err(|e| ApiError::new("AI_HTTP_INIT", format!("HTTP client error: {e}")))
}

pub fn format_provider_http_error(provider: &str, status: StatusCode, body: &str) -> ApiError {
    let parsed = serde_json::from_str::<Value>(body).ok();
    let detail = parsed
        .as_ref()
        .and_then(|v| {
            v.pointer("/error/message")
                .or_else(|| v.pointer("/0/error/message"))
                .or_else(|| v.get("message"))
                .or_else(|| v.get("error"))
                .and_then(Value::as_str)
        })
        .unwrap_or("")
        .trim();
    let snippet: String = if !detail.is_empty() {
        detail.chars().take(240).collect()
    } else {
        body.trim().chars().take(180).collect()
    };

    let hint = match status.as_u16() {
        401 | 403 => "Authentication failed — check your API key in Settings -> AI Chat.",
        404 => "Model or endpoint not found — verify the Model ID and Base URL.",
        429 => "Rate limit or billing quota exceeded by provider.",
        _ => "Provider returned an error.",
    };
    let msg = if snippet.is_empty() {
        format!("{provider} ({status}): {hint}")
    } else {
        format!("{provider} ({status}): {snippet}")
    };
    ApiError::new("AI_PROVIDER_HTTP", msg)
}

/// Streams SSE `data:` payloads from a `reqwest::Response`, checking `cancelled` on every chunk.
pub async fn consume_sse_data<F>(
    resp: Response,
    cancelled: &AtomicBool,
    mut on_data: F,
) -> Result<(), ApiError>
where
    F: FnMut(&str) -> Result<(), ApiError>,
{
    let mut stream = resp.bytes_stream();
    let mut buf = String::new();

    while let Some(chunk) = stream.next().await {
        if cancelled.load(Ordering::Relaxed) {
            return Err(ApiError::new("AI_CANCELLED", "Generation stopped."));
        }
        let bytes = chunk.map_err(|e| ApiError::new("AI_STREAM_READ", format!("Stream read failed: {e}")))?;
        buf.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(nl) = buf.find('\n') {
            let line = buf[..nl].trim_end_matches('\r').to_string();
            buf.drain(..=nl);
            if let Some(payload) = line.strip_prefix("data:") {
                let data = payload.trim();
                if data == "[DONE]" {
                    return Ok(());
                }
                if data.is_empty() {
                    continue;
                }
                on_data(data)?;
            }
        }
    }

    let trailing = buf.trim();
    if let Some(payload) = trailing.strip_prefix("data:") {
        let data = payload.trim();
        if !data.is_empty() && data != "[DONE]" {
            on_data(data)?;
        }
    }
    Ok(())
}
