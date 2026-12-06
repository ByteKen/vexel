use crate::domain::context_v2::{SwingScope, SwingV2};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::round_prec;

#[derive(Debug, Clone)]
pub struct InternalSwing {
    pub bar_index: usize,
    pub confirm_index: usize,
    pub swing: SwingV2,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct ActiveLeg {
    pub dir_up: Option<bool>,
    pub ext_price: f64,
}

fn make_swing(
    scope: SwingScope, kind: &str, bar_idx: usize, confirm_idx: usize,
    bar: &Bar, price: f64, prec: u32,
) -> InternalSwing {
    let prefix = match scope { SwingScope::External => "sw_ext", SwingScope::Internal => "sw_int" };
    InternalSwing {
        bar_index: bar_idx,
        confirm_index: confirm_idx,
        swing: SwingV2 {
            id: format!("{prefix}_{}", bar.time),
            scope,
            kind: kind.into(),
            label: if kind == "HIGH" { "HH".into() } else { "LL".into() },
            time: bar.time,
            price: round_prec(price, prec),
        },
    }
}

fn label_swings(swings: &mut [InternalSwing], atr: &[f64]) {
    let (mut prev_high, mut prev_low): (Option<f64>, Option<f64>) = (None, None);
    for item in swings.iter_mut() {
        let tol = 0.15 * atr.get(item.bar_index).copied().unwrap_or(0.0);
        let p = item.swing.price;
        if item.swing.kind == "HIGH" {
            item.swing.label = match prev_high {
                Some(ph) if (p - ph).abs() <= tol => "EQH".into(),
                Some(ph) if p > ph => "HH".into(),
                Some(_) => "LH".into(),
                None => "HH".into(),
            };
            prev_high = Some(p);
        } else {
            item.swing.label = match prev_low {
                Some(pl) if (p - pl).abs() <= tol => "EQL".into(),
                Some(pl) if p > pl => "HL".into(),
                Some(_) => "LL".into(),
                None => "LL".into(),
            };
            prev_low = Some(p);
        }
    }
}

/// Module 2: Guaranteed strictly alternating `HIGH <-> LOW` swings filtered by ATR prominence.
pub fn detect_alternating_swings(
    bars: &[Bar],
    atr: &[f64],
    min_reversal_atr: f64,
    min_bars_apart: usize,
    scope: SwingScope,
    precision: u32,
) -> (Vec<InternalSwing>, ActiveLeg) {
    let mut swings = Vec::new();
    if bars.len() < 15 {
        return (swings, ActiveLeg::default());
    }
    let mut dir_up: Option<bool> = None;
    let (mut ext_idx, mut high_idx, mut low_idx) = (0usize, 0usize, 0usize);
    let (mut ext_high, mut ext_low) = (bars[0].high, bars[0].low);

    for i in 1..bars.len() {
        let threshold = (atr.get(i).copied().unwrap_or(0.0) * min_reversal_atr).max(1e-9);
        match dir_up {
            None => {
                if bars[i].high > ext_high { ext_high = bars[i].high; high_idx = i; }
                if bars[i].low < ext_low { ext_low = bars[i].low; low_idx = i; }
                if ext_high - bars[i].low >= threshold && i.saturating_sub(high_idx) >= min_bars_apart {
                    swings.push(make_swing(scope, "HIGH", high_idx, i, &bars[high_idx], ext_high, precision));
                    dir_up = Some(false);
                    ext_low = bars[i].low;
                    ext_idx = i;
                } else if bars[i].high - ext_low >= threshold && i.saturating_sub(low_idx) >= min_bars_apart {
                    swings.push(make_swing(scope, "LOW", low_idx, i, &bars[low_idx], ext_low, precision));
                    dir_up = Some(true);
                    ext_high = bars[i].high;
                    ext_idx = i;
                }
            }
            Some(true) => {
                if bars[i].high >= ext_high {
                    ext_high = bars[i].high;
                    ext_idx = i;
                } else if ext_high - bars[i].low >= threshold && i.saturating_sub(ext_idx) >= min_bars_apart {
                    swings.push(make_swing(scope, "HIGH", ext_idx, i, &bars[ext_idx], ext_high, precision));
                    dir_up = Some(false);
                    let scan_start = (ext_idx + min_bars_apart).min(i);
                    let (mut best_l, mut best_idx) = (bars[i].low, i);
                    for (j, b) in bars.iter().enumerate().take(i + 1).skip(scan_start) {
                        if b.low <= best_l { best_l = b.low; best_idx = j; }
                    }
                    ext_low = best_l;
                    ext_idx = best_idx;
                }
            }
            Some(false) => {
                if bars[i].low <= ext_low {
                    ext_low = bars[i].low;
                    ext_idx = i;
                } else if bars[i].high - ext_low >= threshold && i.saturating_sub(ext_idx) >= min_bars_apart {
                    swings.push(make_swing(scope, "LOW", ext_idx, i, &bars[ext_idx], ext_low, precision));
                    dir_up = Some(true);
                    let scan_start = (ext_idx + min_bars_apart).min(i);
                    let (mut best_h, mut best_idx) = (bars[i].high, i);
                    for (j, b) in bars.iter().enumerate().take(i + 1).skip(scan_start) {
                        if b.high >= best_h { best_h = b.high; best_idx = j; }
                    }
                    ext_high = best_h;
                    ext_idx = best_idx;
                }
            }
        }
    }
    label_swings(&mut swings, atr);
    let ext_price = match dir_up { Some(true) => ext_high, Some(false) => ext_low, None => ext_high };
    (swings, ActiveLeg { dir_up, ext_price })
}
