use std::sync::Arc;
use std::time::{Duration, Instant};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;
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
    let trimmed = raw.trim();
    !trimmed.is_empty()
        && !trimmed.starts_with("REPLACE_WITH")
        && !trimmed.starts_with("YOUR_")
        && trimmed.len() >= 32
        && !trimmed.chars().any(char::is_whitespace)
}

pub fn release_tag_url(version: &str) -> String {
    let clean = version.trim().trim_start_matches(['v', 'V']);
    format!("https://github.com/{GITHUB_REPO}/releases/tag/v{clean}")
}

fn configured_pubkey(app: &AppHandle) -> String {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn emit_progress(app: &AppHandle, phase: &'static str, downloaded_bytes: u64, total_bytes: Option<u64>) {
    let _ = app.emit(
        UPDATER_PROGRESS_EVENT,
        UpdateProgressPayload { phase, downloaded_bytes, total_bytes },
    );
}

fn update_to_dto(current_version: String, update: &Update) -> AppUpdateCheckDto {
    let latest = update.version.trim().trim_start_matches(['v', 'V']).to_string();
    let published_at = update.date.map(|d| {
        format!(
            "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
            d.year(),
            u8::from(d.month()),
            d.day(),
            d.hour(),
            d.minute(),
            d.second(),
        )
    });
    AppUpdateCheckDto {
        status: "update_available",
        current_version,
        release_url: Some(release_tag_url(&latest)),
        latest_version: Some(latest),
        notes: update.body.as_deref().map(|s| s.trim().to_string()),
        published_at,
        can_install_in_app: true,
        reason: None,
    }
}

#[tauri::command]
pub async fn check_app_update(
    app: AppHandle,
    pending: State<'_, PendingUpdateState>,
) -> Result<AppUpdateCheckDto, ApiError> {
    let current_version = app.package_info().version.to_string();
    let pubkey = configured_pubkey(&app);
    if !is_valid_updater_pubkey(&pubkey) {
        *pending.0.lock().await = None;
        return Ok(AppUpdateCheckDto {
            status: "unconfigured",
            current_version,
            latest_version: None,
            notes: None,
            published_at: None,
            release_url: None,
            can_install_in_app: false,
            reason: Some("Signing public key is not configured in this build.".into()),
        });
    }

    let updater = app
        .updater_builder()
        .timeout(CHECK_TIMEOUT)
        .build()
        .map_err(|e| ApiError::new("UPDATER_INIT_ERR", format!("Updater init failed: {e}")))?;

    let checked = tokio::time::timeout(CHECK_TIMEOUT + Duration::from_secs(2), updater.check())
        .await
        .map_err(|_| ApiError::new("UPDATER_TIMEOUT", "Update manifest check timed out."))?
        .map_err(|e| ApiError::new("UPDATER_CHECK_ERR", format!("Update check failed: {e}")))?;

    match checked {
        Some(update) => {
            let dto = update_to_dto(current_version, &update);
            *pending.0.lock().await = Some(update);
            Ok(dto)
        }
        None => {
            *pending.0.lock().await = None;
            Ok(AppUpdateCheckDto {
                status: "up_to_date",
                current_version: current_version.clone(),
                latest_version: Some(current_version),
                notes: None,
                published_at: None,
                release_url: None,
                can_install_in_app: true,
                reason: None,
            })
        }
    }
}

#[tauri::command]
pub async fn install_app_update(
    app: AppHandle,
    state: State<'_, AppState>,
    pending: State<'_, PendingUpdateState>,
) -> Result<(), ApiError> {
    let pubkey = configured_pubkey(&app);
    if !is_valid_updater_pubkey(&pubkey) {
        return Err(ApiError::new(
            "UPDATER_UNCONFIGURED",
            "In-app updater signing key is not configured in this build.",
        ));
    }

    let maybe_cached = pending.0.lock().await.take();
    let update = match maybe_cached {
        Some(u) => u,
        None => {
            let updater = app
                .updater_builder()
                .timeout(CHECK_TIMEOUT)
                .build()
                .map_err(|e| ApiError::new("UPDATER_INIT_ERR", format!("Updater init failed: {e}")))?;
            updater
                .check()
                .await
                .map_err(|e| ApiError::new("UPDATER_CHECK_ERR", format!("Update check failed: {e}")))?
                .ok_or_else(|| ApiError::new("UPDATER_UP_TO_DATE", "No newer update is available."))?
        }
    };

    emit_progress(&app, "downloading", 0, None);
    let dl_app = app.clone();
    let fin_app = app.clone();
    let mut downloaded: u64 = 0;
    let mut last_total: Option<u64> = None;
    let mut last_emit = Instant::now() - PROGRESS_EMIT_INTERVAL;

    let bytes = update
        .download(
            move |chunk_len, total| {
                downloaded = downloaded.saturating_add(chunk_len as u64);
                if total.is_some() {
                    last_total = total;
                }
                let done = last_total.is_some_and(|t| downloaded >= t);
                if done || last_emit.elapsed() >= PROGRESS_EMIT_INTERVAL {
                    last_emit = Instant::now();
                    emit_progress(&dl_app, "downloading", downloaded, last_total);
                }
            },
            move || {
                emit_progress(&fin_app, "verifying", 0, None);
            },
        )
        .await
        .map_err(|e| ApiError::new("UPDATER_DOWNLOAD_ERR", format!("Download or signature verification failed: {e}")))?;

    let final_len = bytes.len() as u64;
    emit_progress(&app, "installing", final_len, Some(final_len));

    // Only stop managed MT5 once the update payload is fully downloaded and signature-verified.
    let supervisor = Arc::clone(&state.supervisor);
    let _ = tokio::task::spawn_blocking(move || supervisor.stop_if_managed()).await;

    update
        .install(&bytes)
        .map_err(|e| ApiError::new("UPDATER_INSTALL_ERR", format!("In-place update failed: {e}")))?;

    emit_progress(&app, "restarting", final_len, Some(final_len));
    app.restart();
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), ApiError> {
    open_https_url(&url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_updater_pubkey_placeholders_and_real_keys() {
        assert!(!is_valid_updater_pubkey(""));
        assert!(!is_valid_updater_pubkey("   "));
        assert!(!is_valid_updater_pubkey("REPLACE_WITH_PUBKEY_BASE64_STRING_123456"));
        assert!(!is_valid_updater_pubkey("YOUR_PUBLIC_KEY_HERE_1234567890123456789"));
        assert!(!is_valid_updater_pubkey("short"));
        assert!(!is_valid_updater_pubkey("dW50cnVzdGVk key with spaces inside it 12345"));
        assert!(is_valid_updater_pubkey("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk="));
    }

    #[test]
    fn formats_release_tag_url_consistently() {
        assert_eq!(release_tag_url("0.2.0"), "https://github.com/ByteKen/vexel/releases/tag/v0.2.0");
        assert_eq!(release_tag_url("v0.2.0"), "https://github.com/ByteKen/vexel/releases/tag/v0.2.0");
    }
}
