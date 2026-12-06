use std::path::{Path, PathBuf};
use std::process::Command;
use crate::domain::market::ApiError;

/// Walks ancestors of a `terminal64.exe` path to locate its enclosing Wine prefix
/// (the parent folder containing `drive_c`).
pub fn detect_wine_prefix(path: &Path) -> Option<PathBuf> {
    let mut cur = if path.is_file() { path.parent() } else { Some(path) };
    while let Some(dir) = cur {
        if dir.file_name().and_then(|n| n.to_str()).map(|n| n.eq_ignore_ascii_case("drive_c")).unwrap_or(false) {
            return dir.parent().map(Path::to_path_buf);
        }
        if dir.join("drive_c").is_dir() {
            return Some(dir.to_path_buf());
        }
        cur = dir.parent();
    }
    None
}

/// Maps a Windows path from MT5's `origin.txt` (e.g. `C:\Program Files\MetaTrader 5`)
/// into a normalized lowercase relative key under `drive_c` for cross-OS matching.
pub fn normalize_wine_origin(raw_origin: &str) -> Option<String> {
    let trimmed = raw_origin.trim().trim_matches('"').replace('\\', "/");
    let rest = if trimmed.len() >= 3 && trimmed.as_bytes()[1] == b':' {
        trimmed[2..].trim_matches('/')
    } else {
        trimmed.trim_matches('/')
    };
    if rest.is_empty() { None } else { Some(rest.to_ascii_lowercase()) }
}

/// Converts a host POSIX path into a Wine Windows path (`C:\...` inside `drive_c`,
/// otherwise `Z:\...`) suitable for MT5 `/config:<path>` arguments.
pub fn to_wine_windows_path(prefix: Option<&Path>, host_path: &Path) -> String {
    if let Some(pref) = prefix {
        let drive_c = pref.join("drive_c");
        if let Ok(rel) = host_path.strip_prefix(&drive_c) {
            let joined = rel.to_string_lossy().replace('/', "\\");
            return format!("C:\\{}", joined.trim_start_matches('\\'));
        }
    }
    let raw = host_path.to_string_lossy().replace('/', "\\");
    format!("Z:\\{}", raw.trim_start_matches('\\'))
}

/// Resolves the MT5 `MetaQuotes/Terminal/<hash>` data directory inside a Wine prefix
/// by checking `<prefix>/drive_c/users/*/AppData/Roaming/MetaQuotes/Terminal/*/origin.txt`.
#[cfg(any(not(windows), test))]
pub fn resolve_wine_data_dir(terminal_exe: &Path) -> Option<PathBuf> {
    use crate::adapters::mt5_discovery::read_mt5_text_file;
    let install_dir = terminal_exe.parent()?;
    let prefix = detect_wine_prefix(install_dir)?;
    let drive_c = prefix.join("drive_c");
    let target_rel = install_dir
        .strip_prefix(&drive_c)
        .ok()?
        .to_string_lossy()
        .replace('\\', "/")
        .trim_matches('/')
        .to_ascii_lowercase();

    let users_dir = drive_c.join("users");
    let mut fallback_dir: Option<PathBuf> = None;
    for user in std::fs::read_dir(users_dir).ok()?.flatten() {
        let term_root = user.path().join("AppData").join("Roaming").join("MetaQuotes").join("Terminal");
        let Ok(entries) = std::fs::read_dir(term_root) else { continue };
        for entry in entries.flatten() {
            let dir = entry.path();
            if !dir.is_dir() { continue; }
            if let Some(origin) = read_mt5_text_file(&dir.join("origin.txt")) {
                if normalize_wine_origin(&origin).as_deref() == Some(target_rel.as_str()) {
                    return Some(dir);
                }
            }
            if fallback_dir.is_none() && dir.join("MQL5").is_dir() {
                fallback_dir = Some(dir);
            }
        }
    }
    fallback_dir
}

#[cfg(not(windows))]
fn candidate_wine_prefixes() -> Vec<PathBuf> {
    let mut prefixes = Vec::new();
    if let Some(wp) = std::env::var_os("WINEPREFIX").filter(|v| !v.is_empty()) {
        prefixes.push(PathBuf::from(wp));
    }
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else {
        return prefixes;
    };

    #[cfg(target_os = "macos")]
    {
        let app_sup = home.join("Library").join("Application Support");
        prefixes.push(app_sup.join("net.metaquotes.wine.metatrader5"));
        prefixes.push(app_sup.join("MetaTrader 5").join("Bottles").join("metatrader5"));
        for parent in [
            app_sup.join("CrossOver").join("Bottles"),
            home.join("Library").join("Containers").join("com.isaacmarovitz.Whisky").join("Bottles"),
        ] {
            if let Ok(rd) = std::fs::read_dir(parent) {
                for entry in rd.flatten() {
                    if entry.path().is_dir() { prefixes.push(entry.path()); }
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        prefixes.push(home.join(".mt5"));
        let share = home.join(".local").join("share");
        for parent in [
            share.join("bottles").join("bottles"),
            home.join(".var/app/com.usebottles.bottles/data/bottles/bottles"),
            share.join("wineprefixes"),
            home.join("PlayOnLinux's virtual drives"),
        ] {
            if let Ok(rd) = std::fs::read_dir(parent) {
                for entry in rd.flatten() {
                    if entry.path().is_dir() { prefixes.push(entry.path()); }
                }
            }
        }
    }

    prefixes.push(home.join(".wine"));
    prefixes
}

#[cfg(not(windows))]
pub fn discover_wine_mt5_exes() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for prefix in candidate_wine_prefixes() {
        let drive_c = prefix.join("drive_c");
        if !drive_c.is_dir() { continue; }
        for pf in ["Program Files", "Program Files (x86)"] {
            let Ok(rd) = std::fs::read_dir(drive_c.join(pf)) else { continue };
            for entry in rd.flatten() {
                let dir = entry.path();
                for name in ["terminal64.exe", "Terminal64.exe"] {
                    let cand = dir.join(name);
                    if cand.is_file() { out.push(cand); }
                }
            }
        }
    }
    out
}

#[cfg(not(windows))]
pub fn locate_wine_binary() -> Option<PathBuf> {
    if let Some(custom) = std::env::var_os("VEXEL_WINE_BIN").filter(|v| !v.is_empty()) {
        let p = PathBuf::from(custom);
        if p.is_file() { return Some(p); }
    }
    let known: &[&str] = &[
        "/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine64",
        "/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine",
        "/Applications/CrossOver.app/Contents/SharedSupport/CrossOver/bin/wine",
        "/opt/homebrew/bin/wine64",
        "/opt/homebrew/bin/wine",
        "/usr/local/bin/wine64",
        "/usr/local/bin/wine",
        "/usr/bin/wine64",
        "/usr/bin/wine",
    ];
    for path in known {
        let p = PathBuf::from(path);
        if p.is_file() { return Some(p); }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for bin in ["wine64", "wine"] {
                let p = dir.join(bin);
                if p.is_file() { return Some(p); }
            }
        }
    }
    None
}

/// Builds the OS-appropriate process command to launch `terminal64.exe` with `/config:<ini>`.
pub fn build_mt5_launch_command(exe: &Path, ini_path: &Path, portable: bool) -> Result<Command, ApiError> {
    #[cfg(windows)]
    {
        let mut cmd = Command::new(exe);
        if portable { cmd.arg("/portable"); }
        cmd.arg(format!("/config:{}", ini_path.to_string_lossy()));
        Ok(cmd)
    }
    #[cfg(not(windows))]
    {
        let wine = locate_wine_binary().ok_or_else(|| {
            ApiError::new(
                "WINE_NOT_FOUND",
                "Wine was not found. Install MetaTrader 5 / Wine (or set VEXEL_WINE_BIN), or run VexelBridge.ex5 externally in Local TCP mode (127.0.0.1:7410).",
            )
        })?;
        let prefix = detect_wine_prefix(exe);
        let mut cmd = Command::new(wine);
        if let Some(ref p) = prefix { cmd.env("WINEPREFIX", p); }
        cmd.env("WINEDEBUG", "-all");
        cmd.arg(to_wine_windows_path(prefix.as_deref(), exe));
        if portable { cmd.arg("/portable"); }
        cmd.arg(format!("/config:{}", to_wine_windows_path(prefix.as_deref(), ini_path)));
        Ok(cmd)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_wine_origins_and_converts_host_paths() {
        assert_eq!(normalize_wine_origin(r"C:\Program Files\MetaTrader 5\"), Some("program files/metatrader 5".into()));
        let prefix = PathBuf::from("/home/trader/.wine");
        let inside = prefix.join("drive_c").join("Program Files").join("MetaTrader 5").join("terminal64.exe");
        assert_eq!(to_wine_windows_path(Some(&prefix), &inside), r"C:\Program Files\MetaTrader 5\terminal64.exe");
        assert_eq!(to_wine_windows_path(Some(&prefix), Path::new("/tmp/vexel.ini")), r"Z:\tmp\vexel.ini");
    }

    #[test]
    fn detects_wine_prefix_and_resolves_origin_data_dir() {
        let root = std::env::temp_dir().join(format!("vexel_wine_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let install = root.join("drive_c").join("Program Files").join("MetaTrader 5");
        let term_data = root.join("drive_c/users/trader/AppData/Roaming/MetaQuotes/Terminal/ABC123");
        std::fs::create_dir_all(&install).unwrap();
        std::fs::create_dir_all(term_data.join("MQL5")).unwrap();
        let exe = install.join("terminal64.exe");
        std::fs::write(&exe, b"stub").unwrap();
        std::fs::write(term_data.join("origin.txt"), b"C:\\Program Files\\MetaTrader 5\r\n").unwrap();

        assert_eq!(detect_wine_prefix(&exe).as_deref(), Some(root.as_path()));
        assert_eq!(resolve_wine_data_dir(&exe).as_deref(), Some(term_data.as_path()));
        let _ = std::fs::remove_dir_all(&root);
    }
}
