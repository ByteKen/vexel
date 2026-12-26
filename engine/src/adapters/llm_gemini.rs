use std::sync::atomic::AtomicBool;
use serde_json::{json, Value};
use crate::adapters::llm_http::{
    build_http_client, consume_sse_data, format_provider_http_error, LlmStreamChunk,
};
use crate::domain::chat::{AiChatConfig, LlmMessage, LlmToolCall, LlmTurnOutput};
use crate::domain::market::ApiError;

fn build_gemini_tools(mcp_tools: &Value) -> Vec<Value> {
    let decls: Vec<Value> = mcp_tools
        .as_array()
        .map(|arr| {
            arr.iter()
                .map(|t| {
                    json!({
                        "name": t.get("name").cloned().unwrap_or(Value::Null),
                        "description": t.get("description").cloned().unwrap_or(Value::Null),
                        "parameters": t.get("inputSchema").cloned().unwrap_or_else(|| json!({ "type": "object", "properties": {} })),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    if decls.is_empty() { Vec::new() } else { vec![json!({ "functionDeclarations": decls })] }
}

fn build_gemini_contents(messages: &[LlmMessage]) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let mut fn_resp_parts: Vec<Value> = Vec::new();

    let flush_resp = |out: &mut Vec<Value>, parts: &mut Vec<Value>| {
        if !parts.is_empty() {
            out.push(json!({ "role": "user", "parts": std::mem::take(parts) }));
        }
    };

    for msg in messages {
        if !matches!(msg, LlmMessage::ToolResult { .. }) {
            flush_resp(&mut out, &mut fn_resp_parts);
        }
        match msg {
            LlmMessage::User { text, image_base64 } => {
                let mut parts = vec![json!({ "text": text })];
                if let Some(img) = image_base64 {
                    parts.push(json!({ "inlineData": { "mimeType": "image/png", "data": img } }));
                }
                out.push(json!({ "role": "user", "parts": parts }));
            }
            LlmMessage::Assistant { text, tool_calls } => {
                let mut parts = Vec::new();
                if !text.is_empty() {
                    parts.push(json!({ "text": text }));
                }
                for tc in tool_calls {
                    parts.push(json!({
                        "functionCall": { "name": tc.name, "args": tc.arguments }
                    }));
                }
                if !parts.is_empty() {
                    out.push(json!({ "role": "model", "parts": parts }));
                }
            }
            LlmMessage::ToolResult { name, text, image_base64, .. } => {
                fn_resp_parts.push(json!({
                    "functionResponse": { "name": name, "response": { "result": text } }
                }));
                if let Some(img) = image_base64 {
                    fn_resp_parts.push(json!({ "inlineData": { "mimeType": "image/png", "data": img } }));
                }
            }
        }
    }
    flush_resp(&mut out, &mut fn_resp_parts);
    out
}

pub async fn stream_gemini_turn<F>(
    cfg: &AiChatConfig,
    base_url: &str,
    api_key: &str,
    system_prompt: &str,
    messages: &[LlmMessage],
    mcp_tools: Option<&Value>,
    cancelled: &AtomicBool,
    mut on_delta: F,
) -> Result<LlmTurnOutput, ApiError>
where
    F: FnMut(LlmStreamChunk<'_>),
{
    let client = build_http_client()?;
    let model = cfg.model.trim().trim_start_matches("models/");
    let url = format!(
        "{}/models/{}:streamGenerateContent?alt=sse",
        base_url.trim_end_matches('/'),
        model
    );

    let mut gen_cfg = json!({ "temperature": cfg.temperature });
    if let Some(tok) = cfg.reasoning_effort.effective_max_tokens(cfg.max_tokens) {
        gen_cfg["maxOutputTokens"] = json!(tok);
    }
    if let Some(level) = cfg.reasoning_effort.as_api_str() {
        gen_cfg["thinkingConfig"] = json!({ "thinkingLevel": level.to_ascii_uppercase() });
    }
    let mut body = json!({
        "systemInstruction": { "parts": [{ "text": system_prompt }] },
        "contents": build_gemini_contents(messages),
        "generationConfig": gen_cfg,
    });
    if let Some(tools) = mcp_tools {
        let defs = build_gemini_tools(tools);
        if !defs.is_empty() {
            body["tools"] = Value::Array(defs);
        }
    }

    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .header("x-goog-api-key", api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| ApiError::new("AI_NETWORK", format!("Could not reach Gemini: {e}")))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format_provider_http_error("Gemini", status, &text));
    }

    let mut full_text = String::new();
    let mut tool_calls: Vec<LlmToolCall> = Vec::new();
    let mut call_seq: usize = 0;
    let mut finish_reason: Option<String> = None;

    let _ = consume_sse_data(resp, cancelled, |data| {
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(()); };
        if let Some(err_msg) = v.pointer("/error/message").and_then(Value::as_str) {
            return Err(ApiError::new("AI_STREAM_ERROR", err_msg.to_string()));
        }
        if let Some(reason) = v.pointer("/candidates/0/finishReason").and_then(Value::as_str).filter(|s| !s.is_empty()) {
            finish_reason = Some(reason.to_string());
        }
        let Some(parts) = v.pointer("/candidates/0/content/parts").and_then(Value::as_array) else {
            return Ok(());
        };
        for part in parts {
            let is_thought = part.get("thought").and_then(Value::as_bool) == Some(true);
            if let Some(txt) = part.get("text").and_then(Value::as_str) {
                if !txt.is_empty() {
                    if is_thought {
                        on_delta(LlmStreamChunk::Thinking(txt));
                    } else {
                        full_text.push_str(txt);
                        on_delta(LlmStreamChunk::Text(txt));
                    }
                }
            }
            if let Some(fc) = part.get("functionCall") {
                if let Some(name) = fc.get("name").and_then(Value::as_str) {
                    call_seq += 1;
                    tool_calls.push(LlmToolCall {
                        id: format!("gem_call_{call_seq}"),
                        name: name.to_string(),
                        arguments: fc.get("args").cloned().unwrap_or_else(|| json!({})),
                    });
                }
            }
        }
        Ok(())
    })
    .await?;

    Ok(LlmTurnOutput { text: full_text, tool_calls, finish_reason })
}
