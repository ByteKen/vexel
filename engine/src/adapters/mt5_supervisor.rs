use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use crate::adapters::mt5_discovery::{
    discover_mt5_terminals, expand_user_path, install_ea_into_terminal, resolve_data_dir,
    write_ea_transport_preset,
};
use crate::adapters::mt5_log_tail::{
    apply_log_signal, capture_log_cursor, poll_new_log_signals, LogCursor, Mt5LogSignal,
};
use crate::adapters::mt5_profile_cleanup::prune_startup_bridge_charts;
use crate::adapters::win_job::{
    clear_pid_marker, is_process_alive, pid_marker_path, read_pid_marker_record,
    read_process_identity, write_pid_marker_with_identity, ManagedProcessJob,
};
use crate::adapters::win_window::{
    close_existing_unbridged_mt5, close_mt5_graceful_then_kill, find_hidden_mt5_pid,
    has_mt5_window_for_pid, has_running_mt5_window, set_mt5_windows_state,
};
use crate::domain::market::{ApiError, TransportKind};
use crate::domain::supervisor::{
    Mt5AccountProfile, Mt5TerminalInfo, SupervisorState, SupervisorStatus,
};
use crate::ports::supervisor::TerminalSupervisorPort;
use crate::use_cases::mt5_ini::build_startup_ini;

struct Inner {
    state: SupervisorState, child: Option<Child>, managed_pid: Option<u32>,
    launched_by_vexel: bool, terminal_path: Option<String>, data_dir: Option<PathBuf>,
    log_cursor: LogCursor, temp_ini_path: Option<PathBuf>, passwordless_ini: Option<String>,
    password_stripped: bool, last_error: Option<String>,
}

pub struct WindowsMt5Supervisor {
    inner: Mutex<Inner>, keep_hidden: Arc<AtomicBool>,
    job: Option<ManagedProcessJob>, state_dir: Option<PathBuf>,
    pid_file: Option<PathBuf>, ini_seq: AtomicU64,
}

impl Inner {
    fn snapshot(&self) -> SupervisorStatus {
        SupervisorStatus {
            state: self.state, managed_pid: self.managed_pid,
            terminal_path: self.terminal_path.clone(), last_error: self.last_error.clone(),
            temp_ini_shredded: self.password_stripped,
        }
    }
}

impl Default for WindowsMt5Supervisor {
    fn default() -> Self { Self::build(None) }
}

impl WindowsMt5Supervisor {
    pub fn with_state_dir(app_dir: PathBuf) -> Self { Self::build(Some(app_dir)) }

    fn build(state_dir: Option<PathBuf>) -> Self {
        let pid_file = state_dir.as_deref().map(pid_marker_path);
        let job = ManagedProcessJob::new();
        let adopted_pid = pid_file.as_deref().and_then(|marker| {
            let rec = read_pid_marker_record(marker)?;
            let id_ok = rec.identity.as_deref().map_or(true, |exp| read_process_identity(rec.pid).as_deref() == Some(exp));
            if is_process_alive(rec.pid) && id_ok && has_mt5_window_for_pid(rec.pid) {
                if let Some(ref j) = job { let _ = j.assign_pid(rec.pid); }
                Some(rec.pid)
            } else { clear_pid_marker(marker); None }
        });
        Self {
            inner: Mutex::new(Inner {
                state: SupervisorState::Stopped, child: None, managed_pid: adopted_pid,
                launched_by_vexel: adopted_pid.is_some(), terminal_path: None, data_dir: None,
                log_cursor: LogCursor::default(), temp_ini_path: None, passwordless_ini: None,
                password_stripped: true, last_error: None,
            }),
            keep_hidden: Arc::new(AtomicBool::new(true)), job, state_dir, pid_file, ini_seq: AtomicU64::new(0),
        }
    }

    fn next_startup_ini_path(&self, exe: &Path) -> PathBuf {
        #[cfg(not(windows))] let preferred = crate::adapters::mt5_wine::wine_temp_dir_for_exe(exe);
        #[cfg(windows)] let preferred: Option<PathBuf> = { let _ = exe; None };
        let dir = preferred
            .or_else(|| self.state_dir.as_deref().map(|d| { let _ = std::fs::create_dir_all(d); d.to_path_buf() }))
            .unwrap_or_else(std::env::temp_dir);
        let seq = self.ini_seq.fetch_add(1, Ordering::Relaxed) + 1;
        dir.join(format!("vexel_mt5_{}_{seq}.ini", std::process::id()))
    }

    fn bind_managed_pid(&self, pid: u32) {
        if let Some(ref j) = self.job { let _ = j.assign_pid(pid); }
        if let Some(ref m) = self.pid_file { write_pid_marker_with_identity(m, pid, read_process_identity(pid).as_deref()); }
    }
}

fn zero_overwrite_file(path: &Path) { if let Ok(m) = std::fs::metadata(path) { if m.len() > 0 { let _ = std::fs::write(path, vec![0u8; m.len() as usize]); } } }
fn strip_password_from_ini(path: &Path, safe: &str) { zero_overwrite_file(path); let _ = std::fs::write(path, safe.as_bytes()); }
fn delete_ini(path: &Path) { zero_overwrite_file(path); let _ = std::fs::remove_file(path); }
#[cfg(unix)] fn write_private_ini(path: &Path, bytes: &[u8]) -> Result<(), ApiError> { use std::{io::Write, os::unix::fs::OpenOptionsExt}; let _ = std::fs::remove_file(path); std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(path).and_then(|mut f| f.write_all(bytes)).map_err(|e| ApiError::new("TEMP_INI_WRITE_ERROR", format!("Write startup INI failed: {e}"))) }
#[cfg(not(unix))] fn write_private_ini(path: &Path, bytes: &[u8]) -> Result<(), ApiError> { std::fs::write(path, bytes).map_err(|e| ApiError::new("TEMP_INI_WRITE_ERROR", format!("Write startup INI failed: {e}"))) }

impl WindowsMt5Supervisor {
    fn mark_disconnected_inner(g: &mut Inner, reason: Option<String>) {
        g.state = if g.managed_pid.is_some() || has_running_mt5_window() { SupervisorState::Reconnecting } else { SupervisorState::Stopped };
        g.last_error = reason;
    }
    pub fn mark_disconnected(&self, reason: Option<String>) { if let Ok(mut g) = self.inner.lock() { Self::mark_disconnected_inner(&mut g, reason); } }

    pub fn poll_startup_logs(&self) -> Vec<(&'static str, String)> {
        let (data_dir, mut cursor, early_exit) = {
            let Ok(mut g) = self.inner.lock() else { return Vec::new() };
            if g.state == SupervisorState::Stopped { return Vec::new(); }
            let exited = (g.state == SupervisorState::WaitingHandshake)
                .then(|| g.child.as_mut().and_then(|c| c.try_wait().ok().flatten()))
                .flatten()
                .map(|st| {
                    let msg = format!("MT5 exited before bridge handshake (status {st}). Check Wine runner or launch MT5 manually.");
                    g.state = SupervisorState::Error; g.last_error = Some(msg.clone()); g.child = None; g.managed_pid = None;
                    ("WARN", msg)
                });
            (g.data_dir.clone(), g.log_cursor.clone(), exited)
        };
        let mut out: Vec<(&'static str, String)> = early_exit.into_iter().collect();
        let Some(dir) = data_dir else { return out; };
        let signals = poll_new_log_signals(&dir, &mut cursor);
        let needs_unhide = signals.iter().any(|s| matches!(s, Mt5LogSignal::SocketWhitelistRequired));
        let needs_shred = signals.iter().any(|s| matches!(s, Mt5LogSignal::Authorized));
        let (events, pid) = {
            let Ok(mut g) = self.inner.lock() else { return out };
            let inner = &mut *g;
            inner.log_cursor = cursor;
            let ev: Vec<_> = signals.into_iter().filter_map(|sig| apply_log_signal(&mut inner.state, &mut inner.last_error, sig)).collect();
            (ev, inner.managed_pid)
        };
        if needs_shred { self.strip_secret_now(); }
        if needs_unhide { self.keep_hidden.store(false, Ordering::Relaxed); let _ = set_mt5_windows_state(pid, true); }
        out.extend(events);
        out
    }

    pub fn strip_secret_now(&self) {
        if let Ok(mut g) = self.inner.lock() { if !g.password_stripped { if let (Some(p), Some(s)) = (g.temp_ini_path.as_ref(), g.passwordless_ini.as_ref()) { strip_password_from_ini(p, s); } g.password_stripped = true; } }
    }
}

impl TerminalSupervisorPort for WindowsMt5Supervisor {
    fn discover_terminals(&self) -> Vec<Mt5TerminalInfo> { discover_mt5_terminals() }
    fn install_bridge_ea(&self, terminal_path: &str) -> Result<String, ApiError> { install_ea_into_terminal(terminal_path) }

    fn launch_background(&self, profile: &Mt5AccountProfile, password: Option<&str>) -> Result<SupervisorStatus, ApiError> {
        let exe = expand_user_path(&profile.terminal_path);
        if exe.as_os_str().is_empty() || !exe.exists() {
            return Err(ApiError::new("MT5_EXE_NOT_FOUND", format!("MT5 not found at {}", exe.display())));
        }
        if !profile.isolated_portable && has_running_mt5_window() {
            #[cfg(not(windows))] let pref = crate::adapters::mt5_wine::detect_wine_prefix(&exe);
            #[cfg(windows)] let pref: Option<PathBuf> = None;
            close_existing_unbridged_mt5(pref.as_deref());
        }
        install_ea_into_terminal(&profile.terminal_path)?;
        let data_dir = resolve_data_dir(&exe);
        // Named pipes do not cross Wine -> macOS/Linux host boundaries; default to local TCP there.
        #[cfg(windows)] let launch_profile = profile;
        #[cfg(not(windows))] let launch_owned = Mt5AccountProfile { transport: TransportKind::LocalTcp, ..profile.clone() };
        #[cfg(not(windows))] let launch_profile = &launch_owned;
        let preset_name = data_dir.as_ref().and_then(|d| write_ea_transport_preset(d, if launch_profile.transport == TransportKind::LocalTcp { 2 } else { 0 }));
        if let Some(ref d) = data_dir { let _ = prune_startup_bridge_charts(d, "EURUSD", 15); }
        let log_cursor = data_dir.as_ref().map(|d| capture_log_cursor(d)).unwrap_or_default();
        let safe_ini = build_startup_ini(launch_profile, None, "EURUSD", "M15", preset_name.as_deref())?;
        let boot_ini = build_startup_ini(launch_profile, password, "EURUSD", "M15", preset_name.as_deref())?;
        let ini_path = self.next_startup_ini_path(&exe);
        write_private_ini(&ini_path, boot_ini.as_bytes())?;
        let mut cmd = crate::adapters::mt5_wine::build_mt5_launch_command(
            &exe, &ini_path, launch_profile.isolated_portable, launch_profile.wine_runner_path.as_deref(),
        ).inspect_err(|_| delete_ini(&ini_path))?;
        let child = cmd.spawn().map_err(|e| { delete_ini(&ini_path); ApiError::new("MT5_SPAWN_ERROR", format!("Failed launching terminal64.exe: {e}")) })?;
        let pid = child.id();
        self.bind_managed_pid(pid);

        self.keep_hidden.store(true, Ordering::Relaxed);
        #[cfg(windows)] {
            let hide_flag = Arc::clone(&self.keep_hidden);
            std::thread::spawn(move || { for _ in 0..36 { std::thread::sleep(std::time::Duration::from_millis(250)); if !hide_flag.load(Ordering::Relaxed) { break; } let _ = set_mt5_windows_state(Some(pid), false); } });
        }

        let (strip_path, strip_safe) = (ini_path.clone(), safe_ini.clone());
        let has_pwd = password.map(|s| !s.is_empty()).unwrap_or(false);
        if has_pwd {
            let secs = if cfg!(windows) { 10 } else { 45 };
            std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(secs)); if strip_path.exists() { strip_password_from_ini(&strip_path, &strip_safe); } });
        }

        let mut g = self.inner.lock().map_err(|_| ApiError::new("SUPERVISOR_LOCK_ERROR", "Lock poisoned."))?;
        if let Some(old_ini) = g.temp_ini_path.replace(ini_path) { delete_ini(&old_ini); }
        g.child = Some(child); g.managed_pid = Some(pid); g.launched_by_vexel = true;
        g.terminal_path = Some(exe.to_string_lossy().into_owned()); g.data_dir = data_dir;
        g.log_cursor = log_cursor; g.passwordless_ini = Some(safe_ini);
        g.password_stripped = !has_pwd; g.state = SupervisorState::WaitingHandshake; g.last_error = None;
        Ok(g.snapshot())
    }

    fn notify_bridge_connected(&self) {
        self.strip_secret_now();
        let (pid, owned) = match self.inner.lock() {
            Ok(mut g) => {
                g.state = SupervisorState::Connected; g.last_error = None;
                if !g.launched_by_vexel {
                    if let Some(hidden_pid) = find_hidden_mt5_pid() {
                        self.bind_managed_pid(hidden_pid);
                        g.managed_pid = Some(hidden_pid); g.launched_by_vexel = true;
                    }
                }
                (g.managed_pid, g.launched_by_vexel)
            }
            Err(_) => (None, false),
        };
        if owned && self.keep_hidden.load(Ordering::Relaxed) { let _ = set_mt5_windows_state(pid, false); }
    }

    fn stop_managed(&self) -> Result<(), ApiError> {
        let (mut child, pid, owned, data_dir) = {
            let mut g = self.inner.lock().map_err(|_| ApiError::new("SUPERVISOR_LOCK_ERROR", "Lock poisoned."))?;
            if let Some(ini) = g.temp_ini_path.take() { delete_ini(&ini); }
            let owned = g.launched_by_vexel;
            g.password_stripped = true; g.launched_by_vexel = false;
            g.state = SupervisorState::Stopped; g.last_error = None;
            (g.child.take(), g.managed_pid.take(), owned, g.data_dir.clone())
        };
        if owned || pid.is_some() { close_mt5_graceful_then_kill(pid, child.as_mut()); }
        if let Some(ref marker) = self.pid_file { clear_pid_marker(marker); }
        if let Some(mut c) = child { if matches!(c.try_wait(), Ok(None)) { let _ = c.kill(); } let _ = c.wait(); }
        if let Some(ref d) = data_dir { let _ = prune_startup_bridge_charts(d, "EURUSD", 15); }
        Ok(())
    }

    fn stop_if_managed(&self) { if self.inner.lock().map(|g| g.launched_by_vexel).unwrap_or(false) { let _ = self.stop_managed(); } }
    fn show_window(&self) -> Result<bool, ApiError> { self.keep_hidden.store(false, Ordering::Relaxed); Ok(set_mt5_windows_state(self.inner.lock().ok().and_then(|g| g.managed_pid), true)) }
    fn minimize_window(&self) -> Result<bool, ApiError> { self.keep_hidden.store(true, Ordering::Relaxed); Ok(set_mt5_windows_state(self.inner.lock().ok().and_then(|g| g.managed_pid), false)) }

    fn status(&self) -> SupervisorStatus {
        self.inner.lock().map(|g| g.snapshot()).unwrap_or_else(|_| SupervisorStatus {
            state: SupervisorState::Error, managed_pid: None, terminal_path: None,
            last_error: Some("Lock poisoned".into()), temp_ini_shredded: true,
        })
    }
}
