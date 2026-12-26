use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use serde_json::{json, Value};
use crate::adapters::llm_anthropic::stream_anthropic_turn;
use crate::adapters::llm_gemini::stream_gemini_turn;
use crate::adapters::llm_http::LlmStreamChunk;
use crate::adapters::llm_openai::stream_openai_turn;
use crate::adapters::mcp_server::McpDeps;
use crate::adapters::mcp_tools::{handle_tool_call_with_source, tool_definitions};
use crate::adapters::web_research::{execute_web_tool, web_tool_definitions};
use crate::domain::chat::{
    resolve_effective_base_url, AiChatConfig, AiProviderId, ChatSendRequest, LlmMessage,
    LlmTurnOutput, ReasoningEffort,
};
use crate::domain::market::ApiError;
pub use crate::use_cases::agent_prompts::build_chat_system_prompt;
use crate::use_cases::chat_loop_tool::{execute_start_backtest_loop, start_backtest_loop_tool_definition, summarize_loop_args};
use crate::use_cases::chat_plan_steps::{parse_plan_update, update_plan_tool_definition, ChatPlanStep};
use crate::use_cases::chat_questions::{ask_user_questions_tool_definition, execute_ask_user_questions, PendingQuestionBroker};
use crate::use_cases::chat_turn_guard::{
    append_final_round_notice, apply_continuation_to_conversation, detect_incomplete_turn, format_update_plan_ack,
    has_unclosed_code_fence, has_unfinished_plan_steps, normalize_tool_name, MAX_AUTO_CONTINUES,
};
use crate::use_cases::chat_watch::{execute_suggest_watch, suggest_watch_tool_definition, summarize_watch_args};
use crate::use_cases::web_guard::host_label;

const MAX_TOOL_ROUNDS: usize = 16;
const ALLOWED_TOOLS: &[&str] = &[
    "get_market_context", "get_pinned_drawings", "capture_chart_snapshot", "propose_ghost_setup", "get_session_window_stats",
    "get_volume_profile", "draw_chart_plan", "get_trade_history_analytics", "validate_pine_script", "get_multi_symbol_context", "get_economic_calendar",
];
const WEB_TOOLS: &[&str] = &["search_web", "fetch_webpage"];
fn strip_data_url_prefix(raw: &str) -> String { raw.split(',').nth(1).unwrap_or(raw).trim().to_string() }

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
    let s = |k: &str| args.get(k).and_then(Value::as_str);
    match name {
        "get_market_context" | "get_volume_profile" | "validate_pine_script" => format!("{} {}", s("symbol").unwrap_or(fallback_sym), s("timeframe").unwrap_or(fallback_tf)),
        "get_pinned_drawings" | "capture_chart_snapshot" => s("symbol").unwrap_or(fallback_sym).to_string(),
        "propose_ghost_setup" => format!("{} {} @ {}", s("symbol").unwrap_or(fallback_sym), s("side").unwrap_or(""), args.get("entry").and_then(Value::as_f64).map(|v| format!("{v}")).unwrap_or_default()).trim().to_string(),
        "get_session_window_stats" => format!("{} {}-{}", s("symbol").unwrap_or(fallback_sym), s("start_hhmm").or_else(|| s("startHhmm")).unwrap_or(""), s("end_hhmm").or_else(|| s("endHhmm")).unwrap_or("")).trim().to_string(),
        "draw_chart_plan" => s("title").unwrap_or(fallback_sym).chars().take(42).collect(),
        "get_trade_history_analytics" => format!("{} ({}d)", s("symbol").unwrap_or("All"), args.get("days").and_then(Value::as_u64).unwrap_or(90)),
        "get_multi_symbol_context" => args.get("symbols").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" vs ")).unwrap_or_default(),
        "get_economic_calendar" => format!("{} {}", s("week").unwrap_or("this"), s("impact").unwrap_or("med+")),
        "suggest_watch" => summarize_watch_args(args, fallback_sym, fallback_tf),
        "start_backtest_loop" => summarize_loop_args(args, fallback_sym, fallback_tf),
        "search_web" => s("query").unwrap_or("").chars().take(42).collect(),
        "fetch_webpage" => { let u = s("url").unwrap_or(""); host_label(u).unwrap_or_else(|| u.chars().take(36).collect()) }
        "ask_user_questions" => {
            let n = args.get("questions").and_then(Value::as_array).map(|a| a.len()).unwrap_or(0);
            if n > 0 { format!("{n} question{}", if n == 1 { "" } else { "s" }) } else { "Clarifying".into() }
        }
        _ => String::new(),
    }
}

pub(crate) async fn invoke_provider_turn<F>(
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

pub async fn run_chat_agent_turn<E: Fn(Value) + Send + Sync + 'static>(
    deps: Arc<McpDeps>, questions: Arc<PendingQuestionBroker>, cfg: AiChatConfig, api_key: Option<String>,
    req: ChatSendRequest, cancelled: Arc<AtomicBool>, emit: E,
) -> Result<(), ApiError> {
    let emit = Arc::new(emit);
    let base_url = resolve_effective_base_url(&cfg)?;
    let system_prompt = build_chat_system_prompt(&cfg, &req);
    let tools_val = cfg.enable_tools.then(|| {
        let mut list = tool_definitions().as_array().cloned().unwrap_or_default();
        if cfg.enable_web_search { list.extend(web_tool_definitions()); }
        list.push(ask_user_questions_tool_definition());
        list.push(suggest_watch_tool_definition());
        list.push(start_backtest_loop_tool_definition());
        list.push(update_plan_tool_definition());
        Value::Array(list)
    });

    let mut conv: Vec<LlmMessage> = req.messages.iter().filter(|m| !m.content.trim().is_empty()).map(|m| {
        if m.role.eq_ignore_ascii_case("assistant") { LlmMessage::Assistant { text: m.content.clone(), tool_calls: Vec::new() } }
        else { LlmMessage::User { text: m.content.clone(), image_base64: m.image_base64.as_deref().map(strip_data_url_prefix) } }
    }).collect();
    if let Some(png) = req.attach_chart_png.as_deref().filter(|s| !s.trim().is_empty()) {
        if let Some(LlmMessage::User { image_base64, .. }) = conv.last_mut() { *image_base64 = Some(strip_data_url_prefix(png)); }
    }
    if conv.is_empty() { return Err(ApiError::new("AI_EMPTY_PROMPT", "Enter a message to send to the Chat Agent.")); }

    let req_id = req.request_id.clone();
    let mut active_plan: Option<Vec<ChatPlanStep>> = None;
    let mut emitted_text = String::new();
    let mut auto_continues = 0_u8;
    for round in 0..MAX_TOOL_ROUNDS {
        if cancelled.load(Ordering::Relaxed) { return Err(ApiError::new("AI_CANCELLED", "Generation stopped.")); }
        let is_final_round = round + 1 == MAX_TOOL_ROUNDS;
        if is_final_round && round > 0 { append_final_round_notice(&mut conv); }
        let tools_arg = if !is_final_round { tools_val.as_ref() } else { None };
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

        emitted_text.push_str(&turn.text);
        if turn.tool_calls.is_empty() {
            let unfinished = has_unfinished_plan_steps(active_plan.as_deref());
            if let Some(reason) = detect_incomplete_turn(&turn, cfg.provider, round, unfinished, has_unclosed_code_fence(&emitted_text)) {
                if auto_continues < MAX_AUTO_CONTINUES && round + 1 < MAX_TOOL_ROUNDS {
                    auto_continues += 1;
                    if apply_continuation_to_conversation(&mut conv, turn.text, reason) {
                        emitted_text.push_str("\n\n"); emit(json!({ "requestId": req_id, "kind": "delta", "text": "\n\n" }));
                    }
                    continue;
                }
                emit(json!({ "requestId": req_id, "kind": "done", "incomplete": true })); return Ok(());
            }
            emit(json!({ "requestId": req_id, "kind": "done" })); return Ok(());
        }
        if !turn.text.is_empty() {
            emitted_text.push_str("\n\n"); emit(json!({ "requestId": req_id, "kind": "delta", "text": "\n\n" }));
        }
        conv.push(LlmMessage::Assistant { text: turn.text, tool_calls: turn.tool_calls.clone() });

        for tc in turn.tool_calls {
            if cancelled.load(Ordering::Relaxed) { return Err(ApiError::new("AI_CANCELLED", "Generation stopped.")); }
            let tool_name = normalize_tool_name(&tc.name).to_string();
            if tool_name == "update_plan" {
                let text = match parse_plan_update(&tc.arguments) {
                    Ok(parsed) => {
                        emit(json!({ "requestId": req_id, "kind": "plan_update", "steps": parsed.steps, "focus": parsed.focus }));
                        let ack = format_update_plan_ack(&parsed.steps);
                        active_plan = Some(parsed.steps);
                        ack
                    }
                    Err(err) => err,
                };
                conv.push(LlmMessage::ToolResult { call_id: tc.id, name: tool_name, text, image_base64: None });
                continue;
            }
            let summary = summarize_tool_args(&tool_name, &tc.arguments, &req.symbol, &req.timeframe);
            emit(json!({ "requestId": req_id, "kind": "tool_start", "callId": tc.id, "name": tool_name, "summary": summary }));

            let tool_started = std::time::Instant::now();
            let (text, img, ok, custom_summary) = if tool_name == "ask_user_questions" {
                let (t, sum, success) = execute_ask_user_questions(&questions, &req_id, &tc.id, &tc.arguments, &cancelled, emit.as_ref()).await?;
                (t, None, success, Some(sum))
            } else if tool_name == "suggest_watch" {
                let (t, sum, success) = execute_suggest_watch(&req_id, &tc.id, &tc.arguments, &req.symbol, &req.timeframe, emit.as_ref());
                (t, None, success, Some(sum))
            } else if tool_name == "start_backtest_loop" {
                let (t, sum, success) = execute_start_backtest_loop(&req_id, &tc.id, &tc.arguments, &req.symbol, &req.timeframe, emit.as_ref());
                (t, None, success, Some(sum))
            } else if ALLOWED_TOOLS.contains(&tool_name.as_str()) {
                let (t, i, success) = extract_tool_result_parts(&handle_tool_call_with_source(&deps, &tool_name, &tc.arguments, req.chart_tz_offset_min, "ai-chat").await);
                (t, i, success, None)
            } else if cfg.enable_web_search && WEB_TOOLS.contains(&tool_name.as_str()) {
                let (body, success) = execute_web_tool(&tool_name, &tc.arguments).await;
                (body, None, success, None)
            } else {
                (format!("Tool '{}' is not permitted in Tavi read-only mode.", tool_name), None, false, None)
            };
            let duration_ms = tool_started.elapsed().as_millis() as u64;
            if tool_name == "propose_ghost_setup" && ok {
                if let Some(prop) = serde_json::from_str::<Value>(&text).ok().and_then(|v| v.get("ghost").cloned()) {
                    emit(json!({ "requestId": req_id, "kind": "ticket_suggestion", "callId": tc.id, "proposal": prop }));
                }
            } else if tool_name == "draw_chart_plan" && ok {
                if let Some(plan) = serde_json::from_str::<Value>(&text).ok().and_then(|v| v.get("plan").cloned()) {
                    emit(json!({ "requestId": req_id, "kind": "chart_plan", "callId": tc.id, "plan": plan }));
                }
            }
            let end_summary = custom_summary.unwrap_or_else(|| if ok { summary } else {
                let h: String = text.chars().filter(|c| !c.is_control()).take(88).collect();
                if h.is_empty() { summary } else { h }
            });
            emit(json!({ "requestId": req_id, "kind": "tool_end", "callId": tc.id, "name": tool_name, "ok": ok, "summary": end_summary, "durationMs": duration_ms }));
            if tool_name == "start_backtest_loop" && ok { return Ok(()); }
            conv.push(LlmMessage::ToolResult { call_id: tc.id, name: tool_name, text, image_base64: img });
        }
    }
    emit(json!({ "requestId": req_id, "kind": "done" }));
    Ok(())
}

pub async fn test_provider_connection(mut cfg: AiChatConfig, api_key: Option<String>) -> Result<(u64, String), ApiError> {
    let base_url = resolve_effective_base_url(&cfg)?;
    cfg.max_tokens = 32; cfg.reasoning_effort = ReasoningEffort::Auto;
    let started = std::time::Instant::now(); let cancelled = AtomicBool::new(false);
    let msgs = vec![LlmMessage::User { text: "Reply with OK".into(), image_base64: None }];
    let out = invoke_provider_turn(&cfg, &base_url, api_key.as_deref(), "Reply briefly with OK.", &msgs, None, &cancelled, |_| {}).await?;
    let preview: String = out.text.trim().chars().take(60).collect();
    Ok((started.elapsed().as_millis() as u64, if preview.is_empty() { "OK".into() } else { preview }))
}
