use serde::Serialize;
use serde_json::{json, Value};

const VALID_CRITERIA: &[&str] = &[
    "totalTrades", "profitFactor", "maxDrawdownPct", "netProfitPct", "winRatePct",
    "sharpeRatio", "sortinoRatio", "ulcerIndex", "expectancyUsd", "avgRMultiple",
    "payoffRatio", "calmarRatio", "maxConsecutiveLosses", "winningTrades",
    "longWinRatePct", "shortWinRatePct", "mcDrawdown95Pct", "ftmoPassRatePct",
];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChatLoopCriterion {
    pub id: String,
    pub op: String,
    pub threshold: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChatLoopLaunchRequest {
    pub symbol: String,
    pub timeframe: String,
    pub goal: String,
    pub direction: String,
    pub mode: String,
    pub oos_pct: u32,
    pub target_winners: u32,
    pub time_budget_min: u32,
    pub max_ideas: u32,
    pub sweep_per_idea: u32,
    pub criteria: Vec<ChatLoopCriterion>,
}

pub fn start_backtest_loop_tool_definition() -> Value {
    json!({
        "name": "start_backtest_loop",
        "description": "Launch Tavi's non-blocking background Pine v5 strategy discovery & Out-of-Sample validation loop on the active chart's historical candles. Evaluates candidates strictly on the In-Sample slice against the user's criteria, then tests survivors ONCE on the unseen Out-of-Sample holdout so strategies cannot overfit. Ask clarifying questions via `ask_user_questions` first if direction, holdout %, or key criteria are unspecified.",
        "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
        "inputSchema": {
            "type": "object",
            "required": ["goal"],
            "properties": {
                "goal": { "type": "string", "description": "Strategy objective and constraints (e.g. 'GOLD 15m liquidity sweep reclaim, no EMA/RSI, ATR stops')." },
                "direction": { "type": "string", "enum": ["long_short", "long_only", "short_only"], "description": "Trade direction constraint. Default: long_short." },
                "oos_pct": { "type": "integer", "minimum": 10, "maximum": 50, "description": "Percentage of most-recent bars held back as Never-Seen OOS validation (default 20)." },
                "target_winners": { "type": "integer", "minimum": 1, "maximum": 5, "description": "Keep iterating and evolving strategies until this many OOS-validated winners pass (default 2)." },
                "time_budget_min": { "type": "integer", "minimum": 5, "maximum": 240, "description": "Maximum minutes to keep searching if target_winners is not yet met (default 30; supports up to 240 for 4h deep searches)." },
                "max_ideas": { "type": "integer", "minimum": 1, "maximum": 500, "description": "Safety ceiling on distinct AI strategy iterations (defaults automatically to time_budget_min * 6 so long budgets never stop early)." },
                "sweep_per_idea": { "type": "integer", "minimum": 1, "maximum": 12, "description": "Local zero-token parameter sweep variants per idea (default 6)." },
                "criteria": {
                    "type": "array",
                    "description": "Qualification gates. Valid ids: totalTrades, profitFactor, maxDrawdownPct, netProfitPct, winRatePct, sharpeRatio, sortinoRatio, ulcerIndex, expectancyUsd, avgRMultiple, payoffRatio, calmarRatio, maxConsecutiveLosses, winningTrades, longWinRatePct, shortWinRatePct, mcDrawdown95Pct, ftmoPassRatePct. For prop-firm / funded-challenge requests, use realistic thresholds aligned with the firm's actual max DD (e.g. ftmoPassRatePct >= 35, mcDrawdown95Pct <= 1.15-1.2x firm max DD such as 12% for 10% static or 7% for 6% trailing, totalTrades >= 35).",
                    "items": {
                        "type": "object",
                        "required": ["id", "op", "threshold"],
                        "properties": {
                            "id": { "type": "string" },
                            "op": { "type": "string", "enum": ["gte", "lte"] },
                            "threshold": { "type": "number" }
                        }
                    }
                }
            }
        }
    })
}

fn default_criteria() -> Vec<ChatLoopCriterion> {
    vec![
        ChatLoopCriterion { id: "totalTrades".into(), op: "gte".into(), threshold: 20.0 },
        ChatLoopCriterion { id: "profitFactor".into(), op: "gte".into(), threshold: 1.4 },
        ChatLoopCriterion { id: "maxDrawdownPct".into(), op: "lte".into(), threshold: 15.0 },
    ]
}

pub fn parse_loop_launch_args(
    args: &Value,
    fallback_sym: &str,
    fallback_tf: &str,
) -> Result<ChatLoopLaunchRequest, String> {
    let goal: String = args
        .get("goal")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("")
        .chars()
        .take(360)
        .collect();
    if goal.is_empty() {
        return Err("start_backtest_loop requires a non-empty `goal`.".into());
    }

    let direction = match args.get("direction").and_then(Value::as_str).unwrap_or("long_short") {
        "long_only" => "long_only",
        "short_only" => "short_only",
        _ => "long_short",
    };
    let mode = "ai_discovery";
    let oos_pct = args.get("oos_pct").or_else(|| args.get("oosPct")).and_then(Value::as_u64).unwrap_or(20).clamp(10, 50) as u32;
    let target_winners = args.get("target_winners").or_else(|| args.get("targetWinners")).and_then(Value::as_u64).unwrap_or(2).clamp(1, 5) as u32;
    let time_budget_min = args.get("time_budget_min").or_else(|| args.get("timeBudgetMin")).and_then(Value::as_u64).unwrap_or(30).clamp(5, 240) as u32;
    let default_max_ideas = ((time_budget_min as u64) * 6).clamp(60, 500);
    let max_ideas = args.get("max_ideas").or_else(|| args.get("maxIdeas")).and_then(Value::as_u64).unwrap_or(default_max_ideas).max(default_max_ideas).clamp(1, 500) as u32;
    let sweep_per_idea = args.get("sweep_per_idea").or_else(|| args.get("sweepPerIdea")).and_then(Value::as_u64).unwrap_or(6).clamp(1, 12) as u32;

    let mut criteria: Vec<ChatLoopCriterion> = Vec::new();
    if let Some(arr) = args.get("criteria").and_then(Value::as_array) {
        for item in arr.iter().take(10) {
            let id = item.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let op = item.get("op").and_then(Value::as_str).unwrap_or("gte").trim();
            let threshold = item.get("threshold").and_then(Value::as_f64).unwrap_or(f64::NAN);
            if VALID_CRITERIA.contains(&id) && (op == "gte" || op == "lte") && threshold.is_finite() {
                if !criteria.iter().any(|c| c.id == id) {
                    criteria.push(ChatLoopCriterion { id: id.into(), op: op.into(), threshold });
                }
            }
        }
    }
    if criteria.is_empty() {
        criteria = default_criteria();
    }
    let gl = goal.to_ascii_lowercase();
    if gl.contains("prop-firm") || gl.contains("prop firm") || gl.contains("ftmo") || gl.contains("funded") || gl.contains("fundingpips") || gl.contains("the5ers") || gl.contains("funding traders") {
        if !criteria.iter().any(|c| c.id == "ftmoPassRatePct") {
            criteria.push(ChatLoopCriterion { id: "ftmoPassRatePct".into(), op: "gte".into(), threshold: 35.0 });
        }
        if !criteria.iter().any(|c| c.id == "mcDrawdown95Pct") {
            criteria.push(ChatLoopCriterion { id: "mcDrawdown95Pct".into(), op: "lte".into(), threshold: 12.0 });
        }
    }

    Ok(ChatLoopLaunchRequest {
        symbol: fallback_sym.to_ascii_uppercase(),
        timeframe: fallback_tf.to_string(),
        goal,
        direction: direction.into(),
        mode: mode.into(),
        oos_pct,
        target_winners,
        time_budget_min,
        max_ideas,
        sweep_per_idea,
        criteria,
    })
}

pub fn summarize_loop_args(args: &Value, fallback_sym: &str, fallback_tf: &str) -> String {
    let oos = args.get("oos_pct").or_else(|| args.get("oosPct")).and_then(Value::as_u64).unwrap_or(20);
    format!("{fallback_sym} {fallback_tf} · {oos}% OOS")
}

pub fn execute_start_backtest_loop(
    req_id: &str,
    call_id: &str,
    args: &Value,
    fallback_sym: &str,
    fallback_tf: &str,
    emit: &(dyn Fn(Value) + Send + Sync),
) -> (String, String, bool) {
    match parse_loop_launch_args(args, fallback_sym, fallback_tf) {
        Ok(launch) => {
            let summary = format!("{} {} · {}% OOS", launch.symbol, launch.timeframe, launch.oos_pct);
            emit(json!({
                "requestId": req_id,
                "kind": "loop_start",
                "callId": call_id,
                "loop": launch,
            }));
            let res = json!({
                "status": "loop_handed_off",
                "loop": launch,
                "note": "Control has been handed off to Tavi's live Chat Activity Backtest Loop. Thinking, per-strategy backtests, and the final OOS report will stream directly in this message."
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
    fn parses_valid_criteria_and_clamps_bounds() {
        let req = parse_loop_launch_args(
            &json!({
                "goal": "GOLD 15m sweep reclaim, no EMA/RSI",
                "direction": "long_only",
                "oos_pct": 30,
                "max_ideas": 8,
                "sweep_per_idea": 4,
                "criteria": [
                    { "id": "profitFactor", "op": "gte", "threshold": 1.6 },
                    { "id": "ulcerIndex", "op": "lte", "threshold": 5.0 },
                    { "id": "fakeMetric", "op": "gte", "threshold": 1.0 }
                ]
            }),
            "GOLD",
            "15m",
        ).unwrap();
        assert_eq!(req.direction, "long_only");
        assert_eq!(req.oos_pct, 30);
        assert_eq!(req.criteria.len(), 2);
        assert_eq!(req.criteria[1].id, "ulcerIndex");
        assert!(parse_loop_launch_args(&json!({ "goal": "  " }), "GOLD", "15m").is_err());

        let prop = parse_loop_launch_args(&json!({ "goal": "GOLD 15m prop-firm breakout" }), "GOLD", "15m").unwrap();
        assert!(prop.criteria.iter().any(|c| c.id == "ftmoPassRatePct"));
        assert!(prop.criteria.iter().any(|c| c.id == "mcDrawdown95Pct"));
    }
}
