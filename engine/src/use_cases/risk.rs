use serde::{Deserialize, Serialize};
use crate::domain::market::{ApiError, OrderIntent, RiskGuardConfig};

#[derive(Debug, Clone, Deserialize)]
pub struct PositionSizeInput {
    pub equity: f64,
    pub risk_pct: f64,
    pub entry: f64,
    pub stop_loss: f64,
    pub pip_size: f64,
    pub pip_value_per_lot: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PositionSizeOutput {
    pub stop_pips: f64,
    pub suggested_lots: f64,
    pub risk_usd: f64,
}

const MIN_LOTS: f64 = 0.01;
const MAX_LOTS: f64 = 100.0;

pub fn compute_position_size(input: &PositionSizeInput) -> Result<PositionSizeOutput, ApiError> {
    if input.equity <= 0.0 || input.pip_size <= 0.0 || input.pip_value_per_lot <= 0.0 {
        return Err(ApiError::new(
            "INVALID_RISK_INPUT",
            "Equity, pip size, and pip value must be positive.",
        ));
    }
    if !(0.0..=25.0).contains(&input.risk_pct) {
        return Err(ApiError::new(
            "INVALID_RISK_PCT",
            "Risk percentage must be between 0 and 25.",
        ));
    }

    let stop_pips = (input.entry - input.stop_loss).abs() / input.pip_size;
    if stop_pips <= 0.0 {
        return Err(ApiError::new(
            "ZERO_STOP_DISTANCE",
            "Stop loss cannot equal entry price.",
        ));
    }

    let target_risk = input.equity * (input.risk_pct / 100.0);
    let raw_lots = target_risk / (stop_pips * input.pip_value_per_lot);
    let clamped = raw_lots.clamp(MIN_LOTS, MAX_LOTS);
    let suggested_lots = (clamped * 100.0).round() / 100.0;
    let risk_usd = stop_pips * input.pip_value_per_lot * suggested_lots;

    Ok(PositionSizeOutput {
        stop_pips,
        suggested_lots,
        risk_usd,
    })
}

pub fn validate_order_against_guards(
    intent: &OrderIntent,
    spread_pips: f64,
    daily_dd_used_pct: f64,
    guards: &RiskGuardConfig,
) -> Result<(), ApiError> {
    if intent.lots <= 0.0 || intent.lots > guards.max_lots {
        return Err(ApiError::new(
            "LOT_LIMIT_EXCEEDED",
            format!("Order size exceeds configured max lot limit ({:.2}).", guards.max_lots),
        ));
    }
    if guards.spread_guard_enabled && spread_pips > guards.max_spread_pips {
        return Err(ApiError::new(
            "SPREAD_GUARD_BLOCKED",
            format!("Spread ({spread_pips:.1}p) exceeds guard ({:.1}p).", guards.max_spread_pips),
        ));
    }
    if daily_dd_used_pct >= guards.max_daily_drawdown_pct {
        return Err(ApiError::new(
            "DAILY_DRAWDOWN_LOCKED",
            "Daily drawdown limit reached; execution locked.",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::market::OrderSide;

    #[test]
    fn computes_gold_position_size() {
        let out = compute_position_size(&PositionSizeInput {
            equity: 50_000.0,
            risk_pct: 0.5,
            entry: 3736.0,
            stop_loss: 3731.0,
            pip_size: 0.1,
            pip_value_per_lot: 10.0,
        })
        .expect("valid input");

        assert!((out.stop_pips - 50.0).abs() < 1e-6);
        assert!((out.suggested_lots - 0.5).abs() < 1e-6);
        assert!((out.risk_usd - 250.0).abs() < 1e-4);
    }

    #[test]
    fn rejects_zero_stop_distance() {
        let err = compute_position_size(&PositionSizeInput {
            equity: 50_000.0,
            risk_pct: 1.0,
            entry: 3736.0,
            stop_loss: 3736.0,
            pip_size: 0.1,
            pip_value_per_lot: 10.0,
        })
        .expect_err("should fail");
        assert_eq!(err.code, "ZERO_STOP_DISTANCE");
    }

    #[test]
    fn enforces_spread_and_drawdown_guards() {
        let intent = OrderIntent {
            symbol: "XAUUSD".into(),
            side: OrderSide::Long,
            order_type: "MARKET".into(),
            lots: 1.0,
            entry: 3736.0,
            stop_loss: 3730.0,
            take_profit: 3750.0,
        };
        let guards = RiskGuardConfig { max_spread_pips: 5.0, ..RiskGuardConfig::default() };

        assert!(validate_order_against_guards(&intent, 1.6, 0.5, &guards).is_ok());
        assert_eq!(
            validate_order_against_guards(&intent, 6.2, 0.5, &guards).unwrap_err().code,
            "SPREAD_GUARD_BLOCKED"
        );
        let bypass = RiskGuardConfig { spread_guard_enabled: false, ..guards.clone() };
        assert!(validate_order_against_guards(&intent, 42.0, 0.5, &bypass).is_ok());
        assert_eq!(
            validate_order_against_guards(&intent, 1.6, 3.0, &guards).unwrap_err().code,
            "DAILY_DRAWDOWN_LOCKED"
        );
    }
}
