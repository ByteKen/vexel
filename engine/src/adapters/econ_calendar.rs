use std::collections::HashMap;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};
use crate::domain::market::ApiError;

const CACHE_TTL: Duration = Duration::from_secs(60 * 60); // 60 min (FF updates ~hourly)
const FORCE_COOLDOWN: Duration = Duration::from_secs(180); // respects 2 req / 5 min FF limit

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EconomicCalendarEvent {
    pub title: String,
    pub country: String,
    pub date: String,
    pub impact: String,
    #[serde(default)]
    pub forecast: String,
    #[serde(default)]
    pub previous: String,
}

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

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn feed_url(week: &str) -> (&'static str, &'static str) {
    if week.eq_ignore_ascii_case("next") {
        ("next", "https://nfs.faireconomy.media/ff_calendar_nextweek.json")
    } else {
        ("this", "https://nfs.faireconomy.media/ff_calendar_thisweek.json")
    }
}

pub fn parse_forexfactory_json(raw: &str) -> Result<Vec<EconomicCalendarEvent>, ApiError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ApiError::new("ECON_EMPTY", "Empty response from ForexFactory calendar feed."));
    }
    if trimmed.starts_with('<') || trimmed.to_ascii_lowercase().contains("request denied") {
        return Err(ApiError::new(
            "ECON_RATE_LIMITED",
            "ForexFactory feed rate limit reached (max 2 requests / 5 min). Retry in a few minutes.",
        ));
    }
    let parsed: Vec<EconomicCalendarEvent> = serde_json::from_str(trimmed)
        .map_err(|e| ApiError::new("ECON_PARSE_ERR", format!("Invalid calendar JSON: {e}")))?;
    Ok(parsed)
}

fn fetch_url_text(url: &str) -> Result<String, ApiError> {
    let mut cmd = Command::new("curl.exe");
    cmd.args([
        "-sSL",
        "--fail-with-body",
        "--max-time",
        "10",
        "-H",
        "Accept: application/json",
        "-H",
        "User-Agent: VEXEL-Terminal/0.1",
        url,
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = cmd
        .output()
        .map_err(|e| ApiError::new("ECON_HTTP_ERR", format!("Could not invoke curl.exe: {e}")))?;
    let body = String::from_utf8_lossy(&output.stdout).into_owned();
    if !output.status.success() && body.trim().is_empty() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(ApiError::new(
            "ECON_HTTP_ERR",
            if stderr.is_empty() { "Failed fetching ForexFactory calendar feed.".into() } else { stderr },
        ));
    }
    Ok(body)
}

pub fn load_economic_calendar(week: &str, force: bool) -> Result<EconomicCalendarResponse, ApiError> {
    let (week_key, url) = feed_url(week);

    if let Ok(guard) = cache_map().lock() {
        if let Some(entry) = guard.get(week_key) {
            let age = entry.fetched_at.elapsed();
            if !force && age < CACHE_TTL {
                return Ok(EconomicCalendarResponse {
                    week: week_key.into(),
                    source: "ForexFactory (FairEconomy JSON)".into(),
                    fetched_at_ms: entry.fetched_at_ms,
                    cached: true,
                    notice: None,
                    events: entry.events.clone(),
                });
            }
            if force && age < FORCE_COOLDOWN {
                let wait_s = (FORCE_COOLDOWN - age).as_secs().max(1);
                return Ok(EconomicCalendarResponse {
                    week: week_key.into(),
                    source: "ForexFactory (FairEconomy JSON)".into(),
                    fetched_at_ms: entry.fetched_at_ms,
                    cached: true,
                    notice: Some(format!("Using cached feed (refresh available in {wait_s}s to stay within FF rate limit).")),
                    events: entry.events.clone(),
                });
            }
        }
    }

    match fetch_url_text(url).and_then(|raw| parse_forexfactory_json(&raw)) {
        Ok(events) => {
            let fetched_at_ms = now_epoch_ms();
            if let Ok(mut guard) = cache_map().lock() {
                guard.insert(week_key.into(), CacheEntry { events: events.clone(), fetched_at: Instant::now(), fetched_at_ms });
            }
            Ok(EconomicCalendarResponse {
                week: week_key.into(),
                source: "ForexFactory (FairEconomy JSON)".into(),
                fetched_at_ms,
                cached: false,
                notice: None,
                events,
            })
        }
        Err(err) => {
            if let Ok(guard) = cache_map().lock() {
                if let Some(entry) = guard.get(week_key) {
                    return Ok(EconomicCalendarResponse {
                        week: week_key.into(),
                        source: "ForexFactory (FairEconomy JSON)".into(),
                        fetched_at_ms: entry.fetched_at_ms,
                        cached: true,
                        notice: Some(format!("{} Showing cached snapshot.", err.message)),
                        events: entry.events.clone(),
                    });
                }
            }
            Err(err)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_forexfactory_json_events() {
        let sample = r#"[{"title":"Non-Farm Employment Change","country":"USD","date":"2026-12-04T08:30:00-05:00","impact":"High","forecast":"185K","previous":"175K"}]"#;
        let events = parse_forexfactory_json(sample).expect("valid json");
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].country, "USD");
        assert_eq!(events[0].impact, "High");
        assert_eq!(events[0].forecast, "185K");
    }

    #[test]
    fn detects_rate_limit_html_body() {
        let html = "<html><body>Request Denied - rate limit exceeded</body></html>";
        let err = parse_forexfactory_json(html).expect_err("should reject html");
        assert_eq!(err.code, "ECON_RATE_LIMITED");
    }
}
