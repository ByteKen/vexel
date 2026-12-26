use serde_json::{json, Value};

pub fn wave_a_tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "get_trade_history_analytics",
            "description": "Read-only: audits the trader's persisted MT5 deal ledger and Trade Journal from local SQLite. Returns win rate, profit factor, expectancy, avg R, streaks, max drawdown, breakdowns by symbol/side/session/weekday, post-win vs post-loss behavioral tilt metrics, journal setup tag stats, and compact recent trades/journal lessons.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "properties": {
                    "symbol": { "type": "string", "description": "Optional symbol filter (e.g. 'GOLD', 'EURUSD'). Omit for all symbols." },
                    "side": { "type": "string", "enum": ["LONG", "SHORT"], "description": "Optional direction filter." },
                    "days": { "type": "integer", "description": "Lookback window in days (1-365, default 90)." },
                    "recent_limit": { "type": "integer", "description": "Number of most recent closed trades to return (0-25, default 10)." },
                    "journal_limit": { "type": "integer", "description": "Number of recent Trade Journal entries to include (0-15, default 8)." }
                }
            }
        }),
        json!({
            "name": "validate_pine_script",
            "description": "Read-only: compiles, validates, and deep-backtests a Pine Script v5 indicator or strategy inside Tavi's local Pine runtime using synced SQLite warehouse bars (up to 200k) and active Backtest Settings (Lots, Risk%, or Units). Returns exact line errors, warnings, Strategy Tester metrics, optional chronological In-Sample / Out-of-Sample split (`oos_pct`), and optional Rust Monte Carlo prop-firm stress test (`run_stress_test`). Always call this before presenting Pine Script code to the user.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "required": ["code"],
                "properties": {
                    "code": { "type": "string", "description": "Full Pine Script v5 source code to compile and validate." },
                    "symbol": { "type": "string", "description": "Optional symbol code (defaults to active chart symbol)." },
                    "timeframe": { "type": "string", "description": "Optional timeframe (defaults to active chart timeframe)." },
                    "run_backtest": { "type": "boolean", "description": "When true and script declares `strategy(...)`, run Tavi's Strategy Tester and return metrics (default true)." },
                    "max_bars": { "type": "integer", "minimum": 200, "maximum": 200000, "description": "Optional max historical bars from SQLite warehouse / live feed (defaults to active Backtest toolbar cap or up to 20,000 synced bars)." },
                    "sizing_mode": { "type": "string", "enum": ["lots", "risk", "units"], "description": "Optional position-sizing mode override (defaults to user's active Backtest Settings)." },
                    "risk_pct": { "type": "number", "minimum": 0.05, "maximum": 20, "description": "Optional % equity risk per trade when sizing_mode is 'risk' (defaults to Backtest Settings)." },
                    "spread_pips": { "type": "number", "minimum": 0, "maximum": 50, "description": "Optional spread friction in pips (defaults to Backtest Settings)." },
                    "oos_pct": { "type": "integer", "minimum": 10, "maximum": 50, "description": "Optional chronological Never-Seen Out-of-Sample holdout % (e.g. 20) to return both In-Sample and OOS metrics." },
                    "run_stress_test": { "type": "boolean", "description": "When true on a strategy with >= 5 trades, run Tavi's Rust Monte Carlo stress test against the selected prop-firm rule (default false)." }
                }
            }
        }),
    ]
}
