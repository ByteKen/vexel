use crate::domain::context_v2::{SessionRange, SessionsSnapshot};
use crate::domain::market::Bar;
use crate::use_cases::structure_indicators::{compute_session_indicators, round_prec};

fn utc_day(bar_time: i64, broker_offset_sec: i64) -> i64 {
    (bar_time - broker_offset_sec).div_euclid(86_400)
}

/// Monday-aligned UTC week index (1970-01-01 was Thursday => +3 shifts Monday to 0).
fn utc_week(bar_time: i64, broker_offset_sec: i64) -> i64 {
    (utc_day(bar_time, broker_offset_sec) + 3).div_euclid(7)
}

fn build_session_range(bars: &[Bar], cur_day: i64, start_h: i64, end_h: i64, offset: i64, prec: u32) -> Option<SessionRange> {
    let mut hi = f64::NEG_INFINITY;
    let mut lo = f64::INFINITY;
    let mut last_idx = None;
    for (i, b) in bars.iter().enumerate() {
        let utc = b.time - offset;
        if utc.div_euclid(86_400) != cur_day { continue; }
        let h = utc.rem_euclid(86_400) / 3_600;
        if h >= start_h && h < end_h {
            hi = hi.max(b.high);
            lo = lo.min(b.low);
            last_idx = Some(i);
        }
    }
    let idx = last_idx?;
    let (mut hi_swept, mut lo_swept) = (false, false);
    for b in &bars[(idx + 1)..] {
        if (b.time - offset).div_euclid(86_400) != cur_day { continue; }
        if b.high > hi { hi_swept = true; }
        if b.low < lo { lo_swept = true; }
    }
    Some(SessionRange {
        high: round_prec(hi, prec),
        low: round_prec(lo, prec),
        high_status: if hi_swept { "SWEPT".into() } else { "INTACT".into() },
        low_status: if lo_swept { "SWEPT".into() } else { "INTACT".into() },
    })
}

/// Module 6: Named UTC Sessions + PDH/PDL/PWH/PWL/Daily & Weekly Open with `INTACT`/`SWEPT` tracking.
pub fn compute_named_sessions(
    bars: &[Bar],
    htf_1d: Option<&[Bar]>,
    broker_offset_sec: i64,
    precision: u32,
) -> SessionsSnapshot {
    let ind = compute_session_indicators(bars, precision);
    let Some(last) = bars.last() else {
        return SessionsSnapshot {
            pdh: None, pdl: None, pdh_status: None, pdl_status: None,
            pwh: None, pwl: None, pwh_status: None, pwl_status: None,
            daily_open: None, weekly_open: None, asia: None, london: None, ny: None,
            vwap_session: 0.0, ema_21: 0.0,
        };
    };

    let cur_day = utc_day(last.time, broker_offset_sec);
    let cur_week = utc_week(last.time, broker_offset_sec);
    let (mut pdh, mut pdl) = (ind.pdh, ind.pdl);
    let (mut pwh, mut pwl) = (None, None);
    let mut daily_open = bars.iter().find(|b| utc_day(b.time, broker_offset_sec) == cur_day).map(|b| b.open);
    let mut weekly_open = bars.iter().find(|b| utc_week(b.time, broker_offset_sec) == cur_week).map(|b| b.open);

    if let Some(d1) = htf_1d.filter(|s| s.len() >= 2) {
        let last_d1 = &d1[d1.len() - 1];
        let prev_d1 = &d1[d1.len() - 2];
        if (last.time - last_d1.time).abs() < 86_400 + 14_400 {
            daily_open = Some(round_prec(last_d1.open, precision));
            pdh = Some(round_prec(prev_d1.high, precision));
            pdl = Some(round_prec(prev_d1.low, precision));
        } else if let Some(prev_d) = d1.iter().rev().find(|b| utc_day(b.time, broker_offset_sec) < cur_day) {
            pdh = Some(round_prec(prev_d.high, precision));
            pdl = Some(round_prec(prev_d.low, precision));
        }
        if let Some(first_wk) = d1.iter().find(|b| utc_week(b.time, broker_offset_sec) == cur_week) {
            weekly_open = Some(round_prec(first_wk.open, precision));
        }
        let prev_wk: Vec<&Bar> = d1.iter().filter(|b| utc_week(b.time, broker_offset_sec) == cur_week - 1).collect();
        if !prev_wk.is_empty() {
            pwh = Some(round_prec(prev_wk.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max), precision));
            pwl = Some(round_prec(prev_wk.iter().map(|b| b.low).fold(f64::INFINITY, f64::min), precision));
        }
    }

    let today_hi = bars.iter().filter(|b| utc_day(b.time, broker_offset_sec) == cur_day).map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
    let today_lo = bars.iter().filter(|b| utc_day(b.time, broker_offset_sec) == cur_day).map(|b| b.low).fold(f64::INFINITY, f64::min);
    let week_hi = htf_1d.unwrap_or(bars).iter().filter(|b| utc_week(b.time, broker_offset_sec) == cur_week).map(|b| b.high).fold(today_hi, f64::max);
    let week_lo = htf_1d.unwrap_or(bars).iter().filter(|b| utc_week(b.time, broker_offset_sec) == cur_week).map(|b| b.low).fold(today_lo, f64::min);

    SessionsSnapshot {
        pdh, pdl,
        pdh_status: pdh.map(|v| if today_hi > v { "SWEPT".into() } else { "INTACT".into() }),
        pdl_status: pdl.map(|v| if today_lo < v { "SWEPT".into() } else { "INTACT".into() }),
        pwh, pwl,
        pwh_status: pwh.map(|v| if week_hi > v { "SWEPT".into() } else { "INTACT".into() }),
        pwl_status: pwl.map(|v| if week_lo < v { "SWEPT".into() } else { "INTACT".into() }),
        daily_open: daily_open.map(|v| round_prec(v, precision)),
        weekly_open: weekly_open.map(|v| round_prec(v, precision)),
        asia: build_session_range(bars, cur_day, 0, 7, broker_offset_sec, precision),
        london: build_session_range(bars, cur_day, 7, 12, broker_offset_sec, precision),
        ny: build_session_range(bars, cur_day, 12, 21, broker_offset_sec, precision),
        vwap_session: ind.vwap,
        ema_21: ind.ema_21,
    }
}
