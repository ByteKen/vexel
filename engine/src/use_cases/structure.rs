use crate::domain::market::Bar;
use crate::domain::structure::{
    DerivedStructure, LiquiditySweep, MarketBias, StructureBreak, SwingPoint, TradingSession,
};
use crate::use_cases::structure_indicators::{
    classify_utc_session, compute_atr14, compute_session_indicators, round_prec,
};

pub use crate::use_cases::structure_indicators::{symbol_pip_size, symbol_precision};

fn detect_swings(bars: &[Bar], lookback: usize, precision: u32) -> Vec<(usize, SwingPoint)> {
    let mut out = Vec::new();
    if bars.len() < lookback * 2 + 1 { return out; }
    for i in lookback..(bars.len() - lookback) {
        let (h, l) = (bars[i].high, bars[i].low);
        let is_high = (i - lookback..i).all(|j| bars[j].high <= h)
            && (i + 1..=i + lookback).all(|j| bars[j].high < h);
        let is_low = (i - lookback..i).all(|j| bars[j].low >= l)
            && (i + 1..=i + lookback).all(|j| bars[j].low > l);
        if is_high { out.push((i, SwingPoint { kind: "HIGH".into(), time: bars[i].time, price: round_prec(h, precision) })); }
        if is_low { out.push((i, SwingPoint { kind: "LOW".into(), time: bars[i].time, price: round_prec(l, precision) })); }
    }
    out
}

pub fn analyze_structure(bars: &[Bar], precision: u32) -> DerivedStructure {
    if bars.is_empty() {
        return DerivedStructure {
            bias: MarketBias::Unknown, session: TradingSession::Rollover, bar_count: 0,
            atr_14: 0.0, ema_21: 0.0, vwap_session: 0.0, pdh: None, pdl: None,
            session_high: None, session_low: None, last_bos: None, last_choch: None,
            recent_swings: Vec::new(), sweeps: Vec::new(),
        };
    }

    let lookback = if bars.len() >= 15 { 3 } else { 2 };
    let indexed_swings = detect_swings(bars, lookback, precision);
    let ind = compute_session_indicators(bars, precision);
    let atr_14 = compute_atr14(bars, precision);

    let (mut active_high, mut active_low) = (None, None);
    let mut bias = MarketBias::Ranging;
    let (mut last_bos, mut last_choch) = (None, None);
    let mut sweeps: Vec<LiquiditySweep> = Vec::new();
    let mut swing_ptr = 0usize;

    for (i, b) in bars.iter().enumerate() {
        while swing_ptr < indexed_swings.len() && indexed_swings[swing_ptr].0 + lookback <= i {
            let sp = &indexed_swings[swing_ptr].1;
            if sp.kind == "HIGH" { active_high = Some(sp.price); } else { active_low = Some(sp.price); }
            swing_ptr += 1;
        }
        if let Some(sh) = active_high {
            if b.close > sh {
                let kind = if bias == MarketBias::Bearish { "CHOCH" } else { "BOS" };
                let ev = StructureBreak { kind: kind.into(), direction: "UP".into(), level: sh, close_price: round_prec(b.close, precision), time: b.time };
                if kind == "CHOCH" { last_choch = Some(ev); } else { last_bos = Some(ev); }
                bias = MarketBias::Bullish;
                active_high = None;
            } else if b.high > sh && b.close <= sh {
                sweeps.push(LiquiditySweep { kind: "SWING_HIGH_SWEEP".into(), level: sh, wick_extreme: round_prec(b.high, precision), close_price: round_prec(b.close, precision), time: b.time });
            }
        }
        if let Some(sl) = active_low {
            if b.close < sl {
                let kind = if bias == MarketBias::Bullish { "CHOCH" } else { "BOS" };
                let ev = StructureBreak { kind: kind.into(), direction: "DOWN".into(), level: sl, close_price: round_prec(b.close, precision), time: b.time };
                if kind == "CHOCH" { last_choch = Some(ev); } else { last_bos = Some(ev); }
                bias = MarketBias::Bearish;
                active_low = None;
            } else if b.low < sl && b.close >= sl {
                sweeps.push(LiquiditySweep { kind: "SWING_LOW_SWEEP".into(), level: sl, wick_extreme: round_prec(b.low, precision), close_price: round_prec(b.close, precision), time: b.time });
            }
        }
    }

    if let Some(last) = bars.last() {
        if let Some(h) = ind.pdh.filter(|&h| last.high > h && last.close < h) {
            sweeps.push(LiquiditySweep { kind: "PDH_SWEEP".into(), level: h, wick_extreme: round_prec(last.high, precision), close_price: round_prec(last.close, precision), time: last.time });
        }
        if let Some(l) = ind.pdl.filter(|&l| last.low < l && last.close > l) {
            sweeps.push(LiquiditySweep { kind: "PDL_SWEEP".into(), level: l, wick_extreme: round_prec(last.low, precision), close_price: round_prec(last.close, precision), time: last.time });
        }
    }

    let recent_swings = indexed_swings.into_iter().map(|(_, s)| s).rev().take(12).collect::<Vec<_>>().into_iter().rev().collect();
    let recent_sweeps = sweeps.into_iter().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect();

    DerivedStructure {
        bias,
        session: classify_utc_session(bars.last().map(|b| b.time).unwrap_or(0)),
        bar_count: bars.len(),
        atr_14,
        ema_21: ind.ema_21,
        vwap_session: ind.vwap,
        pdh: ind.pdh,
        pdl: ind.pdl,
        session_high: ind.session_high,
        session_low: ind.session_low,
        last_bos,
        last_choch,
        recent_swings,
        sweeps: recent_sweeps,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk(t: i64, o: f64, h: f64, l: f64, c: f64) -> Bar {
        Bar { time: t, open: o, high: h, low: l, close: c, volume: 100 }
    }

    #[test]
    fn detects_bullish_bos_then_bearish_choch() {
        let base = 1_764_806_400;
        let closes = [
            100.0, 102.0, 105.0, 110.0, 106.0, 103.0, 101.0,
            104.0, 108.0, 113.0, 115.0, 112.0, 109.0, 107.0,
            104.0, 99.0,
        ];
        let bars: Vec<Bar> = closes.iter().enumerate()
            .map(|(i, &c)| mk(base + (i as i64) * 900, c - 0.5, c + 1.0, c - 1.0, c))
            .collect();

        let st = analyze_structure(&bars, 2);
        assert_eq!(st.bias, MarketBias::Bearish);
        assert_eq!(st.last_bos.as_ref().unwrap().direction, "UP");
        assert_eq!(st.last_choch.as_ref().unwrap().direction, "DOWN");
        assert!(st.atr_14 > 0.0);
        assert_eq!(st.session, TradingSession::Asia);
    }

    #[test]
    fn classifies_sessions_and_detects_pdh_sweep() {
        let day1 = 1_764_720_000;
        let day2 = day1 + 86_400 + 13 * 3600;
        let bars = vec![
            mk(day1, 100.0, 120.0, 95.0, 115.0),
            mk(day2, 118.0, 122.5, 117.0, 119.2),
        ];
        let st = analyze_structure(&bars, 2);
        assert_eq!(st.session, TradingSession::LdnNyOverlap);
        assert_eq!(st.pdh, Some(120.0));
        assert_eq!(st.pdl, Some(95.0));
        assert!(st.sweeps.iter().any(|s| s.kind == "PDH_SWEEP"));
    }
}
