use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BarWarehouseStats {
    pub symbol: String,
    pub timeframe: String,
    pub bar_count: usize,
    pub earliest_time: Option<i64>,
    pub latest_time: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressTradeInput {
    pub net_pnl: f64,
    pub entry_time: i64,
    pub exit_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropFirmRule {
    pub id: String,
    pub firm: String,
    pub name: String,
    pub account_size: f64,
    pub target_pct: f64,
    #[serde(default)]
    pub phase2_target_pct: Option<f64>,
    pub daily_dd_pct: f64,
    pub max_dd_pct: f64,
    pub trailing_dd: bool,
    pub min_trading_days: u32,
    pub max_calendar_days: u32,
    pub fee_usd: f64,
    pub payout_split_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressTestRequest {
    pub trades: Vec<StressTradeInput>,
    pub initial_capital: f64,
    pub rule: PropFirmRule,
    #[serde(default = "default_simulations")]
    pub simulations: usize,
    #[serde(default = "default_seed")]
    pub seed: u64,
}

fn default_simulations() -> usize { 2_000 }
fn default_seed() -> u64 { 2026_0701 }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressSamplePath {
    pub passed: bool,
    pub days_used: u32,
    /// Cumulative account return % checkpoints (starts at 0.0).
    pub points: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressSizingPoint {
    pub multiplier: f64,
    pub pass_rate_pct: f64,
    pub expected_value_usd: f64,
    pub is_best_pass: bool,
    pub is_best_ev: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressFailureBreakdown {
    pub daily_dd_pct: f64,
    pub max_dd_pct: f64,
    pub too_slow_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StressTestResult {
    pub rule: PropFirmRule,
    pub simulations: usize,
    pub passed_count: usize,
    pub failed_count: usize,
    pub pass_rate_pct: f64,
    pub ci95_low_pct: f64,
    pub ci95_high_pct: f64,
    pub robustness: String,
    pub median_days_to_pass: f64,
    pub avg_days_to_pass: f64,
    pub expected_attempts: f64,
    pub expected_fees_usd: f64,
    pub payout_once_funded_pct: f64,
    pub expected_value_usd: f64,
    pub mc_max_dd_p50_pct: f64,
    pub mc_max_dd_p95_pct: f64,
    pub mc_max_dd_p99_pct: f64,
    pub risk_of_ruin_pct: f64,
    pub failure_breakdown: StressFailureBreakdown,
    pub sample_paths: Vec<StressSamplePath>,
    pub median_path: Vec<f64>,
    pub sizing_sweep: Vec<StressSizingPoint>,
    pub duration_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropFirmMatchItem {
    pub rule: PropFirmRule,
    pub pass_rate_pct: f64,
    pub ci95_low_pct: f64,
    pub ci95_high_pct: f64,
    pub robustness: String,
    pub median_days_to_pass: f64,
    pub expected_fees_usd: f64,
    pub expected_value_usd: f64,
    pub mc_max_dd_p95_pct: f64,
    pub median_path: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropFirmMatchSummary {
    pub passed_firms: usize,
    pub total_firms: usize,
    pub simulations_per_firm: usize,
    pub duration_ms: f64,
    pub matches: Vec<PropFirmMatchItem>,
}

/// Built-in prop-firm challenge presets evaluated locally in Rust.
pub fn prop_firm_presets() -> Vec<PropFirmRule> {
    vec![
        PropFirmRule {
            id: "ftmo-2step-100k".into(),
            firm: "FTMO".into(),
            name: "2-Step 100K".into(),
            account_size: 100_000.0,
            target_pct: 10.0,
            phase2_target_pct: Some(5.0),
            daily_dd_pct: 5.0,
            max_dd_pct: 10.0,
            trailing_dd: false,
            min_trading_days: 4,
            max_calendar_days: 90,
            fee_usd: 580.0,
            payout_split_pct: 80.0,
        },
        PropFirmRule {
            id: "ftmo-1step-200k".into(),
            firm: "FTMO".into(),
            name: "1-Step 200K".into(),
            account_size: 200_000.0,
            target_pct: 10.0,
            phase2_target_pct: None,
            daily_dd_pct: 3.0,
            max_dd_pct: 10.0,
            trailing_dd: true,
            min_trading_days: 4,
            max_calendar_days: 90,
            fee_usd: 950.0,
            payout_split_pct: 80.0,
        },
        PropFirmRule {
            id: "the5ers-high-100k".into(),
            firm: "The5ers".into(),
            name: "High Stakes 100K".into(),
            account_size: 100_000.0,
            target_pct: 8.0,
            phase2_target_pct: Some(5.0),
            daily_dd_pct: 5.0,
            max_dd_pct: 10.0,
            trailing_dd: false,
            min_trading_days: 3,
            max_calendar_days: 90,
            fee_usd: 495.0,
            payout_split_pct: 80.0,
        },
        PropFirmRule {
            id: "fundingpips-1step-100k".into(),
            firm: "FundingPips".into(),
            name: "1-Step 100K".into(),
            account_size: 100_000.0,
            target_pct: 10.0,
            phase2_target_pct: None,
            daily_dd_pct: 4.0,
            max_dd_pct: 6.0,
            trailing_dd: true,
            min_trading_days: 3,
            max_calendar_days: 90,
            fee_usd: 529.0,
            payout_split_pct: 80.0,
        },
        PropFirmRule {
            id: "fundingtraders-100k".into(),
            firm: "Funding Traders".into(),
            name: "2-Step 100K".into(),
            account_size: 100_000.0,
            target_pct: 10.0,
            phase2_target_pct: Some(5.0),
            daily_dd_pct: 4.0,
            max_dd_pct: 8.0,
            trailing_dd: false,
            min_trading_days: 4,
            max_calendar_days: 90,
            fee_usd: 549.0,
            payout_split_pct: 80.0,
        },
    ]
}
