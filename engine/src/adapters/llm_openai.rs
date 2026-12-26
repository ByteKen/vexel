use std::collections::BTreeMap;
use std::sync::atomic::AtomicBool;
use serde_json::{json, Value};
use crate::adapters::llm_http::{
    build_http_client, consume_sse_data, format_provider_http_error, LlmStreamChunk,
};
use crate::domain::chat::{AiChatConfig, AiProviderId, LlmMessage, LlmToolCall, LlmTurnOutput};
use crate::domain::market::ApiError;

fn build_openai_tools(mcp_tools: &Value) -> Vec<Value> {
    mcp_tools
        .as_array()
        .map(|arr| {
            arr.iter()
                .map(|t| {
                    json!({
                        "type": "function",
                        "function": {
                            "name": t.get("name").cloned().unwrap_or(Value::Null),
                            "description": t.get("description").cloned().unwrap_or(Value::Null),
                            "parameters": t.get("inputSchema").cloned().unwrap_or_else(|| json!({ "type": "object", "properties": {} })),
                        }
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn build_openai_messages(system_prompt: &str, messages: &[LlmMessage], allow_vision: bool) -> Vec<Value> {
    let mut out = vec![json!({ "role": "system", "content": system_prompt })];
    let mut pending_images: Vec<String> = Vec::new();

    for msg in messages {
        if !matches!(msg, LlmMessage::ToolResult { .. }) && !pending_images.is_empty() {
            flush_tool_images(&mut out, &mut pending_images);
        }
        match msg {
            LlmMessage::User { text, image_base64 } => {
                if let (true, Some(img)) = (allow_vision, image_base64.as_deref()) {
                    out.push(json!({
                        "role": "user",
                        "content": [
                            { "type": "text", "text": text },
                            { "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{img}") } }
                        ]
                    }));
                } else {
                    out.push(json!({ "role": "user", "content": text }));
                }
            }
            LlmMessage::Assistant { text, tool_calls } => {
                if tool_calls.is_empty() {
                    out.push(json!({ "role": "assistant", "content": text }));
                } else {
                    let tcs: Vec<Value> = tool_calls
                        .iter()
                        .map(|tc| {
                            json!({
                                "id": tc.id,
                                "type": "function",
                                "function": {
                                    "name": tc.name,
                                    "arguments": serde_json::to_string(&tc.arguments).unwrap_or_else(|_| "{}".into()),
                                }
                            })
                        })
                        .collect();
                    let content = if text.is_empty() { Value::Null } else { Value::String(text.clone()) };
                    out.push(json!({ "role": "assistant", "content": content, "tool_calls": tcs }));
                }
            }
            LlmMessage::ToolResult { call_id, text, image_base64, .. } => {
                out.push(json!({ "role": "tool", "tool_call_id": call_id, "content": text }));
                if allow_vision {
                    if let Some(img) = image_base64 {
                        pending_images.push(img.clone());
                    }
                }
            }
        }
    }
    if !pending_images.is_empty() {
        flush_tool_images(&mut out, &mut pending_images);
    }
    out
}

fn flush_tool_images(out: &mut Vec<Value>, images: &mut Vec<String>) {
    let mut parts = vec![json!({ "type": "text", "text": "Chart PNG snapshot returned by capture_chart_snapshot tool:" })];
    for img in images.drain(..) {
        parts.push(json!({ "type": "image_url", "image_url": { "url": format!("data:image/png;base64,{img}") } }));
    }
    out.push(json!({ "role": "user", "content": parts }));
}

#[derive(Default)]
struct PartialToolCall {
    id: String,
    name: String,
    args_buf: String,
}

pub async fn stream_openai_turn<F>(
    cfg: &AiChatConfig,
    base_url: &str,
    api_key: Option<&str>,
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
    let url = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let model_lower = cfg.model.to_ascii_lowercase();
    let is_o_series = model_lower.starts_with("o1") || model_lower.starts_with("o3") || model_lower.starts_with("o4");
    let use_max_completion = is_o_series
        || cfg.provider == AiProviderId::Openai
        || model_lower.starts_with("gpt-5")
        || model_lower.starts_with("gpt-6");

    let effort = cfg.reasoning_effort.as_api_str();
    let max_tok = cfg.reasoning_effort.effective_max_tokens(cfg.max_tokens);
    let mut body = json!({
        "model": cfg.model,
        "messages": build_openai_messages(system_prompt, messages, true),
        "stream": true,
    });
    if use_max_completion {
        if let Some(tok) = max_tok {
            body["max_completion_tokens"] = json!(tok);
        }
        if !is_o_series && !model_lower.contains("reasoner") && effort.is_none() {
            body["temperature"] = json!(cfg.temperature);
        }
    } else {
        if let Some(tok) = max_tok {
            body["max_tokens"] = json!(tok);
        }
        if !model_lower.contains("reasoner") && !(cfg.provider == AiProviderId::Openrouter && effort.is_some()) {
            body["temperature"] = json!(cfg.temperature);
        }
    }
    if let Some(level) = effort {
        match cfg.provider {
            AiProviderId::Openrouter => { body["reasoning"] = json!({ "effort": level }); }
            AiProviderId::Openai => { body["reasoning_effort"] = json!(level); }
            AiProviderId::Groq if model_lower.contains("gpt-oss") || model_lower.contains("qwen") => {
                body["reasoning_effort"] = json!(level);
            }
            _ => {}
        }
    }
    if let Some(tools) = mcp_tools {
        let defs = build_openai_tools(tools);
        if !defs.is_empty() {
            body["tools"] = Value::Array(defs);
            body["tool_choice"] = json!("auto");
        }
    }

    let mut req = client.post(&url).header("Content-Type", "application/json");
    if let Some(key) = api_key.filter(|k| !k.is_empty()) { req = req.bearer_auth(key); }
    if cfg.provider == AiProviderId::Openrouter {
        req = req.header("HTTP-Referer", "https://github.com/ByteKen/tavi").header("X-Title", "Tavi Terminal");
    }
    let resp = req.json(&body).send().await
        .map_err(|e| ApiError::new("AI_NETWORK", format!("Could not reach {}: {e}", cfg.provider.as_str())))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format_provider_http_error(cfg.provider.as_str(), status, &text));
    }

    let mut full_text = String::new();
    let mut partials: BTreeMap<u64, PartialToolCall> = BTreeMap::new();
    let mut finish_reason: Option<String> = None;

    let done_seen = consume_sse_data(resp, cancelled, |data| {
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(()); };
        if let Some(err_msg) = v.pointer("/error/message").and_then(Value::as_str) {
            return Err(ApiError::new("AI_STREAM_ERROR", err_msg.to_string()));
        }
        if let Some(reason) = v.pointer("/choices/0/finish_reason").and_then(Value::as_str).filter(|s| !s.is_empty()) {
            finish_reason = Some(reason.to_string());
        }
        let Some(delta) = v.pointer("/choices/0/delta") else { return Ok(()); };
        if let Some(think) = delta.get("reasoning_content").or_else(|| delta.get("reasoning")).and_then(Value::as_str) {
            if !think.is_empty() { on_delta(LlmStreamChunk::Thinking(think)); }
        } else if let Some(details) = delta.get("reasoning_details").and_then(Value::as_array) {
            for d in details {
                if let Some(txt) = d.get("text").or_else(|| d.get("summary")).and_then(Value::as_str) {
                    if !txt.is_empty() { on_delta(LlmStreamChunk::Thinking(txt)); }
                }
            }
        }
        if let Some(txt) = delta.get("content").and_then(Value::as_str) {
            if !txt.is_empty() {
                full_text.push_str(txt);
                on_delta(LlmStreamChunk::Text(txt));
            }
        }
        if let Some(arr) = delta.get("tool_calls").and_then(Value::as_array) {
            for item in arr {
                let idx = item.get("index").and_then(Value::as_u64).unwrap_or(0);
                let entry = partials.entry(idx).or_default();
                if let Some(id) = item.get("id").and_then(Value::as_str) {
                    if !id.is_empty() { entry.id = id.to_string(); }
                }
                if let Some(name) = item.pointer("/function/name").and_then(Value::as_str) {
                    entry.name.push_str(name);
                }
                if let Some(args) = item.pointer("/function/arguments").and_then(Value::as_str) {
                    entry.args_buf.push_str(args);
                }
            }
        }
        Ok(())
    })
    .await?;

    if !done_seen && finish_reason.is_none() {
        if full_text.is_empty() && partials.is_empty() {
            return Err(ApiError::new("AI_STREAM_READ", "Stream closed before receiving a response (proxy or tunnel timeout)."));
        }
        if !partials.is_empty() {
            return Err(ApiError::new("AI_STREAM_READ", "Stream dropped mid-tool-call (proxy or tunnel timeout)."));
        }
        finish_reason = Some("stream_eof".into());
    }

    let tool_calls = partials
        .into_iter()
        .filter(|(_, p)| !p.name.is_empty())
        .map(|(idx, p)| LlmToolCall {
            id: if p.id.is_empty() { format!("call_{idx}") } else { p.id },
            name: p.name,
            arguments: serde_json::from_str::<Value>(&p.args_buf).unwrap_or_else(|_| json!({})),
        })
        .collect();

    Ok(LlmTurnOutput { text: full_text, tool_calls, finish_reason })
}
