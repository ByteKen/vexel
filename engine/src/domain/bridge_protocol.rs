use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use crate::domain::market::{
    AccountSnapshot, Bar, BrokerSymbolInfo, PendingOrder, Position,
};
use crate::domain::workspace::TradeHistoryRecord;

pub const BRIDGE_PROTOCOL_VERSION: &str = "vexel.bridge.v1";
pub const BUNDLED_EA_VERSION: &str = "1.46";
pub const DEFAULT_PIPE_NAME: &str = r"\\.\pipe\vexel-mt5-bridge";
pub const DEFAULT_TCP_ADDR: &str = "127.0.0.1:7410";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EconomicCalendarEvent {
    pub title: String,
    pub country: String,
    pub date: String,
    pub impact: String,
    #[serde(default)]
    pub actual: String,
    #[serde(default)]
    pub forecast: String,
    #[serde(default)]
    pub previous: String,
}

/// Newline-delimited JSON messages sent from MQL5 `VexelBridge.mq5` to Rust.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EaInboundMsg {
    Hello {
        protocol: String,
        ea_version: String,
        transport: String,
        login: String,
        server: String,
    },
    Tick {
        symbol: String,
        bid: f64,
        ask: f64,
        spread_pips: f64,
        ts_ms: u64,
        bar: Bar,
    },
    AccountState {
        account: AccountSnapshot,
    },
    PositionsSnapshot {
        positions: Vec<Position>,
    },
    OrdersSnapshot {
        orders: Vec<PendingOrder>,
    },
    DealsSnapshot {
        deals: Vec<TradeHistoryRecord>,
    },
    SymbolsSnapshot {
        server: String,
        total: u32,
        #[serde(default)]
        aliases: HashMap<String, String>,
        symbols: Vec<BrokerSymbolInfo>,
    },
    SymbolsRes {
        req_id: String,
        total: u32,
        symbols: Vec<BrokerSymbolInfo>,
    },
    HistoryRes {
        req_id: String,
        symbol: String,
        timeframe: String,
        bars: Vec<Bar>,
    },
    CalendarRes {
        req_id: String,
        week: String,
        events: Vec<EconomicCalendarEvent>,
    },
    OrderAck {
        req_id: String,
        ticket: String,
        price: f64,
        lots: f64,
    },
    OrderErr {
        req_id: String,
        retcode: i32,
        message: String,
    },
    Pong {
        seq: u64,
        ea_ts_ms: u64,
    },
    Heartbeat {
        ts_ms: u64,
    },
}

/// Newline-delimited JSON messages sent from Rust to MQL5 `VexelBridge.mq5`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum EaOutboundMsg {
    Welcome {
        protocol: String,
        server_version: String,
    },
    Subscribe {
        symbols: Vec<String>,
        timeframe: String,
    },
    HistoryReq {
        req_id: String,
        symbol: String,
        timeframe: String,
        count: u32,
        #[serde(skip_serializing_if = "Option::is_none")]
        before_time: Option<i64>,
    },
    OrderSend {
        req_id: String,
        symbol: String,
        side: String,
        order_type: String,
        lots: f64,
        price: f64,
        sl: f64,
        tp: f64,
        comment: String,
    },
    PositionModify {
        req_id: String,
        ticket: String,
        sl: f64,
        tp: f64,
    },
    PositionClose {
        req_id: String,
        ticket: String,
        lots: f64,
    },
    OrderCancel {
        req_id: String,
        ticket: String,
    },
    DealsReq {
        days: u32,
    },
    SymbolsReq,
    SymbolsSearch {
        req_id: String,
        query: String,
        limit: u32,
    },
    CalendarReq {
        req_id: String,
        week: String,
        from_time: i64,
        to_time: i64,
    },
    Ping {
        seq: u64,
    },
}

pub fn encode_frame(msg: &EaOutboundMsg) -> Result<String, serde_json::Error> {
    let mut line = serde_json::to_string(msg)?;
    line.push('\n');
    Ok(line)
}

pub fn decode_inbound_frame(line: &str) -> Result<EaInboundMsg, serde_json::Error> {
    serde_json::from_str::<EaInboundMsg>(line.trim())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_bridge_frames() {
        let raw = r#"{"type":"hello","protocol":"vexel.bridge.v1","ea_version":"1.0.0","transport":"NAMED_PIPE","login":"51284902","server":"ICMarketsSC-Demo"}"#;
        let msg = decode_inbound_frame(raw).expect("valid hello");
        match msg {
            EaInboundMsg::Hello { login, transport, .. } => {
                assert_eq!(login, "51284902");
                assert_eq!(transport, "NAMED_PIPE");
            }
            _ => panic!("expected Hello"),
        }

        let ping = encode_frame(&EaOutboundMsg::Ping { seq: 42 }).expect("encode ping");
        assert!(ping.ends_with('\n'));
        assert!(ping.contains(r#""seq":42"#));

        let hist_latest = encode_frame(&EaOutboundMsg::HistoryReq {
            req_id: "h1".into(), symbol: "GOLD".into(), timeframe: "5m".into(), count: 1500, before_time: None,
        }).expect("encode latest history_req");
        assert!(!hist_latest.contains("before_time"));
        let hist_page = encode_frame(&EaOutboundMsg::HistoryReq {
            req_id: "h2".into(), symbol: "GOLD".into(), timeframe: "5m".into(), count: 1500, before_time: Some(1_764_800_000),
        }).expect("encode paged history_req");
        assert!(hist_page.contains(r#""before_time":1764800000"#));

        let orders_raw = r#"{"type":"orders_snapshot","orders":[{"id":"501","symbol":"XAUUSD","side":"LONG","orderType":"LIMIT","lots":0.10,"price":3610.5,"sl":3600.0,"tp":3640.0,"createdAtUtc":"2026-12-04T09:30:00Z"}]}"#;
        match decode_inbound_frame(orders_raw).expect("valid orders_snapshot") {
            EaInboundMsg::OrdersSnapshot { orders } => assert_eq!(orders.len(), 1),
            _ => panic!("expected OrdersSnapshot"),
        }
        let deals_raw = r#"{"type":"deals_snapshot","deals":[{"id":"mt5-deal-88","symbol":"XAUUSD","side":"LONG","lots":0.10,"entry":3620.0,"exit":3635.0,"realizedPnl":150.0,"rMultiple":1.5,"closedAtUtc":"2026-12-04T09:45:00Z","note":"TP hit"}]}"#;
        match decode_inbound_frame(deals_raw).expect("valid deals_snapshot") {
            EaInboundMsg::DealsSnapshot { deals } => assert_eq!(deals[0].realized_pnl, 150.0),
            _ => panic!("expected DealsSnapshot"),
        }
        let syms_raw = r#"{"type":"symbols_snapshot","server":"XMGlobal-MT5 5","total":1240,"aliases":{"XAUUSD":"GOLD"},"symbols":[{"name":"GOLD","description":"Gold vs US Dollar","path":"Metals\\GOLD","digits":2,"point":0.01,"tickSize":0.01,"tickValue":1.0,"contractSize":100,"volMin":0.01,"volMax":50,"volStep":0.01,"selected":true}]}"#;
        match decode_inbound_frame(syms_raw).expect("valid symbols_snapshot") {
            EaInboundMsg::SymbolsSnapshot { server, total, aliases, symbols } => {
                assert_eq!(server, "XMGlobal-MT5 5");
                assert_eq!(total, 1240);
                assert_eq!(aliases.get("XAUUSD").map(String::as_str), Some("GOLD"));
                assert_eq!(symbols[0].name, "GOLD");
            }
            _ => panic!("expected SymbolsSnapshot"),
        }
    }
}
