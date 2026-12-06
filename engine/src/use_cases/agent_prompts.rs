use serde_json::{json, Value};

pub const MCP_SERVER_INSTRUCTIONS: &str = "\
Vexel Read-Only Market Context & Non-Executing Ghost Setup Server.\n\
Always follow the 2-Stage Reasoning Contract:\n\
- Stage 1 (Analyst): Call `get_market_context` (schema_version='v2') + `get_pinned_drawings`. \
Ground every entry/SL/TP to an explicit ID from `structure`, `pois`, `sessions`, `htfSummary`, or `pinnedDrawings`. \
Never invent round numbers. Choose one of 3 outcomes: PROPOSE_SETUP, WAIT_FOR_TRIGGER, or NO_SETUP.\n\
- Stage 2 (Adversarial Risk Critic): Run ONLY when Stage 1 selects PROPOSE_SETUP. \
Call `capture_chart_snapshot` for visual verification, check structural invalidation, dealing-range location \
(extreme chases allowed only on POST_EVENT_EXPANSION with clear HTF liquidity target), event-mode volatility SL sizing, \
accountExposure, and R:R >= 1.8. Only call `propose_ghost_setup` (with `cited_ids`) when Stage 2 outputs APPROVE.";

pub fn mcp_prompt_definitions() -> Value {
    json!([
        {
            "name": "vexel_stage1_analyst",
            "description": "Stage 1 — Context & Setup Analyst: grounded HTF-to-LTF narrative producing PROPOSE_SETUP, WAIT_FOR_TRIGGER, or NO_SETUP.",
            "arguments": [
                { "name": "symbol", "description": "Optional symbol code (e.g. GOLD, XAUUSD, EURUSD)", "required": false },
                { "name": "timeframe", "description": "Optional execution timeframe (default 5m or active)", "required": false }
            ]
        },
        {
            "name": "vexel_stage2_critic",
            "description": "Stage 2 — Adversarial Risk Critic: visual chart audit & context-aware validation before proposing a ghost setup.",
            "arguments": [
                { "name": "symbol", "description": "Optional symbol code", "required": false }
            ]
        },
        {
            "name": "vexel_two_stage_analysis",
            "description": "Full Vexel v2 2-stage trading analysis loop (Analyst + conditional Adversarial Risk Critic + grounded ghost proposal).",
            "arguments": [
                { "name": "symbol", "description": "Optional symbol code (e.g. GOLD, EURUSD, NAS100)", "required": false },
                { "name": "timeframe", "description": "Optional execution timeframe (e.g. 5m, 15m)", "required": false }
            ]
        }
    ])
}

pub fn get_mcp_prompt(name: &str, symbol: Option<&str>, timeframe: Option<&str>) -> Option<Value> {
    let sym = symbol.filter(|s| !s.trim().is_empty()).unwrap_or("active symbol");
    let tf = timeframe.filter(|s| !s.trim().is_empty()).unwrap_or("active timeframe");

    match name {
        "vexel_stage1_analyst" => Some(json!({
            "description": "Stage 1 — Context & Setup Analyst",
            "messages": [{
                "role": "user",
                "content": {
                    "type": "text",
                    "text": format!(
"Run Stage 1 (Context & Setup Analyst) on {sym} ({tf}):\n\
1. Call `get_market_context` with `schema_version: \"v2\"` and `get_pinned_drawings`.\n\
2. Check `dataReady` first: if `false` or `bias == \"UNKNOWN\"`, STOP and report missing cache.\n\
3. Rule 1 (Grounding): Every price (`entry`, `sl`, `tp`) MUST reference an explicit `id` from `structure`, `pois`, `sessions`, `htfSummary`, or `pinnedDrawings`. No invented round numbers.\n\
4. Rule 2 (HTF-to-LTF Narrative): State `htfSummary` alignment (1D/4H/1H/15m), active `dealingRange` (`pricePosPct` & `zone`), resting liquidity (`BSL`/`SSL`), `regime` (`ER20`, spread-to-ATR), and `eventContext.mode` (`NORMAL`/`PRE_EVENT`/`POST_EVENT_EXPANSION`).\n\
5. Rule 3 (Three Valid Outcomes): Return exactly one verdict:\n\
   - `PROPOSE_SETUP`: full confluence with grounded `entry_ref_id`, `sl_ref_id`, `tp_ref_id`, and `cited_ids`.\n\
   - `WAIT_FOR_TRIGGER`: directional thesis with exact POI `id` zone + trigger condition.\n\
   - `NO_SETUP`: dead chop (`ER20 < 0.25`), `LOW_LIQ_ROLLOVER`, or conflicting HTF/LTF with no macro catalyst."
                    )
                }
            }]
        })),
        "vexel_stage2_critic" => Some(json!({
            "description": "Stage 2 — Adversarial Risk Critic",
            "messages": [{
                "role": "user",
                "content": {
                    "type": "text",
                    "text": format!(
"Run Stage 2 (Adversarial Risk Critic) on the Stage 1 candidate for {sym}:\n\
1. Call `capture_chart_snapshot` and inspect the live chart image for messy overlapping chop, trendlines, or drawings.\n\
2. Verify all 4 checklist items (context-aware, never blindly vetoing high-conviction macro plays):\n\
   - Invalidation Integrity: SL must sit beyond true structural invalidation (swing + spread/ATR buffer), never mid-range.\n\
   - Location Check: Reject chasing EXTREME_PREMIUM longs / EXTREME_DISCOUNT shorts in normal or rollover regimes; allow ONLY on POST_EVENT_EXPANSION momentum breakouts with a clear HTF liquidity magnet ahead.\n\
   - Event Mode Adaptation: On PRE_EVENT or POST_EVENT_EXPANSION, confirm SL accounts for event volatility (>= 1.5x ATR or opposing liquidity sweep) and disclose elevated slippage risk in `rationale`.\n\
   - Reward-to-Risk & Exposure: Check `accountExposure` for correlated risk and verify TP sits at or before opposing HTF liquidity (R:R >= 1.8 unless high-probability liquidity scalp).\n\
3. Output `APPROVE` (then call `propose_ghost_setup` passing `cited_ids`, `entry_ref_id`, `sl_ref_id`, `tp_ref_id`), `DOWNGRADE_TO_WAIT`, or `REJECT` with exact reason."
                    )
                }
            }]
        })),
        "vexel_two_stage_analysis" => Some(json!({
            "description": "Full 2-Stage Vexel v2 Analysis Loop",
            "messages": [{
                "role": "user",
                "content": {
                    "type": "text",
                    "text": format!(
"Execute the Vexel v2 2-Stage Loop for {sym} ({tf}):\n\
STAGE 1 (Analyst): Fetch `get_market_context(schema_version=\"v2\")` and `get_pinned_drawings`. \
Build a grounded HTF->LTF narrative citing exact IDs (`fvg_*`, `ob_*`, `liq_*`, `sw_*`, `bos_*`, `choch_*`, `pdh`/`pdl`/session levels, or pinned drawing IDs). \
Pick `PROPOSE_SETUP`, `WAIT_FOR_TRIGGER`, or `NO_SETUP`. Do not hard-block macro catalysts (NFP/CPI/FOMC) — frame them with `eventContext`.\n\
STAGE 2 (Adversarial Critic — ONLY if Stage 1 picked PROPOSE_SETUP): Call `capture_chart_snapshot`, audit visual structure, invalidation integrity, dealing-range location, event volatility SL, R:R >= 1.8, and `accountExposure`. \
If `APPROVE`, call `propose_ghost_setup` including `cited_ids`, `entry_ref_id`, `sl_ref_id`, `tp_ref_id` for manual human review; otherwise downgrade to `WAIT_FOR_TRIGGER` or `NO_SETUP`."
                    )
                }
            }]
        })),
        _ => None,
    }
}
