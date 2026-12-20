use std::collections::HashSet;
use std::path::{Path, PathBuf};
use crate::adapters::mt5_scanner::{discover_extra_mt5_exes, push_unique_exe, scan_directory_default};
use crate::adapters::mt5_servers::discover_known_servers;
use crate::domain::market::ApiError;
use crate::domain::supervisor::Mt5TerminalInfo;

#[cfg(windows)]
const CANDIDATE_PATHS: &[&str] = &[
    r"C:\Program Files\MetaTrader 5\terminal64.exe",
    r"C:\Program Files\MetaTrader 5 IC Markets Global\terminal64.exe",
    r"C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe",
];

#[cfg(windows)]
fn normalize_dir(path: &Path) -> String {
    path.to_string_lossy().trim_end_matches(['\\', '/']).to_ascii_lowercase()
}

fn strip_matching_quotes(s: &str) -> &str {
    let b = s.as_bytes();
    if b.len() >= 2 && ((b[0] == b'"' && b[b.len() - 1] == b'"') || (b[0] == b'\'' && b[b.len() - 1] == b'\'')) {
        &s[1..s.len() - 1]
    } else {
        s
    }
}

fn expand_user_path_with(raw: &str, home: Option<&Path>) -> PathBuf {
    let clean = strip_matching_quotes(raw.trim()).trim();
    if clean.is_empty() { return PathBuf::new(); }
    if let Some(h) = home {
        if clean == "~" { return h.to_path_buf(); }
        if let Some(rest) = clean.strip_prefix("~/").or_else(|| clean.strip_prefix("~\\")) {
            let rel = rest.trim_start_matches(['/', '\\']);
            return if rel.is_empty() { h.to_path_buf() } else { h.join(rel) };
        }
    }
    PathBuf::from(clean)
}

/// Trims whitespace, strips matching wrapping `'...'` or `"..."` quotes, and expands
/// leading `~`, `~/`, or `~\` via `HOME` / `USERPROFILE`.
pub fn expand_user_path(raw: &str) -> PathBuf {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    expand_user_path_with(raw, home.as_deref())
}

pub fn read_mt5_text_file(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let u16s: Vec<u16> = bytes[2..].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        return Some(String::from_utf16_lossy(&u16s));
    }
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn read_saved_account(data_dir: &Path) -> (Option<String>, Option<String>) {
    let Some(content) = read_mt5_text_file(&data_dir.join("config").join("common.ini")) else {
        return (None, None);
    };
    let (mut in_common, mut login, mut server) = (false, None, None);
    for raw in content.lines() {
        let line = raw.trim();
        if line.starts_with('[') { in_common = line.eq_ignore_ascii_case("[Common]"); continue; }
        if !in_common { continue; }
        if let Some(v) = line.strip_prefix("Login=") {
            let t = v.trim();
            if !t.is_empty() && t != "0" { login = Some(t.to_string()); }
        } else if let Some(v) = line.strip_prefix("Server=") {
            let t = v.trim();
            if !t.is_empty() { server = Some(t.to_string()); }
        }
    }
    (login, server)
}

pub fn resolve_data_dir(terminal_exe: &Path) -> Option<PathBuf> {
    let install_dir = terminal_exe.parent()?;
    if install_dir.join("MQL5").is_dir() { return Some(install_dir.to_path_buf()); }
    #[cfg(not(windows))]
    if let Some(wine_dir) = crate::adapters::mt5_wine::resolve_wine_data_dir(terminal_exe) {
        return Some(wine_dir);
    }
    #[cfg(windows)]
    {
        let base = PathBuf::from(std::env::var_os("APPDATA")?).join("MetaQuotes").join("Terminal");
        let target_norm = normalize_dir(install_dir);
        for entry in std::fs::read_dir(base).ok()?.flatten() {
            let dir = entry.path();
            if !dir.is_dir() { continue; }
            if let Some(origin) = read_mt5_text_file(&dir.join("origin.txt")) {
                if normalize_dir(Path::new(origin.trim())) == target_norm { return Some(dir); }
            }
        }
    }
    None
}

pub fn inspect_mt5_executable(exe: &Path) -> Mt5TerminalInfo {
    let install_dir = exe.parent();
    let is_portable = install_dir.map(|d| d.join("MQL5").is_dir()).unwrap_or(false);
    let metaeditor_path = install_dir
        .and_then(|d| ["metaeditor64.exe", "MetaEditor64.exe"].into_iter().map(|n| d.join(n)).find(|p| p.is_file()))
        .map(|p| p.to_string_lossy().into_owned());
    let data_dir = resolve_data_dir(exe);
    let ea_installed = data_dir.as_ref().map(|d| d.join("MQL5").join("Experts").join("VexelBridge.ex5").exists()).unwrap_or(false);
    let (saved_login, saved_server) = data_dir.as_ref().map(|d| read_saved_account(d)).unwrap_or((None, None));
    let known_servers = data_dir.as_ref().map(|d| discover_known_servers(d, saved_server.as_deref())).unwrap_or_default();
    Mt5TerminalInfo {
        executable_path: exe.to_string_lossy().into_owned(),
        metaeditor_path,
        is_portable,
        data_dir: data_dir.map(|d| d.to_string_lossy().into_owned()),
        ea_installed,
        detected: true,
        saved_login,
        saved_server,
        known_servers,
    }
}

pub fn discover_mt5_terminals_with_roots(custom_roots: &[PathBuf]) -> Vec<Mt5TerminalInfo> {
    let mut exe_paths: Vec<PathBuf> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for exe in discover_extra_mt5_exes(custom_roots) {
        push_unique_exe(&mut exe_paths, &mut seen, exe);
    }
    #[cfg(windows)]
    for cand in CANDIDATE_PATHS {
        push_unique_exe(&mut exe_paths, &mut seen, PathBuf::from(cand));
    }
    exe_paths.iter().map(|exe| inspect_mt5_executable(exe)).collect()
}

pub fn discover_mt5_terminals() -> Vec<Mt5TerminalInfo> {
    discover_mt5_terminals_with_roots(&[])
}

pub fn scan_mt5_folder_path(folder_path: &str) -> Result<Vec<Mt5TerminalInfo>, ApiError> {
    let root = expand_user_path(folder_path);
    if root.as_os_str().is_empty() {
        return Err(ApiError::new("INVALID_PATH", "Enter or select a MetaTrader 5 folder path."));
    }
    if !root.exists() {
        return Err(ApiError::new("FOLDER_NOT_FOUND", format!("Path does not exist: {}", root.display())));
    }
    let exes = scan_directory_default(&root);
    Ok(exes.iter().map(|p| inspect_mt5_executable(p)).collect())
}

fn locate_bundled_ea(filename: &str) -> Option<PathBuf> {
    let mut candidates = vec![PathBuf::from("bridge").join(filename), PathBuf::from("..").join("bridge").join(filename)];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("bridge").join(filename));
            candidates.push(dir.join("resources").join("bridge").join(filename));
            if let Some(parent) = dir.parent() {
                candidates.push(parent.join("Resources").join("bridge").join(filename));
                candidates.push(parent.join("lib").join("Vexel").join("bridge").join(filename));
                candidates.push(parent.join("lib").join("vexel").join("bridge").join(filename));
                candidates.push(parent.join("share").join("vexel").join("bridge").join(filename));
            }
        }
    }
    candidates.into_iter().find(|p| p.exists())
}

fn files_have_same_bytes(a: &Path, b: &Path) -> bool {
    let (Ok(ma), Ok(mb)) = (std::fs::metadata(a), std::fs::metadata(b)) else { return false };
    if ma.len() != mb.len() { return false; }
    matches!((std::fs::read(a), std::fs::read(b)), (Ok(ba), Ok(bb)) if ba == bb)
}

pub fn install_ea_into_terminal(terminal_exe_path: &str) -> Result<String, ApiError> {
    let exe = expand_user_path(terminal_exe_path);
    if exe.as_os_str().is_empty() || !exe.exists() {
        return Err(ApiError::new("MT5_NOT_FOUND", format!("MetaTrader 5 not found at {}", exe.display())));
    }
    let data_dir = resolve_data_dir(&exe).ok_or_else(|| {
        ApiError::new("MT5_DATA_DIR_NOT_FOUND", "Could not locate MT5 AppData folder (open MT5 once to initialize MQL5\\Experts).")
    })?;
    let experts_dir = data_dir.join("MQL5").join("Experts");
    std::fs::create_dir_all(&experts_dir)
        .map_err(|e| ApiError::new("EA_DIR_ERROR", format!("Cannot create Experts folder: {e}")))?;
    if let Some(src_mq5) = locate_bundled_ea("VexelBridge.mq5") {
        let dst_mq5 = experts_dir.join("VexelBridge.mq5");
        if !files_have_same_bytes(&src_mq5, &dst_mq5) { let _ = std::fs::copy(&src_mq5, dst_mq5); }
    }
    let dst_ex5 = experts_dir.join("VexelBridge.ex5");
    if let Some(src_ex5) = locate_bundled_ea("VexelBridge.ex5") {
        if !files_have_same_bytes(&src_ex5, &dst_ex5) {
            std::fs::copy(&src_ex5, &dst_ex5)
                .map_err(|e| ApiError::new("EA_COPY_ERROR", format!("Failed copying VexelBridge.ex5: {e}")))?;
        }
        return Ok(dst_ex5.to_string_lossy().into_owned());
    }
    Err(ApiError::new(
        "EA_BINARY_MISSING",
        "Bundled bridge/VexelBridge.ex5 was not found. Compile bridge/VexelBridge.mq5 in MetaEditor64 first.",
    ))
}

/// Writes an optional `MQL5\Presets\VexelBridge.set` so explicit TCP/Pipe mode
/// carries cleanly into `[StartUp] ExpertParameters=VexelBridge.set`.
pub fn write_ea_transport_preset(data_dir: &Path, transport_enum: u8) -> Option<String> {
    let presets = data_dir.join("MQL5").join("Presets");
    std::fs::create_dir_all(&presets).ok()?;
    std::fs::write(presets.join("VexelBridge.set"), format!("InpTransport={transport_enum}\r\n").as_bytes()).ok()?;
    Some("VexelBridge.set".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_tilde_and_strips_matching_wrapping_quotes() {
        let home = Path::new("/Users/trader");
        assert_eq!(expand_user_path_with("~", Some(home)), PathBuf::from("/Users/trader"));
        assert_eq!(
            expand_user_path_with(" '~/Library/Application Support/MT5' ", Some(home)),
            home.join("Library/Application Support/MT5"),
        );
        assert_eq!(expand_user_path_with("\"~\\MT5\"", Some(home)), home.join("MT5"));
        assert_eq!(expand_user_path_with("~other/mt5", Some(home)), PathBuf::from("~other/mt5"));
        assert_eq!(
            expand_user_path_with("/home/u/PlayOnLinux's virtual drives", Some(home)),
            PathBuf::from("/home/u/PlayOnLinux's virtual drives"),
        );
        assert!(expand_user_path_with("  \"\"  ", Some(home)).as_os_str().is_empty());
    }
}
