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

/// MT5 `1D` candles are already stamped at `00:00:00` of their trading calendar date;
/// subtracting `broker_offset_sec` would shift Monday `00:00` back into Sunday of the prior week.
fn calendar_day(bar_time: i64) -> i64 {
    bar_time.div_euclid(86_400)
}

fn calendar_week(bar_time: i64) -> i64 {
    (calendar_day(bar_time) + 3).div_euclid(7)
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

    let mut today_hi = f64::NEG_INFINITY;
    let mut today_lo = f64::INFINITY;
    let mut used_d1_boundary = false;

    let mut cur_d1_week: Option<i64> = None;

    if let Some(d1) = htf_1d.filter(|s| s.len() >= 2) {
        let last_d1 = &d1[d1.len() - 1];
        let prev_d1 = &d1[d1.len() - 2];
        let d1_wk = calendar_week(last_d1.time);
        cur_d1_week = Some(d1_wk);
        if (last.time - last_d1.time).abs() < 86_400 + 14_400 {
            daily_open = Some(round_prec(last_d1.open, precision));
            pdh = Some(round_prec(prev_d1.high, precision));
            pdl = Some(round_prec(prev_d1.low, precision));
            today_hi = last_d1.high;
            today_lo = last_d1.low;
            for b in bars.iter().filter(|b| b.time >= last_d1.time) {
                today_hi = today_hi.max(b.high);
                today_lo = today_lo.min(b.low);
            }
            used_d1_boundary = true;
        } else if let Some(prev_d) = d1.iter().rev().find(|b| calendar_day(b.time) < calendar_day(last.time)) {
            pdh = Some(round_prec(prev_d.high, precision));
            pdl = Some(round_prec(prev_d.low, precision));
        }
        if let Some(first_wk) = d1.iter().find(|b| calendar_week(b.time) == d1_wk) {
            weekly_open = Some(round_prec(first_wk.open, precision));
        }
        let prev_wk: Vec<&Bar> = d1.iter().filter(|b| calendar_week(b.time) == d1_wk - 1).collect();
        if !prev_wk.is_empty() {
            pwh = Some(round_prec(prev_wk.iter().map(|b| b.high).fold(f64::NEG_INFINITY, f64::max), precision));
            pwl = Some(round_prec(prev_wk.iter().map(|b| b.low).fold(f64::INFINITY, f64::min), precision));
        }
    }

    if !used_d1_boundary {
        let cur_broker_day = calendar_day(last.time);
        today_hi = bars.iter().filter(|b| calendar_day(b.time) == cur_broker_day).map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
        today_lo = bars.iter().filter(|b| calendar_day(b.time) == cur_broker_day).map(|b| b.low).fold(f64::INFINITY, f64::min);
    }
    let (week_hi, week_lo) = match (htf_1d, cur_d1_week) {
        (Some(d1), Some(d1_wk)) => (
            d1.iter().filter(|b| calendar_week(b.time) == d1_wk).map(|b| b.high).fold(today_hi, f64::max),
            d1.iter().filter(|b| calendar_week(b.time) == d1_wk).map(|b| b.low).fold(today_lo, f64::min),
        ),
        _ => (
            bars.iter().filter(|b| utc_week(b.time, broker_offset_sec) == cur_week).map(|b| b.high).fold(today_hi, f64::max),
            bars.iter().filter(|b| utc_week(b.time, broker_offset_sec) == cur_week).map(|b| b.low).fold(today_lo, f64::min),
        ),
    };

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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::use_cases::liquidity_v2::detect_filtered_sweeps;
    use crate::use_cases::structure_indicators::compute_atr14_series;

    fn mk(t: i64, o: f64, h: f64, l: f64, c: f64, v: u64) -> Bar {
        Bar { time: t, open: o, high: h, low: l, close: c, volume: v }
    }

    #[test]
    fn d1_weekly_open_picks_monday_and_pd_sweeps_ignore_prior_days() {
        let d1 = vec![
            mk(1_796_774_400, 3761.06, 3853.87, 3717.58, 3832.11, 385_797), // prev wk
            mk(1_796_947_200, 3683.52, 3739.86, 3641.31, 3731.63, 367_171), // prev wk Fri
            mk(1_797_206_400, 3731.11, 3747.50, 3654.05, 3665.64, 361_507), // Mon Dec 14
            mk(1_797_292_800, 3664.65, 3726.35, 3652.69, 3703.14, 363_315), // Tue Dec 15
            mk(1_797_379_200, 3704.20, 3705.88, 3613.36, 3657.82, 354_984), // Wed Dec 16
            mk(1_797_465_600, 3657.30, 3718.95, 3652.77, 3694.51, 355_678), // Thu Dec 17 (PDH/PDL)
            mk(1_797_552_000, 3695.70, 3712.50, 3627.64, 3656.39, 271_146), // Fri Dec 18
        ];
        let sess = compute_named_sessions(&d1, Some(&d1), 7_200, 2);
        assert_eq!(sess.weekly_open, Some(3731.11));
        assert_eq!(sess.pwh, Some(3853.87));
        assert_eq!(sess.pwl, Some(3641.31));
        assert_eq!(sess.pdh, Some(3718.95));
        assert_eq!(sess.pdl, Some(3652.77));

        let atr = compute_atr14_series(&d1);
        let sweeps = detect_filtered_sweeps(&d1, &atr, &[], sess.pdh, sess.pdl, 3656.39, 1.08, 2);
        assert!(sweeps.iter().all(|s| s.time >= 1_797_552_000));
    }
}
