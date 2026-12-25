use std::sync::Arc;
use std::time::Duration;
use serde_json::{json, Value};
use tokio::task::JoinSet;
use crate::adapters::agent_hub_context::now_utc_secs;
use crate::adapters::econ_calendar::{
    get_fresh_cached_calendar, get_stale_cached_calendar, now_epoch_ms, store_calendar_cache,
    week_utc_bounds, EconomicCalendarEvent, MT5_CALENDAR_SOURCE,
};
use crate::adapters::mcp_server::McpDeps;
pub use crate::adapters::mcp_wave_b_schemas::wave_b_tool_definitions;
use crate::adapters::mtf_cache::ensure_mtf_warm;
use crate::use_cases::multi_symbol_smt::analyze_multi_symbol_smt;
use crate::use_cases::structure_indicators::{
    normalize_timeframe, parse_iso_to_unix_secs, symbol_currencies,
};

const CALENDAR_RPC_TIMEOUT: Duration = Duration::from_secs(4);
const MAX_RETURNED_EVENTS: usize = 80;

pub async fn handle_wave_b_tool_call(deps: &McpDeps, name: &str, args: &Value) -> Option<Value> {
    match name {
        "get_multi_symbol_context" => Some(run_multi_symbol_tool(deps, args).await),
        "get_economic_calendar" => Some(run_economic_calendar_tool(deps, args).await),
        _ => None,
    }
}

async fn run_multi_symbol_tool(deps: &McpDeps, args: &Value) -> Value {
    let (active_sym, active_tf) = deps.hub.active_stream();
    let mut symbols: Vec<String> = args
        .get("symbols")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();

    // Deduplicate case-insensitively while preserving order
    let mut deduped: Vec<String> = Vec::new();
    for s in symbols.drain(..) {
        if !deduped.iter().any(|x| x.eq_ignore_ascii_case(&s)) {
            deduped.push(s);
        }
    }
    if deduped.len() == 1 && !deduped[0].eq_ignore_ascii_case(&active_sym) && !active_sym.trim().is_empty() {
        deduped.insert(0, active_sym);
    }
    deduped.truncate(4);
    if deduped.len() < 2 {
        return json!({ "isError": true, "content": [{ "type": "text", "text": "Provide 2 to 4 distinct symbols in `symbols` (e.g. [\"EURUSD\", \"GBPUSD\"])." }] });
    }

    let tf_raw = args.get("timeframe").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).unwrap_or(&active_tf);
    let tf = normalize_timeframe(tf_raw);
    let lookback = args.get("lookback_bars").or_else(|| args.get("lookbackBars")).and_then(Value::as_u64).unwrap_or(50).clamp(15, 200) as usize;

    let mut set = JoinSet::new();
    for sym in &deduped {
        let hub = Arc::clone(&deps.hub);
        let bridge = Arc::clone(&deps.bridge);
        let sym_c = sym.clone();
        set.spawn(async move {
            ensure_mtf_warm(&hub, &bridge, &sym_c, &[tf]).await;
        });
    }
    while set.join_next().await.is_some() {}

    let series: Vec<(String, _)> = deduped
        .iter()
        .map(|sym| (sym.clone(), deps.hub.cached_bars(sym, tf)))
        .collect();
    let report = analyze_multi_symbol_smt(tf, &series, lookback);
    json!({ "content": [{ "type": "text", "text": serde_json::to_string(&report).unwrap_or_default() }] })
}

async fn fetch_week_events(deps: &McpDeps, week_key: &str, force: bool) -> (Vec<EconomicCalendarEvent>, Option<String>) {
    if !force {
        if let Some(hit) = get_fresh_cached_calendar(week_key) {
            return (hit.events, hit.notice);
        }
    }
    let now_sec = (now_epoch_ms() / 1000) as i64;
    let (wk, from_ts, to_ts) = week_utc_bounds(week_key, now_sec);
    if !deps.bridge.is_connected() {
        return match get_stale_cached_calendar(wk, "MT5 offline — showing cached calendar snapshot.".into()) {
            Some(stale) => (stale.events, stale.notice),
            None => (Vec::new(), Some("MT5 is offline and no cached economic calendar is available yet.".into())),
        };
    }
    match deps.bridge.request_calendar(wk, from_ts, to_ts, CALENDAR_RPC_TIMEOUT).await {
        Ok(events) => (store_calendar_cache(wk, events).events, None),
        Err(err) => match get_stale_cached_calendar(wk, format!("{} Showing cached snapshot.", err.message)) {
            Some(stale) => (stale.events, stale.notice),
            None => (Vec::new(), Some(err.message)),
        },
    }
}

fn impact_passes(event_impact: &str, filter: &str) -> bool {
    match filter {
        "all" => true,
        "high" => event_impact.eq_ignore_ascii_case("high"),
        _ => event_impact.eq_ignore_ascii_case("high") || event_impact.eq_ignore_ascii_case("medium"),
    }
}

async fn run_economic_calendar_tool(deps: &McpDeps, args: &Value) -> Value {
    let week = args.get("week").and_then(Value::as_str).unwrap_or("this").to_ascii_lowercase();
    let impact = args.get("impact").and_then(Value::as_str).unwrap_or("med+").to_ascii_lowercase();
    let force = args.get("force_refresh").or_else(|| args.get("forceRefresh")).and_then(Value::as_bool).unwrap_or(false);

    let mut currencies: Vec<String> = args
        .get("currencies")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(|s| s.trim().to_ascii_uppercase())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    if currencies.is_empty() {
        if let Some(sym) = args.get("symbol").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()) {
            currencies = symbol_currencies(sym);
        }
    }

    let weeks: Vec<&str> = match week.as_str() {
        "next" => vec!["next"],
        "both" => vec!["this", "next"],
        _ => vec!["this"],
    };

    let mut all_events = Vec::new();
    let mut notices = Vec::new();
    for wk in weeks {
        let (evs, notice) = fetch_week_events(deps, wk, force).await;
        all_events.extend(evs);
        if let Some(n) = notice {
            if !notices.contains(&n) { notices.push(n); }
        }
    }

    let now_sec = now_utc_secs();
    let mut filtered: Vec<(i64, Value)> = Vec::new();
    for ev in all_events {
        if !impact_passes(&ev.impact, &impact) { continue; }
        if !currencies.is_empty() && !currencies.iter().any(|c| c.eq_ignore_ascii_case(&ev.country)) {
            continue;
        }
        let ts = parse_iso_to_unix_secs(&ev.date).unwrap_or(0);
        let minutes_until = (ts > 0 && now_sec > 0).then(|| (ts - now_sec) / 60);
        filtered.push((ts, json!({
            "dateUtc": ev.date,
            "currency": ev.country.to_ascii_uppercase(),
            "impact": ev.impact,
            "title": ev.title,
            "actual": ev.actual,
            "forecast": ev.forecast,
            "previous": ev.previous,
            "minutesUntil": minutes_until,
        })));
    }
    filtered.sort_by_key(|(ts, _)| *ts);
    let total_count = filtered.len();
    let events: Vec<Value> = filtered.into_iter().take(MAX_RETURNED_EVENTS).map(|(_, v)| v).collect();

    let payload = json!({
        "schema": "tavi.economic_calendar.v1",
        "source": MT5_CALENDAR_SOURCE,
        "week": week,
        "impactFilter": impact,
        "currencyFilter": currencies,
        "notice": (!notices.is_empty()).then(|| notices.join(" ")),
        "totalCount": total_count,
        "returnedCount": events.len(),
        "events": events,
    });
    json!({ "content": [{ "type": "text", "text": payload.to_string() }] })
}
