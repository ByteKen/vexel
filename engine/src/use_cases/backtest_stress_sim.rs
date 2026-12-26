use crate::domain::backtest::{PropFirmRule, StressSamplePath, StressTradeInput};

pub const MAX_SAMPLE_PATHS: usize = 36;
pub const CURVE_POINTS: usize = 40;

#[derive(Clone)]
pub struct Rng64(u64);

impl Rng64 {
    pub fn new(seed: u64) -> Self {
        Self(if seed == 0 { 0x9E37_79B9_7F4A_7C15 } else { seed })
    }
    #[inline]
    pub fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    #[inline]
    pub fn gen_index(&mut self, bound: usize) -> usize {
        (self.next_u64() as usize) % bound
    }
}

/// Deterministic per-rule seed so left-rail matcher cards and right-pane detail agree identically.
pub fn derive_rule_seed(base_seed: u64, rule_id: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325 ^ base_seed;
    for b in rule_id.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    if h == 0 { 1 } else { h }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum AttemptOutcome { Passed, DailyDd, MaxDd, TooSlow }

pub struct BatchOutput {
    pub passed: usize, pub daily_fail: usize, pub max_fail: usize, pub slow_fail: usize,
    pub pass_days: Vec<f64>, pub peak_dds: Vec<f64>,
    pub sample_paths: Vec<StressSamplePath>, pub median_path: Vec<f64>,
}

pub fn estimate_trades_per_day(trades: &[StressTradeInput]) -> f64 {
    if trades.len() < 2 { return 1.5; }
    let min_t = trades.iter().map(|t| t.entry_time.min(t.exit_time)).min().unwrap_or(0);
    let max_t = trades.iter().map(|t| t.entry_time.max(t.exit_time)).max().unwrap_or(0);
    let span_days = ((max_t - min_t) as f64 / 86_400.0).max(1.0);
    let trading_days = (span_days * (5.0 / 7.0)).max(1.0);
    (trades.len() as f64 / trading_days).clamp(0.25, 18.0)
}

pub fn percentile_sorted(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() { return 0.0; }
    let pos = ((p.clamp(0.0, 100.0) / 100.0) * (sorted.len().saturating_sub(1) as f64)).round() as usize;
    sorted[pos.min(sorted.len() - 1)]
}

pub fn wilson_ci95(passed: usize, total: usize) -> (f64, f64) {
    if total == 0 { return (0.0, 0.0); }
    let n = total as f64;
    let p = passed as f64 / n;
    let z = 1.96_f64;
    let z2 = z * z;
    let denom = 1.0 + z2 / n;
    let center = (p + z2 / (2.0 * n)) / denom;
    let margin = (z * ((p * (1.0 - p) + z2 / (4.0 * n)) / n).sqrt()) / denom;
    (((center - margin) * 100.0).clamp(0.0, 100.0), ((center + margin) * 100.0).clamp(0.0, 100.0))
}

pub fn robustness_label(pass_rate_pct: f64) -> String {
    if pass_rate_pct >= 70.0 { "Robust".into() }
    else if pass_rate_pct >= 45.0 { "Moderate".into() }
    else if pass_rate_pct >= 20.0 { "Fragile".into() }
    else { "Unlikely".into() }
}

/// Computes funded EV using simulated payout probability (`p_payout` for a +5% funded payout cycle).
pub fn compute_expected_value(pass_rate: f64, payout_prob: f64, rule: &PropFirmRule) -> (f64, f64, f64, f64) {
    let split = (rule.payout_split_pct / 100.0).clamp(0.1, 1.0);
    let p_pay = payout_prob.clamp(0.0, 0.98);
    let single_payout_usd = rule.account_size * 0.05 * split;
    let expected_payouts = p_pay + p_pay * p_pay + p_pay * p_pay * p_pay;
    let attempts = if pass_rate > 0.01 { (1.0 / pass_rate).min(50.0) } else { 50.0 };
    let expected_fees = attempts * rule.fee_usd;
    let ev = (expected_payouts * single_payout_usd) - expected_fees;
    (attempts, expected_fees, p_pay * 100.0, ev)
}

fn downsample_curve(raw: &[f64], target_len: usize) -> Vec<f64> {
    if raw.len() <= target_len || target_len < 2 {
        return raw.iter().map(|v| (v * 100.0).round() / 100.0).collect();
    }
    let last = raw.len() - 1;
    (0..target_len)
        .map(|i| (raw[(i * last) / (target_len - 1)] * 100.0).round() / 100.0)
        .collect()
}

fn simulate_phase(
    returns_pct: &[f64], target_pct: f64, rule: &PropFirmRule, multiplier: f64,
    trades_per_day: f64, max_days: u32, rng: &mut Rng64, curve_out: Option<&mut Vec<f64>>,
) -> (AttemptOutcome, u32, f64) {
    let mut equity_pct = 0.0_f64;
    let mut hwm_pct = 0.0_f64;
    let mut peak_dd_pct = 0.0_f64;
    let mut active_days = 0_u32;
    let mut carry = 0.0_f64;
    let mut curve = curve_out;

    for day in 1..=max_days {
        let day_start_eq = equity_pct;
        carry += trades_per_day;
        let n_trades = carry.floor() as usize;
        carry -= n_trades as f64;
        if n_trades > 0 { active_days += 1; }

        for _ in 0..n_trades {
            equity_pct += returns_pct[rng.gen_index(returns_pct.len())] * multiplier;
            if equity_pct > hwm_pct { hwm_pct = equity_pct; }
            let dd_ref = if rule.trailing_dd { hwm_pct } else { 0.0 };
            let cur_dd = (dd_ref - equity_pct).max(0.0);
            if cur_dd > peak_dd_pct { peak_dd_pct = cur_dd; }

            if rule.daily_dd_pct > 0.0 && (day_start_eq - equity_pct) >= rule.daily_dd_pct {
                if let Some(c) = curve.as_deref_mut() { c.push(equity_pct); }
                return (AttemptOutcome::DailyDd, day, peak_dd_pct);
            }
            if rule.max_dd_pct > 0.0 && cur_dd >= rule.max_dd_pct {
                if let Some(c) = curve.as_deref_mut() { c.push(equity_pct); }
                return (AttemptOutcome::MaxDd, day, peak_dd_pct);
            }
            if equity_pct >= target_pct && active_days >= rule.min_trading_days {
                if let Some(c) = curve.as_deref_mut() { c.push(equity_pct); }
                return (AttemptOutcome::Passed, day, peak_dd_pct);
            }
        }
        if let Some(c) = curve.as_deref_mut() { c.push(equity_pct); }
        if equity_pct >= target_pct && active_days >= rule.min_trading_days {
            return (AttemptOutcome::Passed, day, peak_dd_pct);
        }
    }
    (AttemptOutcome::TooSlow, max_days, peak_dd_pct)
}

fn simulate_single_attempt(
    returns_pct: &[f64], rule: &PropFirmRule, multiplier: f64,
    trades_per_day: f64, rng: &mut Rng64, record_curve: bool,
) -> (AttemptOutcome, u32, f64, Vec<f64>) {
    let max_days = rule.max_calendar_days.max(rule.min_trading_days.max(5));
    let mut curve = if record_curve { vec![0.0] } else { Vec::new() };
    let (out1, days1, dd1) = simulate_phase(
        returns_pct, rule.target_pct, rule, multiplier, trades_per_day, max_days, rng,
        record_curve.then_some(&mut curve),
    );
    if out1 != AttemptOutcome::Passed {
        return (out1, days1, dd1, curve);
    }
    if let Some(p2_target) = rule.phase2_target_pct.filter(|&v| v > 0.0) {
        let rem_days = max_days.saturating_sub(days1).max(rule.min_trading_days.max(5));
        let (out2, days2, dd2) = simulate_phase(
            returns_pct, p2_target, rule, multiplier, trades_per_day, rem_days, rng, None,
        );
        return (out2, days1.saturating_add(days2), dd1.max(dd2), curve);
    }
    (AttemptOutcome::Passed, days1, dd1, curve)
}

/// Estimates probability that a funded account survives to hit a +5% payout under the firm's DD rules.
pub fn simulate_funded_payout_prob(
    returns_pct: &[f64], rule: &PropFirmRule, multiplier: f64,
    trades_per_day: f64, sims: usize, seed: u64,
) -> f64 {
    let mut rng = Rng64::new(seed ^ 0x517c_c1b7_2722_0a95);
    let mut funded_rule = rule.clone();
    funded_rule.min_trading_days = 1;
    let mut paid = 0_usize;
    for _ in 0..sims {
        let (o, _, _) = simulate_phase(returns_pct, 5.0, &funded_rule, multiplier, trades_per_day, 60, &mut rng, None);
        if o == AttemptOutcome::Passed { paid += 1; }
    }
    paid as f64 / sims.max(1) as f64
}

pub fn run_stress_batch(
    returns_pct: &[f64], rule: &PropFirmRule, multiplier: f64, trades_per_day: f64,
    simulations: usize, seed: u64, collect_curves: bool,
) -> BatchOutput {
    let mut rng = Rng64::new(seed);
    let (mut passed, mut daily_fail, mut max_fail, mut slow_fail) = (0, 0, 0, 0);
    let mut pass_days: Vec<f64> = Vec::with_capacity(simulations / 2);
    let mut peak_dds: Vec<f64> = Vec::with_capacity(simulations);
    let mut sample_paths: Vec<StressSamplePath> = Vec::new();
    let sample_stride = (simulations / MAX_SAMPLE_PATHS.max(1)).max(1);

    for i in 0..simulations {
        let rec = collect_curves && (i % sample_stride == 0) && sample_paths.len() < MAX_SAMPLE_PATHS;
        let (outcome, days_used, peak_dd, raw_curve) =
            simulate_single_attempt(returns_pct, rule, multiplier, trades_per_day, &mut rng, rec);
        peak_dds.push(peak_dd);
        match outcome {
            AttemptOutcome::Passed => { passed += 1; pass_days.push(days_used as f64); }
            AttemptOutcome::DailyDd => daily_fail += 1,
            AttemptOutcome::MaxDd => max_fail += 1,
            AttemptOutcome::TooSlow => slow_fail += 1,
        }
        if rec {
            sample_paths.push(StressSamplePath {
                passed: outcome == AttemptOutcome::Passed,
                days_used,
                points: downsample_curve(&raw_curve, CURVE_POINTS),
            });
        }
    }

    let mut median_path = Vec::with_capacity(CURVE_POINTS);
    if !sample_paths.is_empty() {
        for step in 0..CURVE_POINTS {
            let mut col: Vec<f64> = sample_paths
                .iter()
                .map(|sp| sp.points[step.min(sp.points.len().saturating_sub(1))])
                .collect();
            col.sort_by(|a, b| a.total_cmp(b));
            median_path.push((percentile_sorted(&col, 50.0) * 100.0).round() / 100.0);
        }
    }
    BatchOutput { passed, daily_fail, max_fail, slow_fail, pass_days, peak_dds, sample_paths, median_path }
}
