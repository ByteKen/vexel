use serde_json::{json, Value};

fn point_schema() -> Value {
    json!({
        "type": "object",
        "required": ["time", "price"],
        "properties": {
            "time": { "type": "integer" },
            "price": { "type": "number" }
        }
    })
}

fn drawings_array_schema(pt: &Value) -> Value {
    let kinds: &[&str] = &[
        "frvp", "anchored-vp", "anchored-vwap",
        "trendline", "ray", "extended-line", "horizontal", "horizontal-ray", "vertical", "cross-line",
        "arrow", "arrow-mark-up", "arrow-mark-down",
        "parallel-channel", "fib", "fib-extension", "forecast",
        "price-range", "date-price-range",
        "circle", "ellipse", "triangle", "polyline",
        "callout", "text",
    ];
    json!({
        "type": "array", "maxItems": 8,
        "description": "Native editable chart tools anchored at exact origin candle timestamps from get_market_context (`swings`, `pois`, `recentBars` — even when off the left of the current viewport, never dropped arbitrarily at the latest bar): `frvp` (p1..p2 Fixed Range Volume Profile), `anchored-vp` (p1 Anchored VP), `anchored-vwap` (p1 Anchored VWAP ±1σ), `fib` (p1..p2), `fib-extension` (p1,p2,p3), `parallel-channel` (p1,p2,channel_price), `trendline`, `ray`, `extended-line`, `horizontal`, `horizontal-ray`, `vertical`, `cross-line`, `arrow`, `arrow-mark-up`, `arrow-mark-down`, `forecast` (p1..p2), `price-range`, `date-price-range`, `circle` (p1 center, p2 edge), `ellipse` (p1,p2,opt p3), `triangle` (p1,p2,p3), `polyline` (points[], opt closed), `callout`, `text`.",
        "items": {
            "type": "object", "required": ["kind", "p1"],
            "properties": {
                "kind": { "type": "string", "enum": kinds },
                "p1": pt.clone(),
                "p2": pt.clone(),
                "p3": pt.clone(),
                "points": { "type": "array", "minItems": 2, "maxItems": 8, "items": pt.clone() },
                "channel_price": { "type": "number", "description": "Parallel-channel second boundary price at p1.time." },
                "label": { "type": "string" },
                "timeframe": { "type": "string", "description": "Source timeframe if drawn from HTF (e.g. '1D', '4H', '1H')." },
                "color": { "type": "string", "description": "Optional #RRGGBB hex color." },
                "line_style": { "type": "string", "enum": ["solid", "dashed", "dotted"] },
                "extend_right": { "type": "boolean" },
                "closed": { "type": "boolean", "description": "Close polygon fill on polyline." }
            }
        }
    })
}

pub fn plan_tool_definitions() -> Vec<Value> {
    let pt = point_schema();
    let drawings_prop = drawings_array_schema(&pt);
    vec![
        json!({
            "name": "get_session_window_stats",
            "description": "Read-only: computes factual historical stats for any recurring clock window (e.g. '10:30' to '12:00') over recent trading days from MT5 bars: average/median range, ATR multiple, bullish vs bearish %, prior 2h sweep-and-reverse %, recent session samples, and exact bar-aligned Unix timestamps (`nextWindowStartTime`, `nextWindowEndTime`) for drawing the time window on the chart.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "required": ["start_hhmm", "end_hhmm"],
                "properties": {
                    "symbol": { "type": "string", "description": "Optional symbol code (defaults to active chart symbol)." },
                    "start_hhmm": { "type": "string", "description": "Window start in 24h HH:MM format, e.g. '10:30'." },
                    "end_hhmm": { "type": "string", "description": "Window end in 24h HH:MM format, e.g. '12:00'." },
                    "tz_offset_min": { "type": "integer", "description": "Optional UTC offset in minutes (e.g. 480 for UTC+8, -300 for EST). Omit to use the user's active chart timezone." },
                    "timeframe": { "type": "string", "description": "Intraday bar size for sampling ('5m' or '15m', default '15m')." },
                    "lookback_days": { "type": "integer", "description": "Number of recent sessions to sample (3-40, default 15)." }
                }
            }
        }),
        json!({
            "name": "get_volume_profile",
            "description": "Read-only: computes a 32-bin Volume Profile (POC, VAH, VAL, top HVNs, top LVNs, pricePosition) and Anchored VWAP (±1σ) from live MT5 bars over any range or lookback window, matching Tavi's canvas FRVP / Anchored VP / Anchored VWAP math 1:1.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "properties": {
                    "symbol": { "type": "string", "description": "Optional symbol code (defaults to active chart symbol)." },
                    "timeframe": { "type": "string", "description": "Optional timeframe (defaults to active chart timeframe)." },
                    "start_time": { "type": "integer", "description": "Optional range start Unix seconds (anchor bar for FRVP / Anchored VP / AVWAP). Omit to use `lookback_bars`." },
                    "end_time": { "type": "integer", "description": "Optional range end Unix seconds (omit to run through latest bar, matching Anchored VP/AVWAP)." },
                    "lookback_bars": { "type": "integer", "description": "Number of recent bars when start_time is omitted (10-1500, default 120)." }
                }
            }
        }),
        json!({
            "name": "draw_chart_plan",
            "description": "Non-executing: draws a staged, animated, immediately editable visual trading plan onto the live Tavi chart using Tavi's native drawing tools. Maps `time_window` -> Date Range, `levels` -> Horizontal Rays, `zones` -> Order Block/FVG/Rectangle, `paths` -> Path Arrows, `trade_box` -> interactive Long/Short Position R:R tool, and `drawings` -> Fixed Range Volume Profile (`frvp`), Anchored Volume Profile (`anchored-vp`), Anchored VWAP (`anchored-vwap`), Trendline, Ray, Extended Line, Horizontal, Horizontal Ray, Vertical, Cross Line, Arrow, Arrow Mark Up/Down, Parallel Channel, Fib Retracement (`fib`), Fib Extension (`fib-extension`), Forecast, Price Range, Date & Price Range, Circle, Ellipse, Triangle, Polyline, Callout, or Text. NEVER executes a live MT5 order.",
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "required": ["title", "bias", "verdict"],
                "properties": {
                    "symbol": { "type": "string" },
                    "timeframe": { "type": "string" },
                    "title": { "type": "string", "description": "Short setup title, e.g. 'GOLD 10:30-12:00 Sweep & Reclaim Long'." },
                    "bias": { "type": "string", "enum": ["BULLISH", "BEARISH", "NEUTRAL"] },
                    "verdict": { "type": "string", "enum": ["SETUP", "WAIT", "NO_SETUP"] },
                    "summary": { "type": "string", "description": "1-2 sentence plain-English plan summary." },
                    "replace_existing": { "type": "boolean", "description": "Clear previous unlocked AI drawings on this symbol before drawing (default true). Pass false only when explicitly asked to layer onto existing AI drawings." },
                    "bull_case": { "type": "string", "description": "Concise strongest bull argument." },
                    "bear_case": { "type": "string", "description": "Concise strongest bear/invalidation argument." },
                    "time_window": {
                        "type": "object",
                        "properties": {
                            "start_time": { "type": "integer", "description": "Chart-aligned Unix seconds (use nextWindowStartTime from get_session_window_stats)." },
                            "end_time": { "type": "integer", "description": "Chart-aligned Unix seconds (use nextWindowEndTime)." },
                            "label": { "type": "string" }
                        }
                    },
                    "levels": {
                        "type": "array", "maxItems": 6,
                        "items": {
                            "type": "object", "required": ["price", "label"],
                            "properties": {
                                "price": { "type": "number" },
                                "start_time": { "type": "integer", "description": "Origin candle Unix timestamp (`swings[].time`, `liquidityPools[].firstTouchTime`, `recentSweeps[].time`, or `recentBars` timestamp) where this level formed." },
                                "label": { "type": "string", "description": "Concise label (<=45 chars). Prefix HTF levels with source timeframe (e.g. '1H EQH BSL', '1D PDH')." },
                                "kind": { "type": "string", "enum": ["support", "resistance", "liquidity", "trigger"] },
                                "timeframe": { "type": "string", "description": "Source timeframe if from HTF/LTF (e.g. '1D', '4H', '1H', '15m')." }
                            }
                        }
                    },
                    "zones": {
                        "type": "array", "maxItems": 4,
                        "items": {
                            "type": "object", "required": ["low", "high", "label"],
                            "properties": {
                                "start_time": { "type": "integer", "description": "Origin candle Unix timestamp where this OB/FVG/zone formed (`pois.orderBlocks[].time` or `pois.fvgs[].time`, even if earlier than the current viewport)." },
                                "end_time": { "type": "integer", "description": "Optional right edge Unix timestamp (omit to extend forward through current price)." },
                                "low": { "type": "number" }, "high": { "type": "number" },
                                "label": { "type": "string", "description": "Concise zone label prefixed with source timeframe when from HTF (e.g. '1H Bearish OB', '4H Bullish FVG')." },
                                "kind": { "type": "string", "enum": ["demand", "supply", "fvg", "poi"] },
                                "timeframe": { "type": "string", "description": "Source timeframe (e.g. '1D', '4H', '1H', '15m')." }
                            }
                        }
                    },
                    "paths": {
                        "type": "array", "maxItems": 2,
                        "items": {
                            "type": "object", "required": ["points"],
                            "properties": {
                                "label": { "type": "string" },
                                "tone": { "type": "string", "enum": ["bull", "bear", "neutral"] },
                                "points": { "type": "array", "minItems": 2, "maxItems": 6, "items": pt.clone() }
                            }
                        }
                    },
                    "drawings": drawings_prop,
                    "trade_box": {
                        "type": "object",
                        "required": ["side", "entry", "sl", "tp"],
                        "properties": {
                            "side": { "type": "string", "enum": ["LONG", "SHORT"] },
                            "order_type": { "type": "string", "enum": ["LIMIT", "STOP", "MARKET"] },
                            "entry": { "type": "number" }, "sl": { "type": "number" }, "tp": { "type": "number" },
                            "lots": { "type": "number" },
                            "start_time": { "type": "integer" }, "end_time": { "type": "integer" },
                            "cited_ids": { "type": "array", "items": { "type": "string" } }
                        }
                    }
                }
            }
        }),
    ]
}
