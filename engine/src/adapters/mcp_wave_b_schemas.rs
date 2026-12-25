use serde_json::{json, Value};

pub fn wave_b_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "get_multi_symbol_context",
            "description": "Read-only: fetches and compares 2–4 correlated or inverse symbols on a shared timeframe (e.g. EURUSD vs GBPUSD, NAS100 vs US500, GOLD vs DXY/XAGUSD). Returns per-symbol swing structure & bias, aligned rolling Pearson return correlation, and detected Smart Money Technique (SMT) swing divergences.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "required": ["symbols"],
                "properties": {
                    "symbols": {
                        "type": "array",
                        "items": { "type": "string" },
                        "minItems": 2,
                        "maxItems": 4,
                        "description": "2 to 4 broker symbol codes; the first symbol is the primary reference."
                    },
                    "timeframe": { "type": "string", "description": "Optional shared timeframe (5m, 15m, 1H, 4H, 1D; defaults to active chart timeframe)." },
                    "lookback_bars": { "type": "integer", "description": "Number of aligned candles for rolling return correlation (15-200, default 50)." }
                }
            }
        }),
        json!({
            "name": "get_economic_calendar",
            "description": "Read-only: queries Tavi's live MT5 Economic Calendar (with automatic cache & live MT5 bridge refresh) for upcoming and recent macro releases (CPI, NFP, FOMC, GDP, PMI, etc.) with Actual, Forecast, Previous, Impact, and minutesUntil.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "properties": {
                    "week": { "type": "string", "enum": ["this", "next", "both"], "description": "Calendar week window (default 'this')." },
                    "impact": { "type": "string", "enum": ["all", "med+", "high"], "description": "Minimum impact tier filter (default 'med+')." },
                    "currencies": { "type": "array", "items": { "type": "string" }, "description": "Optional currency filter (e.g. ['USD', 'EUR'])." },
                    "symbol": { "type": "string", "description": "Optional symbol code (e.g. 'GOLD', 'EURUSD') to auto-filter to relevant currencies when `currencies` is omitted." },
                    "force_refresh": { "type": "boolean", "description": "Bypass the 15-minute cache and query MT5 live (default false)." }
                }
            }
        }),
    ]
}
