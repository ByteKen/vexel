use std::time::Instant;
use crate::domain::backtest::{
    prop_firm_presets, PropFirmMatchItem, PropFirmMatchSummary, StressFailureBreakdown,
    StressSizingPoint, StressTestRequest, StressTestResult, StressTradeInput,
};
use crate::domain::market::ApiError;
use crate::use_cases::backtest_stress_sim::{
    compute_expected_value, derive_rule_seed, estimate_trades_per_day, percentile_sorted,
    robustness_label, run_stress_batch, simulate_funded_payout_prob, wilson_ci95,
};

const SIZING_MULTIPLIERS: &[f64] = &[0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

fn extract_returns_pct(trades: &[StressTradeInput], initial_capital: f64) -> Result<Vec<f64>, ApiError> {
    if trades.len() < 3 {
        return Err(ApiError::new("STRESS_TOO_FEW_TRADES", "Need at least 3 closed trades to run a Monte Carlo stress test."));
    }
    let cap = if initial_capital.is_finite() && initial_capital > 0.0 { initial_capital } else { 10_000.0 };
    let out: Vec<f64> = trades
        .iter()
        .filter(|t| t.net_pnl.is_finite())
        .map(|t| (t.net_pnl / cap) * 100.0)
        .collect();
    if out.len() < 3 {
        return Err(ApiError::new("STRESS_INVALID_TRADES", "Trade P&L series contains too few finite entries."));
    }
    Ok(out)
}

pub fn run_monte_carlo_stress_test(req: &StressTestRequest) -> Result<StressTestResult, ApiError> {
    let t0 = Instant::now();
    let returns_pct = extract_returns_pct(&req.trades, req.initial_capital)?;
    let sims = req.simulations.clamp(200, 10_000);
    let tpd = estimate_trades_per_day(&req.trades);
    let r_seed = derive_rule_seed(req.seed, &req.rule.id);

    let mut batch = run_stress_batch(&returns_pct, &req.rule, 1.0, tpd, sims, r_seed, true);
    batch.pass_days.sort_by(|a, b| a.total_cmp(b));
    batch.peak_dds.sort_by(|a, b| a.total_cmp(b));

    let failed = sims.saturating_sub(batch.passed);
    let pass_rate = batch.passed as f64 / sims as f64;
    let (ci_lo, ci_hi) = wilson_ci95(batch.passed, sims);
    let payout_sims = (sims / 2).clamp(300, 1_000);
    let payout_prob = simulate_funded_payout_prob(&returns_pct, &req.rule, 1.0, tpd, payout_sims, r_seed);
    let (exp_attempts, exp_fees, payout_pct, ev_usd) = compute_expected_value(pass_rate, payout_prob, &req.rule);
    let fail_denom = failed.max(1) as f64;
    let avg_days = if batch.pass_days.is_empty() {
        0.0
    } else {
        batch.pass_days.iter().sum::<f64>() / batch.pass_days.len() as f64
    };

    let sweep_sims = (sims / 2).clamp(400, 1_000);
    let mut sizing_sweep: Vec<StressSizingPoint> = SIZING_MULTIPLIERS
        .iter()
        .enumerate()
        .map(|(idx, &m)| {
            // Reuse exact main 1.0x result so the 1x tile always matches the headline pass rate & EV.
            if (m - 1.0).abs() < 1e-9 {
                return StressSizingPoint {
                    multiplier: m,
                    pass_rate_pct: (pass_rate * 1000.0).round() / 10.0,
                    expected_value_usd: ev_usd.round(),
                    is_best_pass: false,
                    is_best_ev: false,
                };
            }
            let m_seed = r_seed.wrapping_add((idx as u64 + 1) * 9_973);
            let sb = run_stress_batch(&returns_pct, &req.rule, m, tpd, sweep_sims, m_seed, false);
            let pr = sb.passed as f64 / sweep_sims as f64;
            let m_pay = simulate_funded_payout_prob(&returns_pct, &req.rule, m, tpd, sweep_sims / 2, m_seed);
            let (_, _, _, ev) = compute_expected_value(pr, m_pay, &req.rule);
            StressSizingPoint {
                multiplier: m,
                pass_rate_pct: (pr * 1000.0).round() / 10.0,
                expected_value_usd: ev.round(),
                is_best_pass: false,
                is_best_ev: false,
            }
        })
        .collect();

    if let Some((i, _)) = sizing_sweep.iter().enumerate().max_by(|a, b| a.1.pass_rate_pct.total_cmp(&b.1.pass_rate_pct)) {
        sizing_sweep[i].is_best_pass = true;
    }
    if let Some((i, _)) = sizing_sweep.iter().enumerate().max_by(|a, b| a.1.expected_value_usd.total_cmp(&b.1.expected_value_usd)) {
        sizing_sweep[i].is_best_ev = true;
    }

    Ok(StressTestResult {
        rule: req.rule.clone(),
        simulations: sims,
        passed_count: batch.passed,
        failed_count: failed,
        pass_rate_pct: (pass_rate * 1000.0).round() / 10.0,
        ci95_low_pct: (ci_lo * 10.0).round() / 10.0,
        ci95_high_pct: (ci_hi * 10.0).round() / 10.0,
        robustness: robustness_label(pass_rate * 100.0),
        median_days_to_pass: percentile_sorted(&batch.pass_days, 50.0).round(),
        avg_days_to_pass: (avg_days * 10.0).round() / 10.0,
        expected_attempts: (exp_attempts * 10.0).round() / 10.0,
        expected_fees_usd: exp_fees.round(),
        payout_once_funded_pct: (payout_pct * 10.0).round() / 10.0,
        expected_value_usd: ev_usd.round(),
        mc_max_dd_p50_pct: (percentile_sorted(&batch.peak_dds, 50.0) * 10.0).round() / 10.0,
        mc_max_dd_p95_pct: (percentile_sorted(&batch.peak_dds, 95.0) * 10.0).round() / 10.0,
        mc_max_dd_p99_pct: (percentile_sorted(&batch.peak_dds, 99.0) * 10.0).round() / 10.0,
        risk_of_ruin_pct: (((batch.daily_fail + batch.max_fail) as f64 / sims as f64) * 1000.0).round() / 10.0,
        failure_breakdown: StressFailureBreakdown {
            daily_dd_pct: if failed == 0 { 0.0 } else { ((batch.daily_fail as f64 / fail_denom) * 1000.0).round() / 10.0 },
            max_dd_pct: if failed == 0 { 0.0 } else { ((batch.max_fail as f64 / fail_denom) * 1000.0).round() / 10.0 },
            too_slow_pct: if failed == 0 { 0.0 } else { ((batch.slow_fail as f64 / fail_denom) * 1000.0).round() / 10.0 },
        },
        sample_paths: batch.sample_paths,
        median_path: batch.median_path,
        sizing_sweep,
        duration_ms: (t0.elapsed().as_secs_f64() * 1000.0 * 10.0).round() / 10.0,
    })
}

pub fn match_prop_firm_challenges(
    trades: &[StressTradeInput],
    initial_capital: f64,
    simulations: usize,
    seed: u64,
) -> Result<PropFirmMatchSummary, ApiError> {
    let t0 = Instant::now();
    let returns_pct = extract_returns_pct(trades, initial_capital)?;
    let sims = simulations.clamp(200, 10_000);
    let tpd = estimate_trades_per_day(trades);
    let payout_sims = (sims / 2).clamp(300, 1_000);

    let mut matches: Vec<PropFirmMatchItem> = prop_firm_presets()
        .into_iter()
        .map(|rule| {
            let r_seed = derive_rule_seed(seed, &rule.id);
            let mut b = run_stress_batch(&returns_pct, &rule, 1.0, tpd, sims, r_seed, true);
            b.pass_days.sort_by(|a, b| a.total_cmp(b));
            b.peak_dds.sort_by(|a, b| a.total_cmp(b));
            let pr = b.passed as f64 / sims as f64;
            let (ci_lo, ci_hi) = wilson_ci95(b.passed, sims);
            let p_pay = simulate_funded_payout_prob(&returns_pct, &rule, 1.0, tpd, payout_sims, r_seed);
            let (_, exp_fees, _, ev_usd) = compute_expected_value(pr, p_pay, &rule);
            PropFirmMatchItem {
                rule,
                pass_rate_pct: (pr * 1000.0).round() / 10.0,
                ci95_low_pct: (ci_lo * 10.0).round() / 10.0,
                ci95_high_pct: (ci_hi * 10.0).round() / 10.0,
                robustness: robustness_label(pr * 100.0),
                median_days_to_pass: percentile_sorted(&b.pass_days, 50.0).round(),
                expected_fees_usd: exp_fees.round(),
                expected_value_usd: ev_usd.round(),
                mc_max_dd_p95_pct: (percentile_sorted(&b.peak_dds, 95.0) * 10.0).round() / 10.0,
                median_path: b.median_path,
            }
        })
        .collect();

    matches.sort_by(|a, b| b.pass_rate_pct.total_cmp(&a.pass_rate_pct));
    let passed_firms = matches.iter().filter(|m| m.pass_rate_pct >= 50.0).count();
    let total_firms = matches.len();
    Ok(PropFirmMatchSummary {
        passed_firms,
        total_firms,
        simulations_per_firm: sims,
        duration_ms: (t0.elapsed().as_secs_f64() * 1000.0 * 10.0).round() / 10.0,
        matches,
    })
}
