use std::time::Duration;
use serde::Serialize;
use tauri::State;
use crate::adapters::mt5_bridge::OrderReply;
use crate::domain::bridge_protocol::EaOutboundMsg;
use crate::domain::market::{ApiError, OrderIntent, OrderSide, PendingOrder, Position};
use crate::domain::workspace::TradeHistoryRecord;
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::risk::{validate_order_against_guards, validate_ticket_id};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedBlotterDto {
    pub orders: Vec<PendingOrder>,
    pub deals: Vec<TradeHistoryRecord>,
}

#[tauri::command]
pub async fn submit_broker_order(
    state: State<'_, AppState>,
    intent: OrderIntent,
    spread_pips: f64,
    daily_dd_used_pct: f64,
) -> Result<Position, ApiError> {
    let order_type = intent.order_type.trim().to_ascii_uppercase();
    if !matches!(order_type.as_str(), "MARKET" | "LIMIT" | "STOP") {
        return Err(ApiError::new("INVALID_ORDER_TYPE", "Order type must be MARKET, LIMIT, or STOP."));
    }
    let eff_spread = if spread_pips.is_finite() {
        state.agent_hub.latest_spread_pips(&intent.symbol).map(|live| spread_pips.max(live)).unwrap_or(spread_pips)
    } else {
        spread_pips
    };
    let eff_dd = if daily_dd_used_pct.is_finite() {
        state.agent_hub.floating_drawdown_pct().map(|live| daily_dd_used_pct.max(live)).unwrap_or(daily_dd_used_pct)
    } else {
        daily_dd_used_pct
    };
    let guards = state.risk_guards.lock().map(|g| g.clone()).unwrap_or_default();
    validate_order_against_guards(&intent, eff_spread, eff_dd, &guards)?;

    let req_id = state.bridge.next_req_id("ord");
    let side_str = if intent.side == OrderSide::Long { "LONG" } else { "SHORT" };
    let msg = EaOutboundMsg::OrderSend {
        req_id: req_id.clone(),
        symbol: intent.symbol.clone(),
        side: side_str.into(),
        order_type,
        lots: intent.lots,
        price: intent.entry,
        sl: intent.stop_loss,
        tp: intent.take_profit,
        comment: "Vexel".into(),
    };

    match state.bridge.send_order_and_wait(req_id, msg, Duration::from_secs(5)).await? {
        OrderReply::Ack { ticket, price, lots } => Ok(Position {
            id: ticket,
            symbol: intent.symbol,
            side: intent.side,
            lots,
            entry: if price > 0.0 { price } else { intent.entry },
            stop_loss: intent.stop_loss,
            take_profit: intent.take_profit,
            profit: 0.0,
        }),
        OrderReply::Err { retcode, message } => Err(ApiError::new(format!("MT5_RET_{retcode}"), message)),
    }
}

#[tauri::command]
pub async fn modify_broker_position(
    state: State<'_, AppState>,
    ticket: String,
    sl: f64,
    tp: f64,
) -> Result<(), ApiError> {
    let ticket = validate_ticket_id(&ticket)?;
    if !sl.is_finite() || !tp.is_finite() || sl < 0.0 || tp < 0.0 {
        return Err(ApiError::new("INVALID_ORDER_PARAMS", "SL and TP must be finite non-negative prices."));
    }
    let req_id = state.bridge.next_req_id("mod");
    let msg = EaOutboundMsg::PositionModify { req_id: req_id.clone(), ticket, sl, tp };
    match state.bridge.send_order_and_wait(req_id, msg, Duration::from_secs(5)).await? {
        OrderReply::Ack { .. } => Ok(()),
        OrderReply::Err { retcode, message } => Err(ApiError::new(format!("MT5_RET_{retcode}"), message)),
    }
}

#[tauri::command]
pub async fn close_broker_position(
    state: State<'_, AppState>,
    ticket: String,
    lots: f64,
) -> Result<(), ApiError> {
    let ticket = validate_ticket_id(&ticket)?;
    if !lots.is_finite() || lots < 0.0 {
        return Err(ApiError::new("INVALID_ORDER_PARAMS", "Close volume must be a finite non-negative number."));
    }
    let req_id = state.bridge.next_req_id("cls");
    let msg = EaOutboundMsg::PositionClose { req_id: req_id.clone(), ticket, lots };
    match state.bridge.send_order_and_wait(req_id, msg, Duration::from_secs(5)).await? {
        OrderReply::Ack { .. } => Ok(()),
        OrderReply::Err { retcode, message } => Err(ApiError::new(format!("MT5_RET_{retcode}"), message)),
    }
}

#[tauri::command]
pub async fn cancel_broker_order(
    state: State<'_, AppState>,
    ticket: String,
) -> Result<(), ApiError> {
    let ticket = validate_ticket_id(&ticket)?;
    let req_id = state.bridge.next_req_id("cxl");
    let msg = EaOutboundMsg::OrderCancel { req_id: req_id.clone(), ticket };
    match state.bridge.send_order_and_wait(req_id, msg, Duration::from_secs(5)).await? {
        OrderReply::Ack { .. } => Ok(()),
        OrderReply::Err { retcode, message } => Err(ApiError::new(format!("MT5_RET_{retcode}"), message)),
    }
}

#[tauri::command]
pub fn sync_mt5_deals(
    state: State<'_, AppState>,
    days: Option<u32>,
) -> Result<CachedBlotterDto, ApiError> {
    let clamped = days.unwrap_or(90).clamp(1, 1825);
    let _ = state.bridge.send_raw(&EaOutboundMsg::DealsReq { days: clamped });
    Ok(CachedBlotterDto {
        orders: state.bridge.cached_orders(),
        deals: state.bridge.cached_deals(),
    })
}
