use std::sync::atomic::{AtomicBool, Ordering};
use serde::Deserialize;
use crate::adapters::llm_http::LlmStreamChunk;
use crate::domain::chat::{resolve_effective_base_url, AiChatConfig, LlmMessage};
use crate::domain::market::ApiError;
pub use crate::use_cases::backtest_loop_parse::{parse_loop_proposal, LoopProposal};
use crate::use_cases::chat_agent::invoke_provider_turn;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopAttemptDigest {
    pub name: String,
    pub family: String,
    pub failed_gate: String,
    pub is_pf: f64,
    pub is_dd_pct: f64,
    pub is_trades: usize,
    pub is_win_rate: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BestCandidateFeedback {
    pub name: String,
    pub family: String,
    pub failed_reason: String,
    pub is_pf: f64,
    pub is_dd_pct: f64,
    pub is_trades: usize,
    pub code: String,
    pub mode: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyntaxRepairFeedback {
    pub error: String,
    pub code: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopProposeRequest {
    #[serde(default)]
    pub request_id: Option<String>,
    pub symbol: String,
    pub timeframe: String,
    pub goal: String,
    pub direction: String,
    pub min_pf: f64,
    pub max_dd_pct: f64,
    pub min_trades: usize,
    #[serde(default)]
    pub criteria_summary: Option<String>,
    #[serde(default)]
    pub account_context: Option<String>,
    #[serde(default)]
    pub best_candidate: Option<BestCandidateFeedback>,
    #[serde(default)]
    pub suggested_archetype: Option<String>,
    #[serde(default)]
    pub tried_families: Vec<String>,
    #[serde(default)]
    pub syntax_repair: Option<SyntaxRepairFeedback>,
    pub iteration: usize,
    pub in_sample_bars: usize,
    pub in_sample_range: String,
    pub prior_attempts: Vec<LoopAttemptDigest>,
}

const LOOP_SYSTEM_PROMPT: &str = "\
You are Tavi Quant, an autonomous Pine Script v5 strategy researcher.
Generate ONE fresh, clean, non-repainting Pine Script v5 strategy designed ONLY from the user's goal and in-sample feedback.
STRICT TAVI PINE RUNTIME RULES:
- Start with `//@version=5` and `strategy(\"Title\", overlay=true)`.
- Supported Tavi Pine v5 toolkit:
  - Inputs: `input.int`, `input.float`, `input.bool`, `input.source`.
  - Indicators: `ta.ema`, `ta.sma`, `ta.rma`, `ta.wma`, `ta.vwma`, `ta.hma`, `ta.rsi`, `ta.atr`, `ta.tr`, `ta.highest`, `ta.lowest`, `ta.highestbars`, `ta.lowestbars`, `ta.crossover`, `ta.crossunder`, `ta.cross`, `ta.stdev`, `ta.variance`, `ta.vwap`, `ta.macd`, `ta.bb`, `ta.bbw`, `ta.kc`, `ta.dmi`, `ta.supertrend`, `ta.sar`, `ta.stoch`, `ta.cci`, `ta.mfi`, `ta.obv`, `ta.roc`, `ta.mom`, `ta.change`, `ta.linreg`, `ta.pivothigh`, `ta.pivotlow`, `ta.rising`, `ta.falling`, `ta.barssince`, `ta.valuewhen`, `ta.cum`.
  - Multi-timeframe (top-level ONLY, never inside `if`/`for`): `request.security(syminfo.tickerid, \"60\"|\"240\"|\"D\", expr[1], lookahead=barmerge.lookahead_off)`.
  - Session & calendar (UTC): `hour`, `minute`, `dayofweek` (`dayofweek.monday`..`dayofweek.friday`), `dayofmonth`, `month`, `year` (great for London `07-10` / NY `12-16` UTC filters and skipping rollover chop).
  - Core & exits: `math.*`, `nz`, `var`, `if/else`, `for`, `plot`, `syminfo.mintick`, `syminfo.pointvalue`, `strategy.equity`, `strategy.entry`, `strategy.exit` (supports `stop`, `limit`, `trail_price`, `trail_points`, `trail_offset`), `strategy.close`, `strategy.position_size`.
- NEVER use `table.*`, `matrix.*`, `map.*`, `polyline.*`, `strategy.risk.*`, or `request.security` inside `if`/`for`.
- Define 2 to 4 tunable `input.int` / `input.float` parameters with explicit `minval`, `maxval`, `step` so Tavi can locally sweep parameters.
- Always manage risk explicitly with ATR-based or swing-based `stop` and `limit` (or trailing stop via `trail_price`/`trail_points` + `trail_offset` in ticks using `syminfo.mintick`).
- Position sizing rule: When sizing dynamically via `qty=`, ALWAYS divide by `(stopDist * syminfo.pointvalue)` so broker lot multipliers (e.g. 100 oz/lot on GOLD) are respected; when Account & sizing says `mode=risk`, omit `qty=` so Tavi sizes every trade automatically from your stop.
- Keep trade frequency realistic for the timeframe & objective (avoid ultra-rare 1-trade/month filters when prop-firm pass rate or high trade count is required).
- Respect the requested trade direction strictly (`long_short`, `long_only`, or `short_only`).
- Respond strictly with these 3 header lines followed by ONE fenced ```pine code block (no extra commentary):
TITLE: <short strategy name>
FAMILY: <archetype e.g. Session ORB | Volatility Squeeze | HTF Trend Pullback | ADX Supertrend | Liquidity Sweep | VWAP Mean Reversion | Donchian Trail | LinReg Momentum>
THESIS: <one concise sentence describing entry & exit edge>
```pine
//@version=5
...
```";

pub fn build_loop_user_prompt(req: &LoopProposeRequest) -> String {
    let dir_rule = match req.direction.as_str() {
        "long_only" => "LONG ONLY (do not emit short entries)",
        "short_only" => "SHORT ONLY (do not emit long entries)",
        _ => "BOTH LONG AND SHORT",
    };
    let gates = req
        .criteria_summary
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Profit Factor >= {:.2}, Max Drawdown <= {:.1}%, Closed Trades >= {}", req.min_pf, req.max_dd_pct, req.min_trades));
    let mut prompt = format!(
        "Target instrument: {} ({})\nIn-sample window: {} bars ({})\nDirection: {}\nQualification gates (In-Sample): {}.\n",
        req.symbol, req.timeframe, req.in_sample_bars, req.in_sample_range, dir_rule, gates,
    );
    if let Some(acct) = req.account_context.as_deref().filter(|s| !s.trim().is_empty()) {
        prompt.push_str(&format!("Account & sizing: {acct}\n"));
    }
    prompt.push_str(&format!(
        "User objective: {}\nIteration #{}:",
        if req.goal.trim().is_empty() { "Robust risk-adjusted edge" } else { req.goal.trim() },
        req.iteration,
    ));
    if let Some(sr) = &req.syntax_repair {
        let broken: String = sr.code.chars().take(2800).collect();
        prompt.push_str(&format!(
            " FIX this Pine v5 runtime/syntax error while keeping the strategy concept intact.\nError: {}\nBroken code:\n```pine\n{}\n```",
            sr.error, broken
        ));
    } else if let Some(best) = &req.best_candidate {
        let code_snip: String = best.code.chars().take(2800).collect();
        if best.mode == "refine" {
            prompt.push_str(&format!(
                " EVOLVE & REFINE the closest IN-SAMPLE near-miss below.\nBest IS candidate so far: '{}' [{}] -> PF={:.2}, DD={:.1}%, Trades={}, blocked by: {}.\nModify its risk management, stop/target/trailing geometry, session timing (`hour`/`dayofweek`), HTF filter, or confirmation rules specifically to fix '{}' while keeping strong PF & trade count (never assume unseen OOS data):\n```pine\n{}\n```",
                best.name, best.family, best.is_pf, best.is_dd_pct, best.is_trades, best.failed_reason, best.failed_reason, code_snip
            ));
        } else {
            let arch = req.suggested_archetype.as_deref().unwrap_or("a genuinely DIFFERENT structural strategy archetype");
            prompt.push_str(&format!(
                " Refinements on '{}' [{}] stalled (best PF={:.2}, DD={:.1}%). PIVOT cleanly to: {}.",
                best.name, best.family, best.is_pf, best.is_dd_pct, arch
            ));
        }
    } else if let Some(arch) = req.suggested_archetype.as_deref() {
        prompt.push_str(&format!(" Design a genuinely distinct strategy using archetype: {arch}."));
    } else {
        prompt.push_str(" Design a genuinely distinct strategy idea.");
    }
    if !req.tried_families.is_empty() {
        prompt.push_str(&format!("\nFamilies already explored in this run (avoid repeating): {}.", req.tried_families.join(", ")));
    }
    if !req.prior_attempts.is_empty() {
        prompt.push_str("\n\nPrior IN-SAMPLE attempt telemetry (learn from failures; never assume unseen OOS data):\n");
        for (i, a) in req.prior_attempts.iter().rev().take(8).rev().enumerate() {
            prompt.push_str(&format!(
                "- #{}: {} [{}] -> failed={} | PF={:.2}, DD={:.1}%, Trades={}, WR={:.0}%\n",
                i + 1, a.name, a.family, a.failed_gate, a.is_pf, a.is_dd_pct, a.is_trades, a.is_win_rate
            ));
        }
    }
    prompt
}

pub async fn generate_loop_strategy<F>(
    mut cfg: AiChatConfig,
    api_key: Option<String>,
    req: &LoopProposeRequest,
    cancelled: &AtomicBool,
    mut on_delta: F,
) -> Result<LoopProposal, ApiError>
where
    F: FnMut(LlmStreamChunk<'_>),
{
    let base_url = resolve_effective_base_url(&cfg)?;
    // Preserve 0 (Auto / provider max) so thinking models never exhaust max_tokens mid-reasoning.
    if cfg.max_tokens > 0 { cfg.max_tokens = cfg.max_tokens.max(6_144); }
    let mut msgs = vec![LlmMessage::User { text: build_loop_user_prompt(req), image_base64: None }];
    let out = invoke_provider_turn(
        &cfg, &base_url, api_key.as_deref(), LOOP_SYSTEM_PROMPT, &msgs, None, cancelled, &mut on_delta,
    )
    .await?;
    if let Ok(parsed) = parse_loop_proposal(&out.text, req.iteration) {
        return Ok(parsed);
    }
    if cancelled.load(Ordering::Relaxed) {
        return Err(ApiError::new("AI_CANCELLED", "Generation stopped."));
    }
    if !out.text.trim().is_empty() {
        msgs.push(LlmMessage::Assistant { text: out.text.clone(), tool_calls: Vec::new() });
    }
    msgs.push(LlmMessage::User {
        text: "Output ONLY the 3 header lines (TITLE:, FAMILY:, THESIS:) followed immediately by ONE complete ```pine v5 code block containing `strategy(...)` and `strategy.entry(...)`. Keep reasoning brief.".into(),
        image_base64: None,
    });
    let retry = invoke_provider_turn(
        &cfg, &base_url, api_key.as_deref(), LOOP_SYSTEM_PROMPT, &msgs, None, cancelled, &mut on_delta,
    )
    .await?;
    parse_loop_proposal(&retry.text, req.iteration).map_err(|err| {
        let fin = retry.finish_reason.as_deref().unwrap_or("unknown");
        if retry.text.trim().is_empty() {
            ApiError::new(err.code, format!("Model returned empty content (finish={fin}; likely spent token budget thinking — try Medium/Low reasoning effort)."))
        } else {
            ApiError::new(err.code, format!("{} (finish={fin}, {} chars).", err.message, retry.text.len()))
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompt_contains_only_in_sample_context_and_prior_feedback() {
        let req = LoopProposeRequest {
            request_id: None,
            symbol: "GOLD".into(), timeframe: "15m".into(), goal: "Trend strategy".into(),
            direction: "long_only".into(), min_pf: 1.5, max_dd_pct: 15.0, min_trades: 25,
            criteria_summary: Some("PF >= 1.5, DD <= 10%".into()),
            account_context: Some("Capital $10,000, mode=lots, syminfo.pointvalue=100".into()),
            best_candidate: Some(BestCandidateFeedback {
                name: "Squeeze #11".into(), family: "Volatility Squeeze".into(),
                failed_reason: "DD 14.5%".into(), is_pf: 1.33, is_dd_pct: 14.5, is_trades: 240,
                code: "//@version=5\nstrategy(\"Squeeze\")".into(), mode: "refine".into(),
            }),
            suggested_archetype: Some("Session ORB".into()),
            tried_families: vec!["Volatility Squeeze (2)".into()],
            syntax_repair: None,
            iteration: 2, in_sample_bars: 14_000, in_sample_range: "2025-01-01 to 2025-09-01".into(),
            prior_attempts: vec![LoopAttemptDigest {
                name: "EMA Cross".into(), family: "Trend".into(), failed_gate: "pf".into(),
                is_pf: 1.12, is_dd_pct: 9.5, is_trades: 42, is_win_rate: 44.0,
            }],
        };
        let p = build_loop_user_prompt(&req);
        assert!(p.contains("LONG ONLY"));
        assert!(p.contains("syminfo.pointvalue=100"));
        assert!(p.contains("EVOLVE & REFINE"));
        assert!(p.contains("Squeeze #11"));
        assert!(p.contains("PF=1.12"));
    }
}
