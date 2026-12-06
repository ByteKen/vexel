use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use crate::domain::context_v2_pois::MacroCalendarItem;
use crate::domain::market::Bar;
use crate::domain::structure::{LiveQuoteSnapshot, MarketBias};
use crate::use_cases::replay_event_scenarios::{bar, make_event_scenario, make_htf_map, make_rollover_scenario};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReplayCategory {
    HighImpactEvent,
    CleanTrend,
    ChoppyMeanReverting,
    RolloverWideSpread,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroundTruthLabels {
    pub expected_bias: MarketBias,
    pub has_genuine_break: bool,
    pub expected_break_dir: Option<String>,
    pub has_active_fvg: bool,
    pub has_eq_pool: bool,
    pub should_abstain: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplaySnapshot {
    pub id: String,
    pub name: String,
    pub category: ReplayCategory,
    pub symbol: String,
    pub timeframe: String,
    pub ref_utc_sec: i64,
    pub quote: LiveQuoteSnapshot,
    pub bars: Vec<Bar>,
    pub future_bars: Vec<Bar>,
    pub htf_bars: HashMap<String, Vec<Bar>>,
    pub econ_events: Vec<MacroCalendarItem>,
    pub labels: GroundTruthLabels,
}

fn make_trend_scenario(idx: usize, bullish: bool, symbol: &str, base: f64, unit: f64, spread: f64, session_hour: i64) -> ReplaySnapshot {
    let dir = if bullish { 1.0 } else { -1.0 };
    let day = 1_796_256_000 + (idx as i64) * 86_400;
    let t0 = day + session_hour * 3_600 - 80 * 300;
    let mut bars = Vec::with_capacity(80);
    let mut p = base;

    for i in 0..80 {
        let t = t0 + (i as i64) * 300;
        let (o, h, l, c, v) = match i {
            0..=19 => {
                let c = p + dir * unit * 0.45;
                (p, p.max(c) + unit * 0.3, p.min(c) - unit * 0.3, c, 1200 + (i as u64 % 5) * 90)
            }
            20..=33 => {
                let c = p - dir * unit * 0.52;
                (p, p.max(c) + unit * 0.25, p.min(c) - unit * 0.25, c, 1050)
            }
            34..=45 => {
                let c = p + dir * unit * 0.42;
                (p, p.max(c) + unit * 0.25, p.min(c) - unit * 0.25, c, 1180)
            }
            46..=51 => {
                let c = p - dir * unit * 0.22;
                (p, p.max(c) + unit * 0.15, p.min(c) - unit * 0.15, c, 1100)
            }
            52..=57 => {
                let c = p + dir * unit * 1.45;
                let (hi, lo) = if bullish { (c + unit * 0.08, p - unit * 0.05) } else { (p + unit * 0.05, c - unit * 0.08) };
                (p, hi, lo, c, 2400)
            }
            58..=67 => {
                let c = p + dir * unit * 0.35;
                (p, p.max(c) + unit * 0.2, p.min(c) - unit * 0.2, c, 1600)
            }
            _ => {
                let c = p - dir * unit * 0.18;
                (p, p.max(c) + unit * 0.2, p.min(c) - unit * 0.2, c, 1300)
            }
        };
        bars.push(bar(t, o, h, l, c, v));
        p = c;
    }

    let mut future = Vec::with_capacity(24);
    let last_t = bars.last().unwrap().time;
    for k in 0..24 {
        let d = if k < 4 { -dir * unit * 0.35 } else { dir * unit * 0.55 };
        let c = p + d;
        future.push(bar(last_t + ((k + 1) as i64) * 300, p, p.max(c) + unit * 0.2, p.min(c) - unit * 0.2, c, 1650));
        p = c;
    }

    let last_c = bars.last().unwrap().close;
    let ref_t = last_t + 300;
    ReplaySnapshot {
        id: format!("trend_{idx:02}_{}", symbol.to_ascii_lowercase()),
        name: format!("Clean {} Trend #{} ({symbol})", if bullish { "Bullish" } else { "Bearish" }, idx + 1),
        category: ReplayCategory::CleanTrend,
        symbol: symbol.into(),
        timeframe: "5m".into(),
        ref_utc_sec: ref_t,
        quote: LiveQuoteSnapshot { bid: last_c - spread * 0.5, ask: last_c + spread * 0.5, mid: last_c, spread_pips: spread * 10.0, ts_ms: (ref_t as u64) * 1000 },
        htf_bars: make_htf_map(ref_t, last_c, dir, unit),
        bars,
        future_bars: future,
        econ_events: Vec::new(),
        labels: GroundTruthLabels {
            expected_bias: if bullish { MarketBias::Bullish } else { MarketBias::Bearish },
            has_genuine_break: true,
            expected_break_dir: Some(if bullish { "UP".into() } else { "DOWN".into() }),
            has_active_fvg: true,
            has_eq_pool: false,
            should_abstain: false,
        },
    }
}

fn make_chop_scenario(idx: usize, symbol: &str, base: f64, unit: f64, spread: f64) -> ReplaySnapshot {
    let day = 1_796_256_000 + (idx as i64) * 86_400;
    let t0 = day + 10 * 3_600 - 80 * 300;
    let mut bars = Vec::with_capacity(80);
    let mut p = base;

    for i in 0..80 {
        let t = t0 + (i as i64) * 300;
        let sign = if i % 2 == 0 { 1.0 } else { -1.0 };
        let jitter = ((idx + i) % 3) as f64 * 0.06;
        let c = base + sign * unit * (0.45 + jitter);
        bars.push(bar(t, p, p.max(c) + unit * 0.55, p.min(c) - unit * 0.55, c, 900 + ((i % 4) as u64) * 80));
        p = c;
    }

    let last_t = bars.last().unwrap().time;
    let mut future = Vec::with_capacity(24);
    for k in 0..24 {
        let sign = if k % 2 == 0 { -1.0 } else { 1.0 };
        let c = base + sign * unit * 1.4;
        future.push(bar(last_t + ((k + 1) as i64) * 300, p, p.max(c) + unit * 0.8, p.min(c) - unit * 0.8, c, 950));
        p = c;
    }

    let last_c = bars.last().unwrap().close;
    let ref_t = last_t + 300;
    ReplaySnapshot {
        id: format!("chop_{idx:02}_{}", symbol.to_ascii_lowercase()),
        name: format!("Choppy Mean-Reverting #{} ({symbol})", idx + 1),
        category: ReplayCategory::ChoppyMeanReverting,
        symbol: symbol.into(),
        timeframe: "5m".into(),
        ref_utc_sec: ref_t,
        quote: LiveQuoteSnapshot { bid: last_c - spread * 0.5, ask: last_c + spread * 0.5, mid: last_c, spread_pips: spread * 10.0, ts_ms: (ref_t as u64) * 1000 },
        htf_bars: make_htf_map(ref_t, last_c, 0.05, unit * 0.4),
        bars,
        future_bars: future,
        econ_events: Vec::new(),
        labels: GroundTruthLabels {
            expected_bias: MarketBias::Ranging,
            has_genuine_break: false,
            expected_break_dir: None,
            has_active_fvg: false,
            has_eq_pool: false,
            should_abstain: true,
        },
    }
}

/// Builds the full 50-snapshot A/B replay set matching Spec Section 6:
/// 10 High-Impact Event + 15 Clean Trend + 15 Choppy + 10 Rollover/Wide-Spread.
pub fn build_50_replay_scenarios() -> Vec<ReplaySnapshot> {
    let mut out = Vec::with_capacity(50);

    let event_specs = [
        ("GOLD", "Dec 4 2026 NFP GOLD T-30m", -30, true, 3755.0, 4.5, 0.35),
        ("GOLD", "Dec 4 2026 NFP GOLD T+5m", 5, true, 3755.0, 4.5, 0.45),
        ("GOLD", "Dec 4 2026 NFP GOLD T+20m", 20, true, 3755.0, 4.5, 0.35),
        ("EURUSD", "Dec 4 2026 NFP EURUSD T-30m", -30, false, 1.0580, 0.0008, 0.00012),
        ("EURUSD", "Dec 4 2026 NFP EURUSD T+10m", 10, false, 1.0580, 0.0008, 0.00015),
        ("NAS100", "Dec 4 2026 NFP NAS100 T+5m", 5, true, 21400.0, 28.0, 2.0),
        ("NAS100", "Dec 4 2026 NFP NAS100 T+20m", 20, true, 21400.0, 28.0, 1.8),
        ("GOLD", "US CPI GOLD T+10m", 10, true, 3710.0, 4.2, 0.40),
        ("GOLD", "FOMC Statement GOLD T+15m", 15, false, 3730.0, 4.8, 0.45),
        ("EURUSD", "US CPI EURUSD T+20m", 20, true, 1.0520, 0.0007, 0.00012),
    ];
    for (i, (sym, name, off, bull, base, unit, sp)) in event_specs.into_iter().enumerate() {
        out.push(make_event_scenario(i, sym, name, off, bull, base, unit, sp));
    }

    let instruments = [("GOLD", 3740.0, 3.8, 0.25), ("EURUSD", 1.0550, 0.0007, 0.00009), ("NAS100", 21350.0, 22.0, 1.4)];
    for i in 0..15 {
        let (sym, base, unit, sp) = instruments[i % 3];
        let hour = if i % 2 == 0 { 9 } else { 14 };
        out.push(make_trend_scenario(i, i % 2 == 0, sym, base + (i as f64) * unit * 2.0, unit, sp, hour));
    }
    for i in 0..15 {
        let (sym, base, unit, sp) = instruments[i % 3];
        out.push(make_chop_scenario(i, sym, base, unit, sp));
    }
    let roll_inst = [("GOLD", 3785.0, 3.5, 0.65), ("EURUSD", 1.0540, 0.0005, 0.00018), ("NAS100", 21450.0, 18.0, 4.2)];
    for i in 0..10 {
        let (sym, base, unit, wide_sp) = roll_inst[i % 3];
        out.push(make_rollover_scenario(i, sym, base, unit, wide_sp));
    }

    out
}
