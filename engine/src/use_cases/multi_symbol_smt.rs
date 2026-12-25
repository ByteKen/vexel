use std::collections::HashMap;
use crate::domain::context_v2::SwingScope;
use crate::domain::market::Bar;
pub use crate::domain::multi_symbol_smt::{
    MultiSymbolSmtReport, PairCorrelationSnapshot, SmtDivergence, SmtSwingPoint, SymbolSmtSnapshot,
};
use crate::use_cases::structure_indicators::{
    compute_atr14_series, normalize_timeframe, round_prec, symbol_precision, timeframe_seconds,
};
use crate::use_cases::swings_v2::{detect_alternating_swings, InternalSwing};

fn to_point(s: &InternalSwing) -> SmtSwingPoint {
    SmtSwingPoint { price: s.swing.price, time: s.swing.time, label: s.swing.label.clone() }
}

fn extract_swings(bars: &[Bar], prec: u32) -> (Option<SmtSwingPoint>, Option<SmtSwingPoint>, Option<SmtSwingPoint>, Option<SmtSwingPoint>) {
    if bars.len() < 15 { return (None, None, None, None); }
    let atr = compute_atr14_series(bars);
    let (mut swings, _) = detect_alternating_swings(bars, &atr, 1.0, 2, SwingScope::External, prec);
    if swings.len() < 4 {
        let (fallback, _) = detect_alternating_swings(bars, &atr, 0.5, 1, SwingScope::External, prec);
        if fallback.len() > swings.len() { swings = fallback; }
    }
    let highs: Vec<&InternalSwing> = swings.iter().filter(|s| s.swing.kind == "HIGH").collect();
    let lows: Vec<&InternalSwing> = swings.iter().filter(|s| s.swing.kind == "LOW").collect();
    let recent_hi = highs.last().copied().map(to_point);
    let prior_hi = highs.len().checked_sub(2).and_then(|i| highs.get(i)).copied().map(to_point);
    let recent_lo = lows.last().copied().map(to_point);
    let prior_lo = lows.len().checked_sub(2).and_then(|i| lows.get(i)).copied().map(to_point);
    (recent_hi, prior_hi, recent_lo, prior_lo)
}

fn infer_bias(hi2: Option<&SmtSwingPoint>, hi1: Option<&SmtSwingPoint>, lo2: Option<&SmtSwingPoint>, lo1: Option<&SmtSwingPoint>) -> String {
    match (hi2, hi1, lo2, lo1) {
        (Some(h2), Some(h1), Some(l2), Some(l1)) => {
            if h2.price > h1.price && l2.price > l1.price { "BULLISH".into() }
            else if h2.price < h1.price && l2.price < l1.price { "BEARISH".into() }
            else { "RANGING".into() }
        }
        _ => "UNKNOWN".into(),
    }
}

fn pearson_return_correlation(a: &[Bar], b: &[Bar], lookback_bars: usize) -> (usize, Option<f64>) {
    let b_map: HashMap<i64, f64> = b.iter().map(|bar| (bar.time, bar.close)).collect();
    let mut aligned: Vec<(f64, f64)> = a.iter()
        .filter_map(|bar| b_map.get(&bar.time).map(|&bc| (bar.close, bc)))
        .collect();
    let count = aligned.len();
    if count > lookback_bars + 1 {
        aligned.drain(0..count - (lookback_bars + 1));
    }
    if aligned.len() < 6 { return (aligned.len(), None); }

    let mut ra = Vec::with_capacity(aligned.len() - 1);
    let mut rb = Vec::with_capacity(aligned.len() - 1);
    for w in aligned.windows(2) {
        if w[0].0.abs() > 1e-12 && w[0].1.abs() > 1e-12 {
            ra.push((w[1].0 - w[0].0) / w[0].0);
            rb.push((w[1].1 - w[0].1) / w[0].1);
        }
    }
    let n = ra.len() as f64;
    if ra.len() < 5 { return (aligned.len(), None); }
    let mean_a = ra.iter().sum::<f64>() / n;
    let mean_b = rb.iter().sum::<f64>() / n;
    let (mut cov, mut var_a, mut var_b) = (0.0, 0.0, 0.0);
    for (x, y) in ra.iter().zip(rb.iter()) {
        let da = x - mean_a;
        let db = y - mean_b;
        cov += da * db;
        var_a += da * da;
        var_b += db * db;
    }
    let denom = (var_a * var_b).sqrt();
    if denom <= 1e-12 { return (aligned.len(), None); }
    Some(((cov / denom).clamp(-1.0, 1.0) * 1000.0).round() / 1000.0)
        .map(|r| (aligned.len(), Some(r)))
        .unwrap_or((aligned.len(), None))
}

fn check_smt_pair(
    primary: &SymbolSmtSnapshot,
    secondary: &SymbolSmtSnapshot,
    corr: f64,
    tf_sec: i64,
    out: &mut Vec<SmtDivergence>,
) {
    let max_lag_sec = (tf_sec.max(60)) * 10;
    let lag_bars = |t1: i64, t2: i64| ((t1 - t2).abs()) / tf_sec.max(60);

    if corr >= 0.35 {
        if let (Some(p2), Some(p1), Some(s2), Some(s1)) = (
            primary.recent_swing_low.as_ref(), primary.prior_swing_low.as_ref(),
            secondary.recent_swing_low.as_ref(), secondary.prior_swing_low.as_ref(),
        ) {
            if (p2.time - s2.time).abs() <= max_lag_sec {
                if p2.price < p1.price && s2.price > s1.price {
                    out.push(SmtDivergence {
                        primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                        relationship: "POSITIVE".into(), direction: "BULLISH".into(),
                        detail: format!("{} swept Lower Low ({} < {}) while correlated {} held Higher Low ({} > {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                        primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                    });
                } else if p2.price > p1.price && s2.price < s1.price {
                    out.push(SmtDivergence {
                        primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                        relationship: "POSITIVE".into(), direction: "BULLISH".into(),
                        detail: format!("{} held Higher Low ({} > {}) while correlated {} swept Lower Low ({} < {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                        primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                    });
                }
            }
        }
        if let (Some(p2), Some(p1), Some(s2), Some(s1)) = (
            primary.recent_swing_high.as_ref(), primary.prior_swing_high.as_ref(),
            secondary.recent_swing_high.as_ref(), secondary.prior_swing_high.as_ref(),
        ) {
            if (p2.time - s2.time).abs() <= max_lag_sec {
                if p2.price > p1.price && s2.price < s1.price {
                    out.push(SmtDivergence {
                        primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                        relationship: "POSITIVE".into(), direction: "BEARISH".into(),
                        detail: format!("{} swept Higher High ({} > {}) while correlated {} failed with Lower High ({} < {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                        primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                    });
                } else if p2.price < p1.price && s2.price > s1.price {
                    out.push(SmtDivergence {
                        primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                        relationship: "POSITIVE".into(), direction: "BEARISH".into(),
                        detail: format!("{} printed Lower High ({} < {}) while correlated {} swept Higher High ({} > {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                        primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                    });
                }
            }
        }
    } else if corr <= -0.35 {
        // Inverse pair (e.g. GOLD vs DXY): Primary LL vs Inverse LH => Bullish SMT on Primary
        if let (Some(p2), Some(p1), Some(s2), Some(s1)) = (
            primary.recent_swing_low.as_ref(), primary.prior_swing_low.as_ref(),
            secondary.recent_swing_high.as_ref(), secondary.prior_swing_high.as_ref(),
        ) {
            if (p2.time - s2.time).abs() <= max_lag_sec && ((p2.price < p1.price && s2.price < s1.price) || (p2.price > p1.price && s2.price > s1.price)) {
                out.push(SmtDivergence {
                    primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                    relationship: "INVERSE".into(), direction: "BULLISH".into(),
                    detail: format!("Inverse SMT: {} swing low ({} vs {}) diverged from {} swing high ({} vs {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                    primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                });
            }
        }
        // Inverse pair: Primary HH vs Inverse HL => Bearish SMT on Primary
        if let (Some(p2), Some(p1), Some(s2), Some(s1)) = (
            primary.recent_swing_high.as_ref(), primary.prior_swing_high.as_ref(),
            secondary.recent_swing_low.as_ref(), secondary.prior_swing_low.as_ref(),
        ) {
            if (p2.time - s2.time).abs() <= max_lag_sec && ((p2.price > p1.price && s2.price > s1.price) || (p2.price < p1.price && s2.price < s1.price)) {
                out.push(SmtDivergence {
                    primary: primary.symbol.clone(), secondary: secondary.symbol.clone(),
                    relationship: "INVERSE".into(), direction: "BEARISH".into(),
                    detail: format!("Inverse SMT: {} swing high ({} vs {}) diverged from {} swing low ({} vs {}).", primary.symbol, p2.price, p1.price, secondary.symbol, s2.price, s1.price),
                    primary_swing_time: p2.time, secondary_swing_time: s2.time, bar_lag: lag_bars(p2.time, s2.time),
                });
            }
        }
    }
}

/// Computes rolling return correlation and Smart Money Technique (SMT) swing divergences across 2–4 symbols.
pub fn analyze_multi_symbol_smt(
    timeframe: &str,
    series: &[(String, Vec<Bar>)],
    lookback_bars: usize,
) -> MultiSymbolSmtReport {
    let tf = normalize_timeframe(timeframe);
    let tf_sec = timeframe_seconds(tf);
    let lookback = lookback_bars.clamp(15, 200);
    let primary_symbol = series.first().map(|(s, _)| s.clone()).unwrap_or_default();

    let symbols: Vec<SymbolSmtSnapshot> = series.iter().map(|(sym, bars)| {
        let prec = symbol_precision(sym);
        let (r_hi, p_hi, r_lo, p_lo) = extract_swings(bars, prec);
        let bias = infer_bias(r_hi.as_ref(), p_hi.as_ref(), r_lo.as_ref(), p_lo.as_ref());
        let last_close = bars.last().map(|b| round_prec(b.close, prec));
        let last_bar_time = bars.last().map(|b| b.time);
        let change_pct = if bars.len() >= 2 {
            let start = bars[bars.len().saturating_sub(lookback.min(bars.len()))].close;
            let end = bars.last().map(|b| b.close).unwrap_or(start);
            (start.abs() > 1e-12).then(|| round_prec(((end - start) / start) * 100.0, 2))
        } else { None };
        SymbolSmtSnapshot {
            symbol: sym.clone(), bar_count: bars.len(), data_ready: bars.len() >= 15,
            last_close, last_bar_time, change_pct, bias,
            recent_swing_high: r_hi, prior_swing_high: p_hi, recent_swing_low: r_lo, prior_swing_low: p_lo,
        }
    }).collect();

    let mut pairs = Vec::new();
    let mut smt_divergences = Vec::new();
    if let (Some(primary_snap), Some((_, primary_bars))) = (symbols.first(), series.first()) {
        for idx in 1..series.len() {
            let (aligned_bars, corr) = pearson_return_correlation(primary_bars, &series[idx].1, lookback);
            let relationship = match corr {
                Some(r) if r >= 0.45 => "POSITIVE",
                Some(r) if r <= -0.45 => "INVERSE",
                _ => "WEAK_OR_UNCORRELATED",
            };
            pairs.push(PairCorrelationSnapshot {
                primary: primary_snap.symbol.clone(),
                secondary: symbols[idx].symbol.clone(),
                aligned_bars,
                correlation: corr,
                relationship: relationship.into(),
            });
            if let Some(r) = corr {
                check_smt_pair(primary_snap, &symbols[idx], r, tf_sec, &mut smt_divergences);
            }
        }
    }

    MultiSymbolSmtReport {
        schema: "tavi.multi_symbol_smt.v1".into(),
        timeframe: tf.into(),
        lookback_bars: lookback,
        primary_symbol,
        symbols,
        pairs,
        smt_divergences,
    }
}
