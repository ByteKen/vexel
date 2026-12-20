use crate::domain::context_v2::{
    DealingRange, DealingZone, HtfTimeframeSummary, StructureEventV2, StructureQuality,
    StructureV2, SwingScope, SwingV2, MIN_BARS_FOR_READY,
};
use crate::domain::market::Bar;
use crate::domain::structure::{MarketBias, TradingSession};
use crate::use_cases::structure_indicators::{
    classify_utc_session, compute_atr14_series, median_f64, round_prec,
};

pub use crate::use_cases::swings_v2::{detect_alternating_swings, ActiveLeg, InternalSwing};

#[derive(Debug, Clone)]
pub struct InternalBreak {
    pub break_index: usize,
    pub event: StructureEventV2,
}

pub struct StructureAnalysisV2 {
    pub structure: StructureV2,
    pub external_swings: Vec<InternalSwing>,
    pub internal_swings: Vec<InternalSwing>,
    pub all_breaks: Vec<InternalBreak>,
}

pub fn classify_dealing_zone(price_pos_pct: f64) -> DealingZone {
    if price_pos_pct < 20.0 {
        DealingZone::ExtremeDiscount
    } else if price_pos_pct < 45.0 {
        DealingZone::Discount
    } else if price_pos_pct <= 55.0 {
        DealingZone::Equilibrium
    } else if price_pos_pct <= 80.0 {
        DealingZone::Premium
    } else {
        DealingZone::ExtremePremium
    }
}

#[allow(clippy::too_many_arguments)]
fn build_break_event(
    bars: &[Bar], i: usize, atr_i: f64, kind: &str, scope: SwingScope,
    direction: &str, level: f64, broker_offset_sec: i64, prec: u32,
) -> InternalBreak {
    let b = &bars[i];
    let atr_safe = atr_i.max(1e-9);
    let break_margin_atr = round_prec((b.close - level).abs() / atr_safe, 2);
    let displacement_atr = round_prec((b.close - b.open).abs() / atr_safe, 2);
    let range = (b.high - b.low).max(1e-9);
    let close_strength = round_prec(
        if direction == "UP" { (b.close - b.low) / range } else { (b.high - b.close) / range }, 2,
    );
    let start = i.saturating_sub(20);
    let prior_vols: Vec<f64> = bars[start..i].iter().map(|x| x.volume as f64).collect();
    let med_vol = median_f64(&prior_vols);
    let volume_ratio = round_prec(if med_vol > 0.0 { b.volume as f64 / med_vol } else { 1.0 }, 2);

    let score = u8::from(displacement_atr >= 1.0) + u8::from(break_margin_atr >= 0.4)
        + u8::from(close_strength >= 0.65) + u8::from(volume_ratio >= 0.8);
    let quality = match score {
        4 => StructureQuality::Strong,
        2 | 3 => StructureQuality::Moderate,
        _ => StructureQuality::Weak,
    };

    let mut notes = Vec::new();
    let session = classify_utc_session(b.time - broker_offset_sec);
    if session == TradingSession::Rollover && volume_ratio < 0.7 {
        notes.push("LOW_ROLLOVER_VOLUME".into());
    } else if volume_ratio < 0.65 {
        notes.push("LOW_VOLUME".into());
    }
    if close_strength < 0.55 { notes.push("WEAK_CLOSE".into()); }
    if displacement_atr < 0.6 { notes.push("LOW_DISPLACEMENT".into()); }

    let id_prefix = if kind == "CHOCH" { "choch" } else { "bos" };
    InternalBreak {
        break_index: i,
        event: StructureEventV2 {
            id: format!("{id_prefix}_{}", b.time),
            kind: kind.into(),
            scope,
            direction: direction.into(),
            level: round_prec(level, prec),
            close_price: round_prec(b.close, prec),
            time: b.time,
            break_margin_atr,
            displacement_atr,
            close_strength,
            volume_ratio,
            quality,
            notes,
        },
    }
}

/// Module 3: Hard-gated quality-scored BOS/CHoCH detection. Sub-margin closes do NOT retire active levels.
/// Historical break gates depend strictly on per-bar ATR (never retroactively inflated by current/weekend spread).
pub fn detect_structure_breaks(
    bars: &[Bar],
    atr: &[f64],
    swings: &[InternalSwing],
    scope: SwingScope,
    _current_spread: f64,
    broker_offset_sec: i64,
    precision: u32,
) -> (MarketBias, Vec<InternalBreak>) {
    let mut bias = MarketBias::Ranging;
    let mut breaks = Vec::new();
    let (mut active_high, mut active_low): (Option<f64>, Option<f64>) = (None, None);
    let mut ptr = 0usize;

    for i in 0..bars.len() {
        while ptr < swings.len() && swings[ptr].confirm_index <= i {
            let s = &swings[ptr].swing;
            if s.kind == "HIGH" { active_high = Some(s.price); } else { active_low = Some(s.price); }
            ptr += 1;
        }
        let atr_i = atr.get(i).copied().unwrap_or(0.0);
        let gate = 0.20 * atr_i;

        if let Some(sh) = active_high {
            if bars[i].close > sh + gate {
                let kind = if bias == MarketBias::Bearish { "CHOCH" } else { "BOS" };
                breaks.push(build_break_event(bars, i, atr_i, kind, scope, "UP", sh, broker_offset_sec, precision));
                bias = MarketBias::Bullish;
                active_high = None;
            }
        }
        if let Some(sl) = active_low {
            if bars[i].close < sl - gate {
                let kind = if bias == MarketBias::Bullish { "CHOCH" } else { "BOS" };
                breaks.push(build_break_event(bars, i, atr_i, kind, scope, "DOWN", sl, broker_offset_sec, precision));
                bias = MarketBias::Bearish;
                active_low = None;
            }
        }
    }
    (bias, breaks)
}

fn compute_dealing_range(
    bars: &[Bar],
    ext_swings: &[InternalSwing],
    ext_leg: ActiveLeg,
    current_price: f64,
    prec: u32,
) -> Option<DealingRange> {
    if bars.is_empty() { return None; }
    let (mut low, mut high) = match ext_swings.last() {
        Some(last) if last.swing.kind == "LOW" => {
            let h = ext_leg.ext_price.max(bars[last.bar_index..].iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max));
            (last.swing.price, h)
        }
        Some(last) if last.swing.kind == "HIGH" => {
            let l = ext_leg.ext_price.min(bars[last.bar_index..].iter().map(|b| b.low).fold(f64::INFINITY, f64::min));
            (l, last.swing.price)
        }
        _ => (
            bars.iter().map(|b| b.low).fold(f64::INFINITY, f64::min),
            bars.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max),
        ),
    };
    if high <= low {
        low = bars.iter().map(|b| b.low).fold(f64::INFINITY, f64::min);
        high = bars.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
    }
    if high <= low { return None; }
    let price_pos_pct = round_prec((((current_price - low) / (high - low)) * 100.0).clamp(0.0, 100.0), 1);
    Some(DealingRange {
        low: round_prec(low, prec),
        high: round_prec(high, prec),
        equilibrium: round_prec((low + high) * 0.5, prec),
        price_pos_pct,
        zone: classify_dealing_zone(price_pos_pct),
    })
}

pub fn analyze_structure_v2(
    bars: &[Bar],
    atr: &[f64],
    current_price: f64,
    current_spread: f64,
    broker_offset_sec: i64,
    precision: u32,
) -> StructureAnalysisV2 {
    if bars.len() < MIN_BARS_FOR_READY {
        return StructureAnalysisV2 {
            structure: StructureV2 {
                bias: MarketBias::Unknown, bar_count: bars.len(), dealing_range: None,
                last_external_event: None, last_internal_event: None, swings: Vec::new(),
            },
            external_swings: Vec::new(), internal_swings: Vec::new(), all_breaks: Vec::new(),
        };
    }

    let (ext_swings, ext_leg) = detect_alternating_swings(bars, atr, 2.0, 5, SwingScope::External, precision);
    let (int_swings, _) = detect_alternating_swings(bars, atr, 0.8, 2, SwingScope::Internal, precision);
    let (ext_bias, ext_breaks) = detect_structure_breaks(bars, atr, &ext_swings, SwingScope::External, current_spread, broker_offset_sec, precision);
    let (int_bias, int_breaks) = detect_structure_breaks(bars, atr, &int_swings, SwingScope::Internal, current_spread, broker_offset_sec, precision);

    let bias = if ext_bias != MarketBias::Ranging { ext_bias } else { int_bias };
    let dealing_range = compute_dealing_range(bars, &ext_swings, ext_leg, current_price, precision);

    let mut merged: Vec<(usize, SwingV2)> = ext_swings.iter().map(|s| (s.bar_index, s.swing.clone())).collect();
    for s in &int_swings {
        if !merged.iter().any(|(idx, ex)| *idx == s.bar_index && ex.kind == s.swing.kind) {
            merged.push((s.bar_index, s.swing.clone()));
        }
    }
    merged.sort_by_key(|(idx, _)| *idx);
    let recent_swings: Vec<SwingV2> = merged.into_iter().map(|(_, s)| s).rev().take(10).collect::<Vec<_>>().into_iter().rev().collect();

    let last_external_event = ext_breaks.last().map(|b| b.event.clone());
    let last_internal_event = int_breaks.last().map(|b| b.event.clone());
    let mut all_breaks = ext_breaks;
    all_breaks.extend(int_breaks);
    all_breaks.sort_by_key(|b| b.break_index);

    StructureAnalysisV2 {
        structure: StructureV2 {
            bias, bar_count: bars.len(), dealing_range,
            last_external_event, last_internal_event, swings: recent_swings,
        },
        external_swings: ext_swings, internal_swings: int_swings, all_breaks,
    }
}

pub fn summarize_htf(
    bars: &[Bar], current_price: f64, current_spread: f64, broker_offset_sec: i64, precision: u32,
) -> HtfTimeframeSummary {
    if bars.len() < MIN_BARS_FOR_READY {
        return HtfTimeframeSummary {
            data_ready: false, bias: MarketBias::Unknown,
            range_low: None, range_high: None, price_pos_pct: None, zone: None,
        };
    }
    let atr = compute_atr14_series(bars);
    let price = if current_price > 0.0 { current_price } else { bars.last().map(|b| b.close).unwrap_or(0.0) };
    let dr = analyze_structure_v2(bars, &atr, price, current_spread, broker_offset_sec, precision);
    HtfTimeframeSummary {
        data_ready: true,
        bias: dr.structure.bias,
        range_low: dr.structure.dealing_range.as_ref().map(|d| d.low),
        range_high: dr.structure.dealing_range.as_ref().map(|d| d.high),
        price_pos_pct: dr.structure.dealing_range.as_ref().map(|d| d.price_pos_pct),
        zone: dr.structure.dealing_range.as_ref().map(|d| d.zone),
    }
}
