use crate::domain::chat::{AiProviderId, LlmMessage, LlmTurnOutput};
use crate::use_cases::chat_plan_steps::ChatPlanStep;

pub const MAX_AUTO_CONTINUES: u8 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IncompleteTurnReason {
    EmptyPostTool,
    TruncatedOutput,
    MidPlanDeferral,
    MidPlanStreamDrop,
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
        "length" | "max_tokens" | "max_output_tokens"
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
    if is_truncated_finish_reason(turn.finish_reason.as_deref()) || unclosed_fence {
        return Some(IncompleteTurnReason::TruncatedOutput);
    }
    if has_unfinished_plan && is_unfinished_preamble(trimmed) {
        return Some(IncompleteTurnReason::MidPlanDeferral);
    }
    let is_local = matches!(provider, AiProviderId::Ollama | AiProviderId::Custom);
    if has_unfinished_plan
        && !is_local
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
        assert_eq!(
            detect_incomplete_turn(&turn(full_code, Some("stop")), AiProviderId::Openrouter, 2, true, false),
            None
        );
        assert_eq!(
            detect_incomplete_turn(&turn("Yes, alive and ready.", Some("stop")), AiProviderId::Openrouter, 0, false, false),
            None
        );
        assert_eq!(
            detect_incomplete_turn(&turn("Short local reply.", None), AiProviderId::Ollama, 1, true, false),
            None
        );
    }

    #[test]
    fn empty_post_tool_continuation_appends_to_last_tool_result_for_valid_roles() {
        let mut conv = vec![LlmMessage::ToolResult {
            call_id: "c1".into(),
            name: "update_plan".into(),
            text: "Plan updated in UI.".into(),
            image_base64: None,
        }];
        let sep = apply_continuation_to_conversation(&mut conv, String::new(), IncompleteTurnReason::EmptyPostTool);
        assert!(!sep);
        assert_eq!(conv.len(), 1);
        match &conv[0] {
            LlmMessage::ToolResult { text, .. } => assert!(text.contains("did not send a response yet")),
            _ => panic!("expected ToolResult"),
        }
    }
}
