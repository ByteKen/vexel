use serde::Serialize;
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChatWatchProposal {
    pub id: String,
    pub symbol: String,
    pub timeframe: String,
    pub condition: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub price: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub low: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub high: Option<f64>,
    pub plan: String,
}

pub fn suggest_watch_tool_definition() -> Value {
    json!({
        "name": "suggest_watch",
        "description": "Propose a one-shot candle-close watch for user approval. Does NOT activate automatically — shows a Start watching / Dismiss card. Evaluates strictly on closed bars of the target timeframe (ignoring intrabar wicks) and triggers a single follow-up AI turn in this thread once met. Use when waiting for a specific bar-close confirmation (e.g. close above/below a level or close outside/inside a range).",
        "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
        "inputSchema": {
            "type": "object",
            "required": ["condition", "plan"],
            "properties": {
                "symbol": { "type": "string", "description": "Optional symbol code (defaults to active chart symbol)." },
                "timeframe": { "type": "string", "description": "Optional bar-close timeframe (e.g. 5m, 15m, 30m, 1H, 4H, 1D). Defaults to active chart timeframe." },
                "condition": {
                    "type": "string",
                    "enum": ["closes_above", "closes_below", "closes_outside", "closes_inside"],
                    "description": "Bar-close trigger: use `closes_above`/`closes_below` with `price`, or `closes_outside`/`closes_inside` with `low` and `high`."
                },
                "price": { "type": "number", "description": "Trigger price level for `closes_above` or `closes_below`." },
                "low": { "type": "number", "description": "Lower range boundary for `closes_outside` or `closes_inside`." },
                "high": { "type": "number", "description": "Upper range boundary for `closes_outside` or `closes_inside`." },
                "plan": { "type": "string", "description": "Concise 1-sentence follow-up plan to execute when the bar closes (e.g. 'Check for price acceptance above the range')." }
            }
        }
    })
}

pub fn normalize_watch_timeframe(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.is_empty() {
        return None;
    }
    if s.eq_ignore_ascii_case("mn") || s.eq_ignore_ascii_case("mn1") {
        return Some("1M".into());
    }
    let digits_len = s.bytes().take_while(|b| b.is_ascii_digit()).count();
    if digits_len == 0 || digits_len == s.len() {
        return None;
    }
    let count: u32 = s[..digits_len].parse().ok()?;
    let unit_raw = s[digits_len..].trim();
    let (unit, max) = match unit_raw {
        "m" => ("m", 1440),
        "M" | "mo" | "MO" => ("M", 24),
        "h" | "H" => ("H", 168),
        "d" | "D" => ("D", 365),
        "w" | "W" => ("W", 52),
        _ => return None,
    };
    if count == 0 || count > max {
        return None;
    }
    Some(format!("{count}{unit}"))
}

fn read_positive_f64(args: &Value, keys: &[&str]) -> Option<f64> {
    for k in keys {
        if let Some(v) = args.get(*k).and_then(Value::as_f64) {
            if v.is_finite() && v > 0.0 {
                return Some(v);
            }
        }
    }
    None
}

pub fn parse_watch_suggestion(
    args: &Value,
    fallback_symbol: &str,
    fallback_tf: &str,
    id: String,
) -> Result<ChatWatchProposal, String> {
    let symbol = args
        .get("symbol")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_symbol)
        .to_ascii_uppercase();
    if symbol.is_empty() {
        return Err("suggest_watch requires a valid symbol.".into());
    }

    let raw_tf = args.get("timeframe").and_then(Value::as_str).unwrap_or(fallback_tf);
    let timeframe = normalize_watch_timeframe(raw_tf)
        .or_else(|| normalize_watch_timeframe(fallback_tf))
        .unwrap_or_else(|| "15m".into());

    let cond = args
        .get("condition")
        .and_then(Value::as_str)
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_default();
    let plan: String = args
        .get("plan")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(240)
        .collect();
    if plan.is_empty() {
        return Err("suggest_watch requires a concise non-empty `plan`.".into());
    }

    match cond.as_str() {
        "closes_above" | "closes_below" => {
            let price = read_positive_f64(args, &["price", "level"])
                .ok_or_else(|| format!("suggest_watch `{cond}` requires a positive `price`."))?;
            Ok(ChatWatchProposal { id, symbol, timeframe, condition: cond, price: Some(price), low: None, high: None, plan })
        }
        "closes_outside" | "closes_inside" => {
            let a = read_positive_f64(args, &["low", "range_low", "rangeLow"])
                .ok_or_else(|| format!("suggest_watch `{cond}` requires positive `low` and `high`."))?;
            let b = read_positive_f64(args, &["high", "range_high", "rangeHigh"])
                .ok_or_else(|| format!("suggest_watch `{cond}` requires positive `low` and `high`."))?;
            if (a - b).abs() < 1e-12 {
                return Err("suggest_watch range requires distinct `low` and `high` values.".into());
            }
            let (low, high) = if a < b { (a, b) } else { (b, a) };
            Ok(ChatWatchProposal { id, symbol, timeframe, condition: cond, price: None, low: Some(low), high: Some(high), plan })
        }
        _ => Err("suggest_watch `condition` must be closes_above, closes_below, closes_outside, or closes_inside.".into()),
    }
}

pub fn summarize_watch_args(args: &Value, fallback_sym: &str, fallback_tf: &str) -> String {
    let sym = args.get("symbol").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(fallback_sym);
    let tf = args.get("timeframe").and_then(Value::as_str).filter(|s| !s.trim().is_empty()).unwrap_or(fallback_tf);
    format!("{sym} {tf}")
}

pub fn execute_suggest_watch(
    req_id: &str,
    call_id: &str,
    args: &Value,
    fallback_sym: &str,
    fallback_tf: &str,
    emit: &(dyn Fn(Value) + Send + Sync),
) -> (String, String, bool) {
    let watch_id = format!("watch-{call_id}");
    match parse_watch_suggestion(args, fallback_sym, fallback_tf, watch_id) {
        Ok(proposal) => {
            let summary = format!("{} {}", proposal.symbol, proposal.timeframe);
            emit(json!({
                "requestId": req_id,
                "kind": "watch_suggestion",
                "callId": call_id,
                "watch": proposal,
            }));
            let res = json!({
                "status": "proposed_for_user_approval",
                "watching": false,
                "watch": proposal,
                "note": "Shown to the user as a Start watching / Dismiss card. Do not assume watching is active until the user starts it."
            });
            (res.to_string(), summary, true)
        }
        Err(err) => (err.clone(), err, false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_level_and_range_watch_suggestions() {
        let level = parse_watch_suggestion(
            &json!({ "symbol": "gold", "timeframe": "15m", "condition": "closes_above", "price": 3654.5, "plan": "Evaluate breakout acceptance." }),
            "XAUUSD", "5m", "w1".into(),
        ).unwrap();
        assert_eq!(level.symbol, "GOLD");
        assert_eq!(level.timeframe, "15m");
        assert_eq!(level.price, Some(3654.5));

        let range = parse_watch_suggestion(
            &json!({ "timeframe": "30m", "condition": "closes_outside", "low": 711.41, "high": 701.79, "plan": "Check for price acceptance on Monday." }),
            "SPY", "15m", "w2".into(),
        ).unwrap();
        assert_eq!(range.symbol, "SPY");
        assert_eq!(range.low, Some(701.79));
        assert_eq!(range.high, Some(711.41));
        assert_eq!(normalize_watch_timeframe("4h").as_deref(), Some("4H"));
        assert_eq!(normalize_watch_timeframe("MN1").as_deref(), Some("1M"));

        assert!(parse_watch_suggestion(&json!({ "condition": "closes_outside", "low": 100.0, "high": 100.0, "plan": "x" }), "GOLD", "15m", "w3".into()).is_err());
        assert!(parse_watch_suggestion(&json!({ "condition": "closes_above", "price": 0.0, "plan": "x" }), "GOLD", "15m", "w4".into()).is_err());
        assert!(parse_watch_suggestion(&json!({ "condition": "closes_above", "price": 100.0, "plan": "  " }), "GOLD", "15m", "w5".into()).is_err());
    }

    #[test]
    fn suggest_watch_definition_declares_all_mcp_annotation_hints() {
        let def = suggest_watch_tool_definition();
        assert_eq!(def.pointer("/inputSchema/type").and_then(Value::as_str), Some("object"));
        assert_eq!(def.pointer("/annotations/readOnlyHint").and_then(Value::as_bool), Some(true));
        assert_eq!(def.pointer("/annotations/destructiveHint").and_then(Value::as_bool), Some(false));
        assert_eq!(def.pointer("/annotations/idempotentHint").and_then(Value::as_bool), Some(false));
        assert_eq!(def.pointer("/annotations/openWorldHint").and_then(Value::as_bool), Some(false));
    }
}
