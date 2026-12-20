#[cfg(any(target_os = "macos", target_os = "linux", test))]
use crate::domain::market::ApiError;

#[cfg(target_os = "macos")]
const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

#[cfg(any(target_os = "macos", target_os = "linux", test))]
pub(crate) fn validate_credential_key<'a>(server: &'a str, login: &'a str) -> Result<(&'a str, &'a str), ApiError> {
    let (srv, usr) = (server.trim(), login.trim());
    if srv.is_empty() || usr.is_empty() {
        return Err(ApiError::new("CRED_INVALID_KEY", "Server and MT5 login ID are required."));
    }
    if srv.chars().any(char::is_control) || usr.chars().any(char::is_control) {
        return Err(ApiError::new("CRED_INVALID_KEY", "Server and MT5 login ID cannot contain control characters."));
    }
    Ok((srv, usr))
}

#[cfg(any(target_os = "linux", test))]
pub(crate) fn format_secret_tool_error(stderr: &[u8], fallback: &str) -> String {
    let detail = String::from_utf8_lossy(stderr).trim().to_string();
    if detail.is_empty() { fallback.to_string() } else { format!("{fallback}: {detail}") }
}

#[cfg(target_os = "macos")]
pub fn save_password(server: &str, login: &str, password: &str) -> Result<(), ApiError> {
    let (srv, usr) = validate_credential_key(server, login)?;
    let service = super::win_credentials::target_key(srv, usr);
    security_framework::passwords::set_generic_password(&service, usr, password.as_bytes()).map_err(|e| {
        ApiError::new("CRED_WRITE_FAILED", format!("Failed to save credential in macOS Keychain (status {}): {e}", e.code()))
    })
}

#[cfg(target_os = "macos")]
pub fn load_password(server: &str, login: &str) -> Result<Option<String>, ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(None); };
    let service = super::win_credentials::target_key(srv, usr);
    match security_framework::passwords::get_generic_password(&service, usr) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| ApiError::new("CRED_DECODE_ERROR", "Stored Keychain secret is not valid UTF-8.")),
        Err(e) if e.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(None),
        Err(e) => Err(ApiError::new(
            "CRED_READ_FAILED",
            format!("macOS Keychain read failed (status {}): {e}", e.code()),
        )),
    }
}

#[cfg(target_os = "macos")]
pub fn delete_password(server: &str, login: &str) -> Result<(), ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(()); };
    let service = super::win_credentials::target_key(srv, usr);
    match security_framework::passwords::delete_generic_password(&service, usr) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(()),
        Err(e) => Err(ApiError::new(
            "CRED_DELETE_FAILED",
            format!("macOS Keychain delete failed (status {}): {e}", e.code()),
        )),
    }
}

#[cfg(target_os = "linux")]
pub fn save_password(server: &str, login: &str, password: &str) -> Result<(), ApiError> {
    use std::io::{ErrorKind, Write};
    use std::process::{Command, Stdio};

    let (srv, usr) = validate_credential_key(server, login)?;
    let label = format!("Vexel ({usr} @ {srv})");
    let mut child = Command::new("secret-tool")
        .args(["store", "--label", &label, "service", "vexel-mt5", "server", srv, "login", usr])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            if e.kind() == ErrorKind::NotFound {
                ApiError::new(
                    "CRED_TOOL_MISSING",
                    "Install libsecret-tools (`secret-tool`) to store passwords in the Linux keyring.",
                )
            } else {
                ApiError::new("CRED_WRITE_FAILED", format!("secret-tool spawn failed: {e}"))
            }
        })?;
    let write_res = if let Some(mut stdin) = child.stdin.take() {
        if password.is_empty() { Ok(()) } else { stdin.write_all(password.as_bytes()) }
    } else {
        Ok(())
    };
    let out = child
        .wait_with_output()
        .map_err(|e| ApiError::new("CRED_WRITE_FAILED", format!("secret-tool failed: {e}")))?;
    if !out.status.success() {
        return Err(ApiError::new(
            "CRED_WRITE_FAILED",
            format_secret_tool_error(&out.stderr, "Could not write credential to Linux Secret Service"),
        ));
    }
    if let Err(e) = write_res {
        return Err(ApiError::new("CRED_WRITE_FAILED", format!("Failed piping credential to secret-tool: {e}")));
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn load_password(server: &str, login: &str) -> Result<Option<String>, ApiError> {
    use std::io::ErrorKind;
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(None); };
    let out = match std::process::Command::new("secret-tool")
        .args(["lookup", "service", "vexel-mt5", "server", srv, "login", usr])
        .output()
    {
        Ok(o) => o,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(ApiError::new("CRED_READ_FAILED", format!("secret-tool lookup failed: {e}"))),
    };
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        if stderr.trim().is_empty() {
            return Ok(None);
        }
        return Err(ApiError::new(
            "CRED_READ_FAILED",
            format_secret_tool_error(&out.stderr, "Linux Secret Service read failed"),
        ));
    }
    String::from_utf8(out.stdout)
        .map(Some)
        .map_err(|_| ApiError::new("CRED_DECODE_ERROR", "Stored keyring secret is not valid UTF-8."))
}

#[cfg(target_os = "linux")]
pub fn delete_password(server: &str, login: &str) -> Result<(), ApiError> {
    use std::io::ErrorKind;
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(()); };
    let out = match std::process::Command::new("secret-tool")
        .args(["clear", "service", "vexel-mt5", "server", srv, "login", usr])
        .output()
    {
        Ok(o) => o,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(ApiError::new("CRED_DELETE_FAILED", format!("secret-tool clear failed: {e}"))),
    };
    if !out.status.success() && !String::from_utf8_lossy(&out.stderr).trim().is_empty() {
        return Err(ApiError::new(
            "CRED_DELETE_FAILED",
            format_secret_tool_error(&out.stderr, "Linux Secret Service delete failed"),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_credential_keys_and_formats_secret_tool_errors() {
        assert_eq!(validate_credential_key(" Broker-Live ", " 12345 ").unwrap(), ("Broker-Live", "12345"));
        assert!(validate_credential_key("", "12345").is_err());
        assert!(validate_credential_key("Broker\nEvil", "12345").is_err());
        assert!(validate_credential_key("Broker", "123\r\n45").is_err());
        assert_eq!(format_secret_tool_error(b"  \n", "Write failed"), "Write failed");
        assert_eq!(format_secret_tool_error(b"keyring locked\n", "Write failed"), "Write failed: keyring locked");
    }
}
