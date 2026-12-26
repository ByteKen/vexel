use crate::domain::chat::{AiProviderId, LlmMessage, LlmTurnOutput};
use crate::use_cases::chat_plan_steps::ChatPlanStep;

pub const MAX_AUTO_CONTINUES: u8 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IncompleteTurnReason {
    EmptyPostTool,
    TruncatedOutput,
    MidPlanDeferral,
    MidPlanStreamDrop,
    LeakedRawToolCall,
}

/// Normalizes hallucinated dotted tool prefixes (e.g. `update_plan.update_plan` -> `update_plan`).
pub fn normalize_tool_name(raw: &str) -> &str {
    let trimmed = raw.trim();
    trimmed.rsplit('.').next().filter(|s| !s.is_empty()).unwrap_or(trimmed)
}

/// Detects raw XML/pseudo tool-call markup leaked into visible assistant text outside code fences.
pub fn has_leaked_tool_call_markup(text: &str) -> bool {
    let mut in_fence = false;
    for line in text.lines() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence { continue; }
        let lower = line.to_ascii_lowercase();
        if lower.contains("<atem:function_calls")
            || lower.contains("<function_calls")
            || lower.contains("<tool_call>")
            || lower.contains("<|tool_call|>")
            || lower.contains("<atem:invoke ")
            || lower.contains("<invoke name=")
        {
            return true;
        }
    }
    false
}

/// Appends a final-round instruction when tools are disabled so local models don't leak raw tool XML.
pub fn append_final_round_notice(conv: &mut Vec<LlmMessage>) {
    let note = "Tool-call budget reached for this turn. Do NOT call any more tools or output XML tags like <atem:function_calls> — deliver your complete final answer now.";
    if let Some(LlmMessage::ToolResult { text, .. }) = conv.last_mut() {
        text.push_str("\n\n");
        text.push_str(note);
    } else {
        conv.push(LlmMessage::User { text: note.into(), image_base64: None });
    }
}

pub fn has_unfinished_plan_steps(steps: Option<&[ChatPlanStep]>) -> bool {
    steps.is_some_and(|list| list.iter().any(|s| s.status != "done" && s.status != "skipped"))
}

pub fn format_update_plan_ack(steps: &[ChatPlanStep]) -> String {
    if steps.iter().any(|s| s.status != "done" && s.status != "skipped") {
        "Plan updated in UI. Continue executing your active step and complete the remaining steps before ending your response.".into()
    } else {
        "Plan updated in UI. Deliver your final response now.".into()
    }
}

pub fn is_truncated_finish_reason(reason: Option<&str>) -> bool {
    let Some(r) = reason else { return false };
    matches!(
        r.trim().to_ascii_lowercase().as_str(),
        "length" | "max_tokens" | "max_output_tokens" | "stream_eof"
    )
}

fn is_unfinished_preamble(trimmed: &str) -> bool {
    if trimmed.is_empty() || trimmed.contains("```") || trimmed.chars().count() > 420 {
        return false;
    }
    trimmed.ends_with(':') || trimmed.ends_with("...") || trimmed.ends_with('…')
}

pub fn has_unclosed_code_fence(text: &str) -> bool {
    let count = text
        .lines()
        .filter(|line| line.trim_start().starts_with("```"))
        .count();
    count % 2 == 1
}

/// Detects premature turn termination when no tool calls were returned.
pub fn detect_incomplete_turn(
    turn: &LlmTurnOutput,
    provider: AiProviderId,
    round: usize,
    has_unfinished_plan: bool,
    unclosed_fence: bool,
) -> Option<IncompleteTurnReason> {
    if !turn.tool_calls.is_empty() {
        return None;
    }
    let trimmed = turn.text.trim();
    if round > 0 && trimmed.is_empty() {
        return Some(IncompleteTurnReason::EmptyPostTool);
    }
    if has_leaked_tool_call_markup(trimmed) {
        return Some(IncompleteTurnReason::LeakedRawToolCall);
    }
    if is_truncated_finish_reason(turn.finish_reason.as_deref()) || unclosed_fence {
        return Some(IncompleteTurnReason::TruncatedOutput);
    }
    if has_unfinished_plan && is_unfinished_preamble(trimmed) {
        return Some(IncompleteTurnReason::MidPlanDeferral);
    }
    if has_unfinished_plan
        && provider != AiProviderId::Ollama
        && turn.finish_reason.is_none()
        && !trimmed.contains("```")
        && trimmed.chars().count() < 420
    {
        return Some(IncompleteTurnReason::MidPlanStreamDrop);
    }
    None
}

pub fn continuation_prompt_for(reason: IncompleteTurnReason) -> &'static str {
    match reason {
        IncompleteTurnReason::EmptyPostTool => {
            "Your previous tool call succeeded, but you did not send a response yet. Continue executing your active step and deliver the complete result now."
        }
        IncompleteTurnReason::TruncatedOutput => {
            "Your previous response was cut off mid-output. Continue directly from where you stopped without repeating earlier text."
        }
        IncompleteTurnReason::MidPlanDeferral | IncompleteTurnReason::MidPlanStreamDrop => {
            "You stopped before completing your planned steps. Continue directly from where you left off and deliver the full remaining result now without repeating earlier text."
        }
        IncompleteTurnReason::LeakedRawToolCall => {
            "Your previous message printed raw XML tool-call markup instead of delivering your final answer. Do NOT emit <atem:function_calls> or XML tool tags — deliver your complete final response directly now."
        }
    }
}

/// Appends the continuation cue to `conv` while keeping strict role alternation across all providers.
pub fn apply_continuation_to_conversation(
    conv: &mut Vec<LlmMessage>,
    turn_text: String,
    reason: IncompleteTurnReason,
) -> bool {
    let prompt = continuation_prompt_for(reason);
    if turn_text.trim().is_empty() {
        if let Some(LlmMessage::ToolResult { text, .. }) = conv.last_mut() {
            text.push_str("\n\n");
            text.push_str(prompt);
            return false;
        }
        conv.push(LlmMessage::User { text: prompt.into(), image_base64: None });
        return false;
    }
    let needs_sep = !matches!(reason, IncompleteTurnReason::TruncatedOutput) && !turn_text.ends_with('\n');
    conv.push(LlmMessage::Assistant { text: turn_text, tool_calls: Vec::new() });
    conv.push(LlmMessage::User { text: prompt.into(), image_base64: None });
    needs_sep
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(text: &str, finish_reason: Option<&str>) -> LlmTurnOutput {
        LlmTurnOutput {
            text: text.into(),
            tool_calls: Vec::new(),
            finish_reason: finish_reason.map(str::to_string),
        }
    }

    #[test]
    fn catches_empty_post_tool_truncation_and_mid_plan_deferral() {
        assert_eq!(
            detect_incomplete_turn(&turn("", Some("stop")), AiProviderId::Openrouter, 2, true, false),
            Some(IncompleteTurnReason::EmptyPostTool)
        );
        assert_eq!(
            detect_incomplete_turn(&turn("partial code", Some("length")), AiProviderId::Openrouter, 1, false, false),
            Some(IncompleteTurnReason::TruncatedOutput)
        );
        assert_eq!(
            detect_incomplete_turn(&turn("cut off", Some("MAX_TOKENS")), AiProviderId::Gemini, 0, false, false),
            Some(IncompleteTurnReason::TruncatedOutput)
        );
        let unclosed_pine = "Built script:\n```pine\n//@version=5\nindicator(\"GOLD\")\nplot(close)";
        assert!(has_unclosed_code_fence(unclosed_pine));
        assert_eq!(
            detect_incomplete_turn(&turn(unclosed_pine, Some("stop")), AiProviderId::Openrouter, 1, false, true),
            Some(IncompleteTurnReason::TruncatedOutput)
        );
        assert_eq!(
            detect_incomplete_turn(
                &turn("Got it — Indicator only, ICT/FVG. Building that now, tuned for GOLD 15m:", Some("stop")),
                AiProviderId::Openrouter,
                2,
                true,
                false,
            ),
            Some(IncompleteTurnReason::MidPlanDeferral)
        );
        assert_eq!(
            detect_incomplete_turn(&turn("Building that now", None), AiProviderId::Openrouter, 2, true, false),
            Some(IncompleteTurnReason::MidPlanStreamDrop)
        );
    }

    #[test]
    fn allows_completed_answers_even_without_final_plan_update() {
        let full_code = "Here is the script:\n```pine\n//@version=5\nindicator(\"GOLD\")\nplot(close)\n```";
        assert!(!has_unclosed_code_fence(full_code));
        assert_eq!(detect_incomplete_turn(&turn(full_code, Some("stop")), AiProviderId::Openrouter, 2, true, false), None);
        assert_eq!(detect_incomplete_turn(&turn("Yes, alive and ready.", Some("stop")), AiProviderId::Openrouter, 0, false, false), None);
        assert_eq!(detect_incomplete_turn(&turn("Short local reply.", None), AiProviderId::Ollama, 1, true, false), None);
    }

    #[test]
    fn empty_post_tool_continuation_appends_to_last_tool_result_for_valid_roles() {
        let mut conv = vec![LlmMessage::ToolResult {
            call_id: "c1".into(), name: "update_plan".into(), text: "Plan updated in UI.".into(), image_base64: None,
        }];
        assert!(!apply_continuation_to_conversation(&mut conv, String::new(), IncompleteTurnReason::EmptyPostTool));
        assert_eq!(conv.len(), 1);
        match &conv[0] {
            LlmMessage::ToolResult { text, .. } => assert!(text.contains("did not send a response yet")),
            _ => panic!("expected ToolResult"),
        }
    }

    #[test]
    fn detects_stream_eof_leaked_xml_tools_and_normalizes_dotted_names() {
        assert_eq!(normalize_tool_name("update_plan.update_plan"), "update_plan");
        assert_eq!(normalize_tool_name("functions.validate_pine_script"), "validate_pine_script");
        assert_eq!(detect_incomplete_turn(&turn("partial", Some("stream_eof")), AiProviderId::Custom, 1, false, false), Some(IncompleteTurnReason::TruncatedOutput));
        let leaked = "Validating now.\n<atem:function_calls>\n<atem:invoke name=\"update_plan.update_plan\"></atem:invoke>\n</atem:function_calls>";
        assert_eq!(detect_incomplete_turn(&turn(leaked, Some("stop")), AiProviderId::Custom, 4, true, false), Some(IncompleteTurnReason::LeakedRawToolCall));
        assert!(!has_leaked_tool_call_markup("```xml\n<tool_call>example</tool_call>\n```"));
    }
}
