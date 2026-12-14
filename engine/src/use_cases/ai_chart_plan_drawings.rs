use serde_json::Value;
use crate::domain::ai_chart_plan::{AiExtraDrawing, AiPathPoint};
use crate::use_cases::ai_chart_plan_parse::{
    clean_hex_color, clean_str, parse_item_tf, parse_point, prefix_tf, read_num, valid_price,
};

const MAX_EXTRA_DRAWINGS: usize = 8;
const MAX_POLYLINE_POINTS: usize = 8;

fn normalize_drawing_kind(raw: &str) -> Option<&'static str> {
    match raw.trim().to_ascii_lowercase().replace('_', "-").as_str() {
        "trendline" | "trend-line" => Some("trendline"),
        "ray" => Some("ray"),
        "extended-line" | "extended" => Some("extended-line"),
        "horizontal" | "horizontal-line" | "hline" => Some("horizontal"),
        "horizontal-ray" | "hray" => Some("horizontal-ray"),
        "vertical" | "vertical-line" | "vline" => Some("vertical"),
        "cross-line" | "crossline" => Some("cross-line"),
        "arrow" => Some("arrow"),
        "arrow-mark-up" | "arrow-up" => Some("arrow-mark-up"),
        "arrow-mark-down" | "arrow-down" => Some("arrow-mark-down"),
        "parallel-channel" | "channel" => Some("parallel-channel"),
        "fib" | "fibonacci" | "fib-retracement" => Some("fib"),
        "fib-extension" | "fib-ext" | "trend-fib-extension" => Some("fib-extension"),
        "frvp" | "volume-profile" | "fixed-range-volume-profile" | "vp" => Some("frvp"),
        "anchored-vp" | "anchored-volume-profile" | "avp" => Some("anchored-vp"),
        "anchored-vwap" | "avwap" => Some("anchored-vwap"),
        "forecast" | "position-forecast" => Some("forecast"),
        "price-range" => Some("price-range"),
        "date-price-range" => Some("date-price-range"),
        "circle" => Some("circle"),
        "ellipse" => Some("ellipse"),
        "triangle" => Some("triangle"),
        "polyline" => Some("polyline"),
        "callout" => Some("callout"),
        "text" => Some("text"),
        _ => None,
    }
}

fn parse_points_array(raw: &Value) -> Option<Vec<AiPathPoint>> {
    let arr = raw.get("points").and_then(Value::as_array)?;
    let pts: Vec<AiPathPoint> = arr.iter().filter_map(parse_point).take(MAX_POLYLINE_POINTS).collect();
    (!pts.is_empty()).then_some(pts)
}

/// Parses and validates optional `drawings[]` entries for all curated analytical tools.
pub fn parse_extra_drawings(args: &Value) -> Vec<AiExtraDrawing> {
    args.get("drawings").and_then(Value::as_array).map(|arr| {
        arr.iter().filter_map(|d| {
            let kind = normalize_drawing_kind(d.get("kind").and_then(Value::as_str)?)?;
            let pts_arr = parse_points_array(d);
            let p1 = d.get("p1").and_then(parse_point)
                .or_else(|| pts_arr.as_ref().and_then(|v| v.first().cloned()))?;
            let p2 = d.get("p2").and_then(parse_point)
                .or_else(|| pts_arr.as_ref().and_then(|v| v.get(1).cloned()));
            let p3 = d.get("p3").and_then(parse_point)
                .or_else(|| pts_arr.as_ref().and_then(|v| v.get(2).cloned()));

            let needs_p2 = matches!(
                kind,
                "trendline" | "ray" | "extended-line" | "arrow" | "parallel-channel"
                    | "fib" | "fib-extension" | "frvp" | "forecast"
                    | "price-range" | "date-price-range" | "circle" | "ellipse" | "triangle"
            );
            if needs_p2 && p2.is_none() { return None; }
            if matches!(kind, "fib-extension" | "triangle") && p3.is_none() { return None; }

            let points = match kind {
                "polyline" => {
                    let mut list = pts_arr.unwrap_or_default();
                    if list.len() < 2 {
                        if let Some(ref b) = p2 {
                            list = vec![p1.clone(), b.clone()];
                            if let Some(ref c) = p3 { list.push(c.clone()); }
                        } else {
                            return None;
                        }
                    }
                    Some(list)
                }
                "fib-extension" | "triangle" => Some(vec![p1.clone(), p2.clone()?, p3.clone()?]),
                "ellipse" => {
                    let mut list = vec![p1.clone(), p2.clone()?];
                    if let Some(ref c) = p3 { list.push(c.clone()); }
                    Some(list)
                }
                _ => None,
            };

            let channel_price = read_num(d, &["channel_price", "channelPrice"]).filter(|&v| valid_price(v));
            let line_style = d.get("line_style").or_else(|| d.get("lineStyle")).and_then(Value::as_str)
                .and_then(|s| match s.to_ascii_lowercase().as_str() {
                    "solid" => Some("solid".into()), "dashed" => Some("dashed".into()), "dotted" => Some("dotted".into()), _ => None,
                });
            let timeframe = parse_item_tf(d);
            let label = prefix_tf(clean_str(d.get("label").and_then(Value::as_str), 64, ""), timeframe.as_deref());
            Some(AiExtraDrawing {
                kind: kind.into(), p1, p2, p3, points, channel_price, label, timeframe,
                color: clean_hex_color(d.get("color").and_then(Value::as_str)), line_style,
                extend_right: d.get("extend_right").or_else(|| d.get("extendRight")).and_then(Value::as_bool).unwrap_or(false),
                closed: d.get("closed").and_then(Value::as_bool).unwrap_or(false),
            })
        }).take(MAX_EXTRA_DRAWINGS).collect()
    }).unwrap_or_default()
}
