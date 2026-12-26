use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};
use crate::adapters::sqlite_bar_warehouse::SqliteBarWarehouse;
use crate::domain::backtest::{
    prop_firm_presets, BarWarehouseStats, PropFirmMatchSummary, PropFirmRule, StressTestRequest,
    StressTestResult, StressTradeInput,
};
use crate::domain::market::{ApiError, Bar};
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::backtest_stress::{match_prop_firm_challenges, run_monte_carlo_stress_test};

pub struct BacktestWarehouseState(pub Arc<SqliteBarWarehouse>);

#[tauri::command]
pub async fn backtest_warehouse_stats(
    warehouse: State<'_, BacktestWarehouseState>,
    symbol: String,
    timeframe: String,
) -> Result<BarWarehouseStats, ApiError> {
    let wh = Arc::clone(&warehouse.0);
    tokio::task::spawn_blocking(move || wh.stats(&symbol, &timeframe))
        .await
        .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse stats failed: {e}")))?
}

#[tauri::command]
pub async fn backtest_load_warehouse_bars(
    warehouse: State<'_, BacktestWarehouseState>,
    symbol: String,
    timeframe: String,
    from_time: Option<i64>,
    to_time: Option<i64>,
    max_bars: Option<usize>,
) -> Result<Vec<Bar>, ApiError> {
    let wh = Arc::clone(&warehouse.0);
    tokio::task::spawn_blocking(move || wh.load_bars(&symbol, &timeframe, from_time, to_time, max_bars))
        .await
        .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse load failed: {e}")))?
}

#[tauri::command]
pub async fn backtest_save_warehouse_bars(
    warehouse: State<'_, BacktestWarehouseState>,
    symbol: String,
    timeframe: String,
    bars: Vec<Bar>,
) -> Result<BarWarehouseStats, ApiError> {
    let wh = Arc::clone(&warehouse.0);
    tokio::task::spawn_blocking(move || wh.upsert_bars(&symbol, &timeframe, &bars))
        .await
        .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse save failed: {e}")))?
}

#[tauri::command]
pub async fn backtest_clear_warehouse(
    warehouse: State<'_, BacktestWarehouseState>,
    symbol: String,
    timeframe: String,
) -> Result<(), ApiError> {
    let wh = Arc::clone(&warehouse.0);
    tokio::task::spawn_blocking(move || wh.clear_series(&symbol, &timeframe))
        .await
        .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse clear failed: {e}")))?
}

/// Pulls deep MT5 history pages directly inside Rust, persisting up to 200,000 bars
/// into `bars_warehouse.db` without bloating the live chart's WebView memory.
#[tauri::command]
pub async fn backtest_sync_mt5_history(
    app: AppHandle,
    state: State<'_, AppState>,
    warehouse: State<'_, BacktestWarehouseState>,
    symbol: String,
    timeframe: String,
    wire_timeframe: Option<String>,
    target_bars: Option<usize>,
    target_from_time: Option<i64>,
) -> Result<BarWarehouseStats, ApiError> {
    let wire_tf = wire_timeframe.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| timeframe.clone());
    let goal = target_bars.unwrap_or(50_000).clamp(1_500, 200_000);
    let wh = Arc::clone(&warehouse.0);

    // Ensure the newest tail is refreshed first so our warehouse includes today's latest candles.
    let head = state
        .bridge
        .request_history(symbol.clone(), wire_tf.clone(), 5_000, None, Duration::from_secs(12))
        .await?;
    let (s_init, t_init) = (symbol.clone(), wire_tf.clone());
    let mut stats = tokio::task::spawn_blocking(move || wh.upsert_bars(&s_init, &t_init, &head))
        .await
        .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse upsert failed: {e}")))??;

    let _ = app.emit("tavi://backtest-sync-progress", &stats);

    let mut before = stats.earliest_time;
    for _page in 0..42 {
        let hit_target = stats.bar_count >= goal;
        let hit_from = target_from_time.is_some_and(|ft| stats.earliest_time.is_some_and(|et| et <= ft));
        if hit_target && (target_from_time.is_none() || hit_from) {
            break;
        }
        if target_from_time.is_some() && hit_from && stats.bar_count >= 500 {
            break;
        }
        let Some(cursor) = before else { break };
        let chunk = state
            .bridge
            .request_history(symbol.clone(), wire_tf.clone(), 5_000, Some(cursor), Duration::from_secs(12))
            .await?;
        let older_only: Vec<Bar> = chunk.into_iter().filter(|b| b.time < cursor).collect();
        if older_only.is_empty() {
            break;
        }
        let prev_count = stats.bar_count;
        let wh_page = Arc::clone(&warehouse.0);
        let (s_p, t_p) = (symbol.clone(), wire_tf.clone());
        stats = tokio::task::spawn_blocking(move || wh_page.upsert_bars(&s_p, &t_p, &older_only))
            .await
            .map_err(|e| ApiError::new("WAREHOUSE_TASK_ERR", format!("Warehouse upsert failed: {e}")))??;
        let _ = app.emit("tavi://backtest-sync-progress", &stats);
        if stats.bar_count <= prev_count || stats.earliest_time == before {
            break;
        }
        before = stats.earliest_time;
    }

    Ok(stats)
}

#[tauri::command]
pub fn backtest_prop_firm_presets() -> Vec<PropFirmRule> {
    prop_firm_presets()
}

#[tauri::command]
pub async fn backtest_run_stress_test(request: StressTestRequest) -> Result<StressTestResult, ApiError> {
    tokio::task::spawn_blocking(move || run_monte_carlo_stress_test(&request))
        .await
        .map_err(|e| ApiError::new("STRESS_TASK_ERR", format!("Stress test failed: {e}")))?
}

#[tauri::command]
pub async fn backtest_match_prop_firms(
    trades: Vec<StressTradeInput>,
    initial_capital: f64,
    simulations: Option<usize>,
    seed: Option<u64>,
) -> Result<PropFirmMatchSummary, ApiError> {
    let sims = simulations.unwrap_or(1_000);
    let s = seed.unwrap_or(2026_0701);
    tokio::task::spawn_blocking(move || match_prop_firm_challenges(&trades, initial_capital, sims, s))
        .await
        .map_err(|e| ApiError::new("STRESS_TASK_ERR", format!("Prop-firm match failed: {e}")))?
}
