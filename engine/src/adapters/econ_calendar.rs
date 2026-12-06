use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use serde::Serialize;
pub use crate::domain::bridge_protocol::EconomicCalendarEvent;
use crate::domain::context_v2_pois::MacroCalendarItem;
use crate::use_cases::structure_indicators::parse_iso_to_unix_secs;

const MT5_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const DAY_SECS: i64 = 86_400;
pub const MT5_CALENDAR_SOURCE: &str = "MT5 Calendar";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EconomicCalendarResponse {
    pub week: String,
    pub source: String,
    pub fetched_at_ms: u64,
    pub cached: bool,
    pub notice: Option<String>,
    pub events: Vec<EconomicCalendarEvent>,
}

struct CacheEntry {
    events: Vec<EconomicCalendarEvent>,
    fetched_at: Instant,
    fetched_at_ms: u64,
}

static CALENDAR_CACHE: OnceLock<Mutex<HashMap<String, CacheEntry>>> = OnceLock::new();

fn cache_map() -> &'static Mutex<HashMap<String, CacheEntry>> {
    CALENDAR_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Returns `(week_key, from_utc_sec, to_utc_sec)` aligned to Sunday 00:00 UTC → Saturday 23:59:59 UTC.
pub fn week_utc_bounds(week: &str, now_utc_sec: i64) -> (&'static str, i64, i64) {
    let key = if week.eq_ignore_ascii_case("next") { "next" } else { "this" };
    let days = now_utc_sec.div_euclid(DAY_SECS);
    // 1970-01-01 was Thursday (4 with Sun=0)
    let dow_sun0 = (days + 4).rem_euclid(7);
    let this_sun = (days - dow_sun0) * DAY_SECS;
    if key == "next" {
        ("next", this_sun + 7 * DAY_SECS, this_sun + 14 * DAY_SECS - 1)
    } else {
        ("this", this_sun, this_sun + 7 * DAY_SECS - 1)
    }
}

pub fn get_fresh_cached_calendar(week: &str) -> Option<EconomicCalendarResponse> {
    let key = if week.eq_ignore_ascii_case("next") { "next" } else { "this" };
    let guard = cache_map().lock().ok()?;
    let entry = guard.get(key)?;
    if entry.fetched_at.elapsed() >= MT5_CACHE_TTL {
        return None;
    }
    Some(EconomicCalendarResponse {
        week: key.into(),
        source: MT5_CALENDAR_SOURCE.into(),
        fetched_at_ms: entry.fetched_at_ms,
        cached: true,
        notice: None,
        events: entry.events.clone(),
    })
}

pub fn get_stale_cached_calendar(week: &str, notice: String) -> Option<EconomicCalendarResponse> {
    let key = if week.eq_ignore_ascii_case("next") { "next" } else { "this" };
    let guard = cache_map().lock().ok()?;
    let entry = guard.get(key)?;
    Some(EconomicCalendarResponse {
        week: key.into(),
        source: MT5_CALENDAR_SOURCE.into(),
        fetched_at_ms: entry.fetched_at_ms,
        cached: true,
        notice: Some(notice),
        events: entry.events.clone(),
    })
}

pub fn store_calendar_cache(week: &str, events: Vec<EconomicCalendarEvent>) -> EconomicCalendarResponse {
    let key = if week.eq_ignore_ascii_case("next") { "next" } else { "this" };
    let fetched_at_ms = now_epoch_ms();
    if let Ok(mut guard) = cache_map().lock() {
        guard.insert(
            key.into(),
            CacheEntry { events: events.clone(), fetched_at: Instant::now(), fetched_at_ms },
        );
    }
    EconomicCalendarResponse {
        week: key.into(),
        source: MT5_CALENDAR_SOURCE.into(),
        fetched_at_ms,
        cached: false,
        notice: None,
        events,
    }
}

/// Non-blocking read of already-cached MT5 Economic Calendar events for `v2` eventContext.
pub fn cached_macro_items() -> Vec<MacroCalendarItem> {
    let Ok(guard) = cache_map().lock() else { return Vec::new(); };
    let mut out = Vec::new();
    for entry in guard.values() {
        for ev in &entry.events {
            if let Some(utc_sec) = parse_iso_to_unix_secs(&ev.date) {
                let dup = out.iter().any(|x: &MacroCalendarItem| {
                    x.utc_sec == utc_sec && x.currency.eq_ignore_ascii_case(&ev.country) && x.title == ev.title
                });
                if !dup {
                    out.push(MacroCalendarItem {
                        title: ev.title.clone(),
                        currency: ev.country.clone(),
                        utc_sec,
                        impact: ev.impact.clone(),
                        forecast: ev.forecast.clone(),
                        previous: ev.previous.clone(),
                    });
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_sunday_anchored_week_bounds() {
        let sun_midnight = 1_796_515_200; // 2026-12-06T00:00:00Z (Sunday)
        assert_eq!(week_utc_bounds("this", sun_midnight + 43_200), ("this", sun_midnight, sun_midnight + 7 * DAY_SECS - 1));
        assert_eq!(week_utc_bounds("next", sun_midnight + 3 * DAY_SECS), ("next", sun_midnight + 7 * DAY_SECS, sun_midnight + 14 * DAY_SECS - 1));
    }

    #[test]
    fn caches_mt5_calendar_events_and_exposes_macro_items() {
        let ev = EconomicCalendarEvent {
            title: "Non-Farm Payrolls".into(),
            country: "USD".into(),
            date: "2026-12-04T13:30:00Z".into(),
            impact: "High".into(),
            actual: "198K".into(),
            forecast: "185K".into(),
            previous: "175K".into(),
        };
        let stored = store_calendar_cache("this", vec![ev]);
        assert_eq!(stored.source, MT5_CALENDAR_SOURCE);
        assert_eq!(stored.events[0].actual, "198K");
        assert!(get_fresh_cached_calendar("this").is_some());
        assert!(cached_macro_items().iter().any(|m| m.title == "Non-Farm Payrolls" && m.currency == "USD"));
    }
}
