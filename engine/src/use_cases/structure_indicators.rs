use crate::domain::market::Bar;
use crate::domain::structure::TradingSession;

pub fn round_prec(val: f64, precision: u32) -> f64 {
    let factor = 10_f64.powi(precision.min(6) as i32);
    (val * factor).round() / factor
}

pub fn symbol_precision(symbol: &str) -> u32 {
    match symbol {
        "EURUSD" => 5,
        "GBPJPY" => 3,
        "NAS100" => 1,
        _ => 2,
    }
}

pub fn symbol_pip_size(symbol: &str) -> f64 {
    match symbol {
        "EURUSD" => 0.0001,
        "GBPJPY" => 0.01,
        "NAS100" => 1.0,
        _ => 0.1,
    }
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

pub fn compute_atr14(bars: &[Bar], precision: u32) -> f64 {
    if bars.len() < 2 {
        return bars.first().map(|b| round_prec((b.high - b.low).max(0.0), precision)).unwrap_or(0.0);
    }
    let period = 14usize.min(bars.len() - 1);
    let mut trs = Vec::with_capacity(bars.len() - 1);
    for i in 1..bars.len() {
        let prev_close = bars[i - 1].close;
        let hl = bars[i].high - bars[i].low;
        let hc = (bars[i].high - prev_close).abs();
        let lc = (bars[i].low - prev_close).abs();
        trs.push(hl.max(hc).max(lc));
    }
    let mut atr = trs[..period].iter().sum::<f64>() / period as f64;
    for &tr in &trs[period..] {
        atr = ((atr * (period as f64 - 1.0)) + tr) / period as f64;
    }
    round_prec(atr, precision)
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
