use std::path::Path;
use std::process::Child;

#[cfg(windows)]
fn is_mt5_class(hwnd: windows_sys::Win32::Foundation::HWND) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetClassNameW;
    let mut buf = [0u16; 128];
    let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
    if len <= 0 { return false; }
    String::from_utf16_lossy(&buf[..len as usize]).starts_with("MetaQuotes::MetaTrader::5")
}

#[cfg(windows)]
fn collect_mt5_windows(preferred_pid: Option<u32>) -> Vec<(windows_sys::Win32::Foundation::HWND, u32)> {
    use windows_sys::core::BOOL;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, TRUE};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId};

    struct Payload {
        preferred_pid: Option<u32>,
        preferred: Vec<(HWND, u32)>,
        fallback: Vec<(HWND, u32)>,
    }

    unsafe extern "system" fn enum_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        if !is_mt5_class(hwnd) { return TRUE; }
        let data = &mut *(lparam as *mut Payload);
        let mut win_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut win_pid);
        if data.preferred_pid == Some(win_pid) {
            data.preferred.push((hwnd, win_pid));
        } else {
            data.fallback.push((hwnd, win_pid));
        }
        TRUE
    }

    let mut payload = Payload { preferred_pid, preferred: Vec::new(), fallback: Vec::new() };
    unsafe { EnumWindows(Some(enum_cb), (&mut payload as *mut Payload) as LPARAM); }
    if !payload.preferred.is_empty() { payload.preferred } else { payload.fallback }
}

/// Shows (`restore = true`) or fully hides (`restore = false`, `SW_HIDE` — removes from taskbar
/// and Alt+Tab while MT5 & `VexelBridge` EA keep running silently) the MT5 main window(s).
#[cfg(windows)]
pub fn set_mt5_windows_state(preferred_pid: Option<u32>, restore: bool) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IsIconic, SetForegroundWindow, ShowWindow, SW_HIDE, SW_RESTORE, SW_SHOW,
    };

    let targets = collect_mt5_windows(preferred_pid);
    for &(hwnd, _) in &targets {
        unsafe {
            if restore {
                ShowWindow(hwnd, SW_SHOW);
                if IsIconic(hwnd) != 0 { ShowWindow(hwnd, SW_RESTORE); }
                SetForegroundWindow(hwnd);
            } else {
                ShowWindow(hwnd, SW_HIDE);
            }
        }
    }
    !targets.is_empty()
}

#[cfg(windows)]
pub fn has_running_mt5_window() -> bool { !collect_mt5_windows(None).is_empty() }

/// Checks whether a specific PID actually owns an MT5 main window (prevents stale PID-reuse hits).
#[cfg(windows)]
pub fn has_mt5_window_for_pid(pid: u32) -> bool {
    pid > 0 && collect_mt5_windows(Some(pid)).iter().any(|&(_, win_pid)| win_pid == pid)
}

/// Returns the PID of an `SW_HIDE`-hidden MT5 window (`IsWindowVisible == 0`), which only Vexel
/// creates — allowing re-adoption if a previous hidden MT5 survived an unclean dev/crash restart.
#[cfg(windows)]
pub fn find_hidden_mt5_pid() -> Option<u32> {
    use windows_sys::Win32::UI::WindowsAndMessaging::IsWindowVisible;
    for (hwnd, pid) in collect_mt5_windows(None) {
        if pid > 0 && unsafe { IsWindowVisible(hwnd) == 0 } { return Some(pid); }
    }
    None
}

#[cfg(windows)]
pub fn close_mt5_graceful_then_kill(preferred_pid: Option<u32>, mut child: Option<&mut Child>) {
    use std::os::windows::process::CommandExt;
    use windows_sys::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
    use crate::adapters::win_job::{is_process_alive, terminate_pid};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let targets = collect_mt5_windows(preferred_pid);
    let mut pids: Vec<u32> = Vec::new();
    for &(hwnd, pid) in &targets {
        if pid > 0 && !pids.contains(&pid) { pids.push(pid); }
        unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0); }
    }
    if let Some(p) = preferred_pid {
        if p > 0 && !pids.contains(&p) { pids.push(p); }
    }
    if pids.is_empty() { return; }
    // Wait for kernel process exit, not just HWND destruction (MT5 destroys its window early
    // while terminal64.exe is still alive flushing databases / EA threads).
    for _ in 0..15 {
        if let Some(c) = child.as_deref_mut() { let _ = c.try_wait(); }
        if pids.iter().all(|&p| !is_process_alive(p)) { return; }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    for pid in pids {
        if !is_process_alive(pid) { continue; }
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F", "/T"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        if is_process_alive(pid) { terminate_pid(pid); }
    }
}

#[cfg(windows)]
pub fn close_existing_unbridged_mt5(_wine_prefix: Option<&Path>) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("taskkill")
        .args(["/IM", "terminal64.exe", "/T"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    for _ in 0..16 {
        if !has_running_mt5_window() { break; }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

#[cfg(target_os = "macos")]
pub fn set_mt5_windows_state(_preferred_pid: Option<u32>, restore: bool) -> bool {
    let vis = if restore { "true" } else { "false" };
    let script = format!(
        "tell application \"System Events\" to repeat with p in (every process whose name contains \"MetaTrader\" or name contains \"wine\")\n\
           set visible of p to {vis}\n\
         end repeat"
    );
    matches!(
        std::process::Command::new("/usr/bin/osascript").args(["-e", &script]).status(),
        Ok(s) if s.success()
    )
}

#[cfg(not(any(windows, target_os = "macos")))]
pub fn set_mt5_windows_state(_preferred_pid: Option<u32>, _restore: bool) -> bool { false }

#[cfg(unix)]
pub fn has_running_mt5_window() -> bool {
    matches!(
        std::process::Command::new("pgrep")
            .args(["-if", "terminal64\\.exe"])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status(),
        Ok(s) if s.success()
    )
}

#[cfg(not(any(windows, unix)))]
pub fn has_running_mt5_window() -> bool { false }

#[cfg(unix)]
pub fn has_mt5_window_for_pid(pid: u32) -> bool {
    crate::adapters::win_job::is_mt5_process(pid)
}

#[cfg(not(any(windows, unix)))]
pub fn has_mt5_window_for_pid(_pid: u32) -> bool { false }

#[cfg(not(windows))]
pub fn find_hidden_mt5_pid() -> Option<u32> { None }

#[cfg(unix)]
pub fn close_mt5_graceful_then_kill(preferred_pid: Option<u32>, mut child: Option<&mut Child>) {
    use crate::adapters::win_job::{is_mt5_process, is_process_alive, signal_process_or_group};
    let Some(pid) = preferred_pid.filter(|&p| p > 1) else { return; };
    if child.is_none() && !is_mt5_process(pid) { return; }
    signal_process_or_group(pid, "TERM");
    for _ in 0..15 {
        if let Some(c) = child.as_deref_mut() {
            if matches!(c.try_wait(), Ok(Some(_))) { return; }
        }
        if !is_process_alive(pid) { return; }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    signal_process_or_group(pid, "KILL");
    if let Some(c) = child.as_deref_mut() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

#[cfg(not(any(windows, unix)))]
pub fn close_mt5_graceful_then_kill(_preferred_pid: Option<u32>, _child: Option<&mut Child>) {}

#[cfg(unix)]
pub fn close_existing_unbridged_mt5(wine_prefix: Option<&Path>) {
    if let Some(prefix) = wine_prefix {
        crate::adapters::mt5_wine::shutdown_wine_prefix(prefix);
        std::thread::sleep(std::time::Duration::from_millis(300));
    }
}

#[cfg(not(any(windows, unix)))]
pub fn close_existing_unbridged_mt5(_wine_prefix: Option<&Path>) {}
