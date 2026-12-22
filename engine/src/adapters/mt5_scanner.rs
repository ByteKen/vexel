use std::collections::HashSet;
use std::path::{Path, PathBuf};
use crate::adapters::mt5_discovery::read_mt5_text_file;

const CUSTOM_DIRS_FILE: &str = "custom_mt5_dirs.txt";
const MAX_SCAN_DIRS: usize = 2_500;
#[cfg(windows)]
const DEFAULT_MAX_DEPTH: usize = 3;
#[cfg(not(windows))]
const DEFAULT_MAX_DEPTH: usize = 6;

const ALLOWED_DOT_DIRS: &[&str] = &[".wine", ".mt5", ".cxoffice", ".local", ".var", ".playonlinux"];

const SKIP_DIRS: &[&str] = &[
    "windows", "$recycle.bin", "system volume information", "programdata",
    "node_modules", ".git", "perflogs", "recovery", "mql5", "bases",
    "history", "logs", "tester", "sounds", "profiles", "config", "templates",
];

fn path_key(p: &Path) -> String {
    let trimmed = p.to_string_lossy().trim_end_matches(['\\', '/']).to_string();
    #[cfg(windows)]
    { trimmed.to_ascii_lowercase() }
    #[cfg(not(windows))]
    { trimmed }
}

pub fn push_unique_exe(out: &mut Vec<PathBuf>, seen: &mut HashSet<String>, exe: PathBuf) {
    if !exe.is_file() { return; }
    let key = path_key(&exe);
    if seen.insert(key) {
        out.push(exe);
    }
}

/// Bounded recursive scan supporting either a direct `terminal64.exe` path, an exact MT5
/// install folder, or a parent folder containing multiple broker MT5 installations.
pub fn scan_directory_for_mt5(root: &Path, max_depth: usize) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();

    if root.is_file() {
        let is_mt5 = root
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n.eq_ignore_ascii_case("terminal64.exe"))
            .unwrap_or(false);
        if is_mt5 { push_unique_exe(&mut found, &mut seen, root.to_path_buf()); }
        return found;
    }
    if !root.is_dir() { return found; }

    let mut stack: Vec<(PathBuf, usize)> = vec![(root.to_path_buf(), 0)];
    let mut visited = 0usize;

    while let Some((dir, depth)) = stack.pop() {
        if visited >= MAX_SCAN_DIRS { break; }
        visited += 1;

        let candidate = ["terminal64.exe", "Terminal64.exe"]
            .into_iter()
            .map(|n| dir.join(n))
            .find(|p| p.is_file());
        if let Some(exe) = candidate {
            push_unique_exe(&mut found, &mut seen, exe);
            // Don't recurse inside an already-located MT5 install directory
            if depth > 0 { continue; }
        }
        if depth >= max_depth { continue; }

        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else { continue };
            if !ft.is_dir() || ft.is_symlink() { continue; }
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if (name.starts_with('.') && !ALLOWED_DOT_DIRS.contains(&name.as_str())) || SKIP_DIRS.contains(&name.as_str()) { continue; }
            stack.push((entry.path(), depth + 1));
        }
    }
    found.sort_by_key(|a| path_key(a));
    found
}

pub fn scan_directory_default(root: &Path) -> Vec<PathBuf> {
    scan_directory_for_mt5(root, DEFAULT_MAX_DEPTH)
}

pub fn custom_dirs_path(app_dir: &Path) -> PathBuf {
    app_dir.join(CUSTOM_DIRS_FILE)
}

pub fn load_custom_mt5_dirs(app_dir: &Path) -> Vec<PathBuf> {
    let Ok(raw) = std::fs::read_to_string(custom_dirs_path(app_dir)) else { return Vec::new() };
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() { continue; }
        let p = PathBuf::from(trimmed);
        if seen.insert(path_key(&p)) { out.push(p); }
    }
    out
}

pub fn save_custom_mt5_dir(app_dir: &Path, dir: &Path) {
    let normalized = if dir.is_file() { dir.parent().unwrap_or(dir) } else { dir };
    let mut dirs = load_custom_mt5_dirs(app_dir);
    let key = path_key(normalized);
    if dirs.iter().any(|d| path_key(d) == key) { return; }
    dirs.push(normalized.to_path_buf());
    let path = custom_dirs_path(app_dir);
    if let Some(parent) = path.parent() { let _ = std::fs::create_dir_all(parent); }
    let body = dirs.iter().map(|d| d.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n");
    let _ = std::fs::write(path, body.as_bytes());
}

/// Discovers MT5 install paths recorded in `%APPDATA%\MetaQuotes\Terminal\*\origin.txt`
/// (catches any MT5 ever launched on any drive letter), `Program Files (x86)`,
/// Windows Uninstall registry entries, and user-remembered custom folders.
pub fn discover_extra_mt5_exes(custom_roots: &[PathBuf]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    // 1. User-selected custom folders (highest priority)
    for root in custom_roots {
        for exe in scan_directory_default(root) {
            push_unique_exe(&mut out, &mut seen, exe);
        }
    }

    // 2. MetaQuotes AppData origin.txt index (covers D:\, E:\, custom paths across PC)
    if let Some(appdata) = std::env::var_os("APPDATA") {
        let base = PathBuf::from(appdata).join("MetaQuotes").join("Terminal");
        if let Ok(entries) = std::fs::read_dir(base) {
            for entry in entries.flatten() {
                if let Some(origin) = read_mt5_text_file(&entry.path().join("origin.txt")) {
                    let trimmed = origin.trim();
                    if !trimmed.is_empty() {
                        push_unique_exe(&mut out, &mut seen, PathBuf::from(trimmed).join("terminal64.exe"));
                    }
                }
            }
        }
    }

    // 3. Standard Program Files directories (Windows) or Wine prefixes (macOS / Linux)
    #[cfg(windows)]
    for base in [r"C:\Program Files", r"C:\Program Files (x86)"] {
        if let Ok(entries) = std::fs::read_dir(base) {
            for entry in entries.flatten() {
                push_unique_exe(&mut out, &mut seen, entry.path().join("terminal64.exe"));
            }
        }
    }

    #[cfg(not(windows))]
    for exe in crate::adapters::mt5_wine::discover_wine_mt5_exes() {
        push_unique_exe(&mut out, &mut seen, exe);
    }

    // 4. Windows Uninstall registry keys
    #[cfg(windows)]
    for exe in scan_uninstall_registry() {
        push_unique_exe(&mut out, &mut seen, exe);
    }

    out
}

#[cfg(windows)]
fn scan_uninstall_registry() -> Vec<PathBuf> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    let mut found = Vec::new();
    let hives = [
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
        (HKEY_CURRENT_USER, r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"),
    ];
    for (hive, sub) in hives {
        let Ok(root) = RegKey::predef(hive).open_subkey_with_flags(sub, KEY_READ) else { continue };
        for key_name in root.enum_keys().flatten() {
            let Ok(app) = root.open_subkey_with_flags(&key_name, KEY_READ) else { continue };
            let name: String = app.get_value("DisplayName").unwrap_or_default();
            let loc: String = app.get_value("InstallLocation").unwrap_or_default();
            let icon: String = app.get_value("DisplayIcon").unwrap_or_default();
            let low_name = name.to_ascii_lowercase();
            let low_icon = icon.to_ascii_lowercase();
            if !low_name.contains("metatrader 5") && !low_name.contains("mt5") && !low_icon.contains("terminal64.exe") {
                continue;
            }
            if !loc.trim().is_empty() {
                found.push(PathBuf::from(loc.trim().trim_matches('"')).join("terminal64.exe"));
            }
            if let Some(clean) = icon.split(',').next() {
                let p = PathBuf::from(clean.trim().trim_matches('"'));
                if p.file_name().and_then(|n| n.to_str()).map(|n| n.eq_ignore_ascii_case("terminal64.exe")).unwrap_or(false) {
                    found.push(p);
                }
            }
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_direct_exe_exact_dir_nested_parent_and_respects_max_depth() {
        let base = std::env::temp_dir().join(format!("vexel_scan_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let broker_a = base.join("BrokerA");
        let broker_b = base.join("Sub").join("BrokerB");
        let too_deep = base.join("L1").join("L2").join("L3").join("L4");
        std::fs::create_dir_all(&broker_a).unwrap();
        std::fs::create_dir_all(&broker_b).unwrap();
        std::fs::create_dir_all(&too_deep).unwrap();
        std::fs::write(broker_a.join("terminal64.exe"), b"stub").unwrap();
        std::fs::write(broker_b.join("terminal64.exe"), b"stub").unwrap();
        std::fs::write(too_deep.join("terminal64.exe"), b"stub").unwrap();

        // Direct exe path
        assert_eq!(scan_directory_for_mt5(&broker_a.join("terminal64.exe"), 3).len(), 1);
        // Parent scan depth 3 finds BrokerA + Sub/BrokerB, excludes L1/L2/L3/L4 (depth 4)
        let hits = scan_directory_for_mt5(&base, 3);
        assert_eq!(hits.len(), 2);

        // Custom dirs persistence deduplicates case-insensitively
        save_custom_mt5_dir(&base, &broker_a);
        save_custom_mt5_dir(&base, &broker_a.join("terminal64.exe"));
        assert_eq!(load_custom_mt5_dirs(&base).len(), 1);

        let _ = std::fs::remove_dir_all(&base);
    }
}
