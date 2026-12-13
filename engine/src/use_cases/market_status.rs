use crate::domain::context_v2::MarketStatusSnapshot;
use crate::domain::market::Bar;
use crate::domain::structure::LiveQuoteSnapshot;
use crate::use_cases::structure_indicators::normalize_timeframe;

const DAY_SECS: i64 = 86_400;

pub fn is_crypto_symbol(symbol: &str) -> bool {
    let s = symbol.trim().to_ascii_uppercase();
    const CRYPTO_PREFIXES: &[&str] = &[
        "BTC", "ETH", "SOL", "XRP", "DOGE", "ADA", "BNB", "LTC", "AVAX", "DOT", "LINK", "TON",
        "TRX", "SHIB", "BCH", "MATIC", "POL", "UNI", "ATOM", "NEAR", "SUI", "APT", "PEPE",
    ];
    CRYPTO_PREFIXES.iter().any(|p| s.starts_with(p))
}

pub fn utc_weekday_index(utc_sec: i64) -> i64 {
    (utc_sec.div_euclid(DAY_SECS) + 4).rem_euclid(7)
}

pub fn utc_weekday_name(utc_sec: i64) -> &'static str {
    match utc_weekday_index(utc_sec) {
        0 => "Sunday",
        1 => "Monday",
        2 => "Tuesday",
        3 => "Wednesday",
        4 => "Thursday",
        5 => "Friday",
        _ => "Saturday",
    }
}

pub fn timeframe_to_secs(tf: &str) -> i64 {
    match normalize_timeframe(tf) {
        "1m" => 60,
        "5m" => 300,
        "15m" => 900,
        "30m" => 1_800,
        "1H" => 3_600,
        "4H" => 14_400,
        "1D" => 86_400,
        "1W" => 604_800,
        _ => 900,
    }
}

pub fn format_age_human(age_sec: i64) -> String {
    let s = age_sec.max(0);
    if s < 90 {
        return format!("{s}s");
    }
    let mins = s / 60;
    if mins < 120 {
        return format!("{mins}m");
    }
    let hrs = mins / 60;
    let rem_m = mins % 60;
    if hrs < 72 {
        return format!("{hrs}h {rem_m}m");
    }
    let days = hrs / 24;
    let rem_h = hrs % 24;
    format!("{days}d {rem_h}h")
}

/// Deterministically classifies whether a symbol's market is currently OPEN, CLOSED_WEEKEND,
/// CLOSED_OR_STALE, or DISCONNECTED by comparing wall-clock UTC time against quote/bar freshness
/// and traditional weekend market closure hours (Fri 22:00 UTC -> Sun 22:00 UTC for non-crypto).
pub fn classify_market_status(
    symbol: &str,
    timeframe: &str,
    connected: bool,
    quote: Option<&LiveQuoteSnapshot>,
    bars: &[Bar],
    ref_utc_sec: i64,
    broker_offset_sec: i64,
    now_utc_iso: &str,
) -> MarketStatusSnapshot {
    let day_name = utc_weekday_name(ref_utc_sec).to_string();
    let dow = utc_weekday_index(ref_utc_sec);
    let hour_utc = ref_utc_sec.rem_euclid(DAY_SECS) / 3_600;
    let crypto = is_crypto_symbol(symbol);
    let in_weekend_window = !crypto && (dow == 6 || (dow == 5 && hour_utc >= 22) || (dow == 0 && hour_utc < 22));

    let last_bar_age = bars.last().map(|b| {
        let bar_utc = b.time - broker_offset_sec;
        (ref_utc_sec - bar_utc).max(0)
    });
    let last_quote_age = quote.filter(|q| q.ts_ms > 0).map(|q| {
        let q_utc = (q.ts_ms / 1000) as i64 - broker_offset_sec;
        (ref_utc_sec - q_utc).max(0)
    });

    if !connected {
        return MarketStatusSnapshot {
            is_open: false,
            state: "DISCONNECTED".into(),
            day_of_week_utc: day_name,
            now_utc: now_utc_iso.into(),
            last_quote_age_sec: last_quote_age,
            last_bar_age_sec: last_bar_age,
            summary: format!("{symbol} feed is DISCONNECTED from MetaTrader 5 (showing cached history only)."),
        };
    }

    let tf_secs = timeframe_to_secs(timeframe);
    let bar_stale_limit = (tf_secs * 2 + 300).max(900);
    let quote_fresh = last_quote_age.map(|a| a <= 120).unwrap_or(false);
    let quote_stale = last_quote_age.map(|a| a > 300).unwrap_or(true);
    let bar_stale = last_bar_age.map(|a| a > bar_stale_limit).unwrap_or(true);
    let best_age = last_quote_age.or(last_bar_age);

    if in_weekend_window && !quote_fresh {
        let age_note = best_age.map(|a| format!("; last quote/bar was {} ago", format_age_human(a))).unwrap_or_default();
        return MarketStatusSnapshot {
            is_open: false,
            state: "CLOSED_WEEKEND".into(),
            day_of_week_utc: day_name.clone(),
            now_utc: now_utc_iso.into(),
            last_quote_age_sec: last_quote_age,
            last_bar_age_sec: last_bar_age,
            summary: format!(
                "{symbol} market is CLOSED for the weekend ({day_name} {now_utc_iso}{age_note}). Standard FX/Metals/Indices reopen around Sunday 22:00 UTC."
            ),
        };
    }

    if quote_stale && bar_stale {
        let age_note = best_age.map(|a| format!(" (last update {} ago)", format_age_human(a))).unwrap_or_default();
        let state = if crypto { "STALE_FEED" } else { "CLOSED_OR_STALE" };
        let reason = if crypto {
            format!("{symbol} quote/candle feed is stale{age_note}.")
        } else {
            format!("{symbol} market appears CLOSED or paused{age_note} (daily rollover break, holiday, or outside market hours).")
        };
        return MarketStatusSnapshot {
            is_open: false,
            state: state.into(),
            day_of_week_utc: day_name,
            now_utc: now_utc_iso.into(),
            last_quote_age_sec: last_quote_age,
            last_bar_age_sec: last_bar_age,
            summary: reason,
        };
    }

    MarketStatusSnapshot {
        is_open: true,
        state: "OPEN_LIVE".into(),
        day_of_week_utc: day_name,
        now_utc: now_utc_iso.into(),
        last_quote_age_sec: last_quote_age,
        last_bar_age_sec: last_bar_age,
        summary: format!("{symbol} market is OPEN and receiving live MT5 quotes."),
    }
}
