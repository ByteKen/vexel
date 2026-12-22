use std::path::{Path, PathBuf};
use crate::domain::market::ApiError;
use crate::ports::secrets::AutostartPort;

pub struct WindowsAutostartAdapter;

#[cfg(windows)]
const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const APPROVED_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
#[cfg(windows)]
const VALUE_NAME: &str = "VexelTerminal";

pub(crate) fn clean_exe_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string()
}

pub(crate) fn is_dev_debug_exe(path: &Path) -> bool {
    let norm = path.to_string_lossy().replace('\\', "/").to_ascii_lowercase();
    norm.contains("/target/debug/")
}

#[cfg(any(windows, test))]
pub(crate) fn parse_registered_exe_path(raw: &str) -> Option<PathBuf> {
    let trimmed = raw.trim();
    let exe = match trimmed.strip_prefix('"') {
        Some(rest) => rest.split('"').next()?.trim(),
        None => trimmed.split_whitespace().next()?.trim(),
    };
    (!exe.is_empty()).then(|| PathBuf::from(exe.strip_prefix(r"\\?\").unwrap_or(exe)))
}

/// Windows Task Manager stores a 12-byte binary flag under `StartupApproved\Run`.
/// Absent entry or even first byte (`0x02`, `0x06`, `0x00`) = enabled; odd (`0x03`, `0x01`, `0x07`) = disabled.
#[cfg(any(windows, test))]
pub(crate) fn is_startup_approved_bytes(bytes: &[u8]) -> bool {
    bytes.first().map(|&b| b % 2 == 0).unwrap_or(true)
}

#[cfg(any(windows, target_os = "macos", target_os = "linux"))]
fn resolve_autostart_exe() -> Result<String, ApiError> {
    if cfg!(debug_assertions) {
        return Err(ApiError::new(
            "AUTOSTART_DEV_BUILD",
            "Auto-startup requires an installed release build (dev builds depend on the local Vite server).",
        ));
    }
    #[cfg(target_os = "linux")]
    if let Some(appimage) = std::env::var_os("APPIMAGE").filter(|v| !v.is_empty()) {
        let p = PathBuf::from(appimage);
        if p.is_file() {
            return Ok(clean_exe_path(&p));
        }
    }
    let exe = std::env::current_exe().map_err(|e| {
        ApiError::new("AUTOSTART_EXE_ERROR", format!("Resolve executable path failed: {e}"))
    })?;
    if is_dev_debug_exe(&exe) {
        return Err(ApiError::new(
            "AUTOSTART_DEV_BUILD",
            "Auto-startup cannot register a target/debug development binary. Install a release build instead.",
        ));
    }
    Ok(clean_exe_path(&exe))
}

#[cfg(windows)]
fn is_approved_in_registry(hkcu: &winreg::RegKey) -> bool {
    hkcu.open_subkey(APPROVED_SUBKEY)
        .and_then(|k| k.get_raw_value(VALUE_NAME))
        .map(|v| is_startup_approved_bytes(&v.bytes))
        .unwrap_or(true)
}

#[cfg(windows)]
fn clear_startup_approved(hkcu: &winreg::RegKey) {
    if let Ok(key) = hkcu.open_subkey_with_flags(APPROVED_SUBKEY, winreg::enums::KEY_SET_VALUE) {
        let _ = key.delete_value(VALUE_NAME);
    }
}

#[cfg(any(windows, test))]
pub(crate) fn build_windows_run_command(exe_path: &str) -> String { format!("\"{exe_path}\"") }

#[cfg(windows)]
impl AutostartPort for WindowsAutostartAdapter {
    fn is_enabled(&self) -> Result<bool, ApiError> {
        let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        let Ok(run_key) = hkcu.open_subkey(RUN_SUBKEY) else { return Ok(false); };
        let Ok(raw): Result<String, _> = run_key.get_value(VALUE_NAME) else { return Ok(false); };
        let Some(exe) = parse_registered_exe_path(&raw) else { return Ok(false); };
        Ok(exe.is_file() && !is_dev_debug_exe(&exe) && is_approved_in_registry(&hkcu))
    }

    fn set_enabled(&self, enabled: bool) -> Result<(), ApiError> {
        let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
        let (run_key, _) = hkcu
            .create_subkey_with_flags(RUN_SUBKEY, winreg::enums::KEY_SET_VALUE)
            .map_err(|e| ApiError::new("AUTOSTART_REG_ERROR", format!("Open Run key failed: {e}")))?;
        if enabled {
            let exe = resolve_autostart_exe()?;
            let cmd = build_windows_run_command(&exe);
            run_key.set_value(VALUE_NAME, &cmd).map_err(|e| {
                ApiError::new("AUTOSTART_WRITE_ERROR", format!("Write Run entry failed: {e}"))
            })?;
            clear_startup_approved(&hkcu);
        } else {
            let _ = run_key.delete_value(VALUE_NAME);
            clear_startup_approved(&hkcu);
        }
        Ok(())
    }
}

impl WindowsAutostartAdapter {
    /// On release builds, repairs any existing autostart entry whose path or launch args went stale
    /// (e.g., legacy `--background` flag, leftover `target/debug/vexel.exe`, or moved AppImage).
    pub fn refresh_if_registered(&self) {
        if cfg!(debug_assertions) { return; }
        #[cfg(windows)]
        {
            let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
            let Ok(run_key) = hkcu.open_subkey(RUN_SUBKEY) else { return };
            let Ok(raw): Result<String, _> = run_key.get_value(VALUE_NAME) else { return };
            if !is_approved_in_registry(&hkcu) { return; }
            let Ok(current) = resolve_autostart_exe() else { return };
            if raw.trim() != build_windows_run_command(&current) {
                let _ = self.set_enabled(true);
            }
        }
        #[cfg(target_os = "macos")]
        {
            let Some(path) = autostart_file_path() else { return };
            let Ok(existing) = std::fs::read_to_string(&path) else { return };
            let Ok(current) = resolve_autostart_exe() else { return };
            let expected = build_macos_launch_agent_plist(&current);
            if existing != expected { let _ = self.set_enabled(true); }
        }
        #[cfg(target_os = "linux")]
        {
            let Some(path) = autostart_file_path() else { return };
            let Ok(existing) = std::fs::read_to_string(&path) else { return };
            if existing.contains("Hidden=true") || existing.contains("X-GNOME-Autostart-enabled=false") { return; }
            let Ok(current) = resolve_autostart_exe() else { return };
            let expected = build_linux_desktop_entry(&current);
            if existing != expected { let _ = self.set_enabled(true); }
        }
    }
}

#[cfg(any(target_os = "macos", test))]
fn xml_escape(raw: &str) -> String {
    raw.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
        .replace('"', "&quot;").replace('\'', "&apos;")
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn build_macos_launch_agent_plist(exe_path: &str) -> String {
    let escaped = xml_escape(exe_path);
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n\
<plist version=\"1.0\">\n<dict>\n  <key>Label</key>\n  <string>com.vexel.terminal</string>\n\
  <key>LimitLoadToSessionType</key>\n  <string>Aqua</string>\n\
  <key>ProgramArguments</key>\n  <array>\n    <string>{escaped}</string>\n  </array>\n\
  <key>RunAtLoad</key>\n  <true/>\n</dict>\n</plist>\n"
    )
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn build_linux_desktop_entry(exe_path: &str) -> String {
    let escaped = exe_path.replace('\\', "\\\\").replace('"', "\\\"").replace('%', "%%");
    format!(
        "[Desktop Entry]\nType=Application\nVersion=1.0\nName=Vexel\n\
Comment=Low-latency MetaTrader 5 terminal\nIcon=vexel\n\
Exec=\"{escaped}\"\nTerminal=false\nHidden=false\nX-GNOME-Autostart-enabled=true\n"
    )
}

#[cfg(target_os = "macos")]
fn autostart_file_path() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/LaunchAgents/com.vexel.terminal.plist"))
}

#[cfg(target_os = "linux")]
fn autostart_file_path() -> Option<PathBuf> {
    if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME").filter(|v| !v.is_empty()) {
        return Some(PathBuf::from(xdg).join("autostart/vexel.desktop"));
    }
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config/autostart/vexel.desktop"))
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
impl AutostartPort for WindowsAutostartAdapter {
    fn is_enabled(&self) -> Result<bool, ApiError> {
        let Some(path) = autostart_file_path() else { return Ok(false); };
        let Ok(raw) = std::fs::read_to_string(&path) else { return Ok(false); };
        #[cfg(target_os = "linux")]
        if raw.contains("Hidden=true") || raw.contains("X-GNOME-Autostart-enabled=false") {
            return Ok(false);
        }
        Ok(!raw.trim().is_empty())
    }

    fn set_enabled(&self, enabled: bool) -> Result<(), ApiError> {
        let path = autostart_file_path().ok_or_else(|| ApiError::new("AUTOSTART_HOME_MISSING", "Could not resolve user home directory."))?;
        if !enabled { let _ = std::fs::remove_file(&path); return Ok(()); }
        let exe = resolve_autostart_exe()?;
        #[cfg(target_os = "macos")] let body = build_macos_launch_agent_plist(&exe);
        #[cfg(target_os = "linux")] let body = build_linux_desktop_entry(&exe);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| ApiError::new("AUTOSTART_DIR_ERROR", format!("Create autostart dir failed: {e}")))?;
        }
        std::fs::write(&path, body.as_bytes()).map_err(|e| ApiError::new("AUTOSTART_WRITE_ERROR", format!("Write autostart file failed: {e}")))
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
impl AutostartPort for WindowsAutostartAdapter {
    fn is_enabled(&self) -> Result<bool, ApiError> { Ok(false) }
    fn set_enabled(&self, _: bool) -> Result<(), ApiError> { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_registered_paths_debug_builds_and_startup_approved_flags() {
        let win_cmd = build_windows_run_command(r"C:\Program Files\Vexel\vexel.exe");
        assert_eq!(win_cmd, r#""C:\Program Files\Vexel\vexel.exe""#);
        assert_eq!(parse_registered_exe_path(&win_cmd), Some(PathBuf::from(r"C:\Program Files\Vexel\vexel.exe")));
        assert_eq!(parse_registered_exe_path(r#""\\?\C:\Users\me\AppData\Local\Vexel\vexel.exe" --background"#), Some(PathBuf::from(r"C:\Users\me\AppData\Local\Vexel\vexel.exe")));
        assert!(parse_registered_exe_path("   ").is_none());
        assert!(is_dev_debug_exe(Path::new(r"D:\Projects\Vexel\engine\target\debug\vexel.exe")) && !is_dev_debug_exe(Path::new(r"C:\Program Files\Vexel\vexel.exe")));
        assert!(is_startup_approved_bytes(&[0x02, 0, 0, 0]) && is_startup_approved_bytes(&[]) && !is_startup_approved_bytes(&[0x03, 0, 0, 0]));
    }

    #[test]
    fn builds_escaped_macos_plist_and_linux_desktop_entry() {
        let plist = build_macos_launch_agent_plist("/Applications/Vexel & Co.app/Contents/MacOS/vexel");
        assert!(plist.contains("Vexel &amp; Co.app") && plist.contains("<string>Aqua</string>") && !plist.contains("--background"));
        let desktop = build_linux_desktop_entry("/opt/Vexel \"100%\"/vexel");
        assert!(desktop.contains("Exec=\"/opt/Vexel \\\"100%%\\\"/vexel\"\n") && desktop.contains("Icon=vexel") && !desktop.contains("--background"));
    }
}
