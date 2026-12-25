use std::collections::HashMap;
use crate::domain::ai_chart_plan::{AiChartPlan, AiExtraDrawing, AiPathPoint, AiPriceLevel, AiPriceZone};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::{compute_atr14_series, normalize_timeframe, timeframe_seconds};

fn bar_index_near(bars: &[Bar], time: i64, step: i64) -> Option<usize> {
    if bars.is_empty() || time <= 0 { return None; }
    let pos = bars.partition_point(|b| b.time <= time);
    let mut best: Option<(usize, i64)> = None;
    for idx in [pos.saturating_sub(1), pos] {
        if let Some(b) = bars.get(idx) {
            let d = (b.time - time).abs();
            if d <= step * 2 && best.is_none_or(|(_, bd)| d < bd) {
                best = Some((idx, d));
            }
        }
    }
    best.map(|(i, _)| i)
}

fn bar_dist_to_price(b: &Bar, price: f64) -> f64 {
    if price < b.low { b.low - price } else if price > b.high { price - b.high } else { 0.0 }
}
fn bar_dist_to_range(b: &Bar, low: f64, high: f64) -> f64 {
    if b.high < low { low - b.high } else if b.low > high { b.low - high } else { 0.0 }
}
fn bar_touches_price(bars: &[Bar], time: i64, step: i64, price: f64, tol: f64) -> bool {
    bar_index_near(bars, time, step).is_some_and(|i| bar_dist_to_price(&bars[i], price) <= tol)
}
fn is_pivot_high(bars: &[Bar], i: usize) -> bool {
    let (l, r) = (i.saturating_sub(2), (i + 2).min(bars.len().saturating_sub(1)));
    (l..=r).all(|j| j == i || bars[i].high >= bars[j].high)
}
fn is_pivot_low(bars: &[Bar], i: usize) -> bool {
    let (l, r) = (i.saturating_sub(2), (i + 2).min(bars.len().saturating_sub(1)));
    (l..=r).all(|j| j == i || bars[i].low <= bars[j].low)
}
fn matches_fvg_at(bars: &[Bar], i: usize, low: f64, high: f64, tol: f64) -> bool {
    if i == 0 || i + 1 >= bars.len() { return false; }
    ((bars[i - 1].high - low).abs() <= tol && (bars[i + 1].low - high).abs() <= tol)
        || ((bars[i + 1].high - low).abs() <= tol && (bars[i - 1].low - high).abs() <= tol)
}

fn is_grounded_zone_origin(bars: &[Bar], zone: &AiPriceZone, step: i64, tol: f64) -> bool {
    let Some(i) = bar_index_near(bars, zone.start_time, step) else { return false };
    if zone.kind == "fvg" {
        return (i.saturating_sub(1)..=(i + 1).min(bars.len() - 1)).any(|k| matches_fvg_at(bars, k, zone.low, zone.high, tol));
    }
    if zone.kind == "demand" || zone.kind == "supply" {
        let want_down = zone.kind == "demand";
        let b = &bars[i];
        let opp = if want_down { b.close < b.open } else { b.close > b.open };
        return opp && (b.low - zone.low).abs() <= tol * 1.6 && (b.high - zone.high).abs() <= tol * 1.6;
    }
    bar_dist_to_range(&bars[i], zone.low, zone.high) <= tol
}

fn find_zone_origin(bars: &[Bar], zone: &AiPriceZone, tol: f64) -> Option<i64> {
    if bars.is_empty() { return None; }
    if zone.kind == "fvg" && bars.len() >= 3 {
        for i in (1..(bars.len() - 1)).rev() {
            if matches_fvg_at(bars, i, zone.low, zone.high, tol) { return Some(bars[i].time); }
        }
    }
    if zone.kind == "demand" || zone.kind == "supply" {
        let want_down = zone.kind == "demand";
        let mut best: Option<(f64, i64)> = None;
        for i in (0..bars.len()).rev() {
            let b = &bars[i];
            let opp = if want_down { b.close < b.open } else { b.close > b.open };
            if !opp || bar_dist_to_range(b, zone.low, zone.high) > tol { continue; }
            let mut cl_lo = b.low;
            let mut cl_hi = b.high;
            let mut k = i;
            let mut n = 1usize;
            while k > 0 && n < 3 {
                let p = &bars[k - 1];
                let p_opp = if want_down { p.close < p.open } else { p.close > p.open };
                if !p_opp { break; }
                let next_lo = cl_lo.min(p.low);
                let next_hi = cl_hi.max(p.high);
                if (next_lo - zone.low).abs() + (next_hi - zone.high).abs()
                    < (cl_lo - zone.low).abs() + (cl_hi - zone.high).abs()
                {
                    cl_lo = next_lo; cl_hi = next_hi; k -= 1; n += 1;
                } else { break; }
            }
            let err = (cl_lo - zone.low).abs() + (cl_hi - zone.high).abs();
            if err <= tol * 1.6 { return Some(bars[i].time); }
            if best.is_none_or(|(be, _)| err < be) { best = Some((err, bars[i].time)); }
        }
        if let Some((_, t)) = best { return Some(t); }
    }
    for i in (0..bars.len()).rev() {
        if bar_dist_to_range(&bars[i], zone.low, zone.high) <= tol {
            return Some(bars[i].time);
        }
    }
    None
}

fn find_price_origin(
    bars: &[Bar], price: f64, tol: f64, prefer_high: Option<bool>, earliest_cluster: bool, match_open: bool,
) -> Option<i64> {
    if bars.is_empty() { return None; }
    if match_open {
        if let Some(b) = bars.iter().rev().find(|b| (b.open - price).abs() <= tol) {
            return Some(b.time);
        }
    }
    let check_hi = prefer_high != Some(false);
    let check_lo = prefer_high != Some(true);
    let mut pivots: Vec<i64> = Vec::new();
    for i in (0..bars.len()).rev() {
        let hit_hi = check_hi && (bars[i].high - price).abs() <= tol && is_pivot_high(bars, i);
        let hit_lo = check_lo && (bars[i].low - price).abs() <= tol && is_pivot_low(bars, i);
        if hit_hi || hit_lo {
            pivots.push(bars[i].time);
            if !earliest_cluster { return Some(bars[i].time); }
        }
    }
    if let Some(&t) = pivots.last() { return Some(t); }
    for i in (0..bars.len()).rev() {
        let b = &bars[i];
        let edge_hit = (check_hi && (b.high - price).abs() <= tol) || (check_lo && (b.low - price).abs() <= tol);
        if edge_hit { return Some(b.time); }
    }
    bars.iter().rev().find(|b| bar_dist_to_price(b, price) <= tol).map(|b| b.time)
}

fn refine_to_primary(
    htf_time: i64, htf_step: i64, primary: &[Bar], lo: f64, hi: f64, prefer_high: Option<bool>,
) -> i64 {
    let win: Vec<&Bar> = primary.iter().filter(|b| b.time >= htf_time && b.time < htf_time + htf_step).collect();
    if win.is_empty() { return htf_time; }
    match prefer_high {
        Some(true) => win.iter().max_by(|a, b| a.high.total_cmp(&b.high)).map_or(htf_time, |b| b.time),
        Some(false) => win.iter().min_by(|a, b| a.low.total_cmp(&b.low)).map_or(htf_time, |b| b.time),
        None => win.iter().min_by(|a, b| bar_dist_to_range(a, lo, hi).total_cmp(&bar_dist_to_range(b, lo, hi))).map_or(htf_time, |b| b.time),
    }
}

fn select_bars<'a>(
    item_tf: Option<&str>, plan_tf: &str, primary: &'a [Bar], primary_step: i64, htf: &'a HashMap<String, Vec<Bar>>,
) -> (&'a [Bar], i64, bool) {
    if let Some(raw_tf) = item_tf {
        let norm = normalize_timeframe(raw_tf);
        if norm != normalize_timeframe(plan_tf) {
            if let Some(list) = htf.get(norm).filter(|v| v.len() >= 5) {
                return (list.as_slice(), timeframe_seconds(norm).max(60), true);
            }
        }
    }
    (primary, primary_step, false)
}

fn level_hints(lv: &AiPriceLevel) -> (Option<bool>, bool, bool) {
    let u = lv.label.to_ascii_uppercase();
    let open = u.contains("OPEN");
    let eq = lv.kind == "liquidity" || u.contains("EQH") || u.contains("EQL") || u.contains("BSL") || u.contains("SSL");
    let hi_hint = lv.kind == "resistance" || u.contains("EQH") || u.contains("BSL") || u.contains("PDH") || u.contains("PWH") || u.contains("HIGH");
    let lo_hint = lv.kind == "support" || u.contains("EQL") || u.contains("SSL") || u.contains("PDL") || u.contains("PWL") || u.contains("LOW");
    let pref = if hi_hint && !lo_hint { Some(true) } else if lo_hint && !hi_hint { Some(false) } else { None };
    (pref, eq, open)
}

fn maybe_snap_point(
    pt: &mut AiPathPoint, bars: &[Bar], step: i64, last_t: i64, atr: f64, prefer_high: Option<bool>,
) -> Option<i64> {
    if pt.time > last_t { return None; }
    let miss_tol = (atr * 0.85).max(pt.price * 0.0012);
    if bar_touches_price(bars, pt.time, step, pt.price, miss_tol) { return None; }
    let snap_tol = (atr * 0.18).max(pt.price * 0.00025);
    let found = find_price_origin(bars, pt.price, snap_tol, prefer_high, false, false)?;
    let dt = found - pt.time;
    pt.time = found;
    Some(dt)
}

fn anchor_extra_drawing(d: &mut AiExtraDrawing, bars: &[Bar], step: i64, last_t: i64, atr: f64) {
    match d.kind.as_str() {
        "horizontal-ray" | "arrow-mark-up" | "arrow-mark-down" => {
            let pref = match d.kind.as_str() { "arrow-mark-down" => Some(true), "arrow-mark-up" => Some(false), _ => None };
            let _ = maybe_snap_point(&mut d.p1, bars, step, last_t, atr, pref);
        }
        "circle" | "callout" => {
            if let Some(dt) = maybe_snap_point(&mut d.p1, bars, step, last_t, atr, None) {
                if let Some(ref mut p2) = d.p2 { p2.time += dt; }
            }
        }
        "trendline" | "ray" | "extended-line" | "arrow" | "fib" | "fib-extension" | "parallel-channel" | "triangle" => {
            let old_p1 = d.p1.time;
            let old_p2 = d.p2.as_ref().map(|p| p.time);
            let _ = maybe_snap_point(&mut d.p1, bars, step, last_t, atr, None);
            if let Some(ref mut p2) = d.p2 {
                let _ = maybe_snap_point(p2, bars, step, last_t, atr, None);
                if p2.time == d.p1.time { d.p1.time = old_p1; p2.time = old_p2.unwrap_or(p2.time); }
            }
            if let Some(ref mut p3) = d.p3 { let _ = maybe_snap_point(p3, bars, step, last_t, atr, None); }
            if let Some(ref mut pts) = d.points {
                if let Some(p0) = pts.get_mut(0) { p0.time = d.p1.time; }
                if let (Some(p1), Some(ref p2)) = (pts.get_mut(1), &d.p2) { p1.time = p2.time; }
                if let (Some(p2m), Some(ref p3)) = (pts.get_mut(2), &d.p3) { p2m.time = p3.time; }
            }
        }
        _ => {}
    }
}

/// Anchors AI chart-plan zones, levels, and historical drawings to the true MT5 candles where they formed.
pub fn anchor_chart_plan_to_bars(plan: &mut AiChartPlan, primary_bars: &[Bar], htf_bars: &HashMap<String, Vec<Bar>>, step_sec: i64) {
    if primary_bars.is_empty() { return; }
    let primary_step = step_sec.max(60);
    let last_t = primary_bars.last().map_or(0, |b| b.time);
    let primary_atr = compute_atr14_series(primary_bars).last().copied().unwrap_or(0.0);

    for z in &mut plan.zones {
        let (bars, step, is_htf) = select_bars(z.timeframe.as_deref(), &plan.timeframe, primary_bars, primary_step, htf_bars);
        let atr = if is_htf { compute_atr14_series(bars).last().copied().unwrap_or(primary_atr) } else { primary_atr };
        let tol = (atr * 0.25).max((z.high - z.low) * 0.12).max(z.high * 0.00025);
        if z.start_time_explicit && is_grounded_zone_origin(bars, z, step, tol) { continue; }
        if let Some(raw_t) = find_zone_origin(bars, z, tol) {
            z.start_time = if is_htf { refine_to_primary(raw_t, step, primary_bars, z.low, z.high, None) } else { raw_t };
            if !z.end_time_explicit || z.end_time <= z.start_time + primary_step * 2 {
                z.end_time = last_t.max(z.start_time) + primary_step * 16;
            }
        }
    }
    for lv in &mut plan.levels {
        let (bars, step, is_htf) = select_bars(lv.timeframe.as_deref(), &plan.timeframe, primary_bars, primary_step, htf_bars);
        let atr = if is_htf { compute_atr14_series(bars).last().copied().unwrap_or(primary_atr) } else { primary_atr };
        let tol = (atr * 0.18).max(lv.price * 0.00025);
        if lv.start_time.is_some_and(|st| bar_touches_price(bars, st, step, lv.price, tol)) { continue; }
        let (pref, eq, open) = level_hints(lv);
        if let Some(raw_t) = find_price_origin(bars, lv.price, tol, pref, eq, open) {
            lv.start_time = Some(if is_htf { refine_to_primary(raw_t, step, primary_bars, lv.price, lv.price, pref) } else { raw_t });
        }
    }
    for d in &mut plan.drawings {
        let (bars, step, is_htf) = select_bars(d.timeframe.as_deref(), &plan.timeframe, primary_bars, primary_step, htf_bars);
        let atr = if is_htf { compute_atr14_series(bars).last().copied().unwrap_or(primary_atr) } else { primary_atr };
        anchor_extra_drawing(d, bars, step, last_t, atr);
    }
}
