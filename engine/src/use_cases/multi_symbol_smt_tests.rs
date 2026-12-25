use crate::domain::market::Bar;
use crate::use_cases::multi_symbol_smt::analyze_multi_symbol_smt;

fn bars_from_closes(closes: &[f64], start_sec: i64, step_sec: i64) -> Vec<Bar> {
    closes.iter().enumerate().map(|(i, &c)| {
        let prev = if i == 0 { c } else { closes[i - 1] };
        Bar {
            time: start_sec + (i as i64) * step_sec,
            open: prev,
            high: c.max(prev) + 0.0002,
            low: c.min(prev) - 0.0002,
            close: c,
            volume: 100,
        }
    }).collect()
}

#[test]
fn detects_positive_correlation_and_bullish_smt_divergence() {
    // Two correlated legs: both swing down -> bounce -> drop again,
    // except EURUSD sweeps a Lower Low while GBPUSD holds a Higher Low.
    let eurusd_closes = [
        1.100, 1.098, 1.095, 1.092, 1.090, // swing low 1 ~ 1.090
        1.093, 1.097, 1.101, 1.104, 1.106, // swing high 1 ~ 1.106
        1.103, 1.099, 1.095, 1.091, 1.087, // swing low 2 ~ 1.087 (LOWER LOW)
        1.091, 1.096, 1.100, 1.104, 1.107, // rally confirming low 2
    ];
    let gbpusd_closes = [
        1.270, 1.268, 1.265, 1.262, 1.258, // swing low 1 ~ 1.258
        1.262, 1.266, 1.271, 1.275, 1.278, // swing high 1 ~ 1.278
        1.274, 1.270, 1.267, 1.264, 1.262, // swing low 2 ~ 1.262 (HIGHER LOW!)
        1.266, 1.271, 1.275, 1.279, 1.282, // rally confirming low 2
    ];
    let a = bars_from_closes(&eurusd_closes, 1_770_000_000, 900);
    let b = bars_from_closes(&gbpusd_closes, 1_770_000_000, 900);

    let report = analyze_multi_symbol_smt("15m", &[("EURUSD".into(), a), ("GBPUSD".into(), b)], 50);
    assert_eq!(report.pairs.len(), 1);
    assert_eq!(report.pairs[0].relationship, "POSITIVE");
    assert!(report.pairs[0].correlation.unwrap() > 0.8);
    assert!(report.smt_divergences.iter().any(|d| d.direction == "BULLISH" && d.relationship == "POSITIVE"));
}

#[test]
fn detects_inverse_correlation_and_bearish_smt_divergence() {
    // GOLD rallies to Higher High while inverse DXY fails to print a Lower Low (holds Higher Low)
    let gold_closes = [
        3000.0, 3008.0, 3018.0, 3028.0, 3036.0, // swing high 1 ~ 3036
        3026.0, 3015.0, 3006.0, 2998.0, 2992.0, // swing low 1 ~ 2992
        3005.0, 3020.0, 3032.0, 3042.0, 3052.0, // swing high 2 ~ 3052 (HIGHER HIGH)
        3038.0, 3025.0, 3012.0, 3002.0, 2995.0, // drop confirming high 2
    ];
    let dxy_closes = [
        104.5, 104.2, 103.8, 103.4, 103.0, // swing low 1 ~ 103.0
        103.4, 103.8, 104.2, 104.6, 104.9, // swing high 1 ~ 104.9
        104.5, 104.1, 103.8, 103.5, 103.3, // swing low 2 ~ 103.3 (HIGHER LOW — failed LL!)
        103.7, 104.1, 104.5, 104.8, 105.1, // rally confirming low 2
    ];
    let a = bars_from_closes(&gold_closes, 1_770_000_000, 3600);
    let b = bars_from_closes(&dxy_closes, 1_770_000_000, 3600);

    let report = analyze_multi_symbol_smt("1H", &[("GOLD".into(), a), ("DXY".into(), b)], 50);
    assert_eq!(report.pairs[0].relationship, "INVERSE");
    assert!(report.pairs[0].correlation.unwrap() < -0.8);
    assert!(report.smt_divergences.iter().any(|d| d.direction == "BEARISH" && d.relationship == "INVERSE"));
}
