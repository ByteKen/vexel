use std::path::{Path, PathBuf};
use std::sync::Arc;
use crate::adapters::mt5_discovery::read_mt5_text_file;
use crate::adapters::mt5_supervisor::WindowsMt5Supervisor;
use crate::domain::supervisor::SupervisorState;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Mt5LogSignal {
    AuthFailed(String),
    BrokerOffline(String),
    SocketWhitelistRequired,
    LiveUpdate,
    EaLoaded,
    Authorized,
}

#[derive(Debug, Clone, Default)]
pub struct LogFileCursor {
    pub path: Option<PathBuf>,
    pub lines_read: usize,
}

#[derive(Debug, Clone, Default)]
pub struct LogCursor {
    pub terminal: LogFileCursor,
    pub mql5: LogFileCursor,
}

fn find_latest_log_in(dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|s| s.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("log")))
        .max_by_key(|p| std::fs::metadata(p).and_then(|m| m.modified()).ok())
}

fn capture_file_cursor(dir: PathBuf) -> LogFileCursor {
    let path = find_latest_log_in(&dir);
    let lines_read = path.as_ref().and_then(|p| read_mt5_text_file(p)).map(|s| s.lines().count()).unwrap_or(0);
    LogFileCursor { path, lines_read }
}

pub fn capture_log_cursor(data_dir: &Path) -> LogCursor {
    LogCursor {
        terminal: capture_file_cursor(data_dir.join("logs")),
        mql5: capture_file_cursor(data_dir.join("MQL5").join("Logs")),
    }
}

pub fn parse_mt5_log_line(line: &str) -> Option<Mt5LogSignal> {
    let lower = line.to_ascii_lowercase();
    if lower.contains("authorization on") && lower.contains("failed") {
        let msg = line.split('\t').last().unwrap_or(line).trim().to_string();
        return Some(Mt5LogSignal::AuthFailed(msg));
    }
    if lower.contains("network")
        && (lower.contains("no connection to ") || (lower.contains("connection to ") && lower.contains(" lost")))
    {
        let msg = line.split('\t').last().unwrap_or(line).trim().to_string();
        return Some(Mt5LogSignal::BrokerOffline(msg));
    }
    if (lower.contains("vexelbridge")
        && (lower.contains("tcperr=4014") || lower.contains("err=4014") || lower.contains("allow webrequest")))
        || (lower.contains("socketconnect") && lower.contains("4014"))
    {
        return Some(Mt5LogSignal::SocketWhitelistRequired);
    }
    if lower.contains("liveupdate") && lower.contains("start") {
        return Some(Mt5LogSignal::LiveUpdate);
    }
    if lower.contains("expert vexelbridge") && lower.contains("loaded successfully") {
        return Some(Mt5LogSignal::EaLoaded);
    }
    if lower.contains("authorized on") && !lower.contains("failed") {
        return Some(Mt5LogSignal::Authorized);
    }
    None
}

fn poll_dir_signals(dir: &Path, cursor: &mut LogFileCursor) -> Vec<Mt5LogSignal> {
    let Some(path) = find_latest_log_in(dir) else { return Vec::new(); };
    if cursor.path.as_ref() != Some(&path) {
        cursor.path = Some(path.clone());
        cursor.lines_read = 0;
    }
    let Some(content) = read_mt5_text_file(&path) else { return Vec::new(); };
    let all_lines: Vec<&str> = content.lines().collect();
    if all_lines.len() <= cursor.lines_read { return Vec::new(); }
    let signals = all_lines[cursor.lines_read..].iter().filter_map(|l| parse_mt5_log_line(l)).collect();
    cursor.lines_read = all_lines.len();
    signals
}

pub fn poll_new_log_signals(data_dir: &Path, cursor: &mut LogCursor) -> Vec<Mt5LogSignal> {
    let mut signals = poll_dir_signals(&data_dir.join("logs"), &mut cursor.terminal);
    signals.extend(poll_dir_signals(&data_dir.join("MQL5").join("Logs"), &mut cursor.mql5));
    signals
}

pub fn apply_log_signal(
    state: &mut SupervisorState,
    last_error: &mut Option<String>,
    signal: Mt5LogSignal,
) -> Option<(&'static str, String)> {
    match signal {
        Mt5LogSignal::AuthFailed(msg) => {
            let changed = *state != SupervisorState::Error || last_error.as_deref() != Some(&msg);
            *state = SupervisorState::Error;
            *last_error = Some(msg.clone());
            changed.then_some(("WARN", msg))
        }
        Mt5LogSignal::BrokerOffline(msg) => {
            let formatted = format!("Broker offline: {msg}");
            let changed = last_error.as_deref() != Some(formatted.as_str());
            *last_error = Some(formatted);
            changed.then(|| ("WARN", format!("MT5 broker network offline — {msg}")))
        }
        Mt5LogSignal::SocketWhitelistRequired => {
            let msg = "MT5 blocked local TCP (Error 4014). In MT5 open Tools -> Options -> Expert Advisors -> enable 'Allow DLL imports' or add 127.0.0.1 to 'Allow WebRequest'.".to_string();
            let changed = *state != SupervisorState::Error || last_error.as_deref() != Some(msg.as_str());
            *state = SupervisorState::Error;
            *last_error = Some(msg.clone());
            changed.then_some(("WARN", msg))
        }
        Mt5LogSignal::LiveUpdate => {
            let changed = *state != SupervisorState::Updating;
            let msg = "MT5 is installing a LiveUpdate and restarting…".to_string();
            *state = SupervisorState::Updating;
            *last_error = Some(msg.clone());
            changed.then_some(("INFO", msg))
        }
        Mt5LogSignal::Authorized => {
            if *state == SupervisorState::Connected {
                let was_offline = last_error.take().is_some();
                return was_offline.then(|| ("INFO", "MT5 broker connection restored — live quotes resumed".into()));
            }
            let was_blocked = matches!(*state, SupervisorState::Error | SupervisorState::Updating) || last_error.is_some();
            *state = SupervisorState::WaitingHandshake;
            *last_error = None;
            was_blocked.then(|| ("INFO", "MT5 authorized — waiting for VexelBridge EA…".into()))
        }
        Mt5LogSignal::EaLoaded => None,
    }
}

pub fn spawn_log_watcher(
    sup: Arc<WindowsMt5Supervisor>,
    emit_log: Arc<dyn Fn(&str, String) + Send + Sync>,
) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
        loop {
            interval.tick().await;
            for (level, msg) in sup.poll_startup_logs() {
                emit_log(level, msg);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_failed_is_not_swallowed_by_following_ea_loaded() {
        let mut state = SupervisorState::WaitingHandshake;
        let mut err = None;
        let lines = [
            "0\t10:42:00.165\tNetwork\t'10000002': authorization on XMGlobal-MT5 9 failed (Invalid account)",
            "0\t10:42:00.428\tExperts\texpert VexelBridge (XAUUSD,M15) loaded successfully",
        ];
        let emitted: Vec<_> = lines
            .iter()
            .filter_map(|l| parse_mt5_log_line(l))
            .filter_map(|sig| apply_log_signal(&mut state, &mut err, sig))
            .collect();

        assert_eq!(state, SupervisorState::Error);
        assert!(err.as_deref().unwrap_or("").contains("Invalid account"));
        assert_eq!(emitted.len(), 1);
        assert_eq!(emitted[0].0, "WARN");
    }

    #[test]
    fn live_update_then_authorized_clears_error() {
        let mut state = SupervisorState::WaitingHandshake;
        let mut err = None;

        let u = parse_mt5_log_line("0\t10:44:06.000\tLiveUpdate\tstart updating").unwrap();
        assert_eq!(apply_log_signal(&mut state, &mut err, u).unwrap().0, "INFO");
        assert_eq!(state, SupervisorState::Updating);

        let dup = parse_mt5_log_line("0\t10:44:07.000\tLiveUpdate\tstart relaunch").unwrap();
        assert!(apply_log_signal(&mut state, &mut err, dup).is_none());

        let ok = parse_mt5_log_line("0\t10:48:24.000\tNetwork\t'10000001': authorized on XMGlobal-MT5 5").unwrap();
        assert_eq!(apply_log_signal(&mut state, &mut err, ok).unwrap().0, "INFO");
        assert_eq!(state, SupervisorState::WaitingHandshake);
        assert!(err.is_none());
    }

    #[test]
    fn broker_offline_while_connected_sets_warning_and_clears_on_reauth() {
        let mut state = SupervisorState::Connected;
        let mut err = None;

        let lost = parse_mt5_log_line("IN\t2\t16:24:16.151\tNetwork\t'10000001': no connection to XMGlobal-MT5 5").unwrap();
        let (lvl, _) = apply_log_signal(&mut state, &mut err, lost).expect("should emit warn");
        assert_eq!(lvl, "WARN");
        assert_eq!(state, SupervisorState::Connected);
        assert!(err.as_deref().unwrap_or("").starts_with("Broker offline:"));

        let reauth = parse_mt5_log_line("RH\t0\t16:29:27.074\tNetwork\t'10000001': authorized on XMGlobal-MT5 5").unwrap();
        let (lvl2, _) = apply_log_signal(&mut state, &mut err, reauth).expect("should emit info");
        assert_eq!(lvl2, "INFO");
        assert_eq!(state, SupervisorState::Connected);
        assert!(err.is_none());
    }

    #[test]
    fn detects_4014_socket_whitelist_error_from_mql5_logs() {
        let base = std::env::temp_dir().join(format!("vexel_mql5_log_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let mql5_logs = base.join("MQL5").join("Logs");
        std::fs::create_dir_all(&mql5_logs).unwrap();
        let log_file = mql5_logs.join("20261221.LOG");
        std::fs::write(&log_file, "0\t10:00:00.000\tVexelBridge\tinit\n").unwrap();
        let mut cursor = capture_log_cursor(&base);
        assert!(poll_new_log_signals(&base, &mut cursor).is_empty());

        std::fs::write(
            &log_file,
            "0\t10:00:00.000\tVexelBridge\tinit\n0\t10:00:01.000\tVexelBridge\t[VexelBridge] Waiting for Vexel desktop app (pipeErr=0, tcpErr=4014, wsaErr=0)\n",
        ).unwrap();
        let sigs = poll_new_log_signals(&base, &mut cursor);
        assert_eq!(sigs, vec![Mt5LogSignal::SocketWhitelistRequired]);

        let mut state = SupervisorState::WaitingHandshake;
        let mut err = None;
        let (lvl, msg) = apply_log_signal(&mut state, &mut err, sigs[0].clone()).unwrap();
        assert_eq!(lvl, "WARN");
        assert_eq!(state, SupervisorState::Error);
        assert!(msg.contains("4014") && msg.contains("127.0.0.1"));
        let _ = std::fs::remove_dir_all(&base);
    }
}
