use std::sync::Arc;
use std::time::{Duration, Instant};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;
use crate::adapters::single_instance::SingleInstanceState;
use crate::adapters::win_shell::open_https_url;
use crate::domain::market::ApiError;
use crate::handlers::terminal_handler::AppState;

const GITHUB_REPO: &str = "ByteKen/vexel";
const UPDATER_PROGRESS_EVENT: &str = "vexel://update-progress";
const CHECK_TIMEOUT: Duration = Duration::from_secs(10);
const PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(80);

#[derive(Default)]
pub struct PendingUpdateState(pub Mutex<Option<Update>>);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateCheckDto {
    pub status: &'static str,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub notes: Option<String>,
    pub published_at: Option<String>,
    pub release_url: Option<String>,
    pub can_install_in_app: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressPayload {
    phase: &'static str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
}

pub fn is_valid_updater_pubkey(raw: &str) -> bool {
    let t = raw.trim();
    t.len() >= 32
        && !t.starts_with("REPLACE_WITH")
        && !t.starts_with("YOUR_")
        && !t.chars().any(char::is_whitespace)
}

pub fn release_tag_url(version: &str) -> String {
    let clean = version.trim().trim_start_matches(['v', 'V']);
    format!("https://github.com/{GITHUB_REPO}/releases/tag/v{clean}")
}

pub fn in_app_update_capability(is_linux: bool, has_appimage_env: bool) -> (bool, Option<String>) {
    if is_linux && !has_appimage_env {
        (false, Some("In-app auto-updates are only supported for Linux AppImage builds. Download the updated .deb or .tar.gz package from GitHub Releases.".into()))
    } else {
        (true, None)
    }
}

fn current_in_app_update_capability() -> (bool, Option<String>) {
    let has_appimage = std::env::var_os("APPIMAGE").is_some_and(|v| !v.is_empty());
    in_app_update_capability(cfg!(target_os = "linux"), has_appimage)
}

fn configured_pubkey(app: &AppHandle) -> String {
    app.config().plugins.0.get("updater")
        .and_then(|v| v.get("pubkey")).and_then(|v| v.as_str())
        .unwrap_or("").to_string()
}

fn build_updater(app: &AppHandle) -> Result<tauri_plugin_updater::Updater, ApiError> {
    app.updater_builder().timeout(CHECK_TIMEOUT).build()
        .map_err(|e| ApiError::new("UPDATER_INIT_ERR", format!("Updater init failed: {e}")))
}

fn emit_progress(app: &AppHandle, phase: &'static str, downloaded_bytes: u64, total_bytes: Option<u64>) {
    let _ = app.emit(UPDATER_PROGRESS_EVENT, UpdateProgressPayload { phase, downloaded_bytes, total_bytes });
}

fn status_dto(
    status: &'static str,
    current_version: String,
    latest_version: Option<String>,
    can_install_in_app: bool,
    reason: Option<String>,
) -> AppUpdateCheckDto {
    AppUpdateCheckDto {
        status, current_version, latest_version,
        notes: None, published_at: None, release_url: None,
        can_install_in_app, reason,
    }
}

fn update_to_dto(
    current_version: String,
    update: &Update,
    can_install_in_app: bool,
    reason: Option<String>,
) -> AppUpdateCheckDto {
    let latest = update.version.trim().trim_start_matches(['v', 'V']).to_string();
    let published_at = update.date.map(|d| format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        d.year(), u8::from(d.month()), d.day(), d.hour(), d.minute(), d.second(),
    ));
    AppUpdateCheckDto {
        status: "update_available", current_version,
        release_url: Some(release_tag_url(&latest)), latest_version: Some(latest),
        notes: update.body.as_deref().map(|s| s.trim().to_string()),
        published_at, can_install_in_app, reason,
    }
}

#[tauri::command]
pub async fn check_app_update(app: AppHandle, pending: State<'_, PendingUpdateState>) -> Result<AppUpdateCheckDto, ApiError> {
    let current_version = app.package_info().version.to_string();
    if !is_valid_updater_pubkey(&configured_pubkey(&app)) {
        *pending.0.lock().await = None;
        return Ok(status_dto("unconfigured", current_version, None, false, Some("Signing public key is not configured in this build.".into())));
    }

    let (can_install_in_app, capability_reason) = current_in_app_update_capability();
    let updater = build_updater(&app)?;
    let checked = match tokio::time::timeout(CHECK_TIMEOUT + Duration::from_secs(2), updater.check()).await {
        Ok(Ok(opt)) => opt,
        Ok(Err(_)) if !can_install_in_app => {
            *pending.0.lock().await = None;
            return Ok(status_dto("unconfigured", current_version, None, false, capability_reason));
        }
        Ok(Err(e)) => return Err(ApiError::new("UPDATER_CHECK_ERR", format!("Update check failed: {e}"))),
        Err(_) => return Err(ApiError::new("UPDATER_TIMEOUT", "Update manifest check timed out.")),
    };

    match checked {
        Some(update) => {
            let dto = update_to_dto(current_version, &update, can_install_in_app, capability_reason);
            *pending.0.lock().await = if can_install_in_app { Some(update) } else { None };
            Ok(dto)
        }
        None => {
            *pending.0.lock().await = None;
            if !can_install_in_app {
                return Ok(status_dto("unconfigured", current_version, None, false, capability_reason));
            }
            Ok(status_dto("up_to_date", current_version.clone(), Some(current_version), true, None))
        }
    }
}

#[cfg(target_os = "macos")]
fn find_macos_app_bundle() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    exe.ancestors().find(|p| p.extension().and_then(|e| e.to_str()) == Some("app")).map(std::path::Path::to_path_buf)
}

#[tauri::command]
pub async fn install_app_update(
    app: AppHandle,
    state: State<'_, AppState>,
    pending: State<'_, PendingUpdateState>,
    single_instance: State<'_, SingleInstanceState>,
) -> Result<(), ApiError> {
    if !is_valid_updater_pubkey(&configured_pubkey(&app)) {
        return Err(ApiError::new("UPDATER_UNCONFIGURED", "In-app updater signing key is not configured in this build."));
    }
    let (can_install_in_app, capability_reason) = current_in_app_update_capability();
    if !can_install_in_app {
        *pending.0.lock().await = None;
        let msg = capability_reason.unwrap_or_else(|| "In-app auto-updates are not supported for this package format.".into());
        return Err(ApiError::new("UPDATER_UNSUPPORTED_PACKAGE", msg));
    }

    let maybe_cached = pending.0.lock().await.take();
    let update = match maybe_cached {
        Some(u) => u,
        None => build_updater(&app)?
            .check().await
            .map_err(|e| ApiError::new("UPDATER_CHECK_ERR", format!("Update check failed: {e}")))?
            .ok_or_else(|| ApiError::new("UPDATER_UP_TO_DATE", "No newer update is available."))?,
    };

    emit_progress(&app, "downloading", 0, None);
    let (dl_app, fin_app) = (app.clone(), app.clone());
    let (mut downloaded, mut last_total, mut last_emit) = (0_u64, None, Instant::now() - PROGRESS_EMIT_INTERVAL);

    let bytes = update
        .download(
            move |chunk_len, total| {
                downloaded = downloaded.saturating_add(chunk_len as u64);
                if total.is_some() { last_total = total; }
                let done = last_total.is_some_and(|t| downloaded >= t);
                if done || last_emit.elapsed() >= PROGRESS_EMIT_INTERVAL {
                    last_emit = Instant::now();
                    emit_progress(&dl_app, "downloading", downloaded, last_total);
                }
            },
            move || emit_progress(&fin_app, "verifying", 0, None),
        )
        .await
        .map_err(|e| ApiError::new("UPDATER_DOWNLOAD_ERR", format!("Download or signature verification failed: {e}")))?;

    let final_len = bytes.len() as u64;
    emit_progress(&app, "installing", final_len, Some(final_len));

    // Only stop managed MT5 once the update payload is fully downloaded and signature-verified.
    let supervisor = Arc::clone(&state.supervisor);
    let _ = tokio::task::spawn_blocking(move || supervisor.stop_if_managed()).await;

    update.install(&bytes)
        .map_err(|e| ApiError::new("UPDATER_INSTALL_ERR", format!("In-place update failed: {e}")))?;

    emit_progress(&app, "restarting", final_len, Some(final_len));
    single_instance.release();
    tokio::time::sleep(Duration::from_millis(80)).await;
    #[cfg(target_os = "macos")]
    if let Some(bundle) = find_macos_app_bundle() {
        if std::process::Command::new("/usr/bin/open").args(["-n", &bundle.to_string_lossy()]).spawn().is_ok() { app.exit(0); return Ok(()); }
    }
    app.restart();
}

#[tauri::command]
pub async fn open_external_url(url: String) -> Result<(), ApiError> {
    tokio::task::spawn_blocking(move || open_https_url(&url)).await.map_err(|e| ApiError::new("OPEN_URL_TASK_ERR", format!("{e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_pubkey_tag_url_and_linux_capability() {
        assert!(!is_valid_updater_pubkey("") && !is_valid_updater_pubkey("short") && !is_valid_updater_pubkey("REPLACE_WITH_PUBKEY_BASE64_STRING_123456"));
        assert!(!is_valid_updater_pubkey("YOUR_PUBLIC_KEY_HERE_1234567890123456789") && !is_valid_updater_pubkey("dW50cnVzdGVk key with spaces inside it 12345"));
        assert!(is_valid_updater_pubkey("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk="));
        assert_eq!(release_tag_url("0.2.0"), "https://github.com/ByteKen/vexel/releases/tag/v0.2.0");
        assert_eq!(release_tag_url("v0.2.0"), "https://github.com/ByteKen/vexel/releases/tag/v0.2.0");
        assert_eq!(in_app_update_capability(false, false), (true, None));
        assert_eq!(in_app_update_capability(true, true), (true, None));
        let (can_install, reason) = in_app_update_capability(true, false);
        assert!(!can_install && reason.as_deref().unwrap_or("").contains("AppImage"));
    }
}
