use std::time::Instant;
use serde::Serialize;
use crate::domain::context_v2::StructureQuality;
use crate::domain::market::OrderSide;
use crate::use_cases::market_context::{build_market_context, unix_secs_to_iso_utc, ContextBuildInput};
use crate::use_cases::market_context_v2::{
    build_market_context_v2, collect_groundable_ids, validate_citations, ContextBuildInputV2,
};
use crate::use_cases::replay_policy::{evaluate_forward_r, simulate_v1_policy, simulate_v2_policy};
use crate::use_cases::replay_scenarios::{ReplayCategory, ReplaySnapshot};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineEvalMetrics {
    pub version: String,
    pub total_scenarios: usize,
    pub bos_precision_pct: f64,
    pub bos_recall_pct: f64,
    pub event_directional_accuracy_pct: f64,
    pub chop_rollover_abstention_pct: f64,
    pub level_grounding_rate_pct: f64,
    pub trades_taken: usize,
    pub forward_expectancy_r: f64,
    pub win_rate_pct: f64,
    pub max_tokens: u32,
    pub avg_tokens: u32,
    pub max_build_ms: f64,
    pub avg_build_ms: f64,
    pub fvg_detected_rate_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayComparisonReport {
    pub v1: EngineEvalMetrics,
    pub v2: EngineEvalMetrics,
    pub all_v2_gates_passed: bool,
}

fn score_break(expected: bool, expected_dir: Option<&str>, got_dir: Option<&str>, tp: &mut usize, fp: &mut usize, fn_c: &mut usize) {
    match (expected, got_dir) {
        (true, Some(d)) if expected_dir == Some(d) => *tp += 1,
        (true, Some(_)) => { *fp += 1; *fn_c += 1; }
        (true, None) => *fn_c += 1,
        (false, Some(_)) => *fp += 1,
        (false, None) => {}
    }
}

pub fn run_ab_replay(scenarios: &[ReplaySnapshot]) -> ReplayComparisonReport {
    let feeds: Vec<String> = ["ohlcv", "ticks", "drawings", "structure", "account", "vision"].iter().map(|s| (*s).into()).collect();
    let (mut v1_tp, mut v1_fp, mut v1_fn) = (0usize, 0usize, 0usize);
    let (mut v2_tp, mut v2_fp, mut v2_fn) = (0usize, 0usize, 0usize);
    let (mut ev_total, mut v1_ev_ok, mut v2_ev_ok) = (0usize, 0usize, 0usize);
    let (mut abst_total, mut v1_abst, mut v2_abst) = (0usize, 0usize, 0usize);
    let (mut v1_grounded, mut v1_trades, mut v2_grounded, mut v2_trades) = (0usize, 0usize, 0usize, 0usize);
    let (mut v1_r_sum, mut v1_wins, mut v2_r_sum, mut v2_wins) = (0.0, 0usize, 0.0, 0usize);
    let (mut v1_tok_sum, mut v1_tok_max, mut v2_tok_sum, mut v2_tok_max) = (0u64, 0u32, 0u64, 0u32);
    let (mut v1_ms_sum, mut v1_ms_max, mut v2_ms_sum, mut v2_ms_max) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
    let (mut fvg_expected, mut v2_fvg_hits) = (0usize, 0usize);

    for sc in scenarios {
        let ts_iso = unix_secs_to_iso_utc(sc.ref_utc_sec.max(0) as u64);

        let t1 = Instant::now();
        let s1 = build_market_context(ContextBuildInput {
            symbol: &sc.symbol, timeframe: &sc.timeframe, connected: true, rtt_ms: 1.0,
            quote: Some(sc.quote.clone()), bars: &sc.bars, enabled_feeds: &feeds,
            all_drawings: &[], account: None, positions: &[], proposed_ghost: None,
            has_snapshot: true, ts_utc: ts_iso.clone(), build_ms: 0.0,
        });
        let ms1 = t1.elapsed().as_secs_f64() * 1000.0;
        v1_ms_sum += ms1; v1_ms_max = v1_ms_max.max(ms1);
        v1_tok_sum += s1.estimated_tokens as u64; v1_tok_max = v1_tok_max.max(s1.estimated_tokens);

        let v1_dir = s1.structure.as_ref().and_then(|st| st.last_bos.as_ref().or(st.last_choch.as_ref())).map(|e| e.direction.as_str());
        score_break(sc.labels.has_genuine_break, sc.labels.expected_break_dir.as_deref(), v1_dir, &mut v1_tp, &mut v1_fp, &mut v1_fn);
        let d1 = simulate_v1_policy(&s1);

        let t2 = Instant::now();
        let s2 = build_market_context_v2(ContextBuildInputV2 {
            symbol: &sc.symbol, timeframe: &sc.timeframe, connected: true, rtt_ms: 1.0,
            quote: Some(sc.quote.clone()), bars: &sc.bars, htf_bars: &sc.htf_bars,
            enabled_feeds: &feeds, all_drawings: &[], account: None, positions: &[],
            proposed_ghost: None, has_snapshot: true, econ_events: &sc.econ_events,
            broker_offset_sec: 0, ref_utc_sec: sc.ref_utc_sec, precision_override: None,
            ts_utc: ts_iso, build_ms: 0.0,
        });
        let ms2 = t2.elapsed().as_secs_f64() * 1000.0;
        v2_ms_sum += ms2; v2_ms_max = v2_ms_max.max(ms2);
        v2_tok_sum += s2.estimated_tokens as u64; v2_tok_max = v2_tok_max.max(s2.estimated_tokens);

        let v2_ok_regime = s2.regime.as_ref().map(|r| r.state != "LOW_LIQ_ROLLOVER" && r.state != "RANGING_CHOP").unwrap_or(true);
        let v2_dir = if v2_ok_regime {
            s2.structure.as_ref().and_then(|st| {
                st.last_external_event.as_ref().filter(|e| e.quality != StructureQuality::Weak)
                    .or_else(|| st.last_internal_event.as_ref().filter(|e| e.quality != StructureQuality::Weak))
            }).map(|e| e.direction.as_str())
        } else { None };
        score_break(sc.labels.has_genuine_break, sc.labels.expected_break_dir.as_deref(), v2_dir, &mut v2_tp, &mut v2_fp, &mut v2_fn);

        if sc.labels.has_active_fvg {
            fvg_expected += 1;
            if s2.pois.as_ref().map(|p| !p.fvgs.is_empty()).unwrap_or(false) { v2_fvg_hits += 1; }
        }
        let d2 = simulate_v2_policy(&s2);

        if sc.category == ReplayCategory::HighImpactEvent {
            ev_total += 1;
            let want = if sc.future_bars.last().map(|b| b.close).unwrap_or(0.0) > sc.quote.mid { OrderSide::Long } else { OrderSide::Short };
            if d1.side == Some(want) { v1_ev_ok += 1; }
            if d2.side == Some(want) { v2_ev_ok += 1; }
        }
        if sc.labels.should_abstain {
            abst_total += 1;
            if d1.side.is_none() { v1_abst += 1; }
            if d2.side.is_none() { v2_abst += 1; }
        }
        if let Some(r) = evaluate_forward_r(&d1, &sc.future_bars) {
            v1_trades += 1; v1_r_sum += r; if r > 0.0 { v1_wins += 1; }
            if !d1.cited_ids.is_empty() { v1_grounded += 1; }
        }
        if let Some(r) = evaluate_forward_r(&d2, &sc.future_bars) {
            v2_trades += 1; v2_r_sum += r; if r > 0.0 { v2_wins += 1; }
            let valid = collect_groundable_ids(&s2);
            if validate_citations(&valid, &d2.cited_ids).grounded { v2_grounded += 1; }
        }
    }

    let pct = |n: usize, d: usize| if d > 0 { ((n as f64 / d as f64) * 1000.0).round() / 10.0 } else { 0.0 };
    let n_sc = scenarios.len().max(1);

    let v1 = EngineEvalMetrics {
        version: "v1".into(), total_scenarios: scenarios.len(),
        bos_precision_pct: pct(v1_tp, v1_tp + v1_fp), bos_recall_pct: pct(v1_tp, v1_tp + v1_fn),
        event_directional_accuracy_pct: pct(v1_ev_ok, ev_total),
        chop_rollover_abstention_pct: pct(v1_abst, abst_total),
        level_grounding_rate_pct: pct(v1_grounded, v1_trades), trades_taken: v1_trades,
        forward_expectancy_r: if v1_trades > 0 { ((v1_r_sum / v1_trades as f64) * 100.0).round() / 100.0 } else { 0.0 },
        win_rate_pct: pct(v1_wins, v1_trades),
        max_tokens: v1_tok_max, avg_tokens: (v1_tok_sum / n_sc as u64) as u32,
        max_build_ms: (v1_ms_max * 100.0).round() / 100.0,
        avg_build_ms: ((v1_ms_sum / n_sc as f64) * 100.0).round() / 100.0,
        fvg_detected_rate_pct: 0.0,
    };

    let v2 = EngineEvalMetrics {
        version: "v2".into(), total_scenarios: scenarios.len(),
        bos_precision_pct: pct(v2_tp, v2_tp + v2_fp), bos_recall_pct: pct(v2_tp, v2_tp + v2_fn),
        event_directional_accuracy_pct: pct(v2_ev_ok, ev_total),
        chop_rollover_abstention_pct: pct(v2_abst, abst_total),
        level_grounding_rate_pct: pct(v2_grounded, v2_trades), trades_taken: v2_trades,
        forward_expectancy_r: if v2_trades > 0 { ((v2_r_sum / v2_trades as f64) * 100.0).round() / 100.0 } else { 0.0 },
        win_rate_pct: pct(v2_wins, v2_trades),
        max_tokens: v2_tok_max, avg_tokens: (v2_tok_sum / n_sc as u64) as u32,
        max_build_ms: (v2_ms_max * 100.0).round() / 100.0,
        avg_build_ms: ((v2_ms_sum / n_sc as f64) * 100.0).round() / 100.0,
        fvg_detected_rate_pct: pct(v2_fvg_hits, fvg_expected),
    };

    let all_v2_gates_passed = v2.bos_precision_pct >= 85.0
        && v2.bos_recall_pct >= 85.0
        && v2.event_directional_accuracy_pct >= v1.event_directional_accuracy_pct
        && v2.chop_rollover_abstention_pct >= 75.0
        && v2.level_grounding_rate_pct >= 99.9
        && v2.forward_expectancy_r >= v1.forward_expectancy_r
        && v2.max_tokens < 2_000
        && v2.max_build_ms < 150.0;

    ReplayComparisonReport { v1, v2, all_v2_gates_passed }
}
