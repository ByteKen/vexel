use std::path::{Path, PathBuf};

const PID_MARKER_FILE: &str = "managed_mt5.pid";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PidMarker {
    pub pid: u32,
    pub identity: Option<String>,
}

pub fn pid_marker_path(app_dir: &Path) -> PathBuf { app_dir.join(PID_MARKER_FILE) }

pub fn parse_pid_marker_record(raw: &str) -> Option<PidMarker> {
    let mut lines = raw.lines();
    let pid = lines.next()?.trim().parse::<u32>().ok().filter(|&p| p > 0)?;
    let identity = lines.next().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string);
    Some(PidMarker { pid, identity })
}

pub fn parse_pid_marker(raw: &str) -> Option<u32> { parse_pid_marker_record(raw).map(|r| r.pid) }
pub fn read_pid_marker_record(path: &Path) -> Option<PidMarker> { std::fs::read_to_string(path).ok().and_then(|s| parse_pid_marker_record(&s)) }
pub fn read_pid_marker(path: &Path) -> Option<u32> { read_pid_marker_record(path).map(|r| r.pid) }

pub fn write_pid_marker_with_identity(path: &Path, pid: u32, identity: Option<&str>) {
    if let Some(parent) = path.parent() { let _ = std::fs::create_dir_all(parent); }
    let body = match identity.map(str::trim).filter(|s| !s.is_empty() && !s.contains(['\r', '\n'])) {
        Some(id) => format!("{pid}\n{id}\n"),
        None => format!("{pid}\n"),
    };
    let _ = std::fs::write(path, body.as_bytes());
}

pub fn write_pid_marker(path: &Path, pid: u32) { write_pid_marker_with_identity(path, pid, None); }
pub fn clear_pid_marker(path: &Path) { let _ = std::fs::remove_file(path); }

/// Verifies that a Unix command line belongs to MT5 (`terminal64`) or a Wine host process,
/// preventing adoption or termination of unrelated recycled PIDs.
pub fn is_mt5_cmdline(cmdline: &str) -> bool {
    cmdline.split(|c: char| c.is_whitespace() || c == '\0').any(|tok| {
        let clean = tok.trim_matches(['"', '\'']);
        if clean.is_empty() { return false; }
        let base = clean.rsplit(['/', '\\']).next().unwrap_or(clean).to_ascii_lowercase();
        base.contains("terminal64")
            || matches!(base.as_str(), "wine" | "wine64" | "wineserver")
            || base.starts_with("wine-")
            || base.starts_with("wine64-")
    })
}

/// Extracts process start-time (field 22) from Linux `/proc/<pid>/stat`, rejecting zombies.
pub fn parse_proc_stat_starttime(stat: &str) -> Option<String> {
    let mut fields = stat.rsplit_once(')')?.1.split_whitespace();
    let state = fields.next()?;
    if state == "Z" || state == "X" { return None; }
    let start = fields.nth(18)?;
    if !start.is_empty() && start.bytes().all(|b| b.is_ascii_digit()) { Some(start.to_string()) } else { None }
}

#[cfg(all(unix, not(target_os = "linux")))]
fn ps_field(pid: u32, field: &str) -> Option<String> {
    let out = std::process::Command::new("ps").args(["-p", &pid.to_string(), "-o", field]).output().ok()?;
    if !out.status.success() { return None; }
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if text.is_empty() { None } else { Some(text) }
}

pub fn read_process_identity(pid: u32) -> Option<String> {
    if pid == 0 { return None; }
    #[cfg(target_os = "linux")]
    { std::fs::read_to_string(format!("/proc/{pid}/stat")).ok().and_then(|s| parse_proc_stat_starttime(&s)) }
    #[cfg(target_os = "macos")]
    { ps_field(pid, "lstart=") }
    #[cfg(not(any(target_os = "linux", target_os = "macos")))]
    { None }
}

#[cfg(unix)]
pub fn read_process_cmdline(pid: u32) -> Option<String> {
    if pid == 0 { return None; }
    #[cfg(target_os = "linux")]
    {
        let bytes = std::fs::read(format!("/proc/{pid}/cmdline")).ok()?;
        let trimmed = String::from_utf8_lossy(&bytes).replace('\0', " ").trim().to_string();
        if trimmed.is_empty() { None } else { Some(trimmed) }
    }
    #[cfg(not(target_os = "linux"))]
    { ps_field(pid, "command=") }
}

#[cfg(unix)]
pub fn is_mt5_process(pid: u32) -> bool {
    pid > 0 && is_process_alive(pid) && read_process_cmdline(pid).as_deref().map(is_mt5_cmdline).unwrap_or(false)
}

/// Windows Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
/// Ensures assigned MT5 `terminal64.exe` terminates if Vexel crashes or is force-closed.
pub struct ManagedProcessJob {
    #[cfg(windows)]
    raw_handle: usize,
}

#[cfg(windows)]
impl ManagedProcessJob {
    pub fn new() -> Option<Self> {
        use std::ffi::c_void;
        use std::mem::{size_of, zeroed};
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::JobObjects::{
            CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() { return None; }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                handle, JobObjectExtendedLimitInformation,
                (&info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION) as *const c_void,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 { CloseHandle(handle); return None; }
            Some(Self { raw_handle: handle as usize })
        }
    }

    pub fn assign_pid(&self, pid: u32) -> bool {
        use std::ffi::c_void;
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
        use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE};
        if pid == 0 || self.raw_handle == 0 { return false; }
        unsafe {
            let proc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
            if proc.is_null() { return false; }
            let ok = AssignProcessToJobObject(self.raw_handle as *mut c_void, proc) != 0;
            CloseHandle(proc);
            ok
        }
    }
}

#[cfg(windows)]
impl Drop for ManagedProcessJob {
    fn drop(&mut self) {
        if self.raw_handle != 0 {
            unsafe { windows_sys::Win32::Foundation::CloseHandle(self.raw_handle as *mut std::ffi::c_void); }
            self.raw_handle = 0;
        }
    }
}

#[cfg(not(windows))]
impl ManagedProcessJob {
    pub fn new() -> Option<Self> { None }
    pub fn assign_pid(&self, _pid: u32) -> bool { false }
}

/// Returns `true` while the OS kernel still reports `pid` active (independent of window teardown).
#[cfg(windows)]
pub fn is_process_alive(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    if pid == 0 { return false; }
    unsafe {
        let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if proc.is_null() { return false; }
        let mut code: u32 = 0;
        let ok = GetExitCodeProcess(proc, &mut code) != 0;
        CloseHandle(proc);
        ok && code == STILL_ACTIVE as u32
    }
}

#[cfg(windows)]
pub fn terminate_pid(pid: u32) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    if pid == 0 { return; }
    unsafe {
        let proc = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if !proc.is_null() { let _ = TerminateProcess(proc, 1); CloseHandle(proc); }
    }
}

#[cfg(unix)]
fn run_kill(args: &[&str]) -> bool {
    matches!(
        std::process::Command::new("kill").args(args)
            .stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status(),
        Ok(s) if s.success()
    )
}

#[cfg(unix)]
pub fn is_process_alive(pid: u32) -> bool { pid > 0 && run_kill(&["-0", &pid.to_string()]) }

#[cfg(unix)]
pub fn signal_process_or_group(pid: u32, signal: &str) {
    if pid <= 1 { return; }
    let flag = format!("-{signal}");
    if !run_kill(&[&flag, "--", &format!("-{pid}")]) {
        let _ = run_kill(&[&flag, &pid.to_string()]);
    }
}

#[cfg(unix)]
pub fn terminate_pid(pid: u32) { signal_process_or_group(pid, "KILL"); }

#[cfg(not(any(windows, unix)))]
pub fn is_process_alive(_pid: u32) -> bool { false }

#[cfg(not(any(windows, unix)))]
pub fn terminate_pid(_pid: u32) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_pid_markers_and_verifies_mt5_cmdlines() {
        assert_eq!(parse_pid_marker("14280\r\n"), Some(14280));
        assert_eq!(parse_pid_marker_record("14280\n987654\n"), Some(PidMarker { pid: 14280, identity: Some("987654".into()) }));
        assert_eq!(parse_pid_marker("0"), None);
        assert_eq!(parse_pid_marker("abc"), None);
        assert!(is_mt5_cmdline(r"/usr/bin/wine64 C:\Program Files\MetaTrader 5\terminal64.exe /config:C:\windows\temp\a.ini"));
        assert!(is_mt5_cmdline("/Applications/MetaTrader 5.app/Contents/SharedSupport/wine/bin/wine"));
        assert!(is_mt5_cmdline("/usr/bin/wine-preloader C:\\Program Files\\MetaTrader 5\\terminal64.exe"));
        assert!(!is_mt5_cmdline("/usr/bin/twine upload dist/*"));
        assert!(!is_mt5_cmdline("/usr/sbin/sshd -D"));
        assert!(!is_mt5_cmdline("(wine64)"));
        assert!(!is_mt5_cmdline(""));
        let stat = "1234 (wine64 (MT5)) S 1 1234 1234 0 -1 4194304 10 0 0 0 5 2 0 0 20 0 1 0 543210 100 50";
        assert_eq!(parse_proc_stat_starttime(stat).as_deref(), Some("543210"));
        assert_eq!(parse_proc_stat_starttime("1234 (wine64) Z 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 543210"), None);
    }

    #[cfg(windows)]
    #[test]
    fn creates_kill_on_close_job_and_detects_current_process_alive() {
        assert!(ManagedProcessJob::new().is_some());
        assert!(is_process_alive(std::process::id()));
        assert!(!is_process_alive(0));
    }
}
