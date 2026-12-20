use serde::{Deserialize, Serialize};
use crate::domain::market::{ApiError, Bar};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeNode {
    pub price: f64,
    pub share_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeProfileStats {
    pub symbol: String,
    pub timeframe: String,
    pub start_time: i64,
    pub end_time: i64,
    pub bar_count: usize,
    pub min_price: f64,
    pub max_price: f64,
    pub last_close: f64,
    pub poc_price: f64,
    pub vah_price: f64,
    pub val_price: f64,
    pub anchored_vwap: f64,
    pub avwap_upper_1s: f64,
    pub avwap_lower_1s: f64,
    pub price_position: String,
    pub hvns: Vec<VolumeNode>,
    pub lvns: Vec<VolumeNode>,
}

fn round5(v: f64) -> f64 {
    (v * 100_000.0).round() / 100_000.0
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// Computes a 24-bin Volume Profile (POC/VAH/VAL/HVNs/LVNs) with 2-row dual-step Value Area
/// and Anchored VWAP (±1σ) matching Vexel's frontend canvas `computeVolumeProfile` math 1:1.
pub fn resolve_vp_intrabar_timeframe(chart_tf: &str) -> Option<&'static str> {
    match chart_tf {
        "1m" => None,
        "2m" | "3m" | "4m" | "5m" | "6m" | "10m" | "12m" | "15m" | "20m" | "30m" => Some("1m"),
        "45m" | "1H" | "2H" | "3H" | "4H" => Some("5m"),
        "6H" | "8H" | "12H" | "1D" => Some("15m"),
        _ => Some("1H"),
    }
}

pub fn compute_volume_profile_stats(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    start_time: Option<i64>,
    end_time: Option<i64>,
    lookback_bars: usize,
    bins: usize,
    value_area_pct: f64,
) -> Result<VolumeProfileStats, ApiError> {
    if bars.is_empty() {
        return Err(ApiError::new("VP_NO_BARS", format!("No bars cached for {symbol} {timeframe}.")));
    }
    let slice: Vec<&Bar> = if let Some(st) = start_time {
        let et = end_time.unwrap_or(bars.last().map_or(st, |b| b.time));
        let (lo_t, hi_t) = (st.min(et), st.max(et));
        bars.iter().filter(|b| b.time >= lo_t && b.time <= hi_t).collect()
    } else {
        let keep = lookback_bars.clamp(10, 1_500);
        let from = bars.len().saturating_sub(keep);
        bars[from..].iter().collect()
    };
    if slice.len() < 3 {
        return Err(ApiError::new("VP_TOO_FEW_BARS", "Need at least 3 bars in the selected range to compute Volume Profile."));
    }

    let (mut min_p, mut max_p) = (f64::INFINITY, f64::NEG_INFINITY);
    for b in &slice {
        if b.low < min_p { min_p = b.low; }
        if b.high > max_p { max_p = b.high; }
    }
    let span = max_p - min_p;
    if !span.is_finite() || span <= 1e-12 {
        return Err(ApiError::new("VP_FLAT_RANGE", "Price range is flat in the selected window."));
    }

    let n = bins.clamp(8, 64);
    let step = span / n as f64;
    let mut totals = vec![0.0_f64; n];
    let mut total_vol = 0.0_f64;
    let (mut sum_pv, mut sum_p2v) = (0.0_f64, 0.0_f64);

    for b in &slice {
        let vol = (b.volume.max(1)) as f64;
        let tp = (b.high + b.low + b.close) / 3.0;
        sum_pv += tp * vol;
        sum_p2v += tp * tp * vol;
        total_vol += vol;

        let b_span = b.high - b.low;
        let i0 = (((b.low - min_p) / step).floor() as isize).clamp(0, (n - 1) as isize) as usize;
        let i1 = (((b.high - min_p) / step).floor() as isize).clamp(0, (n - 1) as isize) as usize;
        if b_span <= 1e-12 || i0 == i1 {
            totals[i0] += vol;
        } else {
            for (i, slot) in totals.iter_mut().enumerate().take(i1 + 1).skip(i0) {
                let row_lo = min_p + i as f64 * step;
                let row_hi = min_p + (i + 1) as f64 * step;
                let overlap = (b.high.min(row_hi) - b.low.max(row_lo)).max(0.0);
                *slot += vol * (overlap / b_span);
            }
        }
    }

    let mut poc_idx = 0;
    let mut max_vol = -1.0_f64;
    let mid_idx = (n - 1) as f64 / 2.0;
    for (i, &v) in totals.iter().enumerate() {
        let closer = (i as f64 - mid_idx).abs() < (poc_idx as f64 - mid_idx).abs();
        if v > max_vol || ((v - max_vol).abs() <= 1e-9 && closer) {
            max_vol = v;
            poc_idx = i;
        }
    }

    // Standard 2-row dual-step Value Area expansion matching TradingView FRVP & Market Profile
    let target_va = total_vol * value_area_pct.clamp(0.5, 0.9);
    let (mut lo_idx, mut hi_idx, mut va_vol) = (poc_idx, poc_idx, totals[poc_idx]);
    while va_vol < target_va && (lo_idx > 0 || hi_idx < n - 1) {
        let up_avail = (n - 1 - hi_idx).min(2);
        let dn_avail = lo_idx.min(2);
        let up_sum = if up_avail == 0 { -1.0 } else { totals[hi_idx + 1] + if up_avail == 2 { totals[hi_idx + 2] } else { 0.0 } };
        let dn_sum = if dn_avail == 0 { -1.0 } else { totals[lo_idx - 1] + if dn_avail == 2 { totals[lo_idx - 2] } else { 0.0 } };
        if up_sum >= dn_sum {
            for _ in 0..up_avail { if va_vol >= target_va { break; } hi_idx += 1; va_vol += totals[hi_idx]; }
        } else {
            for _ in 0..dn_avail { if va_vol >= target_va { break; } lo_idx -= 1; va_vol += totals[lo_idx]; }
        }
    }

    let poc_price = min_p + (poc_idx as f64 + 0.5) * step;
    let vah_price = min_p + (hi_idx as f64 + 1.0) * step;
    let val_price = min_p + (lo_idx as f64) * step;
    let avwap = sum_pv / total_vol.max(1.0);
    let avwap_std = (sum_p2v / total_vol.max(1.0) - avwap * avwap).max(0.0).sqrt();

    let mean_bin = total_vol / n as f64;
    let mut hvn_cands: Vec<(usize, f64)> = (0..n)
        .filter(|&i| {
            let v = totals[i];
            let left = if i > 0 { totals[i - 1] } else { 0.0 };
            let right = if i + 1 < n { totals[i + 1] } else { 0.0 };
            v >= mean_bin * 1.25 && v >= left && v >= right && i.abs_diff(poc_idx) >= 2
        })
        .map(|i| (i, totals[i]))
        .collect();
    hvn_cands.sort_by(|a, b| b.1.total_cmp(&a.1));
    let hvns: Vec<VolumeNode> = hvn_cands.into_iter().take(3).map(|(i, v)| VolumeNode {
        price: round5(min_p + (i as f64 + 0.5) * step),
        share_pct: round2((v / total_vol.max(1.0)) * 100.0),
    }).collect();

    let mut lvn_cands: Vec<(usize, f64)> = (1..n.saturating_sub(1))
        .filter(|&i| {
            let v = totals[i];
            v <= mean_bin * 0.55 && v <= totals[i - 1] && v <= totals[i + 1]
        })
        .map(|i| (i, totals[i]))
        .collect();
    lvn_cands.sort_by(|a, b| a.1.total_cmp(&b.1));
    let lvns: Vec<VolumeNode> = lvn_cands.into_iter().take(3).map(|(i, v)| VolumeNode {
        price: round5(min_p + (i as f64 + 0.5) * step),
        share_pct: round2((v / total_vol.max(1.0)) * 100.0),
    }).collect();

    let last_close = slice.last().map_or(poc_price, |b| b.close);
    let price_position = if last_close > vah_price {
        "ABOVE_VAH"
    } else if last_close < val_price {
        "BELOW_VAL"
    } else if (last_close - poc_price).abs() <= step * 0.75 {
        "AT_POC"
    } else if last_close > poc_price {
        "IN_VALUE_ABOVE_POC"
    } else {
        "IN_VALUE_BELOW_POC"
    };

    Ok(VolumeProfileStats {
        symbol: symbol.to_ascii_uppercase(),
        timeframe: timeframe.to_string(),
        start_time: slice[0].time,
        end_time: slice[slice.len() - 1].time,
        bar_count: slice.len(),
        min_price: round5(min_p),
        max_price: round5(max_p),
        last_close: round5(last_close),
        poc_price: round5(poc_price),
        vah_price: round5(vah_price),
        val_price: round5(val_price),
        anchored_vwap: round5(avwap),
        avwap_upper_1s: round5(avwap + avwap_std),
        avwap_lower_1s: round5(avwap - avwap_std),
        price_position: price_position.into(),
        hvns,
        lvns,
    })
}

#[cfg(test)]
mod tests {
    use super::compute_volume_profile_stats;
    use crate::domain::market::Bar;

    fn bar(time: i64, low: f64, high: f64, close: f64, volume: u64) -> Bar {
        Bar { time, open: (low + high) / 2.0, high, low, close, volume }
    }

    #[test]
    fn computes_poc_value_area_and_avwap_matching_chart_math() {
        let bars = vec![
            bar(1000, 100.0, 102.0, 101.0, 10),
            bar(1900, 104.0, 106.0, 105.0, 400),
            bar(2800, 104.2, 105.8, 105.2, 500),
            bar(3700, 108.0, 110.0, 109.5, 20),
        ];
        let stats = compute_volume_profile_stats("GOLD", "15m", &bars, None, None, 120, 24, 0.7).unwrap();
        assert_eq!(stats.bar_count, 4);
        assert!(stats.poc_price >= 104.0 && stats.poc_price <= 106.0);
        assert!(stats.val_price <= stats.poc_price && stats.poc_price <= stats.vah_price);
        assert!(stats.anchored_vwap >= 104.5 && stats.anchored_vwap <= 105.6);
        assert_eq!(stats.price_position, "ABOVE_VAH");
    }
}
