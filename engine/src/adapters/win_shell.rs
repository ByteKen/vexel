use crate::domain::market::ApiError;

pub fn is_allowed_external_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    let Some(rest) = trimmed.strip_prefix("https://") else {
        return false;
    };
    !rest.is_empty()
        && !rest.starts_with('/')
        && !trimmed
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>'))
}

pub fn open_https_url(url: &str) -> Result<(), ApiError> {
    let trimmed = url.trim();
    if !is_allowed_external_url(trimmed) {
        return Err(ApiError::new("INVALID_URL", "Only valid https:// URLs can be opened externally."));
    }
    #[cfg(windows)]
    {
        use std::ptr;
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let verb: Vec<u16> = "open\0".encode_utf16().collect();
        let target: Vec<u16> = trimmed.encode_utf16().chain(std::iter::once(0)).collect();
        let res = unsafe {
            ShellExecuteW(ptr::null_mut(), verb.as_ptr(), target.as_ptr(), ptr::null(), ptr::null(), SW_SHOWNORMAL)
        };
        if (res as isize) <= 32 {
            return Err(ApiError::new(
                "OPEN_URL_FAILED",
                "Windows could not open the URL in the default browser.",
            ));
        }
    }
    #[cfg(target_os = "macos")]
    {
        let status = std::process::Command::new("/usr/bin/open").arg(trimmed).status();
        if !matches!(status, Ok(s) if s.success()) {
            return Err(ApiError::new("OPEN_URL_FAILED", "macOS could not open the URL in the default browser."));
        }
    }
    #[cfg(target_os = "linux")]
    {
        let mut cmd = std::process::Command::new("xdg-open");
        cmd.arg(trimmed);
        if std::env::var_os("APPIMAGE").is_some_and(|v| !v.is_empty()) {
            cmd.env_remove("LD_LIBRARY_PATH").env_remove("LD_PRELOAD");
        }
        let status = cmd.status();
        if !matches!(status, Ok(s) if s.success()) {
            return Err(ApiError::new("OPEN_URL_FAILED", "Linux could not open the URL via xdg-open."));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::is_allowed_external_url;

    #[test]
    fn enforces_strict_https_external_urls() {
        assert!(is_allowed_external_url("https://github.com/ByteKen/vexel/releases/tag/v0.2.0"));
        assert!(!is_allowed_external_url("http://github.com/ByteKen/vexel"));
        assert!(!is_allowed_external_url("file:///C:/Windows/cmd.exe"));
        assert!(!is_allowed_external_url("javascript:alert(1)"));
        assert!(!is_allowed_external_url("https://github.com/ByteKen/vexel \"& calc"));
        assert!(!is_allowed_external_url("https:///etc/passwd"));
    }
}
