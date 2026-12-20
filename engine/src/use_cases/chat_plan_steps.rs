use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const MAX_PLAN_STEPS: usize = 6;
const MAX_TITLE_CHARS: usize = 72;
const MAX_FOCUS_CHARS: usize = 72;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatPlanStep {
    pub id: String,
    pub title: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedPlanUpdate {
    pub steps: Vec<ChatPlanStep>,
    pub focus: Option<String>,
}

pub fn update_plan_tool_definition() -> Value {
    json!({
        "name": "update_plan",
        "description": "Optional read-only UI checklist tool showing the user your live step-by-step progress. Use on multi-step tasks (3+ actions); skip for simple 1–2 step replies. Always send the full ordered list (2–6 short imperative titles). Call `update_plan` IN PARALLEL alongside the first tool call of each step (marking the finished step `done` and the next step `in_progress` in the same call) so it adds zero extra turn latency. Optionally include `focus` (3–8 present-participle words) for the live status line. Never end your turn right after calling `update_plan` — continue executing until the user's request is fulfilled.",
        "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
        "inputSchema": {
            "type": "object",
            "required": ["steps"],
            "properties": {
                "focus": {
                    "type": "string",
                    "description": "Optional concise present-participle status phrase (3–8 words) describing your current activity."
                },
                "steps": {
                    "type": "array", "minItems": 1, "maxItems": MAX_PLAN_STEPS,
                    "items": {
                        "type": "object", "required": ["title", "status"],
                        "properties": {
                            "title": { "type": "string", "description": "Short imperative step title (2–6 words)." },
                            "status": { "type": "string", "enum": ["pending", "in_progress", "done", "skipped"] }
                        }
                    }
                }
            }
        }
    })
}

fn normalize_status(raw: &str) -> &'static str {
    match raw.trim().to_ascii_lowercase().as_str() {
        "done" | "completed" | "complete" => "done",
        "in_progress" | "running" | "active" => "in_progress",
        "skipped" | "skip" => "skipped",
        _ => "pending",
    }
}

pub fn parse_plan_update(args: &Value) -> Result<ParsedPlanUpdate, String> {
    let raw = args
        .get("steps")
        .and_then(Value::as_array)
        .ok_or_else(|| "update_plan requires a `steps` array.".to_string())?;
    let mut steps = Vec::new();
    for item in raw.iter().take(MAX_PLAN_STEPS) {
        let title: String = item
            .get("title")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("")
            .chars()
            .take(MAX_TITLE_CHARS)
            .collect();
        if title.is_empty() {
            continue;
        }
        let status = item
            .get("status")
            .and_then(Value::as_str)
            .map(normalize_status)
            .unwrap_or("pending")
            .to_string();
        steps.push(ChatPlanStep { id: format!("plan-{}", steps.len() + 1), title, status });
    }
    if steps.is_empty() {
        return Err("update_plan requires at least 1 step with a non-empty title.".into());
    }
    let focus = args
        .get("focus")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.trim_end_matches(['.', '…']).chars().take(MAX_FOCUS_CHARS).collect());
    Ok(ParsedPlanUpdate { steps, focus })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_normalizes_and_clamps_plan_steps_and_focus() {
        let def = update_plan_tool_definition();
        assert_eq!(def.get("name").and_then(Value::as_str), Some("update_plan"));
        assert_eq!(def.pointer("/inputSchema/type").and_then(Value::as_str), Some("object"));
        assert_eq!(def.pointer("/annotations/readOnlyHint").and_then(Value::as_bool), Some(true));
        assert!(def.pointer("/inputSchema/properties/focus").is_some());

        let parsed = parse_plan_update(&json!({
            "focus": "Inspecting GOLD 15m structure...",
            "steps": [
                { "title": "Check HTF context", "status": "completed" },
                { "title": "Read volume profile", "status": "running" },
                { "title": "Optional web check", "status": "skip" },
                { "title": "Mark levels", "status": "queued" },
                { "title": "Step 5", "status": "pending" },
                { "title": "Step 6", "status": "pending" },
                { "title": "Overflow 7", "status": "pending" },
            ]
        }))
        .expect("valid plan update");
        assert_eq!(parsed.focus.as_deref(), Some("Inspecting GOLD 15m structure"));
        assert_eq!(parsed.steps.len(), 6);
        assert_eq!(parsed.steps[0].status, "done");
        assert_eq!(parsed.steps[1].status, "in_progress");
        assert_eq!(parsed.steps[2].status, "skipped");
        assert_eq!(parsed.steps[3].status, "pending");
        assert!(parse_plan_update(&json!({ "steps": [{ "title": "   ", "status": "done" }] })).is_err());
    }
}
