use std::collections::{HashMap, HashSet};
use serde_json::Value;
use crate::domain::context_v2::{
    CitationValidationReport, CompactBarTuple, HtfSummary, MarketContextV2Snapshot, QuoteV2,
    MARKET_CONTEXT_V2_SCHEMA, MIN_BARS_FOR_READY,
};
use crate::domain::context_v2_pois::MacroCalendarItem;
use crate::domain::market::{AccountSnapshot, Bar, Position};
use crate::domain::structure::{
    AccountExposureSnapshot, GhostSetupProposal, LiveQuoteSnapshot,
};
use crate::use_cases::market_context::{estimate_tokens, extract_pinned_drawings};
use crate::use_cases::market_status::classify_market_status;
use crate::use_cases::pois_v2::build_pois_v2;
use crate::use_cases::regime_v2::{classify_regime, compute_event_context, compute_named_sessions};
use crate::use_cases::structure_indicators::{
    closed_bars_only, compute_atr14_series, normalize_timeframe, round_prec, sanitize_zero,
    symbol_precision,
};
use crate::use_cases::structure_v2::{analyze_structure_v2, summarize_htf};

pub struct ContextBuildInputV2<'a> {
    pub symbol: &'a str,
    pub timeframe: &'a str,
    pub connected: bool,
    pub rtt_ms: f64,
    pub quote: Option<LiveQuoteSnapshot>,
    pub bars: &'a [Bar],
    pub htf_bars: &'a HashMap<String, Vec<Bar>>,
    pub enabled_feeds: &'a [String],
    pub all_drawings: &'a [Value],
    pub account: Option<&'a AccountSnapshot>,
    pub positions: &'a [Position],
    pub proposed_ghost: Option<GhostSetupProposal>,
    pub has_snapshot: bool,
    pub econ_events: &'a [MacroCalendarItem],
    pub broker_offset_sec: i64,
    pub ref_utc_sec: i64,
    pub precision_override: Option<u32>,
    pub ts_utc: String,
    pub build_ms: f64,
}

fn build_quote_v2(q: LiveQuoteSnapshot, atr_14: Option<f64>, prec: u32) -> QuoteV2 {
    let bid = round_prec(q.bid, prec);
    let ask = round_prec(q.ask, prec);
    let mid = round_prec((bid + ask) * 0.5, prec);
    let spread = round_prec((ask - bid).max(0.0), prec);
    let spread_to_atr_pct = atr_14.filter(|&a| a > 0.0).map(|a| round_prec((spread / a) * 100.0, 1));
    QuoteV2 {
        bid,
        ask,
        mid,
        spread,
        spread_pips: round_prec(q.spread_pips, 2),
        spread_to_atr_pct,
        ts_ms: q.ts_ms,
    }
}

fn compact_bars(bars: &[Bar], prec: u32, max_bars: usize) -> Vec<CompactBarTuple> {
    let take = bars.len().min(max_bars);
    bars[bars.len() - take..].iter()
        .map(|b| (b.time, round_prec(b.open, prec), round_prec(b.high, prec), round_prec(b.low, prec), round_prec(b.close, prec), b.volume))
        .collect()
}

pub fn build_market_context_v2(input: ContextBuildInputV2<'_>) -> MarketContextV2Snapshot {
    let has = |key: &str| input.enabled_feeds.iter().any(|f| f == key);
    let prec = input.precision_override.unwrap_or_else(|| symbol_precision(input.symbol));
    let tf = normalize_timeframe(input.timeframe);
    let data_ready = input.bars.len() >= MIN_BARS_FOR_READY;
    let error = (!data_ready).then(|| "TIMEFRAME_CACHE_UNAVAILABLE".to_string());

    let current_spread = input.quote.as_ref().map(|q| (q.ask - q.bid).max(0.0)).unwrap_or(0.0);
    // MT5 OHLC candles are Bid-based; use live Bid (falling back to last close) so dealing range
    // and POI distances stay on the exact same price basis as candles even on wide rollover spreads.
    let candle_price = input.quote.as_ref()
        .map(|q| q.bid)
        .filter(|&p| p > 0.0)
        .or_else(|| input.bars.last().map(|b| b.close))
        .unwrap_or(0.0);

    let market_status = classify_market_status(
        input.symbol, tf, input.connected, input.quote.as_ref(),
        input.bars, input.ref_utc_sec, input.broker_offset_sec, &input.ts_utc,
    );
    let ref_broker_sec = if input.ref_utc_sec > 0 { input.ref_utc_sec + input.broker_offset_sec } else { 0 };
    let closed_bars = closed_bars_only(input.bars, tf, market_status.is_open, ref_broker_sec, MIN_BARS_FOR_READY);

    let atr_series = compute_atr14_series(closed_bars);
    let analysis = analyze_structure_v2(closed_bars, &atr_series, candle_price, current_spread, input.broker_offset_sec, prec);

    let htf_slice = |key: &str| -> &[Bar] {
        input.htf_bars.get(key).map(Vec::as_slice).unwrap_or(&[])
    };
    let htf_closed = |key: &str| closed_bars_only(htf_slice(key), key, market_status.is_open, ref_broker_sec, MIN_BARS_FOR_READY);
    let htf_1d = input.htf_bars.get("1D").map(Vec::as_slice);
    let sessions_val = compute_named_sessions(input.bars, htf_1d, input.broker_offset_sec, prec);

    let event_ctx = compute_event_context(
        input.symbol, input.bars, input.econ_events, input.ref_utc_sec, input.broker_offset_sec, prec,
    );
    let mut regime_val = classify_regime(
        closed_bars, &atr_series, analysis.structure.bias,
        input.quote.as_ref().map(|q| (q.ask - q.bid).max(0.0)),
        event_ctx.mode, input.broker_offset_sec, prec,
    );
    if !market_status.is_open {
        if !regime_val.tradability_flags.iter().any(|f| f == "MARKET_CLOSED") {
            regime_val.tradability_flags.insert(0, "MARKET_CLOSED".into());
        }
        regime_val.state = market_status.state.clone();
    }

    let htf_summary = has("structure").then(|| HtfSummary {
        d1: summarize_htf(htf_closed("1D"), candle_price, current_spread, input.broker_offset_sec, prec),
        h4: summarize_htf(htf_closed("4H"), candle_price, current_spread, input.broker_offset_sec, prec),
        h1: summarize_htf(htf_closed("1H"), candle_price, current_spread, input.broker_offset_sec, prec),
        m15: summarize_htf(htf_closed("15m"), candle_price, current_spread, input.broker_offset_sec, prec),
    });

    let mut all_swings = analysis.external_swings;
    all_swings.extend(analysis.internal_swings);
    let pois_val = (has("structure") && data_ready).then(|| {
        build_pois_v2(
            closed_bars, &atr_series, &all_swings, &analysis.all_breaks,
            sessions_val.pdh, sessions_val.pdl, candle_price, current_spread, prec,
        )
    });

    let quote = if has("ticks") {
        input.quote.map(|q| build_quote_v2(q, regime_val.atr_14, prec))
    } else { None };

    let recent_bars = has("ohlcv").then(|| compact_bars(input.bars, prec, 36));
    let recent_bars_columns = recent_bars.as_ref().map(|_| [
        "t".into(), "o".into(), "h".into(), "l".into(), "c".into(), "v".into(),
    ]);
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
            open_positions: input.positions.len(),
            total_lots,
            positions: input.positions.to_vec(),
        }
    });

    let mut snap = MarketContextV2Snapshot {
        schema: MARKET_CONTEXT_V2_SCHEMA.into(),
        ts_utc: input.ts_utc,
        symbol: input.symbol.to_string(),
        timeframe: tf.into(),
        data_ready,
        error,
        connected: input.connected,
        mt5_bridge_rtt_ms: round_prec(input.rtt_ms, 2),
        execution_mode: "READ_ONLY_GHOST_ONLY".into(),
        estimated_tokens: 0,
        build_ms: round_prec(input.build_ms, 2),
        market_status: Some(market_status),
        quote,
        regime: has("structure").then_some(regime_val),
        event_context: has("structure").then_some(event_ctx),
        htf_summary,
        sessions: has("structure").then_some(sessions_val),
        structure: has("structure").then_some(analysis.structure),
        pois: pois_val,
        recent_bars_columns,
        recent_bars,
        pinned_drawings,
        account_exposure,
        proposed_ghost: input.proposed_ghost,
        snapshot_available: has("vision").then_some(input.has_snapshot),
    };

    if let Ok(json) = serde_json::to_string(&snap) {
        snap.estimated_tokens = estimate_tokens(&json);
    }
    snap
}

/// Collects every valid reference `id` surfaced by a `v2` snapshot for Stage 1/2 grounding validation.
pub fn collect_groundable_ids(snap: &MarketContextV2Snapshot) -> HashSet<String> {
    let mut ids = HashSet::new();
    if let Some(st) = &snap.structure {
        if let Some(ev) = &st.last_external_event { ids.insert(ev.id.clone()); }
        if let Some(ev) = &st.last_internal_event { ids.insert(ev.id.clone()); }
        if st.dealing_range.is_some() { ids.insert("dealingRange".into()); }
        for sw in &st.swings { ids.insert(sw.id.clone()); }
    }
    if let Some(pois) = &snap.pois {
        for f in &pois.fvgs { ids.insert(f.id.clone()); }
        for o in &pois.order_blocks { ids.insert(o.id.clone()); }
        for l in &pois.liquidity_pools { ids.insert(l.id.clone()); }
        for s in &pois.recent_sweeps { ids.insert(s.id.clone()); }
    }
    if let Some(sess) = &snap.sessions {
        for (opt, keys) in [
            (sess.pdh, &["pdh", "session_pdh"][..]),
            (sess.pdl, &["pdl", "session_pdl"][..]),
            (sess.pwh, &["pwh", "session_pwh"][..]),
            (sess.pwl, &["pwl", "session_pwl"][..]),
            (sess.daily_open, &["dailyOpen", "session_daily_open"][..]),
            (sess.weekly_open, &["weeklyOpen", "session_weekly_open"][..]),
        ] {
            if opt.is_some() { for k in keys { ids.insert((*k).into()); } }
        }
        if sess.asia.is_some() { for k in ["asia", "asia_high", "asia_low"] { ids.insert(k.into()); } }
        if sess.london.is_some() { for k in ["london", "london_high", "london_low"] { ids.insert(k.into()); } }
        if sess.ny.is_some() { for k in ["ny", "ny_high", "ny_low"] { ids.insert(k.into()); } }
        ids.insert("vwapSession".into());
        ids.insert("ema21".into());
    }
    if snap.htf_summary.is_some() {
        for k in ["htf_1D", "htf_4H", "htf_1H", "htf_15m"] { ids.insert(k.into()); }
    }
    if let Some(drawings) = &snap.pinned_drawings {
        for d in drawings {
            if let Some(id) = d.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                ids.insert(id.to_string());
            }
        }
    }
    ids
}

pub fn validate_citations(valid_ids: &HashSet<String>, cited_ids: &[String]) -> CitationValidationReport {
    let mut matched = Vec::new();
    let mut unmatched = Vec::new();
    let mut unique_cited = Vec::new();
    for raw in cited_ids {
        let id = raw.trim();
        if id.is_empty() || unique_cited.iter().any(|x| x == id) { continue; }
        unique_cited.push(id.to_string());
        if valid_ids.contains(id) { matched.push(id.to_string()); } else { unmatched.push(id.to_string()); }
    }
    let grounded = !unique_cited.is_empty() && unmatched.is_empty();
    CitationValidationReport { grounded, cited_ids: unique_cited, matched_ids: matched, unmatched_ids: unmatched }
}
