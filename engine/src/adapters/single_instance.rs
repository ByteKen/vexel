use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const DEFAULT_ADDR: &str = "127.0.0.1:47419";
const HELLO_PREFIX: &str = "VEXEL-HELLO:";
const IO_TIMEOUT: Duration = Duration::from_millis(1200);
const PEER_IO_TIMEOUT: Duration = Duration::from_millis(300);
const MAX_CMD_BYTES: u64 = 64;

pub enum SingleInstanceOutcome {
    Primary(SingleInstanceGuard),
    /// Existing running Vexel instance was confirmed and signaled; caller should exit immediately.
    SecondaryNotified,
    /// Port was occupied by an unrelated process; allow startup without false exit.
    Unavailable,
}

pub struct SingleInstanceGuard {
    listener: TcpListener,
    addr: SocketAddr,
}

#[derive(Clone)]
pub struct SingleInstanceHandle {
    addr: SocketAddr,
    stopped: Arc<AtomicBool>,
}

impl SingleInstanceHandle {
    /// Stops the single-instance acceptor and frees `127.0.0.1:47419` immediately so
    /// an in-app updater restart does not collide with the exiting process.
    pub fn release(&self) {
        if !self.stopped.swap(true, Ordering::SeqCst) {
            let _ = TcpStream::connect_timeout(&self.addr, Duration::from_millis(200));
        }
    }
}

#[derive(Default)]
pub struct SingleInstanceState(pub Mutex<Option<SingleInstanceHandle>>);

impl SingleInstanceState {
    pub fn release(&self) {
        if let Ok(mut slot) = self.0.lock() {
            if let Some(handle) = slot.take() {
                handle.release();
            }
        }
    }
}

impl SingleInstanceGuard {
    /// Spawns a lightweight background acceptor that invokes `on_show` whenever another Vexel
    /// launch requests the running instance to reveal and focus its window.
    pub fn spawn_listener<F>(self, on_show: F) -> SingleInstanceHandle
    where
        F: Fn() + Send + Sync + 'static,
    {
        let stopped = Arc::new(AtomicBool::new(false));
        let stop_bg = Arc::clone(&stopped);
        let addr = self.addr;
        std::thread::spawn(move || {
            for stream in self.listener.incoming().flatten() {
                if stop_bg.load(Ordering::SeqCst) {
                    break;
                }
                handle_peer(stream, &on_show);
            }
        });
        SingleInstanceHandle { addr, stopped }
    }
}

/// Acquires the single-instance lock for Vexel. If another Vexel instance is already running,
/// grants it foreground focus permission (Windows) and signals it to restore from the tray.
pub fn acquire_single_instance(start_hidden: bool) -> SingleInstanceOutcome {
    let addr: SocketAddr = DEFAULT_ADDR.parse().expect("valid loopback address");
    acquire_on(addr, start_hidden)
}

fn acquire_on(addr: SocketAddr, start_hidden: bool) -> SingleInstanceOutcome {
    match TcpListener::bind(addr) {
        Ok(listener) => {
            let bound = listener.local_addr().unwrap_or(addr);
            SingleInstanceOutcome::Primary(SingleInstanceGuard { listener, addr: bound })
        }
        Err(_) => {
            if notify_existing(addr, !start_hidden) {
                SingleInstanceOutcome::SecondaryNotified
            } else {
                SingleInstanceOutcome::Unavailable
            }
        }
    }
}

fn handle_peer<F: Fn()>(mut stream: TcpStream, on_show: &F) {
    let _ = stream.set_read_timeout(Some(PEER_IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(PEER_IO_TIMEOUT));
    let hello = format!("{}{}\n", HELLO_PREFIX, std::process::id());
    if stream.write_all(hello.as_bytes()).is_err() {
        return;
    }
    let _ = stream.flush();

    let mut line = String::new();
    let mut reader = BufReader::new((&stream).take(MAX_CMD_BYTES));
    if reader.read_line(&mut line).is_err() {
        return;
    }
    let cmd = line.trim();
    if cmd == "SHOW" {
        on_show();
    }
    if cmd == "SHOW" || cmd == "PING" {
        let _ = stream.write_all(b"OK\n");
        let _ = stream.flush();
    }
}

fn notify_existing(addr: SocketAddr, request_show: bool) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, IO_TIMEOUT) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

    let mut hello = String::new();
    let Ok(_) = BufReader::new(&stream).read_line(&mut hello) else {
        return false;
    };
    let Some(pid_str) = hello.trim().strip_prefix(HELLO_PREFIX) else {
        return false;
    };
    if let Ok(pid) = pid_str.parse::<u32>() {
        allow_foreground_for_pid(pid);
    }

    let cmd = if request_show { b"SHOW\n" } else { b"PING\n" };
    if stream.write_all(cmd).is_err() {
        return false;
    }
    let _ = stream.flush();

    let mut ack = String::new();
    BufReader::new(&stream).read_line(&mut ack).is_ok() && ack.trim() == "OK"
}

#[cfg(windows)]
fn allow_foreground_for_pid(pid: u32) {
    use windows_sys::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow;
    unsafe {
        let _ = AllowSetForegroundWindow(pid);
    }
}

#[cfg(not(windows))]
fn allow_foreground_for_pid(_pid: u32) {}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    #[test]
    fn secondary_launch_notifies_primary_and_triggers_show() {
        let probe = TcpListener::bind("127.0.0.1:0").expect("ephemeral port");
        let addr = probe.local_addr().unwrap();
        drop(probe);

        let guard = match acquire_on(addr, false) {
            SingleInstanceOutcome::Primary(g) => g,
            _ => panic!("expected primary instance"),
        };

        let shown = Arc::new(AtomicUsize::new(0));
        let shown_bg = Arc::clone(&shown);
        let handle = guard.spawn_listener(move || {
            shown_bg.fetch_add(1, Ordering::SeqCst);
        });

        // Foreground second launch wakes primary
        match acquire_on(addr, false) {
            SingleInstanceOutcome::SecondaryNotified => {}
            SingleInstanceOutcome::Primary(_) => panic!("second bind unexpectedly succeeded on {addr}"),
            SingleInstanceOutcome::Unavailable => panic!("notify_existing returned false on {addr}"),
        }
        assert_eq!(shown.load(Ordering::SeqCst), 1);

        // Background second launch confirms primary without popping the window
        assert!(matches!(acquire_on(addr, true), SingleInstanceOutcome::SecondaryNotified));
        assert_eq!(shown.load(Ordering::SeqCst), 1);

        // Releasing before restart frees the port immediately for the relaunched process
        handle.release();
        std::thread::sleep(Duration::from_millis(40));
        assert!(matches!(acquire_on(addr, false), SingleInstanceOutcome::Primary(_)));
    }
}
