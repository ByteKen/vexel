use std::path::{Path, PathBuf};
use std::process::Command;
use crate::domain::market::ApiError;

/// Walks ancestors of a `terminal64.exe` path to locate its enclosing Wine prefix (`drive_c` parent).
pub fn detect_wine_prefix(path: &Path) -> Option<PathBuf> {
    let mut cur = if path.is_file() { path.parent() } else { Some(path) };
    while let Some(dir) = cur {
        if dir.file_name().and_then(|n| n.to_str()).map(|n| n.eq_ignore_ascii_case("drive_c")).unwrap_or(false) {
            return dir.parent().map(Path::to_path_buf);
        }
        if dir.join("drive_c").is_dir() { return Some(dir.to_path_buf()); }
        cur = dir.parent();
    }
    None
}

/// Maps an MT5 `origin.txt` path (e.g. `C:\Program Files\MetaTrader 5`) to a lowercase `drive_c` key.
pub fn normalize_wine_origin(raw_origin: &str) -> Option<String> {
    let t = raw_origin.trim().trim_matches('"').replace('\\', "/");
    let rest = if t.len() >= 3 && t.as_bytes()[1] == b':' { t[2..].trim_matches('/') } else { t.trim_matches('/') };
    if rest.is_empty() { None } else { Some(rest.to_ascii_lowercase()) }
}

fn format_wine_drive(drive: char, rel: &Path) -> String {
    let joined = rel.to_string_lossy().replace('/', "\\");
    let trimmed = joined.trim_start_matches('\\');
    let d = drive.to_ascii_uppercase();
    if trimmed.is_empty() { format!("{d}:\\") } else { format!("{d}:\\{trimmed}") }
}

fn canonicalize_best_effort(path: &Path) -> Option<PathBuf> {
    std::fs::canonicalize(path).ok().or_else(|| Some(std::fs::canonicalize(path.parent()?).ok()?.join(path.file_name()?)))
}

fn match_wine_drive(host: &Path, canon_host: Option<&Path>, mounts: &[(char, PathBuf)]) -> Option<String> {
    mounts.iter().filter_map(|(drive, target)| {
        let (score, rel) = host.strip_prefix(target).ok().map(|r| (target.as_os_str().len(), r.to_path_buf())).or_else(|| {
            let ct = std::fs::canonicalize(target).ok().unwrap_or_else(|| target.clone());
            canon_host?.strip_prefix(&ct).ok().map(|r| (ct.as_os_str().len(), r.to_path_buf()))
        })?;
        Some((score, *drive, rel))
    }).max_by_key(|(score, _, _)| *score).map(|(_, drive, rel)| format_wine_drive(drive, &rel))
}

fn dosdevice_mounts(prefix: &Path) -> Vec<(char, PathBuf)> {
    let dos = prefix.join("dosdevices");
    let Ok(rd) = std::fs::read_dir(&dos) else { return Vec::new(); };
    rd.flatten().filter_map(|entry| {
        let name = entry.file_name();
        let b = name.to_str()?.as_bytes();
        if b.len() != 2 || !b[0].is_ascii_alphabetic() || b[1] != b':' { return None; }
        let link = std::fs::read_link(entry.path()).ok()?;
        let target = std::fs::canonicalize(entry.path())
            .unwrap_or_else(|_| if link.is_relative() { dos.join(link) } else { link });
        Some(((b[0] as char).to_ascii_uppercase(), target))
    }).collect()
}

/// Converts a host POSIX path into a Wine Windows path, checking `<prefix>/drive_c`
/// and `<prefix>/dosdevices/` symlinks before falling back to `Z:\`.
pub fn to_wine_windows_path(prefix: Option<&Path>, host_path: &Path) -> String {
    if let Some(pref) = prefix {
        let canon = canonicalize_best_effort(host_path);
        if let Some(p) = match_wine_drive(host_path, canon.as_deref(), &[('C', pref.join("drive_c"))]) { return p; }
        let mounts = dosdevice_mounts(pref);
        if let Some(p) = match_wine_drive(host_path, canon.as_deref(), &mounts) { return p; }
    }
    format_wine_drive('Z', host_path)
}

fn find_ci_dir(parent: &Path, name: &str) -> PathBuf {
    std::fs::read_dir(parent).ok().into_iter().flatten().flatten().map(|e| e.path())
        .find(|p| p.is_dir() && p.file_name().and_then(|n| n.to_str()).map(|n| n.eq_ignore_ascii_case(name)).unwrap_or(false))
        .unwrap_or_else(|| parent.join(name))
}

/// Returns `<prefix>/drive_c/windows/temp` (creating it if needed) so Wine startup `.ini`
/// files resolve to `C:\windows\temp\...` without spaces or `Z:` drive dependency.
pub fn wine_temp_dir_for_exe(exe: &Path) -> Option<PathBuf> {
    let drive_c = detect_wine_prefix(exe)?.join("drive_c");
    let temp_dir = find_ci_dir(&find_ci_dir(&drive_c, "windows"), "temp");
    std::fs::create_dir_all(&temp_dir).ok()?;
    Some(temp_dir)
}

/// Resolves MT5 `MetaQuotes/Terminal/<hash>` data dir inside a Wine prefix via `origin.txt`.
#[cfg(any(not(windows), test))]
pub fn resolve_wine_data_dir(terminal_exe: &Path) -> Option<PathBuf> {
    use crate::adapters::mt5_discovery::read_mt5_text_file;
    let install_dir = terminal_exe.parent()?;
    let drive_c = detect_wine_prefix(install_dir)?.join("drive_c");
    let target_rel = install_dir.strip_prefix(&drive_c).ok()?
        .to_string_lossy().replace('\\', "/").trim_matches('/').to_ascii_lowercase();
    let mut fallback: Option<PathBuf> = None;
    let mut fallback_count = 0usize;
    for user in std::fs::read_dir(drive_c.join("users")).ok()?.flatten() {
        let Ok(entries) = std::fs::read_dir(user.path().join("AppData/Roaming/MetaQuotes/Terminal")) else { continue };
        for dir in entries.flatten().map(|e| e.path()).filter(|p| p.is_dir()) {
            if let Some(origin) = read_mt5_text_file(&dir.join("origin.txt")) {
                if normalize_wine_origin(&origin).as_deref() == Some(target_rel.as_str()) { return Some(dir); }
            }
            if dir.join("MQL5").is_dir() {
                fallback_count += 1;
                if fallback.is_none() { fallback = Some(dir); }
            }
        }
    }
    (fallback_count == 1).then_some(fallback).flatten()
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn push_subdirs(out: &mut Vec<PathBuf>, parent: PathBuf) {
    if let Ok(rd) = std::fs::read_dir(parent) { out.extend(rd.flatten().map(|e| e.path()).filter(|p| p.is_dir())); }
}

#[cfg(not(windows))]
fn candidate_wine_prefixes() -> Vec<PathBuf> {
    let mut prefixes = Vec::new();
    if let Some(wp) = std::env::var_os("WINEPREFIX").filter(|v| !v.is_empty()) { prefixes.push(PathBuf::from(wp)); }
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else { return prefixes; };
    #[cfg(target_os = "macos")] {
        let app_sup = home.join("Library/Application Support");
        prefixes.extend([app_sup.join("net.metaquotes.wine.metatrader5"), app_sup.join("MetaTrader 5/Bottles/metatrader5")]);
        for p in [
            app_sup.join("CrossOver/Bottles"),
            home.join("Library/Containers/com.isaacmarovitz.Whisky/Bottles"),
            home.join("Library/PlayOnMac's virtual drives"),
            home.join("Applications/Wineskin"),
        ] { push_subdirs(&mut prefixes, p); }
    }
    #[cfg(target_os = "linux")] {
        prefixes.push(home.join(".mt5"));
        let xdg = std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or_else(|| home.join(".local/share"));
        for p in [
            xdg.join("bottles/bottles"),
            home.join(".var/app/com.usebottles.bottles/data/bottles/bottles"),
            xdg.join("wineprefixes"), xdg.join("lutris/prefixes"),
            home.join(".cxoffice"), home.join("Games"), home.join("PlayOnLinux's virtual drives"),
        ] { push_subdirs(&mut prefixes, p); }
    }
    prefixes.push(home.join(".wine"));
    prefixes
}

#[cfg(not(windows))]
pub fn discover_wine_mt5_exes() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for drive_c in candidate_wine_prefixes().into_iter().map(|p| p.join("drive_c")).filter(|p| p.is_dir()) {
        for pf in ["Program Files", "Program Files (x86)"] {
            let Ok(rd) = std::fs::read_dir(drive_c.join(pf)) else { continue };
            for dir in rd.flatten().map(|e| e.path()) {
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
pub fn locate_wine_binary() -> Option<PathBuf> { crate::adapters::mt5_wine_launcher::resolve_wine_launcher(None, None).map(|l| l.program) }

#[cfg(unix)]
pub fn shutdown_wine_prefix(prefix: &Path) { shutdown_wine_prefix_with_runner(prefix, None); }

#[cfg(unix)]
pub fn shutdown_wine_prefix_with_runner(prefix: &Path, custom_runner: Option<&str>) {
    let launcher = crate::adapters::mt5_wine_launcher::resolve_wine_launcher(Some(prefix), custom_runner);
    let envs: Vec<(String, String)> = launcher.as_ref().map(|l| l.envs.clone())
        .unwrap_or_else(|| vec![("WINEPREFIX".into(), prefix.to_string_lossy().into_owned()), ("WINEDEBUG".into(), "-all".into())]);
    if let Some((prog, pre_args)) = launcher.as_ref().and_then(|l| l.wineboot_cmd.clone()) {
        let _ = Command::new(prog).args(pre_args).arg("-e").envs(envs.iter().cloned()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status();
    }
    let (prog, pre_args) = launcher.and_then(|l| l.wineserver_cmd).unwrap_or_else(|| (PathBuf::from("wineserver"), Vec::new()));
    let _ = Command::new(prog).args(pre_args).arg("-k").envs(envs).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status();
}

/// Builds the OS-appropriate process command to launch `terminal64.exe` with `/config:<ini>`.
pub fn build_mt5_launch_command(
    exe: &Path,
    ini_path: &Path,
    portable: bool,
    custom_runner: Option<&str>,
) -> Result<Command, ApiError> {
    #[cfg(windows)]
    {
        let _ = custom_runner;
        let mut cmd = Command::new(exe);
        if portable { cmd.arg("/portable"); }
        cmd.arg(format!("/config:{}", ini_path.to_string_lossy()));
        Ok(cmd)
    }
    #[cfg(not(windows))]
    {
        let prefix = detect_wine_prefix(exe);
        let launcher = crate::adapters::mt5_wine_launcher::resolve_wine_launcher(prefix.as_deref(), custom_runner).ok_or_else(|| ApiError::new(
            "WINE_NOT_FOUND",
            "Wine not found for this prefix. Set a custom Wine/CrossOver/Whisky/Bottles runner in Advanced settings (or VEXEL_WINE_BIN), or attach MT5 over TCP 127.0.0.1:7410.",
        ))?;
        let mut cmd = Command::new(&launcher.program);
        cmd.args(&launcher.pre_args).envs(launcher.envs.iter().cloned()).arg(to_wine_windows_path(prefix.as_deref(), exe));
        if portable { cmd.arg("/portable"); }
        cmd.arg(format!("/config:{}", to_wine_windows_path(prefix.as_deref(), ini_path)));
        #[cfg(unix)] { use std::os::unix::process::CommandExt; cmd.process_group(0); }
        Ok(cmd)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_drive_c_dosdevices_and_fallback_paths() {
        assert_eq!(normalize_wine_origin(r"C:\Program Files\MetaTrader 5\"), Some("program files/metatrader 5".into()));
        let prefix = PathBuf::from("/home/trader/.wine");
        let inside = prefix.join("drive_c/Program Files/MetaTrader 5/terminal64.exe");
        assert_eq!(to_wine_windows_path(Some(&prefix), &inside), r"C:\Program Files\MetaTrader 5\terminal64.exe");
        assert_eq!(to_wine_windows_path(Some(&prefix), Path::new("/tmp/vexel.ini")), r"Z:\tmp\vexel.ini");
        let mounts = vec![('Z', PathBuf::from("/")), ('D', PathBuf::from("/mnt/shared"))];
        assert_eq!(match_wine_drive(Path::new("/mnt/shared/mt5/boot.ini"), None, &mounts).as_deref(), Some(r"D:\mt5\boot.ini"));
    }

    #[test]
    fn detects_prefix_resolves_data_dir_and_creates_wine_temp_dir() {
        let base = std::env::temp_dir().join(format!("vexel_wine_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let root = base.join("Application Support");
        let install = root.join("drive_c/Program Files/MetaTrader 5");
        let term_data = root.join("drive_c/users/trader/AppData/Roaming/MetaQuotes/Terminal/ABC123");
        std::fs::create_dir_all(&install).unwrap(); std::fs::create_dir_all(term_data.join("MQL5")).unwrap();
        let exe = install.join("terminal64.exe"); std::fs::write(&exe, b"stub").unwrap();
        std::fs::write(term_data.join("origin.txt"), b"C:\\Program Files\\MetaTrader 5\r\n").unwrap();
        assert_eq!(detect_wine_prefix(&exe).as_deref(), Some(root.as_path()));
        assert_eq!(resolve_wine_data_dir(&exe).as_deref(), Some(term_data.as_path()));
        let temp_dir = wine_temp_dir_for_exe(&exe).expect("wine temp dir");
        assert!(temp_dir.is_dir());
        assert_eq!(to_wine_windows_path(Some(&root), &temp_dir.join("vexel_mt5_1.ini")), r"C:\windows\temp\vexel_mt5_1.ini");
        #[cfg(unix)] {
            let ext = base.join("external"); std::fs::create_dir_all(&ext).unwrap(); std::fs::create_dir_all(root.join("dosdevices")).unwrap();
            std::os::unix::fs::symlink(&ext, root.join("dosdevices/d:")).unwrap();
            assert_eq!(to_wine_windows_path(Some(&root), &ext.join("cfg.ini")), r"D:\cfg.ini");
        }
        let _ = std::fs::remove_dir_all(&base);
    }
}
