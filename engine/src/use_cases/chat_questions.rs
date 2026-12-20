use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::oneshot;
use crate::domain::market::ApiError;

const QUESTION_TIMEOUT: Duration = Duration::from_secs(600);
const MAX_QUESTIONS: usize = 4;
const MIN_OPTIONS: usize = 2;
const MAX_OPTIONS: usize = 6;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatQuestionOption {
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default)]
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatQuestionItem {
    pub id: String,
    pub prompt: String,
    #[serde(default)]
    pub multi_select: bool,
    #[serde(default = "default_true")]
    pub allow_other: bool,
    pub options: Vec<ChatQuestionOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatQuestionPrompt { pub title: String, pub questions: Vec<ChatQuestionItem> }

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatQuestionAnswer {
    pub question_id: String,
    #[serde(default)]
    pub selected: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub other_text: Option<String>,
    #[serde(default)]
    pub skipped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatQuestionSubmission {
    pub request_id: String,
    pub call_id: String,
    #[serde(default)]
    pub skipped_all: bool,
    #[serde(default)]
    pub answers: Vec<ChatQuestionAnswer>,
}

fn default_true() -> bool { true }

pub fn ask_user_questions_tool_definition() -> Value {
    json!({
        "name": "ask_user_questions",
        "description": "Optional read-only UI tool: presents 1–4 concise multiple-choice clarifying questions inline in Vexel's chat when the user's request is genuinely ambiguous or has meaningful preference forks. Returns selected choices or custom text answers, or skipped status.",
        "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
        "inputSchema": {
            "type": "object",
            "required": ["questions"],
            "properties": {
                "title": { "type": "string", "description": "Optional short card heading (default: 'A few quick questions')." },
                "questions": {
                    "type": "array", "minItems": 1, "maxItems": MAX_QUESTIONS,
                    "items": {
                        "type": "object", "required": ["prompt", "options"],
                        "properties": {
                            "id": { "type": "string" }, "prompt": { "type": "string" },
                            "multi_select": { "type": "boolean" }, "allow_other": { "type": "boolean" },
                            "options": {
                                "type": "array", "minItems": MIN_OPTIONS, "maxItems": MAX_OPTIONS,
                                "items": {
                                    "type": "object", "required": ["label"],
                                    "properties": { "label": { "type": "string" }, "description": { "type": "string" }, "recommended": { "type": "boolean" } }
                                }
                            }
                        }
                    }
                }
            }
        }
    })
}

pub fn parse_question_prompt(args: &Value) -> Result<ChatQuestionPrompt, String> {
    let title = args.get("title").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
        .unwrap_or("A few quick questions").chars().take(64).collect();
    let raw_qs = args.get("questions").and_then(Value::as_array)
        .ok_or_else(|| "ask_user_questions requires a `questions` array.".to_string())?;
    if raw_qs.is_empty() { return Err("`questions` must contain at least 1 question.".into()); }

    let mut questions = Vec::new();
    for (idx, item) in raw_qs.iter().take(MAX_QUESTIONS).enumerate() {
        let prompt = item.get("prompt").and_then(Value::as_str).map(str::trim).unwrap_or("");
        if prompt.is_empty() { return Err(format!("Question {} is missing a prompt.", idx + 1)); }
        let id = item.get("id").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty())
            .map(str::to_string).unwrap_or_else(|| format!("q{}", idx + 1));
        let multi_select = item.get("multi_select").or_else(|| item.get("multiSelect")).and_then(Value::as_bool).unwrap_or(false);
        let allow_other = item.get("allow_other").or_else(|| item.get("allowOther")).and_then(Value::as_bool).unwrap_or(true);
        let raw_opts = item.get("options").and_then(Value::as_array)
            .ok_or_else(|| format!("Question {} is missing `options`.", idx + 1))?;
        let mut options = Vec::new();
        for opt in raw_opts.iter().take(MAX_OPTIONS) {
            let label = opt.get("label").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if label.is_empty() { continue; }
            let description = opt.get("description").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
            let recommended = opt.get("recommended").and_then(Value::as_bool).unwrap_or(false);
            options.push(ChatQuestionOption { label: label.into(), description, recommended });
        }
        if options.len() < MIN_OPTIONS {
            return Err(format!("Question {} needs at least {MIN_OPTIONS} valid options.", idx + 1));
        }
        questions.push(ChatQuestionItem { id, prompt: prompt.into(), multi_select, allow_other, options });
    }
    Ok(ChatQuestionPrompt { title, questions })
}

pub fn format_submission_summary(sub: &ChatQuestionSubmission, total: usize) -> (String, String) {
    let payload = json!({
        "status": if sub.skipped_all { "skipped" } else { "answered" },
        "skippedAll": sub.skipped_all,
        "answers": sub.answers,
    });
    let summary = if sub.skipped_all {
        "Skipped".into()
    } else {
        let answered = sub.answers.iter().filter(|a| !a.skipped && (!a.selected.is_empty() || a.other_text.as_deref().is_some_and(|t| !t.trim().is_empty()))).count();
        format!("Answered {answered}/{total}")
    };
    (payload.to_string(), summary)
}

#[derive(Default)]
pub struct PendingQuestionBroker {
    pending: Mutex<HashMap<String, (String, oneshot::Sender<ChatQuestionSubmission>)>>,
}

impl PendingQuestionBroker {
    pub fn register(&self, request_id: &str, call_id: &str) -> oneshot::Receiver<ChatQuestionSubmission> {
        let (tx, rx) = oneshot::channel();
        if let Ok(mut map) = self.pending.lock() { map.insert(call_id.to_string(), (request_id.to_string(), tx)); }
        rx
    }
    pub fn submit(&self, sub: ChatQuestionSubmission) -> bool {
        let tx = if let Ok(mut map) = self.pending.lock() {
            match map.get(&sub.call_id) {
                Some((rid, _)) if rid == &sub.request_id => map.remove(&sub.call_id).map(|(_, s)| s),
                _ => None,
            }
        } else { None };
        tx.is_some_and(|sender| sender.send(sub).is_ok())
    }
    pub fn cancel_request(&self, request_id: &str) {
        if let Ok(mut map) = self.pending.lock() { map.retain(|_, (rid, _)| rid != request_id); }
    }
    pub fn remove(&self, call_id: &str) {
        if let Ok(mut map) = self.pending.lock() { map.remove(call_id); }
    }
}

pub async fn execute_ask_user_questions<E: Fn(Value) + Send + Sync>(
    broker: &PendingQuestionBroker, req_id: &str, call_id: &str, args: &Value, cancelled: &AtomicBool, emit: &E,
) -> Result<(String, String, bool), ApiError> {
    let parsed = match parse_question_prompt(args) {
        Ok(p) => p,
        Err(err) => return Ok((err, "Invalid questions".into(), false)),
    };
    let total = parsed.questions.len();
    let rx = broker.register(req_id, call_id);
    emit(json!({ "requestId": req_id, "kind": "question_prompt", "callId": call_id, "prompt": parsed }));
    let emit_skipped = || {
        let fallback = ChatQuestionSubmission { request_id: req_id.into(), call_id: call_id.into(), skipped_all: true, answers: Vec::new() };
        emit(json!({ "requestId": req_id, "kind": "question_resolved", "callId": call_id, "submission": fallback }));
    };
    match tokio::time::timeout(QUESTION_TIMEOUT, rx).await {
        Ok(Ok(sub)) => {
            emit(json!({ "requestId": req_id, "kind": "question_resolved", "callId": call_id, "submission": sub }));
            let (text, summary) = format_submission_summary(&sub, total);
            Ok((text, summary, true))
        }
        Ok(Err(_)) if cancelled.load(Ordering::Relaxed) => Err(ApiError::new("AI_CANCELLED", "Generation stopped.")),
        Ok(Err(_)) => { emit_skipped(); Ok((json!({ "status": "skipped", "note": "Proceed with sensible defaults." }).to_string(), "Skipped".into(), true)) }
        Err(_) => {
            broker.remove(call_id);
            emit_skipped();
            Ok((json!({ "status": "timeout", "note": "User did not answer in time; proceed with sensible defaults." }).to_string(), "Timed out".into(), true))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_clamped_questions_and_rejects_underpopulated_options() {
        let def = ask_user_questions_tool_definition();
        assert_eq!(def.get("name").and_then(Value::as_str), Some("ask_user_questions"));
        assert_eq!(def.pointer("/inputSchema/type").and_then(Value::as_str), Some("object"));
        assert_eq!(def.pointer("/annotations/readOnlyHint").and_then(Value::as_bool), Some(true));
        let ok = parse_question_prompt(&json!({
            "questions": [{
                "prompt": "Direction?",
                "multiSelect": true,
                "options": [{ "label": "Both", "recommended": true }, { "label": "Long" }]
            }]
        })).expect("valid");
        assert_eq!(ok.title, "A few quick questions");
        assert!(ok.questions[0].multi_select);
        assert!(ok.questions[0].allow_other);
        assert!(parse_question_prompt(&json!({ "questions": [{ "prompt": "Solo?", "options": [{ "label": "Only" }] }] })).is_err());
    }

    #[tokio::test]
    async fn broker_delivers_matching_submission_and_wakes_on_cancel() {
        let broker = PendingQuestionBroker::default();
        let rx = broker.register("req-1", "call-1");
        let wrong = ChatQuestionSubmission { request_id: "req-2".into(), call_id: "call-1".into(), skipped_all: true, answers: vec![] };
        assert!(!broker.submit(wrong));
        let right = ChatQuestionSubmission {
            request_id: "req-1".into(), call_id: "call-1".into(), skipped_all: false,
            answers: vec![ChatQuestionAnswer { question_id: "q1".into(), selected: vec!["Both".into()], other_text: None, skipped: false }],
        };
        assert!(broker.submit(right.clone()));
        assert_eq!(rx.await.unwrap(), right);
        let rx2 = broker.register("req-9", "call-9");
        broker.cancel_request("req-9");
        assert!(rx2.await.is_err());
    }
}
