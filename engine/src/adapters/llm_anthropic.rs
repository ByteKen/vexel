use std::collections::BTreeMap;
use std::sync::atomic::AtomicBool;
use serde_json::{json, Value};
use crate::adapters::llm_http::{
    build_http_client, consume_sse_data, format_provider_http_error, LlmStreamChunk,
};
use crate::domain::chat::{AiChatConfig, LlmMessage, LlmToolCall, LlmTurnOutput};
use crate::domain::market::ApiError;

fn build_anthropic_tools(mcp_tools: &Value) -> Vec<Value> {
    mcp_tools
        .as_array()
        .map(|arr| {
            arr.iter()
                .map(|t| {
                    json!({
                        "name": t.get("name").cloned().unwrap_or(Value::Null),
                        "description": t.get("description").cloned().unwrap_or(Value::Null),
                        "input_schema": t.get("inputSchema").cloned().unwrap_or_else(|| json!({ "type": "object", "properties": {} })),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn build_anthropic_messages(messages: &[LlmMessage]) -> Vec<Value> {
    let mut out: Vec<Value> = Vec::new();
    let mut tool_results_batch: Vec<Value> = Vec::new();

    let flush_batch = |out: &mut Vec<Value>, batch: &mut Vec<Value>| {
        if !batch.is_empty() {
            out.push(json!({ "role": "user", "content": std::mem::take(batch) }));
        }
    };

    for msg in messages {
        if !matches!(msg, LlmMessage::ToolResult { .. }) {
            flush_batch(&mut out, &mut tool_results_batch);
        }
        match msg {
            LlmMessage::User { text, image_base64 } => {
                let mut parts = Vec::new();
                if let Some(img) = image_base64 {
                    parts.push(json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": "image/png", "data": img }
                    }));
                }
                parts.push(json!({ "type": "text", "text": text }));
                out.push(json!({ "role": "user", "content": parts }));
            }
            LlmMessage::Assistant { text, tool_calls } => {
                let mut parts = Vec::new();
                if !text.is_empty() {
                    parts.push(json!({ "type": "text", "text": text }));
                }
                for tc in tool_calls {
                    parts.push(json!({
                        "type": "tool_use",
                        "id": tc.id,
                        "name": tc.name,
                        "input": tc.arguments,
                    }));
                }
                if !parts.is_empty() {
                    out.push(json!({ "role": "assistant", "content": parts }));
                }
            }
            LlmMessage::ToolResult { call_id, text, image_base64, .. } => {
                let mut content = vec![json!({ "type": "text", "text": text })];
                if let Some(img) = image_base64 {
                    content.push(json!({
                        "type": "image",
                        "source": { "type": "base64", "media_type": "image/png", "data": img }
                    }));
                }
                tool_results_batch.push(json!({
                    "type": "tool_result",
                    "tool_use_id": call_id,
                    "content": content,
                }));
            }
        }
    }
    flush_batch(&mut out, &mut tool_results_batch);
    out
}

#[derive(Default)]
struct PartialAnthropicTool {
    id: String,
    name: String,
    json_buf: String,
}

pub async fn stream_anthropic_turn<F>(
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
    let url = format!("{}/messages", base_url.trim_end_matches('/'));
    let model_lower = cfg.model.to_ascii_lowercase();
    let effort = cfg.reasoning_effort.as_api_str();
    let omit_temp = effort.is_some()
        || model_lower.contains("-5-")
        || model_lower.contains("fable")
        || model_lower.contains("-5.");
    let mut body = json!({
        "model": cfg.model,
        "max_tokens": cfg.reasoning_effort.effective_anthropic_max_tokens(cfg.max_tokens),
        "system": system_prompt,
        "messages": build_anthropic_messages(messages),
        "stream": true,
    });
    if !omit_temp {
        body["temperature"] = json!(cfg.temperature.clamp(0.0, 1.0));
    }
    if let Some(level) = effort {
        body["thinking"] = json!({ "type": "adaptive" });
        body["output_config"] = json!({ "effort": level });
    }
    if let Some(tools) = mcp_tools {
        let defs = build_anthropic_tools(tools);
        if !defs.is_empty() {
            body["tools"] = Value::Array(defs);
        }
    }

    let resp = client
        .post(&url)
        .header("Content-Type", "application/json")
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&body)
        .send()
        .await
        .map_err(|e| ApiError::new("AI_NETWORK", format!("Could not reach Anthropic: {e}")))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format_provider_http_error("Anthropic", status, &text));
    }

    let mut full_text = String::new();
    let mut partials: BTreeMap<u64, PartialAnthropicTool> = BTreeMap::new();
    let mut finish_reason: Option<String> = None;

    let _ = consume_sse_data(resp, cancelled, |data| {
        let Ok(v) = serde_json::from_str::<Value>(data) else { return Ok(()); };
        let kind = v.get("type").and_then(Value::as_str).unwrap_or("");
        match kind {
            "content_block_start" => {
                let idx = v.get("index").and_then(Value::as_u64).unwrap_or(0);
                if v.pointer("/content_block/type").and_then(Value::as_str) == Some("tool_use") {
                    partials.insert(
                        idx,
                        PartialAnthropicTool {
                            id: v.pointer("/content_block/id").and_then(Value::as_str).unwrap_or("").to_string(),
                            name: v.pointer("/content_block/name").and_then(Value::as_str).unwrap_or("").to_string(),
                            json_buf: String::new(),
                        },
                    );
                }
            }
            "content_block_delta" => {
                let idx = v.get("index").and_then(Value::as_u64).unwrap_or(0);
                let delta_type = v.pointer("/delta/type").and_then(Value::as_str).unwrap_or("");
                if delta_type == "text_delta" {
                    if let Some(txt) = v.pointer("/delta/text").and_then(Value::as_str) {
                        if !txt.is_empty() {
                            full_text.push_str(txt);
                            on_delta(LlmStreamChunk::Text(txt));
                        }
                    }
                } else if delta_type == "thinking_delta" {
                    if let Some(think) = v.pointer("/delta/thinking").and_then(Value::as_str) {
                        if !think.is_empty() {
                            on_delta(LlmStreamChunk::Thinking(think));
                        }
                    }
                } else if delta_type == "input_json_delta" {
                    if let Some(partial) = v.pointer("/delta/partial_json").and_then(Value::as_str) {
                        if let Some(entry) = partials.get_mut(&idx) {
                            entry.json_buf.push_str(partial);
                        }
                    }
                }
            }
            "message_delta" => {
                if let Some(reason) = v.pointer("/delta/stop_reason").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    finish_reason = Some(reason.to_string());
                }
            }
            "error" => {
                let msg = v.pointer("/error/message").and_then(Value::as_str).unwrap_or("Anthropic stream error");
                return Err(ApiError::new("AI_STREAM_ERROR", msg.to_string()));
            }
            _ => {}
        }
        Ok(())
    })
    .await?;

    let tool_calls = partials
        .into_iter()
        .filter(|(_, p)| !p.name.is_empty())
        .map(|(idx, p)| LlmToolCall {
            id: if p.id.is_empty() { format!("toolu_{idx}") } else { p.id },
            name: p.name,
            arguments: serde_json::from_str::<Value>(&p.json_buf).unwrap_or_else(|_| json!({})),
        })
        .collect();

    Ok(LlmTurnOutput { text: full_text, tool_calls, finish_reason })
}
