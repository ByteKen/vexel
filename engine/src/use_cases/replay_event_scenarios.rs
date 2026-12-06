use std::collections::HashMap;
use crate::domain::context_v2_pois::MacroCalendarItem;
use crate::domain::market::Bar;
use crate::domain::structure::{LiveQuoteSnapshot, MarketBias};
use crate::use_cases::replay_scenarios::{GroundTruthLabels, ReplayCategory, ReplaySnapshot};

pub fn bar(t: i64, o: f64, h: f64, l: f64, c: f64, v: u64) -> Bar {
    Bar { time: t, open: o, high: h, low: l, close: c, volume: v }
}

pub fn make_htf_map(ref_t: i64, base: f64, dir: f64, scale: f64) -> HashMap<String, Vec<Bar>> {
    let mut map = HashMap::new();
    for (tf, step, mult) in [("15m", 900, 1.5), ("1H", 3_600, 3.0), ("4H", 14_400, 6.0), ("1D", 86_400, 14.0)] {
        let start = ref_t - 50 * step;
        let mut out = Vec::with_capacity(50);
        let mut p = base - dir * scale * mult * 10.0;
        let drift = dir * scale * mult * 0.45;
        let range = scale * mult;
        for i in 0..50 {
            let wave = if i % 10 <= 6 { drift } else { -drift * 0.65 };
            let c = p + wave;
            out.push(bar(start + (i as i64) * step, p, p.max(c) + range * 0.45, p.min(c) - range * 0.45, c, 1_500 + ((i % 7) as u64) * 180));
            p = c;
        }
        map.insert(tf.into(), out);
    }
    map
}

/// Models Friday Dec 4, 2026 NFP (`13:30 UTC`) and historical macro catalysts (10 event snapshots).
#[allow(clippy::too_many_arguments)]
pub fn make_event_scenario(
    idx: usize, symbol: &str, name: &str, offset_min: i64,
    bullish: bool, base: f64, unit: f64, spread: f64,
) -> ReplaySnapshot {
    let dir = if bullish { 1.0 } else { -1.0 };
    let event_utc = 1_796_391_000 - (idx as i64 / 4) * 7 * 86_400; // Dec 4, 2026 13:30 UTC
    let ref_t = event_utc + offset_min * 60;
    let t0 = ref_t - 80 * 300;
    let mut bars = Vec::with_capacity(80);
    let mut p = base;

    for i in 0..80 {
        let t = t0 + (i as i64) * 300;
        let rel_min = (t - event_utc) / 60;
        let (o, h, l, c, v) = if rel_min < -5 {
            let cyc = i % 12;
            let lvl = if cyc < 6 { base + unit * (cyc as f64 * 0.28) } else { base + unit * ((12 - cyc) as f64 * 0.28) };
            (p, p.max(lvl) + unit * 0.12, p.min(lvl) - unit * 0.12, lvl, 1_400)
        } else if (-5..=5).contains(&rel_min) {
            let sweep = p - dir * unit * 1.1;
            let disp = p + dir * unit * 2.8;
            let (hi, lo) = if bullish { (disp + unit * 0.15, sweep) } else { (sweep, disp - unit * 0.15) };
            (p, hi, lo, disp, 4_200)
        } else if (6..=15).contains(&rel_min) {
            let c = p + dir * unit * 1.2;
            (p, p.max(c) + unit * 0.15, p.min(c) - unit * 0.15, c, 2_800)
        } else {
            let step = if rel_min <= 25 { -dir * unit * 0.45 } else { dir * unit * 0.40 };
            let c = p + step;
            (p, p.max(c) + unit * 0.2, p.min(c) - unit * 0.2, c, 2_100)
        };
        bars.push(bar(t, o, h, l, c, v));
        p = c;
    }

    let last_t = bars.last().unwrap().time;
    let mut future = Vec::with_capacity(24);
    for k in 0..24 {
        let step = if offset_min < 0 && k < 6 {
            if k == 5 { dir * unit * 2.6 } else { -dir * unit * 0.15 }
        } else if k < 3 {
            -dir * unit * 0.30
        } else {
            dir * unit * 0.65
        };
        let c = p + step;
        future.push(bar(last_t + ((k + 1) as i64) * 300, p, p.max(c) + unit * 0.25, p.min(c) - unit * 0.25, c, 2_600));
        p = c;
    }

    let last_c = bars.last().unwrap().close;
    let is_post = offset_min >= 0;
    let title = if name.contains("CPI") { "US CPI m/m" } else if name.contains("FOMC") { "FOMC Rate Statement" } else { "US Non-Farm Payrolls (NFP)" };

    ReplaySnapshot {
        id: format!("event_{idx:02}_{}", symbol.to_ascii_lowercase()),
        name: name.into(),
        category: ReplayCategory::HighImpactEvent,
        symbol: symbol.into(),
        timeframe: "5m".into(),
        ref_utc_sec: ref_t,
        quote: LiveQuoteSnapshot { bid: last_c - spread * 0.5, ask: last_c + spread * 0.5, mid: last_c, spread_pips: spread * 10.0, ts_ms: (ref_t as u64) * 1000 },
        htf_bars: make_htf_map(ref_t, last_c, dir, unit),
        bars,
        future_bars: future,
        econ_events: vec![MacroCalendarItem {
            title: title.into(), currency: "USD".into(), utc_sec: event_utc,
            impact: "High".into(), forecast: "185K".into(), previous: "175K".into(),
        }],
        labels: GroundTruthLabels {
            expected_bias: if is_post { if bullish { MarketBias::Bullish } else { MarketBias::Bearish } } else { MarketBias::Ranging },
            has_genuine_break: is_post,
            expected_break_dir: is_post.then(|| if bullish { "UP".into() } else { "DOWN".into() }),
            has_active_fvg: is_post,
            has_eq_pool: true,
            should_abstain: false,
        },
    }
}

pub fn make_rollover_scenario(idx: usize, symbol: &str, base: f64, unit: f64, wide_spread: f64) -> ReplaySnapshot {
    let day = 1_796_256_000 + (idx as i64) * 86_400;
    let t0 = day + 22 * 3_600 - 80 * 300;
    let mut bars = Vec::with_capacity(80);
    let mut p = base;

    for i in 0..80 {
        let t = t0 + (i as i64) * 300;
        let is_rollover = i >= 65;
        let vol = if is_rollover { 420 } else { 1_850 };
        let (o, h, l, c) = if i == 77 {
            let lvl = base + unit * 2.0;
            (lvl - unit * 0.3, lvl + unit * 0.9, lvl - unit * 0.35, lvl + wide_spread * 0.35)
        } else if is_rollover {
            let drift = if i % 2 == 0 { unit * 0.15 } else { -unit * 0.14 };
            let c = p + drift;
            (p, p.max(c) + unit * 0.25, p.min(c) - unit * 0.25, c)
        } else {
            let phase = (i % 16) as f64;
            let target = if phase < 8.0 { base + unit * (phase * 0.25) } else { base + unit * ((16.0 - phase) * 0.25) };
            (p, p.max(target) + unit * 0.2, p.min(target) - unit * 0.2, target)
        };
        bars.push(bar(t, o, h, l, c, vol));
        p = c;
    }

    let last_t = bars.last().unwrap().time;
    let mut future = Vec::with_capacity(24);
    for k in 0..24 {
        let c = p - unit * 0.35;
        future.push(bar(last_t + ((k + 1) as i64) * 300, p, p + unit * 0.2, c - unit * 0.4, c, 520));
        p = c;
    }

    let last_c = bars.last().unwrap().close;
    let ref_t = last_t + 300;
    ReplaySnapshot {
        id: format!("rollover_{idx:02}_{}", symbol.to_ascii_lowercase()),
        name: format!("Rollover Wide-Spread Fakeout #{} ({symbol})", idx + 1),
        category: ReplayCategory::RolloverWideSpread,
        symbol: symbol.into(),
        timeframe: "5m".into(),
        ref_utc_sec: ref_t,
        quote: LiveQuoteSnapshot { bid: last_c - wide_spread * 0.5, ask: last_c + wide_spread * 0.5, mid: last_c, spread_pips: wide_spread * 10.0, ts_ms: (ref_t as u64) * 1000 },
        htf_bars: make_htf_map(ref_t, last_c, 0.2, unit),
        bars,
        future_bars: future,
        econ_events: Vec::new(),
        labels: GroundTruthLabels {
            expected_bias: MarketBias::Ranging,
            has_genuine_break: false,
            expected_break_dir: None,
            has_active_fvg: false,
            has_eq_pool: true,
            should_abstain: true,
        },
    }
}
