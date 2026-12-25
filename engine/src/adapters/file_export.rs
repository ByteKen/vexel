use std::path::PathBuf;
use crate::domain::market::ApiError;

pub fn sanitize_export_filename(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("export.txt").trim();
    let cleaned: String = base
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') { c } else { '_' })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() { "tavi-export.txt".to_string() } else { trimmed.to_string() }
}

pub fn decode_base64_bytes(raw: &str) -> Result<Vec<u8>, ApiError> {
    let bytes: Vec<u8> = raw.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if bytes.is_empty() { return Ok(Vec::new()); }
    if bytes.len() % 4 != 0 {
        return Err(ApiError::new("EXPORT_DECODE_ERR", "Invalid base64 payload length."));
    }
    let val = |b: u8| -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for chunk in bytes.chunks_exact(4) {
        let (a, b) = (val(chunk[0]), val(chunk[1]));
        let (Some(a), Some(b)) = (a, b) else {
            return Err(ApiError::new("EXPORT_DECODE_ERR", "Invalid base64 character."));
        };
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let Some(c) = val(chunk[2]) else { return Err(ApiError::new("EXPORT_DECODE_ERR", "Invalid base64 character.")); };
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let Some(d) = val(chunk[3]) else { return Err(ApiError::new("EXPORT_DECODE_ERR", "Invalid base64 character.")); };
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

#[cfg(not(any(windows, target_os = "macos")))]
fn default_downloads_path(filename: &str) -> Option<PathBuf> {
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")).map(PathBuf::from)?;
    let dl = home.join("Downloads");
    Some(if dl.is_dir() { dl.join(filename) } else { home.join(filename) })
}

#[cfg(target_os = "macos")]
fn pick_save_destination(filename: &str) -> Option<PathBuf> {
    let out = std::process::Command::new("/usr/bin/osascript")
        .args([
            "-e", "on run argv",
            "-e", "return POSIX path of (choose file name with prompt \"Save Export\" default name (item 1 of argv))",
            "-e", "end run",
            "--", filename,
        ])
        .output()
        .ok()?;
    if !out.status.success() { return None; }
    let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!p.is_empty()).then(|| PathBuf::from(p))
}

#[cfg(target_os = "linux")]
fn pick_save_destination(filename: &str) -> Option<PathBuf> {
    let initial = default_downloads_path(filename)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|| filename.to_string());
    if let Ok(out) = std::process::Command::new("zenity")
        .args(["--file-selection", "--save", "--confirm-overwrite", "--filename", &initial, "--title", "Save Export"])
        .output()
    {
        if out.status.success() {
            let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return (!p.is_empty()).then(|| PathBuf::from(p));
        }
        if out.status.code() == Some(1) && String::from_utf8_lossy(&out.stderr).trim().is_empty() {
            return None;
        }
    }
    if let Ok(out) = std::process::Command::new("kdialog")
        .args(["--getsavefilename", &initial, "--title", "Save Export"])
        .output()
    {
        if out.status.success() {
            let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return (!p.is_empty()).then(|| PathBuf::from(p));
        }
        return None;
    }
    default_downloads_path(filename)
}

#[cfg(windows)]
fn pick_save_destination(filename: &str) -> Option<PathBuf> {
    crate::adapters::win_file_save::pick_save_file_dialog(filename)
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
fn pick_save_destination(filename: &str) -> Option<PathBuf> {
    default_downloads_path(filename)
}

/// Saves a base64-encoded export (PNG, CSV, Pine Script) through a native Save dialog
/// (or `~/Downloads` fallback on dialog-less environments), working cleanly under WKWebView & WebKitGTK.
pub fn save_exported_bytes(default_name: &str, bytes: &[u8]) -> Result<Option<String>, ApiError> {
    let safe_name = sanitize_export_filename(default_name);
    let Some(dst) = pick_save_destination(&safe_name) else { return Ok(None); };
    if let Some(parent) = dst.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&dst, bytes)
        .map_err(|e| ApiError::new("EXPORT_WRITE_ERR", format!("Failed saving export to {}: {e}", dst.display())))?;
    Ok(Some(dst.to_string_lossy().into_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_export_filenames_and_decodes_base64() {
        assert_eq!(sanitize_export_filename("../../evil/test.pine"), "test.pine");
        assert_eq!(sanitize_export_filename("..."), "tavi-export.txt");
        assert_eq!(decode_base64_bytes("SGVsbG8h").unwrap(), b"Hello!");
        assert_eq!(decode_base64_bytes("YQ==").unwrap(), b"a");
        assert!(decode_base64_bytes("bad").is_err());
    }
}
