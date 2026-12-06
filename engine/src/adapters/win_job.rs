use std::path::{Path, PathBuf};

const PID_MARKER_FILE: &str = "managed_mt5.pid";

pub fn pid_marker_path(app_dir: &Path) -> PathBuf {
    app_dir.join(PID_MARKER_FILE)
}

pub fn parse_pid_marker(raw: &str) -> Option<u32> {
    raw.trim().parse::<u32>().ok().filter(|&p| p > 0)
}

pub fn read_pid_marker(path: &Path) -> Option<u32> {
    std::fs::read_to_string(path).ok().and_then(|s| parse_pid_marker(&s))
}

pub fn write_pid_marker(path: &Path, pid: u32) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(path, pid.to_string().as_bytes());
}

pub fn clear_pid_marker(path: &Path) {
    let _ = std::fs::remove_file(path);
}

/// Windows Job Object configured with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
/// Ensures any assigned MT5 `terminal64.exe` (and its child/LiveUpdate processes)
/// is terminated by the Windows kernel even if Vexel crashes, receives Ctrl+C,
/// or is killed from Task Manager.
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
            if handle.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                (&info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION) as *const c_void,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                CloseHandle(handle);
                return None;
            }
            Some(Self { raw_handle: handle as usize })
        }
    }

    pub fn assign_pid(&self, pid: u32) -> bool {
        use std::ffi::c_void;
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
        use windows_sys::Win32::System::Threading::{
            OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
        };
        if pid == 0 || self.raw_handle == 0 {
            return false;
        }
        unsafe {
            let proc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
            if proc.is_null() {
                return false;
            }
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
            unsafe {
                windows_sys::Win32::Foundation::CloseHandle(self.raw_handle as *mut std::ffi::c_void);
            }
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
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    if pid == 0 {
        return false;
    }
    unsafe {
        let proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if proc.is_null() {
            return false;
        }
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
    if pid == 0 {
        return;
    }
    unsafe {
        let proc = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if !proc.is_null() {
            let _ = TerminateProcess(proc, 1);
            CloseHandle(proc);
        }
    }
}

#[cfg(unix)]
pub fn is_process_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    matches!(
        std::process::Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status(),
        Ok(s) if s.success()
    )
}

#[cfg(unix)]
pub fn terminate_pid(pid: u32) {
    if pid == 0 {
        return;
    }
    let _ = std::process::Command::new("kill")
        .args(["-9", &pid.to_string()])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status();
}

#[cfg(not(any(windows, unix)))]
pub fn is_process_alive(_pid: u32) -> bool { false }

#[cfg(not(any(windows, unix)))]
pub fn terminate_pid(_pid: u32) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_pid_markers_and_rejects_invalid_values() {
        assert_eq!(parse_pid_marker("14280\r\n"), Some(14280));
        assert_eq!(parse_pid_marker("0"), None);
        assert_eq!(parse_pid_marker("abc"), None);
        assert_eq!(parse_pid_marker(""), None);
    }

    #[cfg(windows)]
    #[test]
    fn creates_kill_on_close_job_and_detects_current_process_alive() {
        let job = ManagedProcessJob::new();
        assert!(job.is_some());
        assert!(is_process_alive(std::process::id()));
        assert!(!is_process_alive(0));
    }
}
