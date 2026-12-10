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
    if !input.equity.is_finite() || !input.risk_pct.is_finite() || !input.entry.is_finite()
        || !input.stop_loss.is_finite() || !input.pip_size.is_finite() || !input.pip_value_per_lot.is_finite()
    {
        return Err(ApiError::new("INVALID_RISK_INPUT", "All position sizing inputs must be finite numbers."));
    }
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

pub fn validate_risk_guard_config(config: &RiskGuardConfig) -> Result<(), ApiError> {
    if !config.max_lots.is_finite() || !config.max_spread_pips.is_finite() || !config.max_daily_drawdown_pct.is_finite() {
        return Err(ApiError::new("INVALID_RISK_GUARD", "All risk guard limits must be finite numbers."));
    }
    if config.max_lots <= 0.0 || config.max_spread_pips <= 0.0 || config.max_daily_drawdown_pct <= 0.0 || config.max_daily_drawdown_pct > 100.0 {
        return Err(ApiError::new("INVALID_RISK_GUARD", "Risk guard limits must be greater than zero (drawdown <= 100%)."));
    }
    Ok(())
}

pub fn validate_ticket_id(ticket: &str) -> Result<String, ApiError> {
    let trimmed = ticket.trim();
    if trimmed.is_empty() || trimmed.len() > 20 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return Err(ApiError::new("INVALID_TICKET", "MT5 ticket ID must be a non-empty numeric value."));
    }
    Ok(trimmed.to_string())
}

pub fn validate_order_against_guards(
    intent: &OrderIntent,
    spread_pips: f64,
    daily_dd_used_pct: f64,
    guards: &RiskGuardConfig,
) -> Result<(), ApiError> {
    validate_risk_guard_config(guards)?;
    if intent.symbol.trim().is_empty() {
        return Err(ApiError::new("INVALID_ORDER_PARAMS", "Order symbol is required."));
    }
    if !intent.lots.is_finite() || !intent.entry.is_finite() || !intent.stop_loss.is_finite() || !intent.take_profit.is_finite()
        || intent.entry < 0.0 || intent.stop_loss < 0.0 || intent.take_profit < 0.0
    {
        return Err(ApiError::new("INVALID_ORDER_PARAMS", "Order lots and price levels must be finite non-negative numbers."));
    }
    if !spread_pips.is_finite() || spread_pips < 0.0 || !daily_dd_used_pct.is_finite() || daily_dd_used_pct < 0.0 {
        return Err(ApiError::new("INVALID_RISK_INPUT", "Spread and daily drawdown inputs must be finite non-negative numbers."));
    }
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

    #[test]
    fn rejects_nan_infinity_and_invalid_tickets() {
        let intent = OrderIntent {
            symbol: "XAUUSD".into(), side: OrderSide::Long, order_type: "MARKET".into(),
            lots: f64::NAN, entry: 3736.0, stop_loss: 3730.0, take_profit: 3750.0,
        };
        let guards = RiskGuardConfig::default();
        assert_eq!(validate_order_against_guards(&intent, 1.0, 0.0, &guards).unwrap_err().code, "INVALID_ORDER_PARAMS");

        let ok_intent = OrderIntent { lots: 0.5, ..intent };
        assert_eq!(validate_order_against_guards(&ok_intent, f64::NAN, 0.0, &guards).unwrap_err().code, "INVALID_RISK_INPUT");
        assert_eq!(validate_order_against_guards(&ok_intent, 1.0, f64::INFINITY, &guards).unwrap_err().code, "INVALID_RISK_INPUT");
        assert!(validate_risk_guard_config(&RiskGuardConfig { max_lots: f64::NAN, ..guards.clone() }).is_err());
        assert!(validate_risk_guard_config(&RiskGuardConfig { max_daily_drawdown_pct: 120.0, ..guards }).is_err());

        assert_eq!(validate_ticket_id(" 900123 ").unwrap(), "900123");
        assert!(validate_ticket_id("").is_err());
        assert!(validate_ticket_id("123abc").is_err());
        assert!(validate_ticket_id("123\n456").is_err());
    }
}
