/// Pure symbol specification, timeframe normalization, and RFC-3339 timestamp utilities.

pub fn strip_broker_suffix(raw: &str) -> String {
    let mut s = raw.trim().to_ascii_uppercase();
    for suffix in [".RAW", ".PRO", ".CASH", ".ECN", ".R", "_I", "MICRO", "CASH", "#", "."] {
        if let Some(stripped) = s.strip_suffix(suffix) {
            if !stripped.is_empty() {
                s = stripped.to_string();
            }
        }
    }
    if s.len() == 7 && (s.ends_with('M') || s.ends_with('C')) && s[..6].chars().all(|c| c.is_ascii_alphabetic()) {
        s.truncate(6);
    }
    s
}

pub fn symbol_precision(symbol: &str) -> u32 {
    let base = strip_broker_suffix(symbol);
    if base.starts_with("XAU") || base.starts_with("GOLD") || base.starts_with("BTC") || base.starts_with("ETH")
        || base.contains("OIL") || base.starts_with("WTI") || base.starts_with("BRENT")
    {
        return 2;
    }
    if base.starts_with("XAG") || base.starts_with("SILVER") {
        return 3;
    }
    if base.starts_with("JP225") || base.starts_with("NK225") || base.starts_with("NIKKEI") {
        return 0;
    }
    if base.starts_with("NAS100") || base.starts_with("US100") || base.starts_with("USTEC") || base.starts_with("NDX")
        || base.starts_with("US30") || base.starts_with("DJ30") || base.starts_with("US500") || base.starts_with("SPX")
        || base.starts_with("GER40") || base.starts_with("DE40") || base.starts_with("DAX") || base.starts_with("UK100")
    {
        return 1;
    }
    if base.len() == 6 && base.chars().all(|c| c.is_ascii_alphabetic()) {
        return if base.ends_with("JPY") { 3 } else { 5 };
    }
    2
}

pub fn symbol_pip_size(symbol: &str) -> f64 {
    let base = strip_broker_suffix(symbol);
    if base.starts_with("XAU") || base.starts_with("GOLD") {
        return 0.1;
    }
    if base.starts_with("XAG") || base.starts_with("SILVER") || base.contains("OIL")
        || base.starts_with("WTI") || base.starts_with("BRENT")
    {
        return 0.01;
    }
    if base.starts_with("NAS100") || base.starts_with("US100") || base.starts_with("USTEC") || base.starts_with("US30")
        || base.starts_with("US500") || base.starts_with("SPX") || base.starts_with("GER40") || base.starts_with("UK100")
        || base.starts_with("JP225") || base.starts_with("BTC") || base.starts_with("ETH")
    {
        return 1.0;
    }
    if base.len() == 6 && base.chars().all(|c| c.is_ascii_alphabetic()) {
        return if base.ends_with("JPY") { 0.01 } else { 0.0001 };
    }
    0.1
}

/// Currencies whose high-impact macro releases directly move `symbol`.
pub fn symbol_currencies(symbol: &str) -> Vec<String> {
    let base = strip_broker_suffix(symbol);
    if base.is_empty() { return Vec::new(); }
    if base.starts_with("GER40") || base.starts_with("DE40") || base.starts_with("DAX") { return vec!["EUR".into()]; }
    if base.starts_with("UK100") || base.starts_with("FTSE") { return vec!["GBP".into()]; }
    if base.starts_with("JP225") || base.starts_with("NK225") || base.starts_with("NIKKEI") { return vec!["JPY".into()]; }
    const USD_ASSETS: [&str; 22] = [
        "XAU", "GOLD", "XAG", "SILVER", "WTI", "BRENT", "XTI", "XBR", "NAS100", "US100",
        "USTEC", "NDX", "US30", "DJ30", "WS30", "US500", "SPX", "SP500", "BTC", "BITCOIN", "ETH", "SOL",
    ];
    if base.contains("OIL") || USD_ASSETS.iter().any(|p| base.starts_with(p)) {
        return vec!["USD".into()];
    }
    if base.len() == 6 && base.chars().all(|c| c.is_ascii_alphabetic()) {
        let c1 = base[..3].to_string();
        let c2 = base[3..6].to_string();
        return if c1 == c2 { vec![c1] } else { vec![c1, c2] };
    }
    Vec::new()
}

pub fn normalize_timeframe(raw: &str) -> &'static str {
    let trimmed = raw.trim();
    if trimmed == "1M" {
        return "1M";
    }
    match trimmed.to_ascii_uppercase().as_str() {
        "1M" | "M1" => "1m",
        "2M" | "M2" => "2m",
        "3M" | "M3" => "3m",
        "4M" | "M4" => "4m",
        "5M" | "M5" => "5m",
        "6M" | "M6" => "6m",
        "10M" | "M10" => "10m",
        "12M" | "M12" => "12m",
        "15M" | "M15" => "15m",
        "20M" | "M20" => "20m",
        "30M" | "M30" => "30m",
        "45M" | "M45" => "45m",
        "1H" | "H1" => "1H",
        "2H" | "H2" => "2H",
        "3H" | "H3" => "3H",
        "4H" | "H4" => "4H",
        "6H" | "H6" => "6H",
        "8H" | "H8" => "8H",
        "12H" | "H12" => "12H",
        "1D" | "D1" => "1D",
        "1W" | "W1" => "1W",
        "MN1" | "MN" | "1MO" => "1M",
        _ => "15m",
    }
}

pub fn timeframe_seconds(tf: &str) -> i64 {
    let s = tf.trim();
    if s == "1M" || s.eq_ignore_ascii_case("MN1") || s.eq_ignore_ascii_case("MN") {
        return 2_592_000;
    }
    if let Some(unit) = s.chars().last() {
        if let Ok(n) = s[..s.len() - unit.len_utf8()].parse::<i64>() {
            if n > 0 {
                return match unit {
                    'm' => n * 60,
                    'h' | 'H' => n * 3_600,
                    'd' | 'D' => n * 86_400,
                    'w' | 'W' => n * 604_800,
                    'M' => n * 2_592_000,
                    _ => 900,
                };
            }
        }
    }
    match normalize_timeframe(tf) {
        "1m" => 60, "2m" => 120, "3m" => 180, "4m" => 240, "5m" => 300,
        "6m" => 360, "10m" => 600, "12m" => 720, "15m" => 900, "20m" => 1_200,
        "30m" => 1_800, "45m" => 2_700, "1H" => 3_600, "2H" => 7_200, "3H" => 10_800,
        "4H" => 14_400, "6H" => 21_600, "8H" => 28_800, "12H" => 43_200,
        "1D" => 86_400, "1W" => 604_800, "1M" => 2_592_000,
        _ => 900,
    }
}

/// Parses ISO-8601 / RFC-3339 timestamps (e.g. `2026-12-04T08:30:00-05:00` or `...Z`) into UTC seconds.
pub fn parse_iso_to_unix_secs(iso: &str) -> Option<i64> {
    let s = iso.trim();
    if s.len() < 19 { return None; }
    let year: i64 = s.get(0..4)?.parse().ok()?;
    let month: u32 = s.get(5..7)?.parse().ok()?;
    let day: u32 = s.get(8..10)?.parse().ok()?;
    let hour: i64 = s.get(11..13)?.parse().ok()?;
    let min: i64 = s.get(14..16)?.parse().ok()?;
    let sec: i64 = s.get(17..19)?.parse().ok()?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || min > 59 || sec > 59 {
        return None;
    }
    let y = year - i64::from(month <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = month as u64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + day as u64 - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe as i64 - 719_468;
    let mut unix = days * 86_400 + hour * 3_600 + min * 60 + sec;

    let tz = &s[19..];
    let tz = if let Some(rest) = tz.strip_prefix('.') {
        rest.trim_start_matches(|c: char| c.is_ascii_digit())
    } else {
        tz
    };
    if let Some(rest) = tz.strip_prefix('+').or_else(|| tz.strip_prefix('-')) {
        let sign = if tz.starts_with('-') { -1 } else { 1 };
        let off_h: i64 = rest.get(0..2)?.parse().ok()?;
        let off_m: i64 = rest.get(3..5).or_else(|| rest.get(2..4)).and_then(|v| v.parse().ok()).unwrap_or(0);
        unix -= sign * (off_h * 3_600 + off_m * 60);
    }
    Some(unix)
}
