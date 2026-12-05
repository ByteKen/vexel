use crate::domain::market::{ApiError, TransportKind};
use crate::domain::supervisor::Mt5AccountProfile;

fn sanitize_ini_value(raw: &str) -> Result<String, ApiError> {
    if raw.contains('\r') || raw.contains('\n') || raw.contains('\0') {
        return Err(ApiError::new(
            "INVALID_INI_VALUE",
            "Credentials and server names cannot contain newline or null characters.",
        ));
    }
    Ok(raw.trim().to_string())
}

/// Generates an MT5 `/config:<temp.ini>` file. When `password` is `None`, writes
/// a passwordless version so MT5 `LiveUpdate` relaunches still reload `VexelBridge`
/// cleanly without retaining any secret on disk.
pub fn build_startup_ini(
    profile: &Mt5AccountProfile,
    password: Option<&str>,
    chart_symbol: &str,
    chart_period: &str,
    preset_file: Option<&str>,
) -> Result<String, ApiError> {
    let login = sanitize_ini_value(&profile.login)?;
    let server = sanitize_ini_value(&profile.server)?;
    let symbol = sanitize_ini_value(chart_symbol)?;
    let period = sanitize_ini_value(chart_period)?;
    let allow_dll = if profile.transport == TransportKind::NamedPipe { 1 } else { 0 };

    let mut lines = vec!["[Common]".to_string()];
    if !login.is_empty() {
        lines.push(format!("Login={login}"));
    }
    if let Some(pwd) = password {
        if !pwd.is_empty() {
            let safe_pwd = sanitize_ini_value(pwd)?;
            lines.push(format!("Password={safe_pwd}"));
        }
    }
    if !server.is_empty() {
        lines.push(format!("Server={server}"));
    }
    lines.push("KeepPrivate=1".to_string());
    lines.push("NewsEnable=0".to_string());
    lines.push("CertInstall=0".to_string());
    lines.push(String::new());

    lines.push("[Experts]".to_string());
    lines.push("Enabled=1".to_string());
    lines.push("AllowLiveTrading=1".to_string());
    lines.push(format!("AllowDllImport={allow_dll}"));
    lines.push("Account=0".to_string());
    lines.push("Profile=0".to_string());
    lines.push(String::new());

    lines.push("[StartUp]".to_string());
    lines.push("Expert=VexelBridge".to_string());
    if let Some(preset) = preset_file {
        lines.push(format!("ExpertParameters={}", sanitize_ini_value(preset)?));
    }
    lines.push(format!("Symbol={symbol}"));
    lines.push(format!("Period={period}"));
    lines.push("ShutdownTerminal=0".to_string());
    lines.push(String::new());

    Ok(lines.join("\r\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_profile(transport: TransportKind) -> Mt5AccountProfile {
        Mt5AccountProfile {
            login: "99509660".into(),
            server: "XMGlobal-MT5 5".into(),
            account_type: "DEMO".into(),
            terminal_path: r"C:\Program Files\MetaTrader 5\terminal64.exe".into(),
            transport,
            auto_start_on_boot: true,
            isolated_portable: false,
        }
    }

    #[test]
    fn builds_pipe_ini_with_dll_and_startup_ea() {
        let ini = build_startup_ini(&sample_profile(TransportKind::NamedPipe), Some("s3cr3t"), "EURUSD", "M15", None)
            .expect("valid ini");
        assert!(ini.contains("Login=99509660"));
        assert!(ini.contains("Password=s3cr3t"));
        assert!(ini.contains("AllowDllImport=1"));
        assert!(ini.contains("AllowLiveTrading=1"));
        assert!(ini.contains("Expert=VexelBridge"));
    }

    #[test]
    fn disables_dll_for_tcp_supports_preset_and_rejects_newlines() {
        let ini = build_startup_ini(
            &sample_profile(TransportKind::LocalTcp),
            None,
            "EURUSD",
            "H1",
            Some("VexelBridge.set"),
        )
        .expect("valid ini");
        assert!(ini.contains("AllowDllImport=0"));
        assert!(ini.contains("ExpertParameters=VexelBridge.set"));
        assert!(!ini.contains("Password="));

        let err = build_startup_ini(&sample_profile(TransportKind::LocalTcp), Some("bad\nline"), "EURUSD", "M15", None)
            .expect_err("must reject newline injection");
        assert_eq!(err.code, "INVALID_INI_VALUE");
    }
}
