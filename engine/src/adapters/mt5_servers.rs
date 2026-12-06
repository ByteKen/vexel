use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use crate::adapters::mt5_discovery::read_mt5_text_file;

const MAX_DETECTED_SERVERS: usize = 120;
const MAX_DAT_BYTES: u64 = 16 * 1024 * 1024;
const IGNORED_BASE_DIRS: &[&str] = &[
    "default", "custom", "logs", "cache", "signals", "calendar", "news", "mail",
    "market", "community", "vps", "mql5", "temp", "tmp",
];

const SERVER_SUFFIX_HINTS: &[&str] = &[
    "demo", "live", "real", "mt5", "server", "trade", "trial", "ecn", "pro", "raw",
    "standard", "cent", "contest", "funded", "prime", "zero", "global", "hedge",
    "netting", "markets", "capital", "trading", "broker", "classic", "vip", "micro",
    "uk", "eu", "sc", "au", "us", "sg", "cy", "int", "intl", "svg", "mu", "za",
];

const REJECT_SUBSTRINGS: &[&str] = &[
    "http", "www.", ".com", ".net", ".org", ".dll", ".exe", ".dat", ".ini", ".log",
    ".mq", ".ex5", ".srv", ".png", ".ico", ".zip", "microsoft", "windows", "mozilla",
    "utf-", "iso-", "content-", "accept-", "user-agent", "metaquotes-software",
    "x86", "x64", "sha-", "rsa-", "tls-", "ssl-", "aes-",
];

fn push_unique(out: &mut Vec<String>, seen: &mut HashSet<String>, raw: &str) {
    if out.len() >= MAX_DETECTED_SERVERS {
        return;
    }
    let trimmed = raw.trim();
    if trimmed.len() < 3 || trimmed.len() > 64 {
        return;
    }
    let key = trimmed.to_ascii_lowercase();
    if seen.insert(key) {
        out.push(trimmed.to_string());
    }
}

fn scan_bases_dir(data_dir: &Path, out: &mut Vec<String>, seen: &mut HashSet<String>) {
    let Ok(entries) = std::fs::read_dir(data_dir.join("bases")) else {
        return;
    };
    let mut dirs: Vec<(SystemTime, String)> = entries
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if !p.is_dir() {
                return None;
            }
            let name = e.file_name().to_str()?.trim().to_string();
            if name.is_empty() || IGNORED_BASE_DIRS.iter().any(|ig| name.eq_ignore_ascii_case(ig)) {
                return None;
            }
            let modified = std::fs::metadata(&p)
                .and_then(|m| m.modified())
                .unwrap_or(SystemTime::UNIX_EPOCH);
            Some((modified, name))
        })
        .collect();
    dirs.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    for (_, name) in dirs {
        push_unique(out, seen, &name);
    }
}

pub fn is_likely_mt5_server_name(cand: &str) -> bool {
    let len = cand.len();
    if !(5..=48).contains(&len) || !cand.contains('-') || cand.contains("  ") || cand.contains("--") {
        return false;
    }
    let bytes = cand.as_bytes();
    if !bytes[0].is_ascii_alphabetic() || !bytes[len - 1].is_ascii_alphanumeric() {
        return false;
    }
    if !bytes
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b' ' | b'_' | b'.'))
    {
        return false;
    }
    let lower = cand.to_ascii_lowercase();
    if REJECT_SUBSTRINGS.iter().any(|bad| lower.contains(bad)) {
        return false;
    }
    let Some((prefix, suffix)) = lower.split_once('-') else {
        return false;
    };
    if prefix.len() < 2 || suffix.is_empty() || prefix.contains(' ') {
        return false;
    }
    let has_hint = SERVER_SUFFIX_HINTS.iter().any(|h| suffix.contains(h));
    let trailing_server_num = suffix.len() <= 4 && suffix.bytes().all(|b| b.is_ascii_digit());
    has_hint || trailing_server_num
}

/// Extracts UTF-16LE null-terminated server names stored inside MT5's `config/servers.dat`.
pub fn extract_servers_from_dat(bytes: &[u8]) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut cur = String::new();

    for offset in 0..=1 {
        cur.clear();
        for chunk in bytes.get(offset..).unwrap_or(&[]).chunks_exact(2) {
            let code = u16::from_le_bytes([chunk[0], chunk[1]]);
            if (0x20..=0x7E).contains(&code) {
                if cur.len() <= 52 {
                    cur.push(code as u8 as char);
                }
            } else {
                if code == 0 && is_likely_mt5_server_name(cur.trim()) {
                    push_unique(&mut out, &mut seen, cur.trim());
                }
                cur.clear();
            }
        }
    }
    out
}

/// Extracts quoted server names from MT5 terminal log lines such as
/// `authorized on 'XMGlobal-MT5 5'` or `authorization on 'FTMO-Demo' failed`.
pub fn extract_servers_from_log_text(content: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for line in content.lines().rev() {
        let lower = line.to_ascii_lowercase();
        let marker = if let Some(i) = lower.find("authorized on '") {
            Some(i + "authorized on '".len())
        } else if let Some(i) = lower.find("authorization on '") {
            Some(i + "authorization on '".len())
        } else {
            lower.find("connected to '").map(|i| i + "connected to '".len())
        };
        if let Some(start) = marker {
            if let Some(rest) = line.get(start..) {
                if let Some(end) = rest.find('\'') {
                    let server = rest[..end].trim();
                    if !server.is_empty() && !server.contains(':') {
                        push_unique(&mut out, &mut seen, server);
                    }
                }
            }
        }
    }
    out
}

fn scan_recent_logs(data_dir: &Path, out: &mut Vec<String>, seen: &mut HashSet<String>) {
    let Ok(entries) = std::fs::read_dir(data_dir.join("logs")) else {
        return;
    };
    let mut files: Vec<(SystemTime, PathBuf)> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("log"))
        .map(|p| {
            let m = std::fs::metadata(&p)
                .and_then(|md| md.modified())
                .unwrap_or(SystemTime::UNIX_EPOCH);
            (m, p)
        })
        .collect();
    files.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in files.into_iter().take(3) {
        if let Some(text) = read_mt5_text_file(&path) {
            for srv in extract_servers_from_log_text(&text) {
                push_unique(out, seen, &srv);
            }
        }
    }
}

/// Discovers known broker servers from the active MT5 data directory (`common.ini`,
/// `bases/`, `config/servers.dat`, recent `logs/`) plus sibling MT5 terminal `bases/`.
pub fn discover_known_servers(data_dir: &Path, saved_server: Option<&str>) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    if let Some(srv) = saved_server {
        push_unique(&mut out, &mut seen, srv);
    }
    scan_bases_dir(data_dir, &mut out, &mut seen);
    scan_recent_logs(data_dir, &mut out, &mut seen);

    let dat_path = data_dir.join("config").join("servers.dat");
    if let Ok(meta) = std::fs::metadata(&dat_path) {
        if meta.len() <= MAX_DAT_BYTES {
            if let Ok(bytes) = std::fs::read(&dat_path) {
                for srv in extract_servers_from_dat(&bytes) {
                    push_unique(&mut out, &mut seen, &srv);
                }
            }
        }
    }

    if let Some(appdata) = std::env::var_os("APPDATA") {
        let root = PathBuf::from(appdata).join("MetaQuotes").join("Terminal");
        if let Ok(entries) = std::fs::read_dir(root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() && p != data_dir {
                    scan_bases_dir(&p, &mut out, &mut seen);
                }
            }
        }
    }

    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utf16le_nul(s: &str) -> Vec<u8> {
        let mut v = Vec::new();
        for u in s.encode_utf16() {
            v.extend_from_slice(&u.to_le_bytes());
        }
        v.extend_from_slice(&[0, 0]);
        v
    }

    #[test]
    fn extracts_valid_utf16_servers_and_filters_binary_noise() {
        let mut blob = vec![0xAA, 0x01, 0x00, 0x00];
        blob.extend(utf16le_nul("XMGlobal-MT5 5"));
        blob.extend(&[0x13, 0x00, 0x99, 0x00]);
        blob.extend(utf16le_nul("https://broker-demo.com"));
        blob.extend(utf16le_nul("ICMarketsSC-Live01"));
        blob.extend(utf16le_nul("FTMO-Demo"));
        blob.extend(utf16le_nul("UTF-8"));
        blob.extend(utf16le_nul("kernel32-live.dll"));

        let found = extract_servers_from_dat(&blob);
        assert_eq!(found, vec!["XMGlobal-MT5 5", "ICMarketsSC-Live01", "FTMO-Demo"]);
    }

    #[test]
    fn extracts_servers_from_mt5_auth_logs() {
        let log = "\
            0\t12:00:01\tNetwork\t'10000002': authorization on 'FTMO-Demo' failed (Invalid account)\n\
            0\t12:01:12\tNetwork\t'10000001': authorized on 'XMGlobal-MT5 5' through Access Point\n";
        let found = extract_servers_from_log_text(log);
        assert_eq!(found, vec!["XMGlobal-MT5 5", "FTMO-Demo"]);
    }
}
