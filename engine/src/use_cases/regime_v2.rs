use crate::domain::context_v2::{
    EventContextSnapshot, EventMode, MacroCalendarItem, MacroEventDetail, RegimeSnapshot,
    MIN_BARS_FOR_READY,
};
use crate::domain::market::Bar;
use crate::domain::structure::{MarketBias, TradingSession};
use crate::use_cases::structure_indicators::{
    classify_utc_session, median_f64, round_prec, symbol_currencies,
};

pub use crate::use_cases::sessions_v2::compute_named_sessions;

fn find_event_impulse(bars: &[Bar], event_chart_sec: i64, precision: u32) -> (Option<f64>, Option<f64>, Option<String>) {
    let window: Vec<&Bar> = bars.iter()
        .filter(|b| b.time >= event_chart_sec - 300 && b.time <= event_chart_sec + 1_800)
        .collect();
    if window.is_empty() { return (None, None, None); }
    let hi = window.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
    let lo = window.iter().map(|b| b.low).fold(f64::INFINITY, f64::min);

    let pre: Vec<&Bar> = bars.iter()
        .filter(|b| b.time < event_chart_sec && b.time >= event_chart_sec - 7_200)
        .collect();
    let pattern = if !pre.is_empty() {
        let pre_hi = pre.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
        let pre_lo = pre.iter().map(|b| b.low).fold(f64::INFINITY, f64::min);
        let last_c = window.last().map(|b| b.close).unwrap_or(0.0);
        if (hi > pre_hi && last_c < pre_lo) || (lo < pre_lo && last_c > pre_hi) {
            Some("JUDAS_SWEEP".into())
        } else if last_c > pre_hi || last_c < pre_lo {
            Some("EXPANSION_CONTINUATION".into())
        } else {
            Some("TWO_WAY_WHIPSAW".into())
        }
    } else { None };
    (Some(round_prec(hi, precision)), Some(round_prec(lo, precision)), pattern)
}

/// Module 7b: Macro Event Mode (`NORMAL` / `PRE_EVENT` / `POST_EVENT_EXPANSION`).
pub fn compute_event_context(
    symbol: &str,
    bars: &[Bar],
    events: &[MacroCalendarItem],
    ref_utc_sec: i64,
    broker_offset_sec: i64,
    precision: u32,
) -> EventContextSnapshot {
    let currencies = symbol_currencies(symbol);
    let high_events: Vec<&MacroCalendarItem> = events.iter()
        .filter(|e| e.impact.eq_ignore_ascii_case("high"))
        .filter(|e| currencies.is_empty() || currencies.iter().any(|c| c.eq_ignore_ascii_case(&e.currency)))
        .collect();

    let next = high_events.iter().filter(|e| e.utc_sec >= ref_utc_sec).min_by_key(|e| e.utc_sec).copied();
    let recent = high_events.iter()
        .filter(|e| e.utc_sec < ref_utc_sec && ref_utc_sec - e.utc_sec <= 86_400)
        .max_by_key(|e| e.utc_sec)
        .copied();

    let mins_until = next.map(|e| (e.utc_sec - ref_utc_sec) / 60);
    let mins_since = recent.map(|e| (ref_utc_sec - e.utc_sec) / 60);

    let mode = if mins_until.map(|m| m <= 90).unwrap_or(false) {
        EventMode::PreEvent
    } else if mins_since.map(|m| m <= 120).unwrap_or(false) {
        EventMode::PostEventExpansion
    } else {
        EventMode::Normal
    };

    let pre_event_range = if mode == EventMode::PreEvent {
        let cutoff = ref_utc_sec + broker_offset_sec - 4 * 3_600;
        let sub: Vec<&Bar> = bars.iter().filter(|b| b.time >= cutoff).collect();
        if sub.len() >= 3 {
            let hi = sub.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
            let lo = sub.iter().map(|b| b.low).fold(f64::INFINITY, f64::min);
            Some([round_prec(hi, precision), round_prec(lo, precision)])
        } else { None }
    } else { None };

    let next_detail = next.map(|e| MacroEventDetail {
        name: e.title.clone(), currency: e.currency.to_ascii_uppercase(),
        minutes_until: mins_until, minutes_since: None,
        forecast: (!e.forecast.is_empty()).then(|| e.forecast.clone()),
        previous: (!e.previous.is_empty()).then(|| e.previous.clone()),
        event_bar_high: None, event_bar_low: None, reaction_pattern: None,
    });

    let recent_detail = recent.map(|e| {
        let (eb_hi, eb_lo, pat) = find_event_impulse(bars, e.utc_sec + broker_offset_sec, precision);
        MacroEventDetail {
            name: e.title.clone(), currency: e.currency.to_ascii_uppercase(),
            minutes_until: None, minutes_since: mins_since,
            forecast: (!e.forecast.is_empty()).then(|| e.forecast.clone()),
            previous: (!e.previous.is_empty()).then(|| e.previous.clone()),
            event_bar_high: eb_hi, event_bar_low: eb_lo, reaction_pattern: pat,
        }
    });

    EventContextSnapshot { mode, next_high_impact: next_detail, recent_high_impact: recent_detail, pre_event_range }
}

/// Computes bar-to-bar close direction reversal rate in `[0, 1]` to distinguish whipsaw chop from clean pullbacks.
fn direction_flip_ratio(bars: &[Bar], start: usize, end: usize) -> f64 {
    if end <= start + 1 { return 0.0; }
    let mut prev_sign = 0i8;
    let (mut flips, mut pairs) = (0usize, 0usize);
    for k in (start + 1)..=end {
        let diff = bars[k].close - bars[k - 1].close;
        let sign = if diff > 1e-9 { 1 } else if diff < -1e-9 { -1 } else { 0 };
        if sign != 0 {
            if prev_sign != 0 {
                pairs += 1;
                if sign != prev_sign { flips += 1; }
            }
            prev_sign = sign;
        }
    }
    if pairs > 0 { flips as f64 / pairs as f64 } else { 0.0 }
}

/// Module 7a: Deterministic Regime Classifier (`ER20`, flip ratio, ATR pct60, volume ratio, spread-to-ATR).
pub fn classify_regime(
    bars: &[Bar],
    atr: &[f64],
    bias: MarketBias,
    spread: Option<f64>,
    event_mode: EventMode,
    broker_offset_sec: i64,
    precision: u32,
) -> RegimeSnapshot {
    let session = bars.last().map(|b| classify_utc_session(b.time - broker_offset_sec)).unwrap_or(TradingSession::Rollover);
    if bars.len() < MIN_BARS_FOR_READY || atr.len() != bars.len() {
        return RegimeSnapshot {
            state: "UNKNOWN".into(), trend_state: "UNKNOWN".into(),
            efficiency_ratio_20: 0.0, atr_14: None, atr_percentile_60: 0, volume_ratio: 0.0,
            session, tradability_flags: vec!["INSUFFICIENT_BARS".into()],
        };
    }

    let n = bars.len() - 1;
    let w = 20usize.min(n);
    let net = (bars[n].close - bars[n - w].close).abs();
    let path: f64 = ((n - w + 1)..=n).map(|k| (bars[k].close - bars[k - 1].close).abs()).sum();
    let er20 = round_prec(if path > 1e-9 { (net / path).clamp(0.0, 1.0) } else { 0.0 }, 2);
    let flip_ratio = direction_flip_ratio(bars, n - w, n);
    let is_true_chop = er20 < 0.25 && (flip_ratio >= 0.48 || bias == MarketBias::Ranging);

    let cur_atr = *atr.last().unwrap_or(&0.0);
    let atr_14 = Some(round_prec(cur_atr, precision));
    let win = &atr[atr.len().saturating_sub(60)..];
    let pct_cnt = win.iter().filter(|&&v| v <= cur_atr).count();
    let atr_percentile_60 = ((pct_cnt as f64 / win.len().max(1) as f64) * 100.0).round() as u32;

    let recent_3: f64 = bars[bars.len().saturating_sub(3)..].iter().map(|b| b.volume as f64).sum::<f64>() / 3.0_f64.min(bars.len() as f64);
    let base_end = bars.len().saturating_sub(3);
    let base_vols: Vec<f64> = bars[base_end.saturating_sub(20)..base_end].iter().map(|b| b.volume as f64).collect();
    let med = median_f64(&base_vols);
    let volume_ratio = round_prec(if med > 0.0 { recent_3 / med } else { 1.0 }, 2);

    let spread_pct = spread.filter(|&s| s >= 0.0 && cur_atr > 0.0).map(|s| (s / cur_atr) * 100.0);
    let mut flags = Vec::new();
    if session == TradingSession::Rollover { flags.push("LOW_LIQUIDITY_ROLLOVER".into()); }
    if spread_pct.map(|p| p > 8.0).unwrap_or(false) { flags.push("ELEVATED_SPREAD_TO_ATR".into()); }
    if is_true_chop { flags.push("CHOPPY_OVERLAP".into()); }
    if volume_ratio < 0.50 { flags.push("THIN_VOLUME".into()); }
    if event_mode == EventMode::PreEvent { flags.push("PRE_EVENT_VOLATILITY_RISK".into()); }
    if event_mode == EventMode::PostEventExpansion { flags.push("POST_EVENT_MOMENTUM".into()); }
    if atr_percentile_60 >= 80 { flags.push("VOLATILITY_EXPANSION".into()); }
    else if atr_percentile_60 <= 20 { flags.push("VOLATILITY_COMPRESSION".into()); }

    let state = if session == TradingSession::Rollover {
        "LOW_LIQ_ROLLOVER"
    } else if event_mode == EventMode::PostEventExpansion {
        "POST_EVENT_EXPANSION"
    } else if event_mode == EventMode::PreEvent {
        "PRE_EVENT"
    } else if is_true_chop {
        "RANGING_CHOP"
    } else if er20 < 0.25 && bias != MarketBias::Ranging {
        "TREND_PULLBACK"
    } else if er20 >= 0.45 && atr_percentile_60 >= 65 {
        "EXPANSION"
    } else if er20 >= 0.45 {
        "TRENDING"
    } else {
        "BALANCED"
    };

    let trend_state = match bias {
        MarketBias::Bullish if er20 >= 0.45 => "BULLISH_EXPANSION",
        MarketBias::Bullish => "BULLISH_PULLBACK",
        MarketBias::Bearish if er20 >= 0.45 => "BEARISH_EXPANSION",
        MarketBias::Bearish => "BEARISH_PULLBACK",
        MarketBias::Ranging if is_true_chop => "RANGING_CHOP",
        MarketBias::Ranging => "RANGE_BOUND",
        MarketBias::Unknown => "UNKNOWN",
    };

    RegimeSnapshot {
        state: state.into(), trend_state: trend_state.into(), efficiency_ratio_20: er20,
        atr_14, atr_percentile_60, volume_ratio, session, tradability_flags: flags,
    }
}
