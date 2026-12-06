use std::collections::HashSet;
use std::path::{Path, PathBuf};
use crate::adapters::mt5_discovery::read_mt5_text_file;

fn resolve_active_profile_dir(data_dir: &Path) -> Option<PathBuf> {
    let charts_root = data_dir.join("MQL5").join("Profiles").join("Charts");
    if !charts_root.is_dir() {
        return None;
    }
    let profile_name = read_mt5_text_file(&charts_root.join("lastprofile.ini"))
        .and_then(|s| s.lines().map(str::trim).find(|l| !l.is_empty()).map(str::to_string))
        .unwrap_or_else(|| "Default".to_string());
    let dir = charts_root.join(&profile_name);
    if dir.is_dir() { Some(dir) } else {
        let fallback = charts_root.join("Default");
        fallback.is_dir().then_some(fallback)
    }
}

/// Returns `true` only for blank MT5 chart files matching the `[StartUp]` bridge chart
/// (`symbol`, minute `period_size`) with zero drawings, zero non-Main indicators, and
/// no third-party experts. User charts with drawings/indicators/other symbols are preserved.
pub fn is_blank_startup_bridge_chart(content: &str, symbol: &str, period_minutes: u32) -> bool {
    let mut found_symbol = false;
    let mut found_period_type = false;
    let mut found_period_size = false;
    let mut in_indicator = false;
    let mut in_expert = false;

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() { continue; }
        let lower = line.to_ascii_lowercase();
        if lower == "<object>" { return false; }
        if lower == "<indicator>" { in_indicator = true; continue; }
        if lower == "</indicator>" { in_indicator = false; continue; }
        if lower == "<expert>" { in_expert = true; continue; }
        if lower == "</expert>" { in_expert = false; continue; }

        if let Some((k, v)) = line.split_once('=') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim();
            if in_indicator {
                if key == "name" && !val.is_empty() && !val.eq_ignore_ascii_case("main") {
                    return false;
                }
                continue;
            }
            if in_expert {
                if key == "name" && !val.is_empty() && !val.eq_ignore_ascii_case("vexelbridge") {
                    return false;
                }
                continue;
            }
            match key.as_str() {
                "symbol" => {
                    if !val.eq_ignore_ascii_case(symbol) { return false; }
                    found_symbol = true;
                }
                "period_type" => {
                    if val != "0" { return false; }
                    found_period_type = true;
                }
                "period_size" => {
                    if val.parse::<u32>().ok() != Some(period_minutes) { return false; }
                    found_period_size = true;
                }
                "objects" => {
                    if val.parse::<u32>().unwrap_or(1) > 0 { return false; }
                }
                _ => {}
            }
        }
    }

    found_symbol && found_period_type && found_period_size
}

fn write_utf16le_bom(path: &Path, text: &str) {
    let mut bytes = Vec::with_capacity(2 + text.len() * 2);
    bytes.extend_from_slice(&[0xFF, 0xFE]);
    for u in text.encode_utf16() {
        bytes.extend_from_slice(&u.to_le_bytes());
    }
    let _ = std::fs::write(path, bytes);
}

/// Removes blank Vexel `[StartUp]` bridge charts from the active MT5 chart profile
/// so repeated launches do not accumulate duplicate `EURUSD,M15` windows.
pub fn prune_startup_bridge_charts(data_dir: &Path, symbol: &str, period_minutes: u32) -> usize {
    let Some(profile_dir) = resolve_active_profile_dir(data_dir) else { return 0; };
    let Ok(entries) = std::fs::read_dir(&profile_dir) else { return 0; };

    let mut removed: HashSet<String> = HashSet::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() { continue; }
        let Some(fname) = path.file_name().and_then(|s| s.to_str()) else { continue; };
        let lower = fname.to_ascii_lowercase();
        if !lower.starts_with("chart") || !lower.ends_with(".chr") { continue; }
        let Some(content) = read_mt5_text_file(&path) else { continue; };
        if is_blank_startup_bridge_chart(&content, symbol, period_minutes) {
            if std::fs::remove_file(&path).is_ok() {
                removed.insert(lower);
            }
        }
    }

    if removed.is_empty() { return 0; }

    let order_path = profile_dir.join("order.wnd");
    if let Some(order_txt) = read_mt5_text_file(&order_path) {
        let kept: Vec<&str> = order_txt
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !removed.contains(&l.to_ascii_lowercase()))
            .collect();
        let next = if kept.is_empty() { String::new() } else { format!("{}\r\n", kept.join("\r\n")) };
        write_utf16le_bom(&order_path, &next);
    }

    removed.len()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unique_tmp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("vexel_profile_test_{name}_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn prunes_only_blank_startup_bridge_charts_and_preserves_user_charts() {
        let root = unique_tmp_dir("prune");
        let def = root.join("MQL5").join("Profiles").join("Charts").join("Default");
        std::fs::create_dir_all(&def).unwrap();

        let gold = "<chart>\r\nsymbol=GOLD\r\nperiod_type=0\r\nperiod_size=5\r\n<window>\r\nobjects=0\r\n</window>\r\n</chart>\r\n";
        let blank1 = "<chart>\r\nsymbol=EURUSD\r\nperiod_type=0\r\nperiod_size=15\r\n<window>\r\nobjects=0\r\n<indicator>\r\nname=Main\r\n</indicator>\r\n</window>\r\n</chart>\r\n";
        let blank2 = "<chart>\r\nsymbol=EURUSD\r\nperiod_type=0\r\nperiod_size=15\r\nwindows_total=0\r\n</chart>\r\n";
        let with_obj = "<chart>\r\nsymbol=EURUSD\r\nperiod_type=0\r\nperiod_size=15\r\n<window>\r\nobjects=1\r\n<object>\r\ntype=1\r\n</object>\r\n</window>\r\n</chart>\r\n";
        let with_ind = "<chart>\r\nsymbol=EURUSD\r\nperiod_type=0\r\nperiod_size=15\r\n<window>\r\nobjects=0\r\n<indicator>\r\nname=RSI\r\n</indicator>\r\n</window>\r\n</chart>\r\n";

        write_utf16le_bom(&def.join("chart01.chr"), gold);
        write_utf16le_bom(&def.join("chart02.chr"), blank1);
        write_utf16le_bom(&def.join("chart03.chr"), blank2);
        write_utf16le_bom(&def.join("chart04.chr"), with_obj);
        write_utf16le_bom(&def.join("chart05.chr"), with_ind);
        write_utf16le_bom(&def.join("order.wnd"), "chart05.chr\r\nchart04.chr\r\nchart03.chr\r\nchart02.chr\r\nchart01.chr\r\n");

        let count = prune_startup_bridge_charts(&root, "EURUSD", 15);
        assert_eq!(count, 2);
        assert!(def.join("chart01.chr").exists());
        assert!(!def.join("chart02.chr").exists());
        assert!(!def.join("chart03.chr").exists());
        assert!(def.join("chart04.chr").exists());
        assert!(def.join("chart05.chr").exists());

        let order = read_mt5_text_file(&def.join("order.wnd")).unwrap();
        let lines: Vec<&str> = order.lines().collect();
        assert_eq!(lines, vec!["chart05.chr", "chart04.chr", "chart01.chr"]);

        let _ = std::fs::remove_dir_all(&root);
    }
}
