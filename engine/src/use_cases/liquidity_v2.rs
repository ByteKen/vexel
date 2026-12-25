use crate::domain::context_v2::{LiquidityPoolPoi, SweepPoi};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::round_prec;
use crate::use_cases::structure_v2::InternalSwing;

/// Module 4a: Filtered Sweeps (eliminates micro-wicks and stale distant sweeps).
pub fn detect_filtered_sweeps(
    bars: &[Bar],
    atr: &[f64],
    swings: &[InternalSwing],
    pdh: Option<f64>,
    pdl: Option<f64>,
    current_price: f64,
    _current_spread: f64,
    precision: u32,
) -> Vec<SweepPoi> {
    if bars.is_empty() || atr.is_empty() { return Vec::new(); }
    let n = bars.len();
    let cur_atr = atr.last().copied().unwrap_or(0.0).max(1e-9);
    let min_i = n.saturating_sub(41);
    let mut sweeps: Vec<SweepPoi> = Vec::new();

    for s in swings {
        let lvl = s.swing.price;
        if (current_price - lvl).abs() > 3.5 * cur_atr { continue; }
        let start = (s.confirm_index + 1).max(1);
        let mut latest_match: Option<SweepPoi> = None;

        for i in start..n {
            let b = &bars[i];
            let atr_i = atr[i].max(1e-9);
            let min_pen = 0.10 * atr_i;
            let gate = 0.20 * atr_i;
            let range = (b.high - b.low).max(1e-9);

            if s.swing.kind == "HIGH" {
                if b.close > lvl + gate { break; }
                let pen = b.high - lvl;
                let rej = (b.high - b.close) / range;
                if i >= min_i && pen >= min_pen && b.close < lvl && rej >= 0.45 {
                    latest_match = Some(SweepPoi {
                        id: format!("swp_{}", b.time),
                        kind: "SWING_HIGH_SWEEP".into(),
                        level: round_prec(lvl, precision),
                        wick_extreme: round_prec(b.high, precision),
                        penetration_atr: round_prec(pen / atr_i, 2),
                        rejection_close_strength: round_prec(rej, 2),
                        bars_ago: n - 1 - i,
                        time: b.time,
                    });
                }
            } else {
                if b.close < lvl - gate { break; }
                let pen = lvl - b.low;
                let rej = (b.close - b.low) / range;
                if i >= min_i && pen >= min_pen && b.close > lvl && rej >= 0.45 {
                    latest_match = Some(SweepPoi {
                        id: format!("swp_{}", b.time),
                        kind: "SWING_LOW_SWEEP".into(),
                        level: round_prec(lvl, precision),
                        wick_extreme: round_prec(b.low, precision),
                        penetration_atr: round_prec(pen / atr_i, 2),
                        rejection_close_strength: round_prec(rej, 2),
                        bars_ago: n - 1 - i,
                        time: b.time,
                    });
                }
            }
        }
        if let Some(m) = latest_match {
            if !sweeps.iter().any(|x| x.time == m.time && x.kind == m.kind) {
                sweeps.push(m);
            }
        }
    }

    // Only evaluate PDH/PDL sweeps on bars belonging to the current trading day (after PDH/PDL formed)
    // so historical bars from days prior to PDH/PDL are never falsely tagged as sweeping future levels.
    let today_start = bars.last().map(|b| b.time.div_euclid(86_400) * 86_400).unwrap_or(0);
    for (level_opt, is_high, kind_name) in [(pdh, true, "PDH_SWEEP"), (pdl, false, "PDL_SWEEP")] {
        let Some(lvl) = level_opt else { continue };
        if (current_price - lvl).abs() > 3.5 * cur_atr { continue; }
        for i in (min_i..n).rev() {
            let b = &bars[i];
            if b.time < today_start { break; }
            let atr_i = atr[i].max(1e-9);
            let min_pen = 0.10 * atr_i;
            let range = (b.high - b.low).max(1e-9);
            let (pen, closed_back, rej, ext) = if is_high {
                (b.high - lvl, b.close < lvl, (b.high - b.close) / range, b.high)
            } else {
                (lvl - b.low, b.close > lvl, (b.close - b.low) / range, b.low)
            };
            if pen >= min_pen && closed_back && rej >= 0.45 {
                sweeps.push(SweepPoi {
                    id: format!("swp_{}_{}", kind_name.to_ascii_lowercase(), b.time),
                    kind: kind_name.into(),
                    level: round_prec(lvl, precision),
                    wick_extreme: round_prec(ext, precision),
                    penetration_atr: round_prec(pen / atr_i, 2),
                    rejection_close_strength: round_prec(rej, 2),
                    bars_ago: n - 1 - i,
                    time: b.time,
                });
                break;
            }
        }
    }

    sweeps.sort_by_key(|s| s.time);
    if sweeps.len() > 6 { sweeps.drain(0..sweeps.len() - 6); }
    sweeps
}

/// Module 4b: Equal Highs / Equal Lows (`EQH` / `EQL`) liquidity pool clustering.
pub fn detect_liquidity_pools(
    bars: &[Bar],
    atr: &[f64],
    swings: &[InternalSwing],
    current_price: f64,
    _current_spread: f64,
    precision: u32,
) -> Vec<LiquidityPoolPoi> {
    if bars.is_empty() || atr.is_empty() { return Vec::new(); }
    let cur_atr = atr.last().copied().unwrap_or(0.0).max(1e-9);
    let tol = 0.20 * cur_atr;
    let mut pools = Vec::new();

    for is_high in [true, false] {
        let mut pts: Vec<&InternalSwing> = swings.iter()
            .filter(|s| (s.swing.kind == "HIGH") == is_high)
            .collect();
        pts.sort_by_key(|s| s.bar_index);
        pts.dedup_by_key(|s| s.bar_index);

        let mut clusters: Vec<Vec<&InternalSwing>> = Vec::new();
        for p in pts {
            if let Some(cluster) = clusters.iter_mut().rev().find(|c| {
                let lo = c.iter().map(|x| x.swing.price).fold(f64::INFINITY, f64::min).min(p.swing.price);
                let hi = c.iter().map(|x| x.swing.price).fold(f64::NEG_INFINITY, f64::max).max(p.swing.price);
                hi - lo <= tol
            }) {
                cluster.push(p);
            } else {
                clusters.push(vec![p]);
            }
        }

        for cluster in clusters {
            if cluster.len() < 2 { continue; }
            let lo = cluster.iter().map(|x| x.swing.price).fold(f64::INFINITY, f64::min);
            let hi = cluster.iter().map(|x| x.swing.price).fold(f64::NEG_INFINITY, f64::max);
            let level = if is_high { hi } else { lo };
            let last_idx = cluster.iter().map(|x| x.bar_index).max().unwrap_or(0);
            let first_time = cluster.iter().map(|x| x.swing.time).min().unwrap_or(0);
            let last_time = cluster.iter().map(|x| x.swing.time).max().unwrap_or(0);

            let mut status = "INTACT";
            let mut break_bar_idx = last_idx;
            for k in (last_idx + 1)..bars.len() {
                let atr_k = atr[k].max(1e-9);
                let gate = 0.20 * atr_k;
                let min_pen = 0.10 * atr_k;
                if is_high {
                    if bars[k].close > hi + gate { status = "SWEPT_AND_BROKEN"; break_bar_idx = k; break; }
                    if bars[k].high >= hi + min_pen && bars[k].close <= hi { status = "SWEPT"; }
                } else {
                    if bars[k].close < lo - gate { status = "SWEPT_AND_BROKEN"; break_bar_idx = k; break; }
                    if bars[k].low <= lo - min_pen && bars[k].close >= lo { status = "SWEPT"; }
                }
            }

            let bars_since_break = bars.len().saturating_sub(1).saturating_sub(break_bar_idx);
            if status == "SWEPT_AND_BROKEN" && bars_since_break > 25 { continue; }
            if (current_price - level).abs() > 4.5 * cur_atr { continue; }

            let kind = if is_high { "EQH" } else { "EQL" };
            let side = if is_high { "BSL" } else { "SSL" };
            let lvl_tag = (level * 10_f64.powi((precision.min(2)) as i32)).round() as i64;
            pools.push(LiquidityPoolPoi {
                id: format!("liq_{}_{}", kind.to_ascii_lowercase(), lvl_tag),
                kind: kind.into(),
                side: side.into(),
                level: round_prec(level, precision),
                cluster_range: [round_prec(lo, precision), round_prec(hi, precision)],
                touches: cluster.len(),
                status: status.into(),
                first_touch_time: first_time,
                last_touch_time: last_time,
            });
        }
    }

    pools.sort_by(|a, b| (a.level - current_price).abs().partial_cmp(&(b.level - current_price).abs()).unwrap_or(std::cmp::Ordering::Equal));
    pools.truncate(6);
    pools
}
