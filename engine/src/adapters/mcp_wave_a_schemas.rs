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
            "description": "Read-only: compiles and executes a Pine Script v5 indicator or strategy directly inside Tavi's local Pine runtime on live MT5 bars for the target symbol/timeframe. Returns exact compile/runtime errors (line & message), compatibility warnings, plotted output counts, and — when `run_backtest` is true on a `strategy(...)` — real Strategy Tester metrics (trades, win rate, profit factor, net profit, max drawdown, expectancy). Always call this before presenting Pine Script code to the user.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "required": ["code"],
                "properties": {
                    "code": { "type": "string", "description": "Full Pine Script v5 source code to compile and validate." },
                    "symbol": { "type": "string", "description": "Optional symbol code (defaults to active chart symbol)." },
                    "timeframe": { "type": "string", "description": "Optional timeframe (defaults to active chart timeframe)." },
                    "run_backtest": { "type": "boolean", "description": "When true and script declares `strategy(...)`, also run Tavi's Strategy Tester and return backtest metrics (default true)." }
                }
            }
        }),
    ]
}
