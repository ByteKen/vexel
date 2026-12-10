#[cfg(any(target_os = "macos", target_os = "linux", test))]
use crate::domain::market::ApiError;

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

#[cfg(any(target_os = "macos", test))]
pub(crate) fn encode_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        use std::fmt::Write as _;
        let _ = write!(out, "{b:02x}");
    }
    out
}

#[cfg(any(target_os = "macos", test))]
pub(crate) fn quote_security_arg(raw: &str) -> String {
    let clean: String = raw.chars().filter(|c| !c.is_control()).collect();
    let escaped = clean.replace('\\', "\\\\").replace('"', "\\\"");
    format!("\"{escaped}\"")
}

#[cfg(target_os = "macos")]
pub fn save_password(server: &str, login: &str, password: &str) -> Result<(), ApiError> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    let (srv, usr) = validate_credential_key(server, login)?;
    let service = super::win_credentials::target_key(srv, usr);
    let hex_secret = encode_hex(password.as_bytes());
    let line = format!(
        "add-generic-password -U -s {} -a {} -X {}\n",
        quote_security_arg(&service),
        quote_security_arg(usr),
        hex_secret,
    );
    let mut child = Command::new("/usr/bin/security")
        .arg("-i")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| ApiError::new("CRED_WRITE_FAILED", format!("Keychain spawn failed: {e}")))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(line.as_bytes());
    }
    let out = child
        .wait_with_output()
        .map_err(|e| ApiError::new("CRED_WRITE_FAILED", format!("Keychain wait failed: {e}")))?;
    if !out.status.success() {
        return Err(ApiError::new("CRED_WRITE_FAILED", "Failed to save MT5 password in macOS Keychain."));
    }
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn load_password(server: &str, login: &str) -> Result<Option<String>, ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(None); };
    let service = super::win_credentials::target_key(srv, usr);
    let out = std::process::Command::new("/usr/bin/security")
        .args(["find-generic-password", "-s", &service, "-a", usr, "-w"])
        .output()
        .map_err(|e| ApiError::new("CRED_READ_FAILED", format!("Keychain read failed: {e}")))?;
    if !out.status.success() {
        return Ok(None);
    }
    let text = String::from_utf8(out.stdout)
        .map_err(|_| ApiError::new("CRED_DECODE_ERROR", "Stored Keychain secret is not valid UTF-8."))?;
    Ok(Some(text.trim_end_matches(['\r', '\n']).to_string()))
}

#[cfg(target_os = "macos")]
pub fn delete_password(server: &str, login: &str) -> Result<(), ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(()); };
    let service = super::win_credentials::target_key(srv, usr);
    let _ = std::process::Command::new("/usr/bin/security")
        .args(["delete-generic-password", "-s", &service, "-a", usr])
        .output();
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn save_password(server: &str, login: &str, password: &str) -> Result<(), ApiError> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    let (srv, usr) = validate_credential_key(server, login)?;
    let label = format!("Vexel MT5 ({usr} @ {srv})");
    let mut child = Command::new("secret-tool")
        .args(["store", "--label", &label, "service", "vexel-mt5", "server", srv, "login", usr])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| {
            ApiError::new(
                "CRED_TOOL_MISSING",
                "Install libsecret-tools (`secret-tool`) to store MT5 passwords in the Linux keyring.",
            )
        })?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(password.as_bytes());
    }
    let out = child
        .wait_with_output()
        .map_err(|e| ApiError::new("CRED_WRITE_FAILED", format!("secret-tool failed: {e}")))?;
    if !out.status.success() {
        return Err(ApiError::new("CRED_WRITE_FAILED", "Could not write MT5 password to Linux Secret Service."));
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn load_password(server: &str, login: &str) -> Result<Option<String>, ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(None); };
    let Ok(out) = std::process::Command::new("secret-tool")
        .args(["lookup", "service", "vexel-mt5", "server", srv, "login", usr])
        .output()
    else {
        return Ok(None);
    };
    if !out.status.success() {
        return Ok(None);
    }
    let text = String::from_utf8(out.stdout)
        .map_err(|_| ApiError::new("CRED_DECODE_ERROR", "Stored keyring secret is not valid UTF-8."))?;
    Ok(Some(text))
}

#[cfg(target_os = "linux")]
pub fn delete_password(server: &str, login: &str) -> Result<(), ApiError> {
    let Ok((srv, usr)) = validate_credential_key(server, login) else { return Ok(()); };
    let _ = std::process::Command::new("secret-tool")
        .args(["clear", "service", "vexel-mt5", "server", srv, "login", usr])
        .output();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_hex_and_quotes_keychain_args() {
        assert_eq!(encode_hex(b"Ab9!"), "41623921");
        assert_eq!(quote_security_arg("a\"b\\c"), "\"a\\\"b\\\\c\"");
        assert_eq!(quote_security_arg("ok\nadd-generic-password"), "\"okadd-generic-password\"");
        assert!(validate_credential_key("Broker-Live", "12345").is_ok());
        assert!(validate_credential_key("Broker\nEvil", "12345").is_err());
        assert!(validate_credential_key("Broker", "123\r\n45").is_err());
    }
}
