use serde_json::Value;
use crate::domain::ai_chart_plan::{
    AiChartPlan, AiPathPoint, AiPriceLevel, AiPriceZone, AiScenarioPath, AiTimeWindow, AiTradeBox,
};
use crate::domain::market::{ApiError, OrderSide};
use crate::use_cases::ai_chart_plan_drawings::parse_extra_drawings;

const MAX_LEVELS: usize = 6;
const MAX_ZONES: usize = 4;
const MAX_PATHS: usize = 2;
const MAX_PATH_POINTS: usize = 6;

pub(crate) fn clean_str(raw: Option<&str>, max_len: usize, fallback: &str) -> String {
    let trimmed = raw.unwrap_or("").trim();
    if trimmed.is_empty() { return fallback.to_string(); }
    trimmed.chars().filter(|c| !c.is_control()).take(max_len).collect()
}
fn clean_opt(raw: Option<&str>, max_len: usize) -> Option<String> {
    let s = clean_str(raw, max_len, "");
    (!s.is_empty()).then_some(s)
}
pub(crate) fn valid_price(v: f64) -> bool { v.is_finite() && v > 0.0 }
fn val_to_f64(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.trim().replace([',', '$'], "").parse::<f64>().ok()))
}
fn val_to_unix_sec(v: &Value) -> Option<i64> {
    let raw = v.as_i64()
        .or_else(|| v.as_f64().filter(|f| f.is_finite()).map(|f| f.round() as i64))
        .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok().filter(|f| f.is_finite()).map(|f| f.round() as i64)))?;
    if raw <= 0 { return None; }
    // Auto-normalize JS millisecond timestamps to Unix seconds
    Some(if raw > 10_000_000_000 { raw / 1_000 } else { raw })
}
fn read_time(obj: &Value, keys: &[&str]) -> Option<i64> { keys.iter().find_map(|k| obj.get(*k).and_then(val_to_unix_sec)) }
pub(crate) fn read_num(obj: &Value, keys: &[&str]) -> Option<f64> { keys.iter().find_map(|k| obj.get(*k).and_then(val_to_f64)) }
pub(crate) fn parse_point(raw: &Value) -> Option<AiPathPoint> {
    let (time, price) = (read_time(raw, &["time", "t", "timestamp"])?, read_num(raw, &["price", "p", "value"])?);
    (time > 0 && valid_price(price)).then_some(AiPathPoint { time, price })
}
pub(crate) fn clean_hex_color(raw: Option<&str>) -> Option<String> {
    let s = raw?.trim();
    (s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())).then(|| s.to_ascii_lowercase())
}
pub(crate) fn parse_item_tf(raw: &Value) -> Option<String> {
    let s = raw.get("timeframe").or_else(|| raw.get("tf")).and_then(Value::as_str)?.trim();
    if s.is_empty() { return None; }
    Some(match s.to_ascii_uppercase().as_str() {
        "M1" | "1M" => "1m".into(), "M5" | "5M" => "5m".into(), "M15" | "15M" => "15m".into(), "M30" | "30M" => "30m".into(),
        "H1" | "1H" => "1H".into(), "H4" | "4H" => "4H".into(), "D1" | "1D" | "DAILY" => "1D".into(), "W1" | "1W" | "WEEKLY" => "1W".into(),
        _ => clean_str(Some(s), 8, ""),
    })
}
pub(crate) fn prefix_tf(label: String, tf: Option<&str>) -> String {
    let Some(tf) = tf.filter(|t| !t.is_empty()) else { return label; };
    if label.to_ascii_lowercase().contains(&tf.to_ascii_lowercase()) { return label; }
    if label.is_empty() { return tf.to_string(); }
    clean_str(Some(&format!("{tf} {label}")), 64, &label)
}

fn parse_trade_box(raw: &Value, default_start: i64, default_end: i64, step: i64, strict: bool) -> Result<Option<AiTradeBox>, ApiError> {
    let entry = read_num(raw, &["entry", "entry_price", "entryPrice"]).unwrap_or(0.0);
    let sl = read_num(raw, &["sl", "stop_loss", "stopLoss"]).unwrap_or(0.0);
    let tp = read_num(raw, &["tp", "take_profit", "takeProfit"]).unwrap_or(0.0);
    if !valid_price(entry) || !valid_price(sl) || !valid_price(tp) {
        if !strict { return Ok(None); }
        return Err(ApiError::new("PLAN_INVALID_PRICE", "trade_box entry, sl, and tp must be finite positive numbers."));
    }
    let side_raw = raw.get("side").and_then(Value::as_str).map(|s| s.trim().to_ascii_uppercase());
    let side = match side_raw.as_deref() {
        Some("SHORT" | "SELL") => OrderSide::Short,
        Some("LONG" | "BUY") => OrderSide::Long,
        _ => if sl > entry && tp < entry { OrderSide::Short } else { OrderSide::Long },
    };
    let valid_geom = match side {
        OrderSide::Long => sl < entry && tp > entry,
        OrderSide::Short => sl > entry && tp < entry,
    };
    if !valid_geom {
        return Err(ApiError::new("PLAN_INVALID_GEOMETRY", format!("Invalid SL ({sl}) / TP ({tp}) for {:?} entry ({entry}).", side)));
    }
    let rr = (((tp - entry).abs() / (entry - sl).abs()) * 100.0).round() / 100.0;
    let lots = read_num(raw, &["lots", "size"]).filter(|v| v.is_finite() && *v > 0.0 && *v <= 50.0).unwrap_or(0.25);
    let order_type = match raw.get("order_type").or_else(|| raw.get("orderType")).and_then(Value::as_str).unwrap_or("LIMIT").to_ascii_uppercase().as_str() {
        "STOP" => "STOP".into(), "MARKET" => "MARKET".into(), _ => "LIMIT".into(),
    };
    let st = read_time(raw, &["start_time", "startTime"]).unwrap_or(default_start);
    let en = read_time(raw, &["end_time", "endTime"]).filter(|&t| t > st).unwrap_or_else(|| default_end.max(st + step * 6));
    let cited_ids: Vec<String> = raw.get("cited_ids").or_else(|| raw.get("citedIds")).and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(Value::as_str).map(|s| clean_str(Some(s), 48, "")).filter(|s| !s.is_empty()).take(8).collect())
        .unwrap_or_default();
    Ok(Some(AiTradeBox { side, order_type, entry, sl, tp, lots, risk_reward: rr, start_time: st, end_time: en, cited_ids, grounding_verified: None }))
}

/// Validates and normalizes an LLM `draw_chart_plan` payload for safe, bounded canvas rendering.
pub fn parse_and_validate_chart_plan(
    id: String, args: &Value, default_sym: &str, default_tf: &str,
    default_bar_time: i64, step_sec: i64, created_at_utc: String,
) -> Result<AiChartPlan, ApiError> {
    let symbol = clean_str(args.get("symbol").and_then(Value::as_str), 24, default_sym).to_ascii_uppercase();
    let timeframe = clean_str(args.get("timeframe").and_then(Value::as_str), 8, default_tf);
    let title = clean_str(args.get("title").and_then(Value::as_str), 72, &format!("{symbol} Setup Plan"));
    let bias = match args.get("bias").and_then(Value::as_str).unwrap_or("NEUTRAL").to_ascii_uppercase().as_str() {
        "BULLISH" | "LONG" => "BULLISH".into(), "BEARISH" | "SHORT" => "BEARISH".into(), _ => "NEUTRAL".into(),
    };
    let verdict = match args.get("verdict").and_then(Value::as_str).unwrap_or("SETUP").to_ascii_uppercase().as_str() {
        "WAIT" | "WAIT_FOR_TRIGGER" => "WAIT".into(), "NO_SETUP" | "NONE" => "NO_SETUP".into(), _ => "SETUP".into(),
    };

    let step = step_sec.max(60);
    let def_start = if default_bar_time > 0 { default_bar_time } else { 0 };
    let def_end = def_start + step * 16;

    let time_window = args.get("time_window").or_else(|| args.get("timeWindow")).and_then(|w| {
        let (a, b) = (read_time(w, &["start_time", "startTime"])?, read_time(w, &["end_time", "endTime"])?);
        let (st, en) = if b > a { (a, b) } else if a > b { (b, a) } else { (a, a + step * 4) };
        Some(AiTimeWindow { start_time: st, end_time: en, label: clean_str(w.get("label").and_then(Value::as_str), 48, "Focus Window") })
    });

    let levels: Vec<AiPriceLevel> = args.get("levels").and_then(Value::as_array).map(|arr| {
        arr.iter().filter_map(|v| {
            let price = read_num(v, &["price", "level", "value"])?;
            valid_price(price).then(|| {
                let kind = match v.get("kind").and_then(Value::as_str).unwrap_or("support").to_ascii_lowercase().as_str() {
                    "resistance" => "resistance", "liquidity" => "liquidity", "trigger" => "trigger", _ => "support",
                };
                let start_time = read_time(v, &["start_time", "startTime", "time", "t"]);
                let timeframe = parse_item_tf(v);
                let label = prefix_tf(clean_str(v.get("label").and_then(Value::as_str), 64, "Level"), timeframe.as_deref());
                AiPriceLevel { price, label, kind: kind.into(), start_time, timeframe }
            })
        }).take(MAX_LEVELS).collect()
    }).unwrap_or_default();

    let zones: Vec<AiPriceZone> = args.get("zones").and_then(Value::as_array).map(|arr| {
        arr.iter().filter_map(|z| {
            let (a, b) = (read_num(z, &["low", "bottom", "min"])?, read_num(z, &["high", "top", "max"])?);
            if !valid_price(a) || !valid_price(b) { return None; }
            let explicit_st = read_time(z, &["start_time", "startTime", "time", "t"]);
            let st = explicit_st.unwrap_or(def_start.saturating_sub(step * 12));
            let explicit_en = read_time(z, &["end_time", "endTime"]).filter(|&t| t > st);
            let en = explicit_en
                .unwrap_or_else(|| time_window.as_ref().map_or(def_end, |tw| tw.end_time).max(st + step * 4));
            let kind = match z.get("kind").and_then(Value::as_str).unwrap_or("poi").to_ascii_lowercase().as_str() {
                "demand" => "demand", "supply" => "supply", "fvg" => "fvg", _ => "poi",
            };
            let timeframe = parse_item_tf(z);
            let label = prefix_tf(clean_str(z.get("label").and_then(Value::as_str), 64, "Zone"), timeframe.as_deref());
            Some(AiPriceZone {
                start_time: st, end_time: en, low: a.min(b), high: a.max(b),
                label, kind: kind.into(), timeframe,
                start_time_explicit: explicit_st.is_some(),
                end_time_explicit: explicit_en.is_some(),
            })
        }).take(MAX_ZONES).collect()
    }).unwrap_or_default();

    let paths: Vec<AiScenarioPath> = args.get("paths").and_then(Value::as_array).map(|arr| {
        arr.iter().filter_map(|p| {
            let pts: Vec<AiPathPoint> = p.get("points").and_then(Value::as_array)?.iter().filter_map(parse_point).take(MAX_PATH_POINTS).collect();
            (pts.len() >= 2).then(|| {
                let tone = match p.get("tone").and_then(Value::as_str).unwrap_or("neutral").to_ascii_lowercase().as_str() {
                    "bull" => "bull", "bear" => "bear", _ => "neutral",
                };
                AiScenarioPath { points: pts, label: clean_str(p.get("label").and_then(Value::as_str), 64, ""), tone: tone.into() }
            })
        }).take(MAX_PATHS).collect()
    }).unwrap_or_default();

    let drawings = parse_extra_drawings(args);
    let box_start = time_window.as_ref().map_or(def_start, |tw| tw.start_time);
    let box_end = time_window.as_ref().map_or(def_end, |tw| tw.end_time);
    let trade_box = match args.get("trade_box").or_else(|| args.get("tradeBox")) {
        Some(v) if !v.is_null() => parse_trade_box(v, box_start, box_end, step, verdict == "SETUP")?,
        _ => None,
    };
    if time_window.is_none() && levels.is_empty() && zones.is_empty() && paths.is_empty() && drawings.is_empty() && trade_box.is_none() {
        return Err(ApiError::new("PLAN_EMPTY", "Provide at least one visual element (time_window, levels, zones, paths, drawings, or trade_box)."));
    }
    let replace_existing = args
        .get("replace_existing")
        .or_else(|| args.get("replaceExisting"))
        .and_then(Value::as_bool)
        .unwrap_or(true);
    Ok(AiChartPlan {
        id, symbol, timeframe, title, bias, verdict,
        summary: clean_str(args.get("summary").and_then(Value::as_str), 220, ""),
        bull_case: clean_opt(args.get("bull_case").or_else(|| args.get("bullCase")).and_then(Value::as_str), 240),
        bear_case: clean_opt(args.get("bear_case").or_else(|| args.get("bearCase")).and_then(Value::as_str), 240),
        time_window, levels, zones, paths, drawings, trade_box, replace_existing, created_at_utc,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use super::parse_and_validate_chart_plan;

    #[test]
    fn validates_trade_box_geometry_and_caps_elements() {
        let ok = parse_and_validate_chart_plan("plan-1".into(), &json!({
            "symbol": "GOLD", "bias": "BULLISH", "verdict": "SETUP",
            "time_window": { "start_time": 1765000000000_i64, "end_time": 1765005400.0, "label": "10:30-12:00" },
            "levels": [{ "price": "3720.5", "label": "SSL", "kind": "liquidity", "timeframe": "1H" }],
            "zones": [{ "low": 3731.9, "high": 3746.7, "label": "Bearish OB", "kind": "supply", "timeframe": "4H" }],
            "drawings": [
                { "kind": "fib", "p1": { "time": 1764990000.0, "price": 3700.0 }, "p2": { "time": 1765000000, "price": 3745.0 }, "label": "Swing Fib" },
                { "kind": "frvp", "p1": { "time": 1764980000, "price": 3700.0 }, "p2": { "time": 1765000000, "price": 3745.0 }, "label": "Range VP" },
                { "kind": "anchored-vwap", "p1": { "time": 1764990000, "price": 3700.0 }, "label": "Swing AVWAP" },
                { "kind": "fib-extension", "p1": { "time": 1764980000, "price": 3700.0 }, "p2": { "time": 1764990000, "price": 3740.0 }, "p3": { "time": 1765000000, "price": 3715.0 } },
                { "kind": "callout", "p1": { "time": 1765000000, "price": 3720.5 }, "label": "Sweep trigger", "color": "#e5b84b" },
                { "kind": "trendline", "p1": { "time": 1764990000, "price": 3710.0 } }
            ],
            "trade_box": { "side": "LONG", "entry": "3725.0", "stop_loss": 3715.0, "take_profit": 3750.0 }
        }), "GOLD", "15m", 1765000000, 900, "2026-12-14T00:00:00Z".into()).unwrap();
        assert_eq!(ok.trade_box.as_ref().unwrap().risk_reward, 2.5);
        assert_eq!(ok.time_window.as_ref().unwrap().start_time, 1765000000);
        assert_eq!(ok.levels[0].label, "1H SSL");
        assert_eq!(ok.zones[0].label, "4H Bearish OB");
        assert_eq!(ok.drawings.len(), 5);
        assert_eq!(ok.drawings[1].kind, "frvp");
        assert_eq!(ok.drawings[3].points.as_ref().unwrap().len(), 3);
        assert!(ok.replace_existing);
        let layered = parse_and_validate_chart_plan("plan-layer".into(), &json!({
            "replace_existing": false,
            "levels": [{ "price": 3720.0, "label": "PDH" }]
        }), "GOLD", "15m", 1765000000, 900, "2026-12-14T00:00:00Z".into()).unwrap();
        assert!(!layered.replace_existing);
        let bad = parse_and_validate_chart_plan("plan-2".into(), &json!({
            "trade_box": { "side": "LONG", "entry": 3725.0, "sl": 3735.0, "tp": 3750.0 }
        }), "GOLD", "15m", 1765000000, 900, "2026-12-14T00:00:00Z".into());
        assert_eq!(bad.unwrap_err().code, "PLAN_INVALID_GEOMETRY");
    }
}
