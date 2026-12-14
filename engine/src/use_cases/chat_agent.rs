use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use serde_json::{json, Value};
use crate::adapters::llm_anthropic::stream_anthropic_turn;
use crate::adapters::llm_gemini::stream_gemini_turn;
use crate::adapters::llm_http::LlmStreamChunk;
use crate::adapters::llm_openai::stream_openai_turn;
use crate::adapters::mcp_server::McpDeps;
use crate::adapters::mcp_tools::{handle_tool_call_with_tz, tool_definitions};
use crate::adapters::web_research::{execute_web_tool, web_tool_definitions};
use crate::domain::chat::{
    resolve_effective_base_url, AiChatConfig, AiProviderId, ChatSendRequest, LlmMessage,
    LlmTurnOutput, ReasoningEffort,
};
use crate::domain::market::ApiError;
pub use crate::use_cases::agent_prompts::build_chat_system_prompt;
use crate::use_cases::web_guard::host_label;

const MAX_TOOL_ROUNDS: usize = 10;
const ALLOWED_TOOLS: &[&str] = &[
    "get_market_context", "get_pinned_drawings", "capture_chart_snapshot", "propose_ghost_setup",
    "get_session_window_stats", "get_volume_profile", "draw_chart_plan",
];
const WEB_TOOLS: &[&str] = &["search_web", "fetch_webpage"];

fn strip_data_url_prefix(raw: &str) -> String {
    raw.split(',').nth(1).unwrap_or(raw).trim().to_string()
}

fn extract_tool_result_parts(res: &Value) -> (String, Option<String>, bool) {
    let is_err = res.get("isError").and_then(Value::as_bool).unwrap_or(false);
    let mut texts: Vec<String> = Vec::new();
    let mut image: Option<String> = None;
    if let Some(arr) = res.get("content").and_then(Value::as_array) {
        for item in arr {
            match item.get("type").and_then(Value::as_str).unwrap_or("") {
                "text" => { if let Some(t) = item.get("text").and_then(Value::as_str) { texts.push(t.to_string()); } }
                "image" if image.is_none() => {
                    if let Some(d) = item.get("data").and_then(Value::as_str) { image = Some(strip_data_url_prefix(d)); }
                }
                _ => {}
            }
        }
    }
    let joined = if texts.is_empty() { res.to_string() } else { texts.join("\n") };
    (joined, image, !is_err)
}

fn summarize_tool_args(name: &str, args: &Value, fallback_sym: &str, fallback_tf: &str) -> String {
    match name {
        "get_market_context" => format!(
            "{} {}",
            args.get("symbol").and_then(Value::as_str).unwrap_or(fallback_sym),
            args.get("timeframe").and_then(Value::as_str).unwrap_or(fallback_tf)
        ),
        "get_pinned_drawings" | "capture_chart_snapshot" => {
            args.get("symbol").and_then(Value::as_str).unwrap_or(fallback_sym).to_string()
        }
        "propose_ghost_setup" => {
            let s = args.get("symbol").and_then(Value::as_str).unwrap_or(fallback_sym);
            let side = args.get("side").and_then(Value::as_str).unwrap_or("");
            let entry = args.get("entry").and_then(Value::as_f64).map(|v| format!("{v}")).unwrap_or_default();
            format!("{s} {side} @ {entry}").trim().to_string()
        }
        "get_session_window_stats" => {
            let s = args.get("symbol").and_then(Value::as_str).unwrap_or(fallback_sym);
            let a = args.get("start_hhmm").or_else(|| args.get("startHhmm")).and_then(Value::as_str).unwrap_or("");
            let b = args.get("end_hhmm").or_else(|| args.get("endHhmm")).and_then(Value::as_str).unwrap_or("");
            format!("{s} {a}-{b}").trim().to_string()
        }
        "get_volume_profile" => format!(
            "{} {}",
            args.get("symbol").and_then(Value::as_str).unwrap_or(fallback_sym),
            args.get("timeframe").and_then(Value::as_str).unwrap_or(fallback_tf)
        ),
        "draw_chart_plan" => args.get("title").and_then(Value::as_str).unwrap_or(fallback_sym).chars().take(42).collect(),
        "search_web" => args.get("query").and_then(Value::as_str).unwrap_or("").chars().take(42).collect(),
        "fetch_webpage" => {
            let u = args.get("url").and_then(Value::as_str).unwrap_or("");
            host_label(u).unwrap_or_else(|| u.chars().take(36).collect())
        }
        _ => String::new(),
    }
}

async fn invoke_provider_turn<F>(
    cfg: &AiChatConfig, base_url: &str, api_key: Option<&str>, system_prompt: &str,
    messages: &[LlmMessage], tools: Option<&Value>, cancelled: &AtomicBool, on_delta: F,
) -> Result<LlmTurnOutput, ApiError>
where
    F: FnMut(LlmStreamChunk<'_>),
{
    match cfg.provider {
        AiProviderId::Anthropic => {
            let key = api_key.ok_or_else(|| ApiError::new("AI_NO_KEY", "Add your Anthropic API key in Settings -> AI Chat."))?;
            stream_anthropic_turn(cfg, base_url, key, system_prompt, messages, tools, cancelled, on_delta).await
        }
        AiProviderId::Gemini => {
            let key = api_key.ok_or_else(|| ApiError::new("AI_NO_KEY", "Add your Google Gemini API key in Settings -> AI Chat."))?;
            stream_gemini_turn(cfg, base_url, key, system_prompt, messages, tools, cancelled, on_delta).await
        }
        _ => {
            if cfg.provider.requires_api_key() && api_key.is_none() {
                return Err(ApiError::new("AI_NO_KEY", format!("Add your {} API key in Settings -> AI Chat.", cfg.provider.as_str())));
            }
            stream_openai_turn(cfg, base_url, api_key, system_prompt, messages, tools, cancelled, on_delta).await
        }
    }
}

pub async fn run_chat_agent_turn<E>(
    deps: Arc<McpDeps>, cfg: AiChatConfig, api_key: Option<String>,
    req: ChatSendRequest, cancelled: Arc<AtomicBool>, emit: E,
) -> Result<(), ApiError>
where
    E: Fn(Value) + Send + Sync,
{
    let base_url = resolve_effective_base_url(&cfg)?;
    let system_prompt = build_chat_system_prompt(&cfg, &req);
    let tools_val = cfg.enable_tools.then(|| {
        let mut list = tool_definitions().as_array().cloned().unwrap_or_default();
        if cfg.enable_web_search {
            list.extend(web_tool_definitions());
        }
        Value::Array(list)
    });

    let mut conv: Vec<LlmMessage> = req.messages.iter().filter(|m| !m.content.trim().is_empty()).map(|m| {
        if m.role.eq_ignore_ascii_case("assistant") {
            LlmMessage::Assistant { text: m.content.clone(), tool_calls: Vec::new() }
        } else {
            LlmMessage::User {
                text: m.content.clone(),
                image_base64: m.image_base64.as_deref().map(strip_data_url_prefix),
            }
        }
    }).collect();

    if let Some(png) = req.attach_chart_png.as_deref().filter(|s| !s.trim().is_empty()) {
        if let Some(LlmMessage::User { image_base64, .. }) = conv.last_mut() {
            *image_base64 = Some(strip_data_url_prefix(png));
        }
    }
    if conv.is_empty() {
        return Err(ApiError::new("AI_EMPTY_PROMPT", "Enter a message to send to the Chat Agent."));
    }

    let req_id = req.request_id.clone();
    for round in 0..MAX_TOOL_ROUNDS {
        if cancelled.load(Ordering::Relaxed) {
            return Err(ApiError::new("AI_CANCELLED", "Generation stopped."));
        }
        let tools_arg = if round + 1 < MAX_TOOL_ROUNDS { tools_val.as_ref() } else { None };
        let mut attempt = 0_u8;
        let turn = loop {
            let mut emitted_any = false;
            let res = invoke_provider_turn(
                &cfg, &base_url, api_key.as_deref(), &system_prompt, &conv, tools_arg, &cancelled,
                |chunk| {
                    emitted_any = true;
                    match chunk {
                        LlmStreamChunk::Text(t) => emit(json!({ "requestId": req_id, "kind": "delta", "text": t })),
                        LlmStreamChunk::Thinking(t) => emit(json!({ "requestId": req_id, "kind": "thinking", "text": t })),
                    }
                },
            ).await;
            match res {
                Ok(t) => break t,
                Err(e) if attempt == 0 && !emitted_any && matches!(e.code.as_str(), "AI_STREAM_READ" | "AI_NETWORK") && !cancelled.load(Ordering::Relaxed) => {
                    attempt += 1;
                    tokio::time::sleep(std::time::Duration::from_millis(750)).await;
                }
                Err(e) => return Err(e),
            }
        };

        if turn.tool_calls.is_empty() {
            emit(json!({ "requestId": req_id, "kind": "done" }));
            return Ok(());
        }
        if !turn.text.is_empty() {
            emit(json!({ "requestId": req_id, "kind": "delta", "text": "\n\n" }));
        }
        conv.push(LlmMessage::Assistant { text: turn.text, tool_calls: turn.tool_calls.clone() });

        for tc in turn.tool_calls {
            if cancelled.load(Ordering::Relaxed) {
                return Err(ApiError::new("AI_CANCELLED", "Generation stopped."));
            }
            let summary = summarize_tool_args(&tc.name, &tc.arguments, &req.symbol, &req.timeframe);
            emit(json!({ "requestId": req_id, "kind": "tool_start", "callId": tc.id, "name": tc.name, "summary": summary }));

            let tool_started = std::time::Instant::now();
            let (text, img, ok) = if ALLOWED_TOOLS.contains(&tc.name.as_str()) {
                extract_tool_result_parts(&handle_tool_call_with_tz(&deps, &tc.name, &tc.arguments, req.chart_tz_offset_min).await)
            } else if cfg.enable_web_search && WEB_TOOLS.contains(&tc.name.as_str()) {
                let (body, ok) = execute_web_tool(&tc.name, &tc.arguments).await;
                (body, None, ok)
            } else {
                (format!("Tool '{}' is not permitted in Vexel read-only mode.", tc.name), None, false)
            };
            let duration_ms = tool_started.elapsed().as_millis() as u64;
            let end_summary = if ok {
                summary
            } else {
                let err_hint: String = text.chars().filter(|c| !c.is_control()).take(88).collect();
                if err_hint.is_empty() { summary } else { err_hint }
            };
            emit(json!({ "requestId": req_id, "kind": "tool_end", "callId": tc.id, "name": tc.name, "ok": ok, "summary": end_summary, "durationMs": duration_ms }));
            conv.push(LlmMessage::ToolResult { call_id: tc.id, name: tc.name, text, image_base64: img });
        }
    }

    emit(json!({ "requestId": req_id, "kind": "done" }));
    Ok(())
}

pub async fn test_provider_connection(mut cfg: AiChatConfig, api_key: Option<String>) -> Result<(u64, String), ApiError> {
    let base_url = resolve_effective_base_url(&cfg)?;
    cfg.max_tokens = 32;
    cfg.reasoning_effort = ReasoningEffort::Auto;
    let started = std::time::Instant::now();
    let cancelled = AtomicBool::new(false);
    let msgs = vec![LlmMessage::User { text: "Reply with OK".into(), image_base64: None }];
    let out = invoke_provider_turn(&cfg, &base_url, api_key.as_deref(), "Reply briefly with OK.", &msgs, None, &cancelled, |_| {}).await?;
    let rtt_ms = started.elapsed().as_millis() as u64;
    let preview: String = out.text.trim().chars().take(60).collect();
    Ok((rtt_ms, if preview.is_empty() { "OK".into() } else { preview }))
}
