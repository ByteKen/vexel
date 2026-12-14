use std::collections::BTreeMap;
use serde::Serialize;
use crate::domain::market::{ApiError, Bar};
use crate::use_cases::structure::{symbol_precision};
use crate::use_cases::structure_indicators::{compute_atr14_series, round_prec};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowSessionSample {
    pub day_index: i64,
    pub start_time: i64,
    pub end_time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub range: f64,
    pub direction: String,
    pub swept_prior_high: bool,
    pub swept_prior_low: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionWindowStats {
    pub symbol: String,
    pub timeframe: String,
    pub window_label: String,
    pub tz_offset_min: i32,
    pub days_sampled: usize,
    pub avg_range: f64,
    pub median_range: f64,
    pub avg_range_atr_ratio: f64,
    pub bullish_pct: f64,
    pub bearish_pct: f64,
    pub avg_signed_move: f64,
    pub swept_prior_2h_high_pct: f64,
    pub swept_prior_2h_low_pct: f64,
    pub sweep_then_reverse_pct: f64,
    pub latest_bar_time: i64,
    pub next_window_start_time: i64,
    pub next_window_end_time: i64,
    pub recent_sessions: Vec<WindowSessionSample>,
}

pub fn parse_hhmm(raw: &str) -> Result<i32, ApiError> {
    let clean = raw.trim();
    let (h_str, m_str) = clean.split_once(':')
        .ok_or_else(|| ApiError::new("WINDOW_BAD_TIME", format!("Expected HH:MM clock time, got `{clean}`.")))?;
    let h: i32 = h_str.trim().parse().map_err(|_| ApiError::new("WINDOW_BAD_TIME", format!("Invalid hour in `{clean}`.")))?;
    let m: i32 = m_str.trim().parse().map_err(|_| ApiError::new("WINDOW_BAD_TIME", format!("Invalid minute in `{clean}`.")))?;
    if !(0..=23).contains(&h) || !(0..=59).contains(&m) {
        return Err(ApiError::new("WINDOW_BAD_TIME", format!("Clock time out of range: `{clean}`.")));
    }
    Ok(h * 60 + m)
}

fn bar_to_display_sec(bar_time: i64, broker_offset_sec: i64, tz_offset_min: i32) -> i64 {
    (bar_time - broker_offset_sec) + i64::from(tz_offset_min) * 60
}

fn display_to_bar_sec(display_sec: i64, broker_offset_sec: i64, tz_offset_min: i32) -> i64 {
    display_sec - i64::from(tz_offset_min) * 60 + broker_offset_sec
}

/// Computes empirical behavior of a recurring intraday clock window (e.g. `10:30`–`12:00` in the chart's timezone)
/// and returns exact bar-aligned timestamps for the active/upcoming window so `draw_chart_plan` aligns with the X-axis.
#[allow(clippy::too_many_arguments)]
pub fn compute_session_window_stats(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    start_hhmm: &str,
    end_hhmm: &str,
    tz_offset_min: i32,
    broker_offset_sec: i64,
    lookback_days: usize,
) -> Result<SessionWindowStats, ApiError> {
    let start_min = parse_hhmm(start_hhmm)?;
    let end_min = parse_hhmm(end_hhmm)?;
    if start_min == end_min {
        return Err(ApiError::new("WINDOW_ZERO_LEN", "start_hhmm and end_hhmm cannot be equal."));
    }
    if bars.len() < 20 {
        return Err(ApiError::new("WINDOW_NO_DATA", "Not enough historical bars loaded to compute session window stats."));
    }

    let wraps = end_min < start_min;
    let duration_sec = i64::from(if wraps { (1440 - start_min) + end_min } else { end_min - start_min }) * 60;
    let prec = symbol_precision(symbol);
    let atr = compute_atr14_series(bars);

    // Group bars falling inside each day's occurrence of [start_min, end_min)
    let mut by_day: BTreeMap<i64, Vec<usize>> = BTreeMap::new();
    for (idx, b) in bars.iter().enumerate() {
        let disp = bar_to_display_sec(b.time, broker_offset_sec, tz_offset_min);
        let day = disp.div_euclid(86_400);
        let min_of_day = (disp.rem_euclid(86_400) / 60) as i32;
        if !wraps {
            if min_of_day >= start_min && min_of_day < end_min {
                by_day.entry(day).or_default().push(idx);
            }
        } else if min_of_day >= start_min {
            by_day.entry(day).or_default().push(idx);
        } else if min_of_day < end_min {
            by_day.entry(day - 1).or_default().push(idx);
        }
    }

    let max_days = lookback_days.clamp(3, 40);
    let keys: Vec<i64> = by_day.keys().copied().rev().take(max_days).collect();
    let mut samples: Vec<WindowSessionSample> = Vec::with_capacity(keys.len());
    let mut ranges: Vec<f64> = Vec::new();
    let mut atr_ratios: Vec<f64> = Vec::new();
    let (mut bull_n, mut bear_n, mut sw_hi_n, mut sw_lo_n, mut sw_rev_n, mut move_sum) = (0_usize, 0, 0, 0, 0, 0.0);

    for day in keys.into_iter().rev() {
        let idxs = &by_day[&day];
        if idxs.is_empty() { continue; }
        let first_i = idxs[0];
        let last_i = *idxs.last().unwrap();
        let open = bars[first_i].open;
        let close = bars[last_i].close;
        let high = idxs.iter().map(|&i| bars[i].high).fold(f64::NEG_INFINITY, f64::max);
        let low = idxs.iter().map(|&i| bars[i].low).fold(f64::INFINITY, f64::min);
        let range = (high - low).max(0.0);

        let win_start_t = bars[first_i].time;
        let prior_hi = bars[..first_i].iter().rev()
            .take_while(|b| win_start_t - b.time <= 7_200)
            .map(|b| b.high).fold(f64::NEG_INFINITY, f64::max);
        let prior_lo = bars[..first_i].iter().rev()
            .take_while(|b| win_start_t - b.time <= 7_200)
            .map(|b| b.low).fold(f64::INFINITY, f64::min);

        let swept_hi = prior_hi.is_finite() && high > prior_hi;
        let swept_lo = prior_lo.is_finite() && low < prior_lo;
        let rev_after_hi = swept_hi && close < prior_hi;
        let rev_after_lo = swept_lo && close > prior_lo;

        if close > open { bull_n += 1; } else if close < open { bear_n += 1; }
        if swept_hi { sw_hi_n += 1; }
        if swept_lo { sw_lo_n += 1; }
        if rev_after_hi || rev_after_lo { sw_rev_n += 1; }
        move_sum += close - open;
        ranges.push(range);
        if let Some(&a) = atr.get(first_i) {
            if a > 1e-9 { atr_ratios.push(range / a); }
        }

        let dir = if close > open { "BULL" } else if close < open { "BEAR" } else { "FLAT" };
        samples.push(WindowSessionSample {
            day_index: day,
            start_time: bars[first_i].time,
            end_time: bars[last_i].time,
            open: round_prec(open, prec), high: round_prec(high, prec),
            low: round_prec(low, prec), close: round_prec(close, prec),
            range: round_prec(range, prec), direction: dir.into(),
            swept_prior_high: swept_hi, swept_prior_low: swept_lo,
        });
    }

    let n = samples.len();
    let avg_range = if n > 0 { ranges.iter().sum::<f64>() / n as f64 } else { 0.0 };
    ranges.sort_by(|a, b| a.total_cmp(b));
    let median_range = if n > 0 { ranges[n / 2] } else { 0.0 };
    let avg_atr_ratio = if !atr_ratios.is_empty() { atr_ratios.iter().sum::<f64>() / atr_ratios.len() as f64 } else { 0.0 };
    let pct = |c: usize| if n > 0 { ((c as f64 / n as f64) * 1000.0).round() / 10.0 } else { 0.0 };

    // Compute exact bar-time coordinates for the active or next upcoming window occurrence
    let latest_t = bars.last().map_or(0, |b| b.time);
    let latest_disp = bar_to_display_sec(latest_t, broker_offset_sec, tz_offset_min);
    let latest_day = latest_disp.div_euclid(86_400);
    let today_start_disp = latest_day * 86_400 + i64::from(start_min) * 60;
    let target_start_disp = if latest_disp < today_start_disp + duration_sec {
        today_start_disp
    } else {
        today_start_disp + 86_400
    };
    let next_start = display_to_bar_sec(target_start_disp, broker_offset_sec, tz_offset_min);
    let next_end = next_start + duration_sec;

    let recent_sessions = samples.into_iter().rev().take(5).collect();
    Ok(SessionWindowStats {
        symbol: symbol.trim().to_ascii_uppercase(),
        timeframe: timeframe.to_string(),
        window_label: format!("{start_hhmm}-{end_hhmm}"),
        tz_offset_min,
        days_sampled: n,
        avg_range: round_prec(avg_range, prec),
        median_range: round_prec(median_range, prec),
        avg_range_atr_ratio: (avg_atr_ratio * 100.0).round() / 100.0,
        bullish_pct: pct(bull_n),
        bearish_pct: pct(bear_n),
        avg_signed_move: if n > 0 { round_prec(move_sum / n as f64, prec) } else { 0.0 },
        swept_prior_2h_high_pct: pct(sw_hi_n),
        swept_prior_2h_low_pct: pct(sw_lo_n),
        sweep_then_reverse_pct: pct(sw_rev_n),
        latest_bar_time: latest_t,
        next_window_start_time: next_start,
        next_window_end_time: next_end,
        recent_sessions,
    })
}

#[cfg(test)]
mod tests {
    use super::compute_session_window_stats;
    use crate::domain::market::Bar;

    #[test]
    fn computes_window_stats_and_exact_aligned_next_window() {
        // 5 days of 15m bars starting 2026-12-07 00:00 UTC (broker_offset=0)
        let base_utc: i64 = 1_796_601_600;
        let mut bars = Vec::new();
        for i in 0..(5 * 96) {
            let t = base_utc + i * 900;
            let min_of_day = (t.rem_euclid(86_400) / 60) as i32;
            let in_win = (630..720).contains(&min_of_day); // 10:30..12:00 UTC
            let open = 3700.0;
            let close = if in_win { 3704.0 } else { 3700.0 };
            bars.push(Bar { time: t, open, high: close + 2.0, low: open - 1.0, close, volume: 100 });
        }
        let st = compute_session_window_stats("GOLD", "15m", &bars, "10:30", "12:00", 0, 0, 10).unwrap();
        assert_eq!(st.days_sampled, 5);
        assert_eq!(st.bullish_pct, 100.0);
        assert_eq!(st.next_window_end_time - st.next_window_start_time, 5_400);
        assert!(st.next_window_start_time > st.latest_bar_time);
    }
}
