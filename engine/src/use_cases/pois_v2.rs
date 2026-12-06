use crate::domain::context_v2::{FvgPoi, OrderBlockPoi, PoisSnapshot, StructureQuality};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::round_prec;
use crate::use_cases::structure_v2::{InternalBreak, InternalSwing};

pub use crate::use_cases::liquidity_v2::{detect_filtered_sweeps, detect_liquidity_pools};

/// Module 5a: Stateful Fair Value Gap (FVG) lifecycle engine (`UNMITIGATED` / `PARTIAL` / `INVERTED`).
pub fn detect_fvgs(bars: &[Bar], atr: &[f64], current_price: f64, precision: u32) -> Vec<FvgPoi> {
    if bars.len() < 3 || atr.len() != bars.len() { return Vec::new(); }
    let cur_atr = atr.last().copied().unwrap_or(0.0).max(1e-9);
    let (mut bulls, mut bears) = (Vec::new(), Vec::new());

    for i in 1..(bars.len() - 1) {
        let atr_i = atr[i].max(1e-9);
        let bull_gap = bars[i + 1].low - bars[i - 1].high;
        let bear_gap = bars[i - 1].low - bars[i + 1].high;

        let (side, low, high) = if bull_gap >= 0.25 * atr_i {
            ("BULLISH", bars[i - 1].high, bars[i + 1].low)
        } else if bear_gap >= 0.25 * atr_i {
            ("BEARISH", bars[i + 1].high, bars[i - 1].low)
        } else {
            continue;
        };

        let gap = high - low;
        let mut inverted = false;
        let mut dead = false;
        let mut deepest = if side == "BULLISH" { high } else { low };

        for b in &bars[(i + 2)..] {
            if !inverted {
                if side == "BULLISH" {
                    if b.close < low { inverted = true; continue; }
                    deepest = deepest.min(b.low);
                } else {
                    if b.close > high { inverted = true; continue; }
                    deepest = deepest.max(b.high);
                }
            } else if (side == "BULLISH" && b.close > high) || (side == "BEARISH" && b.close < low) {
                dead = true;
                break;
            }
        }
        if dead { continue; }

        let (status, filled_pct, rem_low, rem_high) = if inverted {
            ("INVERTED", 100.0, low, high)
        } else {
            let filled = if side == "BULLISH" {
                ((high - deepest) / gap * 100.0).clamp(0.0, 100.0)
            } else {
                ((deepest - low) / gap * 100.0).clamp(0.0, 100.0)
            };
            if filled >= 85.0 { continue; }
            let st = if filled <= 0.01 { "UNMITIGATED" } else { "PARTIAL" };
            let (rl, rh) = if side == "BULLISH" { (low, deepest.max(low)) } else { (deepest.min(high), high) };
            (st, filled, rl, rh)
        };

        let dist = if current_price < rem_low { rem_low - current_price }
            else if current_price > rem_high { current_price - rem_high }
            else { 0.0 };
        if dist > 4.0 * cur_atr { continue; }

        let poi = FvgPoi {
            id: format!("fvg_{}_{}", if side == "BULLISH" { "bull" } else { "bear" }, bars[i].time),
            side: side.into(),
            low: round_prec(low, precision),
            high: round_prec(high, precision),
            ce: round_prec((low + high) * 0.5, precision),
            size_atr: round_prec(gap / atr_i, 2),
            status: status.into(),
            filled_pct: round_prec(filled_pct, 1),
            remaining_low: round_prec(rem_low, precision),
            remaining_high: round_prec(rem_high, precision),
            time: bars[i].time,
        };
        if side == "BULLISH" { bulls.push((dist, poi)); } else { bears.push((dist, poi)); }
    }

    bulls.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    bears.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut out: Vec<FvgPoi> = bulls.into_iter().take(3).map(|(_, p)| p).collect();
    out.extend(bears.into_iter().take(3).map(|(_, p)| p));
    out
}

/// Module 5b: Order Block & Breaker tracker anchored exclusively to `STRONG`/`MODERATE` breaks.
pub fn detect_order_blocks(
    bars: &[Bar],
    atr: &[f64],
    breaks: &[InternalBreak],
    current_price: f64,
    precision: u32,
) -> Vec<OrderBlockPoi> {
    if bars.is_empty() || atr.is_empty() { return Vec::new(); }
    let cur_atr = atr.last().copied().unwrap_or(0.0).max(1e-9);
    let (mut bulls, mut bears) = (Vec::new(), Vec::new());
    let mut seen_ob_idx = Vec::new();

    for brk in breaks {
        if brk.event.quality == StructureQuality::Weak || brk.break_index == 0 { continue; }
        let is_bull = brk.event.direction == "UP";
        let min_search = brk.break_index.saturating_sub(12);
        let Some(anchor) = (min_search..brk.break_index).rev().find(|&j| {
            if is_bull { bars[j].close < bars[j].open } else { bars[j].close > bars[j].open }
        }) else { continue };
        if seen_ob_idx.contains(&(anchor, is_bull)) { continue; }
        seen_ob_idx.push((anchor, is_bull));

        let (mut ob_low, mut ob_high) = (bars[anchor].low, bars[anchor].high);
        let mut k = anchor;
        let mut cluster_len = 1usize;
        while k > min_search && cluster_len < 3 {
            let prev = k - 1;
            let same_opp = if is_bull { bars[prev].close < bars[prev].open } else { bars[prev].close > bars[prev].open };
            if !same_opp { break; }
            ob_low = ob_low.min(bars[prev].low);
            ob_high = ob_high.max(bars[prev].high);
            k = prev;
            cluster_len += 1;
        }

        let mid = (ob_low + ob_high) * 0.5;
        let mut status = "UNMITIGATED";
        let mut dead = false;
        for b in &bars[(brk.break_index + 1)..] {
            if status == "UNMITIGATED" {
                if is_bull {
                    if b.close < ob_low { status = "BREAKER"; }
                    else if b.low <= mid { dead = true; break; }
                } else {
                    if b.close > ob_high { status = "BREAKER"; }
                    else if b.high >= mid { dead = true; break; }
                }
            } else if (is_bull && b.close > ob_high) || (!is_bull && b.close < ob_low) {
                dead = true;
                break;
            }
        }
        if dead { continue; }

        let dist = if current_price < ob_low { ob_low - current_price }
            else if current_price > ob_high { current_price - ob_high }
            else { 0.0 };
        if dist > 4.0 * cur_atr { continue; }

        let side = if is_bull { "BULLISH" } else { "BEARISH" };
        let poi = OrderBlockPoi {
            id: format!("ob_{}_{}", if is_bull { "bull" } else { "bear" }, bars[anchor].time),
            side: side.into(),
            low: round_prec(ob_low, precision),
            high: round_prec(ob_high, precision),
            status: status.into(),
            linked_break_id: brk.event.id.clone(),
            time: bars[anchor].time,
        };
        if is_bull { bulls.push((dist, poi)); } else { bears.push((dist, poi)); }
    }

    bulls.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    bears.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut out: Vec<OrderBlockPoi> = bulls.into_iter().take(2).map(|(_, p)| p).collect();
    out.extend(bears.into_iter().take(2).map(|(_, p)| p));
    out
}

#[allow(clippy::too_many_arguments)]
pub fn build_pois_v2(
    bars: &[Bar], atr: &[f64], swings: &[InternalSwing], breaks: &[InternalBreak],
    pdh: Option<f64>, pdl: Option<f64>, current_price: f64, current_spread: f64, precision: u32,
) -> PoisSnapshot {
    PoisSnapshot {
        fvgs: detect_fvgs(bars, atr, current_price, precision),
        order_blocks: detect_order_blocks(bars, atr, breaks, current_price, precision),
        liquidity_pools: detect_liquidity_pools(bars, atr, swings, current_price, current_spread, precision),
        recent_sweeps: detect_filtered_sweeps(bars, atr, swings, pdh, pdl, current_price, current_spread, precision),
    }
}
