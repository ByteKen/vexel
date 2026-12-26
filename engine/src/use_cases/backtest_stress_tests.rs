use crate::domain::backtest::{prop_firm_presets, StressTestRequest, StressTradeInput};
use crate::use_cases::backtest_stress::{match_prop_firm_challenges, run_monte_carlo_stress_test};

fn make_trades(pnls: &[f64]) -> Vec<StressTradeInput> {
    pnls.iter()
        .enumerate()
        .map(|(i, &net_pnl)| {
            let t0 = 1_700_000_000 + (i as i64) * 28_800; // ~3 trades/day
            StressTradeInput { net_pnl, entry_time: t0, exit_time: t0 + 7_200 }
        })
        .collect()
}

#[test]
fn strong_edge_strategy_passes_ftmo_deterministically_with_valid_ci_and_sizing_sweep() {
    // 60% win rate, +$220 win / -$110 loss on $10,000 capital (+2.2% / -1.1%)
    let mut pnls = Vec::new();
    for i in 0..60 {
        pnls.push(if i % 5 < 3 { 220.0 } else { -110.0 });
    }
    let rule = prop_firm_presets().remove(0);
    let req = StressTestRequest {
        trades: make_trades(&pnls),
        initial_capital: 10_000.0,
        rule,
        simulations: 1_000,
        seed: 42,
    };

    let r1 = run_monte_carlo_stress_test(&req).expect("stress test 1");
    let r2 = run_monte_carlo_stress_test(&req).expect("stress test 2");

    assert_eq!(r1.passed_count, r2.passed_count);
    assert!(r1.pass_rate_pct > 75.0, "expected high pass rate, got {}", r1.pass_rate_pct);
    assert!(r1.ci95_low_pct <= r1.pass_rate_pct && r1.pass_rate_pct <= r1.ci95_high_pct);
    assert_eq!(r1.robustness, "Robust");
    assert!(!r1.sample_paths.is_empty());
    assert!(!r1.median_path.is_empty());
    assert_eq!(r1.sizing_sweep.len(), 8);
    let one_x = r1.sizing_sweep.iter().find(|s| (s.multiplier - 1.0).abs() < 1e-9).expect("1x tile");
    assert_eq!(one_x.pass_rate_pct, r1.pass_rate_pct);
    assert_eq!(one_x.expected_value_usd, r1.expected_value_usd);
    assert_eq!(r1.sizing_sweep.iter().filter(|s| s.is_best_pass).count(), 1);
    assert_eq!(r1.sizing_sweep.iter().filter(|s| s.is_best_ev).count(), 1);
}

#[test]
fn losing_strategy_fails_reliably_and_trailing_dd_is_stricter_than_static() {
    let losing = make_trades(&[-250.0, -180.0, 90.0, -210.0, -160.0, 60.0, -200.0, -190.0, 80.0, -220.0]);
    let mut rule = prop_firm_presets().remove(0);
    let fail_res = run_monte_carlo_stress_test(&StressTestRequest {
        trades: losing,
        initial_capital: 10_000.0,
        rule: rule.clone(),
        simulations: 500,
        seed: 7,
    })
    .expect("losing stress test");
    assert!(fail_res.pass_rate_pct < 5.0);
    let fail_sum = fail_res.failure_breakdown.daily_dd_pct
        + fail_res.failure_breakdown.max_dd_pct
        + fail_res.failure_breakdown.too_slow_pct;
    assert!((fail_sum - 100.0).abs() <= 0.5, "breakdown sum={fail_sum}");

    // Mixed volatile strategy: trailing DD should never pass more often than static DD
    let volatile = make_trades(&[320.0, -290.0, 340.0, -280.0, 310.0, -260.0, 330.0, -250.0, 300.0, -240.0]);
    rule.trailing_dd = false;
    rule.max_dd_pct = 6.0;
    let static_res = run_monte_carlo_stress_test(&StressTestRequest {
        trades: volatile.clone(),
        initial_capital: 10_000.0,
        rule: rule.clone(),
        simulations: 800,
        seed: 99,
    })
    .expect("static");
    rule.trailing_dd = true;
    let trailing_res = run_monte_carlo_stress_test(&StressTestRequest {
        trades: volatile,
        initial_capital: 10_000.0,
        rule,
        simulations: 800,
        seed: 99,
    })
    .expect("trailing");
    assert!(trailing_res.pass_rate_pct <= static_res.pass_rate_pct);
}

#[test]
fn prop_firm_matcher_ranks_all_five_presets_and_rejects_too_few_trades() {
    let err = match_prop_firm_challenges(&make_trades(&[100.0, -50.0]), 10_000.0, 400, 1);
    assert!(err.is_err());

    let mut pnls = Vec::new();
    for i in 0..40 {
        pnls.push(if i % 3 != 0 { 180.0 } else { -110.0 });
    }
    let summary = match_prop_firm_challenges(&make_trades(&pnls), 10_000.0, 500, 123).expect("match");
    assert_eq!(summary.total_firms, 5);
    assert_eq!(summary.matches.len(), 5);
    assert!(summary.matches[0].pass_rate_pct >= summary.matches[4].pass_rate_pct);
}
