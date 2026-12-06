use std::time::{SystemTime, UNIX_EPOCH};
use serde_json::Value;
use crate::domain::market::{AccountSnapshot, ApiError, Bar, OrderSide, Position};
use crate::domain::context_v2::MIN_BARS_FOR_READY;
use crate::domain::structure::{
    AccountExposureSnapshot, GhostSetupProposal, LiveQuoteSnapshot, MarketContextSnapshot,
    MARKET_CONTEXT_SCHEMA,
};
use crate::use_cases::structure::{analyze_structure, symbol_precision};
use crate::use_cases::structure_indicators::{round_prec, sanitize_zero};

/// Leap-year-exact ISO-8601 UTC timestamp without external date crates.
pub fn unix_secs_to_iso_utc(secs: u64) -> String {
    let (days, rem) = ((secs / 86_400) as i64, secs % 86_400);
    let (hh, mm, ss) = (rem / 3_600, (rem % 3_600) / 60, rem % 60);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe as i64 + era * 400 + i64::from(m <= 2);
    format!("{year:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}Z")
}

pub fn now_iso_utc() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    unix_secs_to_iso_utc(secs)
}

pub fn estimate_tokens(json_str: &str) -> u32 {
    ((json_str.len() as f64) / 4.0).ceil() as u32
}

pub fn extract_pinned_drawings(all: &[Value], symbol: Option<&str>) -> Vec<Value> {
    all.iter()
        .filter(|d| d.get("pinnedToAgent").and_then(Value::as_bool).unwrap_or(false))
        .filter(|d| match symbol {
            Some(sym) => d.get("symbol").and_then(Value::as_str) == Some(sym),
            None => true,
        })
        .map(|d| {
            serde_json::json!({
                "id": d.get("id").and_then(Value::as_str).unwrap_or(""),
                "symbol": d.get("symbol").and_then(Value::as_str).unwrap_or(""),
                "timeframe": d.get("timeframe").and_then(Value::as_str).unwrap_or("15m"),
                "kind": d.get("kind").and_then(Value::as_str).unwrap_or(""),
                "label": d.get("label").and_then(Value::as_str).unwrap_or(""),
                "p1": d.get("p1").cloned().unwrap_or(Value::Null),
                "p2": d.get("p2").cloned().unwrap_or(Value::Null),
            })
        })
        .collect()
}

pub struct ContextBuildInput<'a> {
    pub symbol: &'a str,
    pub timeframe: &'a str,
    pub connected: bool,
    pub rtt_ms: f64,
    pub quote: Option<LiveQuoteSnapshot>,
    pub bars: &'a [Bar],
    pub enabled_feeds: &'a [String],
    pub all_drawings: &'a [Value],
    pub account: Option<&'a AccountSnapshot>,
    pub positions: &'a [Position],
    pub proposed_ghost: Option<GhostSetupProposal>,
    pub has_snapshot: bool,
    pub ts_utc: String,
    pub build_ms: f64,
}

pub fn build_market_context(input: ContextBuildInput<'_>) -> MarketContextSnapshot {
    let has = |key: &str| input.enabled_feeds.iter().any(|f| f == key);
    let precision = symbol_precision(input.symbol);

    let recent_bars = has("ohlcv").then(|| {
        let take = input.bars.len().min(60);
        input.bars[input.bars.len() - take..].to_vec()
    });
    let data_ready = input.bars.len() >= MIN_BARS_FOR_READY;
    let error = (!data_ready).then(|| "TIMEFRAME_CACHE_UNAVAILABLE".to_string());
    let structure = has("structure").then(|| analyze_structure(input.bars, precision));
    let pinned_drawings = has("drawings").then(|| extract_pinned_drawings(input.all_drawings, Some(input.symbol)));
    let account_exposure = has("account").then(|| {
        let total_lots = sanitize_zero((input.positions.iter().map(|p| p.lots).sum::<f64>() * 100.0).round() / 100.0);
        let acct = input.account;
        AccountExposureSnapshot {
            login: acct.map(|a| a.login.clone()).unwrap_or_default(),
            server: acct.map(|a| a.server.clone()).unwrap_or_default(),
            balance: sanitize_zero(acct.map(|a| round_prec(a.balance, 2)).unwrap_or(0.0)),
            equity: sanitize_zero(acct.map(|a| round_prec(a.equity, 2)).unwrap_or(0.0)),
            free_margin: sanitize_zero(acct.map(|a| round_prec(a.free_margin, 2)).unwrap_or(0.0)),
            open_positions: input.positions.len(), total_lots, positions: input.positions.to_vec(),
        }
    });
    let quote = has("ticks").then(|| input.quote).flatten().map(|mut q| {
        q.bid = round_prec(q.bid, precision);
        q.ask = round_prec(q.ask, precision);
        q.mid = round_prec((q.bid + q.ask) / 2.0, precision);
        q.spread_pips = round_prec(q.spread_pips, 2);
        q
    });

    let mut snap = MarketContextSnapshot {
        schema: MARKET_CONTEXT_SCHEMA.into(), ts_utc: input.ts_utc,
        symbol: input.symbol.to_string(), timeframe: input.timeframe.to_string(),
        data_ready, error, connected: input.connected,
        mt5_bridge_rtt_ms: round_prec(input.rtt_ms, 2), execution_mode: "READ_ONLY_GHOST_ONLY".into(),
        estimated_tokens: 0, build_ms: round_prec(input.build_ms, 2),
        quote, recent_bars, structure, pinned_drawings, account_exposure,
        proposed_ghost: input.proposed_ghost, snapshot_available: has("vision").then_some(input.has_snapshot),
    };

    if let Ok(json) = serde_json::to_string(&snap) {
        snap.estimated_tokens = estimate_tokens(&json);
    }
    snap
}

/// Validates a non-executing Ghost Setup proposal (safety invariant: never dispatches live MT5 orders).
#[allow(clippy::too_many_arguments)]
pub fn build_validated_ghost_setup(
    id: String, symbol: String, side: OrderSide, order_type: String,
    entry: f64, sl: f64, tp: f64, lots: f64,
    rationale: String, source: String, created_at_utc: String,
) -> Result<GhostSetupProposal, ApiError> {
    if symbol.trim().is_empty() || entry <= 0.0 || sl <= 0.0 || tp <= 0.0 {
        return Err(ApiError::new("INVALID_GHOST_SETUP", "Symbol, entry, SL, and TP must be positive."));
    }
    if lots <= 0.0 || lots > 100.0 {
        return Err(ApiError::new("INVALID_GHOST_LOTS", "Suggested lots must be between 0.01 and 100.00."));
    }
    let valid_dir = match side {
        OrderSide::Long => sl < entry && tp > entry,
        OrderSide::Short => sl > entry && tp < entry,
    };
    if !valid_dir {
        return Err(ApiError::new("INVALID_GHOST_LEVELS", "SL/TP prices are on the wrong side of entry."));
    }
    let risk = (entry - sl).abs();
    let reward = (tp - entry).abs();
    let rr = if risk > 0.0 { ((reward / risk) * 100.0).round() / 100.0 } else { 0.0 };

    let otype = match order_type.to_ascii_uppercase().as_str() {
        "LIMIT" => "LIMIT",
        "STOP" => "STOP",
        _ => "LIMIT",
    };

    Ok(GhostSetupProposal {
        id,
        symbol: symbol.trim().to_ascii_uppercase(),
        side,
        order_type: otype.into(),
        entry,
        sl,
        tp,
        lots: sanitize_zero((lots * 100.0).round() / 100.0),
        risk_reward: sanitize_zero(rr),
        rationale,
        source,
        created_at_utc,
        cited_ids: Vec::new(),
        grounding_verified: None,
    })
}

/// Returns `(drawing_id, label, level_price)` for every pinned drawing whose level/zone was touched.
pub fn find_touched_pinned_levels(
    drawings: &[Value],
    symbol: &str,
    price: f64,
    tolerance: f64,
) -> Vec<(String, String, f64)> {
    let mut hits = Vec::new();
    for d in drawings {
        if !d.get("pinnedToAgent").and_then(Value::as_bool).unwrap_or(false) {
            continue;
        }
        if d.get("symbol").and_then(Value::as_str) != Some(symbol) {
            continue;
        }
        let id = d.get("id").and_then(Value::as_str).unwrap_or("").to_string();
        if id.is_empty() { continue; }
        let kind = d.get("kind").and_then(Value::as_str).unwrap_or("");
        let label = d.get("label").and_then(Value::as_str).filter(|s| !s.is_empty()).unwrap_or(kind).to_string();
        let Some(p1) = d.pointer("/p1/price").and_then(Value::as_f64) else { continue };
        let p2 = d.pointer("/p2/price").and_then(Value::as_f64);

        let touched = match (kind, p2) {
            ("order-block" | "fvg", Some(b)) => price >= p1.min(b) - tolerance && price <= p1.max(b) + tolerance,
            _ => (price - p1).abs() <= tolerance,
        };
        if touched {
            hits.push((id, label, p1));
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_filtered_context_with_read_only_guard() {
        let drawings = vec![
            serde_json::json!({"id":"d1","symbol":"XAUUSD","kind":"horizontal","label":"Key Low","pinnedToAgent":true,"p1":{"time":100,"price":3670.0}}),
            serde_json::json!({"id":"d2","symbol":"XAUUSD","kind":"horizontal","label":"Ignored","pinnedToAgent":false,"p1":{"time":100,"price":3660.0}}),
        ];
        let feeds = vec!["drawings".into(), "structure".into()];
        let snap = build_market_context(ContextBuildInput {
            symbol: "XAUUSD", timeframe: "15m", connected: true, rtt_ms: 0.28,
            quote: None, bars: &[], enabled_feeds: &feeds, all_drawings: &drawings,
            account: None, positions: &[], proposed_ghost: None, has_snapshot: false,
            ts_utc: unix_secs_to_iso_utc(1_764_806_400), build_ms: 0.42,
        });
        assert_eq!(snap.schema, "vexel.market_context.v1");
        assert_eq!(snap.execution_mode, "READ_ONLY_GHOST_ONLY");
        assert_eq!(snap.pinned_drawings.as_ref().unwrap().len(), 1);
        assert!(snap.recent_bars.is_none());
        assert!(snap.estimated_tokens > 10);
    }

    #[test]
    fn validates_ghost_setup_and_detects_level_touch() {
        assert!(build_validated_ghost_setup(
            "g1".into(), "XAUUSD".into(), OrderSide::Long, "LIMIT".into(),
            3675.0, 3680.0, 3695.0, 0.25, "bad sl".into(), "mcp".into(), "now".into()
        ).is_err());

        let ok = build_validated_ghost_setup(
            "g2".into(), "XAUUSD".into(), OrderSide::Long, "LIMIT".into(),
            3675.0, 3670.0, 3690.0, 0.25, "OB retest".into(), "mcp".into(), "now".into()
        ).unwrap();
        assert_eq!(ok.risk_reward, 3.0);

        let drawings = vec![
            serde_json::json!({"id":"ob1","symbol":"XAUUSD","kind":"order-block","label":"15m OB","pinnedToAgent":true,"p1":{"price":3676.0},"p2":{"price":3672.0}}),
        ];
        let hits = find_touched_pinned_levels(&drawings, "XAUUSD", 3674.5, 0.3);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].1, "15m OB");
    }
}
