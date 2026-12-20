use crate::domain::market::Bar;
use crate::domain::structure::TradingSession;

pub use crate::use_cases::symbol_meta::{
    normalize_timeframe, parse_iso_to_unix_secs, strip_broker_suffix, symbol_currencies,
    symbol_pip_size, symbol_precision, timeframe_seconds,
};

/// Normalizes `-0.0` and non-finite floats into clean `0.0`.
pub fn sanitize_zero(val: f64) -> f64 {
    if !val.is_finite() || val == 0.0 { 0.0 } else { val }
}

pub fn round_prec(val: f64, precision: u32) -> f64 {
    if !val.is_finite() { return 0.0; }
    let factor = 10_f64.powi(precision.min(6) as i32);
    sanitize_zero((val * factor).round() / factor)
}

pub fn classify_utc_session(unix_secs: i64) -> TradingSession {
    let hour = unix_secs.rem_euclid(86_400) / 3_600;
    match hour {
        0..=6 => TradingSession::Asia,
        7..=11 => TradingSession::London,
        12..=15 => TradingSession::LdnNyOverlap,
        16..=20 => TradingSession::NewYork,
        _ => TradingSession::Rollover,
    }
}

/// Computes per-bar Wilder ATR-14 series aligned 1:1 with `bars`.
pub fn compute_atr14_series(bars: &[Bar]) -> Vec<f64> {
    if bars.is_empty() { return Vec::new(); }
    let mut tr = Vec::with_capacity(bars.len());
    tr.push((bars[0].high - bars[0].low).max(0.0));
    for i in 1..bars.len() {
        let pc = bars[i - 1].close;
        let hl = (bars[i].high - bars[i].low).max(0.0);
        let hc = (bars[i].high - pc).abs();
        let lc = (bars[i].low - pc).abs();
        tr.push(hl.max(hc).max(lc));
    }
    let mut atr = Vec::with_capacity(bars.len());
    let mut sum = 0.0;
    for i in 0..bars.len() {
        if i < 14 {
            sum += tr[i];
            atr.push(sum / (i + 1) as f64);
        } else {
            atr.push((atr[i - 1] * 13.0 + tr[i]) / 14.0);
        }
    }
    atr
}

pub fn compute_atr14(bars: &[Bar], precision: u32) -> f64 {
    if bars.len() < 2 {
        return bars.first().map(|b| round_prec((b.high - b.low).max(0.0), precision)).unwrap_or(0.0);
    }
    let period = 14usize.min(bars.len() - 1);
    let mut trs = Vec::with_capacity(bars.len() - 1);
    for i in 1..bars.len() {
        let pc = bars[i - 1].close;
        trs.push((bars[i].high - bars[i].low).max((bars[i].high - pc).abs()).max((bars[i].low - pc).abs()));
    }
    let mut atr = trs[..period].iter().sum::<f64>() / period as f64;
    for &tr in &trs[period..] {
        atr = ((atr * (period as f64 - 1.0)) + tr) / period as f64;
    }
    round_prec(atr, precision)
}

pub fn median_f64(values: &[f64]) -> f64 {
    if values.is_empty() { return 0.0; }
    let mut sorted: Vec<f64> = values.iter().copied().filter(|v| v.is_finite()).collect();
    if sorted.is_empty() { return 0.0; }
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = sorted.len() / 2;
    if sorted.len() % 2 == 1 { sorted[mid] } else { (sorted[mid - 1] + sorted[mid]) * 0.5 }
}

pub struct SessionIndicators {
    pub ema_21: f64,
    pub vwap: f64,
    pub pdh: Option<f64>,
    pub pdl: Option<f64>,
    pub session_high: Option<f64>,
    pub session_low: Option<f64>,
}

pub fn compute_session_indicators(bars: &[Bar], precision: u32) -> SessionIndicators {
    let Some(first) = bars.first() else {
        return SessionIndicators { ema_21: 0.0, vwap: 0.0, pdh: None, pdl: None, session_high: None, session_low: None };
    };
    let k = 2.0 / 22.0;
    let mut ema = first.close;
    let mut cur_day = first.time.div_euclid(86_400);
    let (mut prev_high, mut prev_low) = (None, None);
    let (mut day_high, mut day_low) = (first.high, first.low);
    let (mut cum_pv, mut cum_vol) = (0.0, 0.0);

    for (i, b) in bars.iter().enumerate() {
        let day = b.time.div_euclid(86_400);
        if day != cur_day {
            prev_high = Some(day_high);
            prev_low = Some(day_low);
            cur_day = day;
            day_high = b.high;
            day_low = b.low;
            cum_pv = 0.0;
            cum_vol = 0.0;
        } else {
            day_high = day_high.max(b.high);
            day_low = day_low.min(b.low);
        }
        ema = if i == 0 { b.close } else { b.close * k + ema * (1.0 - k) };
        let typical = (b.high + b.low + b.close) / 3.0;
        let vol = (b.volume.max(1)) as f64;
        cum_pv += typical * vol;
        cum_vol += vol;
    }

    SessionIndicators {
        ema_21: round_prec(ema, precision),
        vwap: round_prec(if cum_vol > 0.0 { cum_pv / cum_vol } else { ema }, precision),
        pdh: prev_high.map(|v| round_prec(v, precision)),
        pdl: prev_low.map(|v| round_prec(v, precision)),
        session_high: Some(round_prec(day_high, precision)),
        session_low: Some(round_prec(day_low, precision)),
    }
}

/// Excludes the trailing live-forming bar while the market is open and `ref_broker_sec`
/// lies inside `[last.time, last.time + tf_secs)` so confirmed structure breaks, HTF bias,
/// and POIs never repaint mid-candle.
pub fn closed_bars_only<'a>(
    bars: &'a [Bar],
    timeframe: &str,
    market_open: bool,
    ref_broker_sec: i64,
    min_keep: usize,
) -> &'a [Bar] {
    if !market_open || ref_broker_sec <= 0 || bars.len() <= min_keep {
        return bars;
    }
    let tf_secs = timeframe_seconds(timeframe);
    if let Some(last) = bars.last() {
        if last.time <= ref_broker_sec && ref_broker_sec < last.time + tf_secs {
            return &bars[..bars.len() - 1];
        }
    }
    bars
}
