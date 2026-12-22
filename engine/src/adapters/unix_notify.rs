#[cfg(not(windows))]
use crate::domain::market::ApiError;

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn reap_in_background(mut child: std::process::Child) {
    std::thread::spawn(move || {
        let _ = child.wait();
    });
}

#[cfg(target_os = "macos")]
pub fn send_notification(title: &str, body: &str, silent: bool) -> Result<(), ApiError> {
    let clean_title = title.trim();
    let clean_body = if body.trim().is_empty() { "Alert triggered" } else { body.trim() };
    let script = if silent {
        "display notification (item 2 of argv) with title (item 1 of argv)"
    } else {
        "display notification (item 2 of argv) with title (item 1 of argv) sound name \"Glass\""
    };
    let child = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", "on run argv", "-e", script, "-e", "end run", "--", clean_title, clean_body])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| ApiError::new("NOTIFY_SPAWN_FAILED", format!("osascript failed: {e}")))?;
    reap_in_background(child);
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn send_notification(title: &str, body: &str, silent: bool) -> Result<(), ApiError> {
    let clean_title = title.trim();
    let clean_body = if body.trim().is_empty() { "Alert triggered" } else { body.trim() };
    let mut cmd = std::process::Command::new("notify-send");
    cmd.args(["--app-name=Vexel", "--urgency=normal"]);
    if silent {
        cmd.args(["-h", "int:suppress-sound:1"]);
    }
    let child = cmd
        .args(["--", clean_title, clean_body])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|_| {
            ApiError::new(
                "NOTIFY_TOOL_MISSING",
                "Install libnotify (`notify-send`) to display Linux desktop alert notifications.",
            )
        })?;
    reap_in_background(child);
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
pub fn send_notification(_title: &str, _body: &str, _silent: bool) -> Result<(), ApiError> {
    Ok(())
}
