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
        .user_agent("Tavi-Terminal/1.0")
        .build()
        .map_err(|e| ApiError::new("AI_HTTP_INIT", format!("HTTP client error: {e}")))
}

fn extract_provider_error_detail(parsed: Option<&Value>) -> String {
    let Some(v) = parsed else { return String::new() };
    let primary = v
        .pointer("/error/message")
        .or_else(|| v.pointer("/0/error/message"))
        .or_else(|| v.get("message"))
        .or_else(|| v.get("error"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    let raw_meta = v
        .pointer("/error/metadata/raw")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let is_generic = primary.is_empty() || primary.eq_ignore_ascii_case("provider returned error");
    if is_generic {
        if let Some(raw) = raw_meta {
            if let Ok(inner) = serde_json::from_str::<Value>(raw) {
                if let Some(m) = inner
                    .pointer("/error/message")
                    .or_else(|| inner.get("message"))
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    return m.to_string();
                }
            }
            return raw.to_string();
        }
    }
    primary.to_string()
}

pub fn format_provider_http_error(provider: &str, status: StatusCode, body: &str) -> ApiError {
    let parsed = serde_json::from_str::<Value>(body).ok();
    let detail = extract_provider_error_detail(parsed.as_ref());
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
    let is_generic_snippet = snippet.is_empty() || snippet.eq_ignore_ascii_case("provider returned error");
    let msg = if is_generic_snippet {
        format!("{provider} ({status}): {hint}")
    } else {
        format!("{provider} ({status}): {snippet}")
    };
    ApiError::new("AI_PROVIDER_HTTP", msg)
}

/// Streams SSE `data:` payloads from a `reqwest::Response`, checking `cancelled` on every chunk.
/// Returns `Ok(true)` when an explicit `[DONE]` marker was received, or `Ok(false)` on stream EOF.
pub async fn consume_sse_data<F>(
    resp: Response,
    cancelled: &AtomicBool,
    mut on_data: F,
) -> Result<bool, ApiError>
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
                    return Ok(true);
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
        if data == "[DONE]" {
            return Ok(true);
        }
        if !data.is_empty() {
            on_data(data)?;
        }
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn surfaces_openrouter_raw_upstream_error_or_friendly_429_hint() {
        let with_meta = r#"{"error":{"message":"Provider returned error","metadata":{"raw":"intellect-4:free is temporarily rate-limited upstream."}}}"#;
        let err = format_provider_http_error("openrouter", StatusCode::TOO_MANY_REQUESTS, with_meta);
        assert!(err.message.contains("temporarily rate-limited upstream"));

        let generic_only = r#"{"error":{"message":"Provider returned error"}}"#;
        let err2 = format_provider_http_error("openrouter", StatusCode::TOO_MANY_REQUESTS, generic_only);
        assert!(err2.message.contains("Rate limit or billing quota exceeded"));
    }
}
