use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};
use crate::adapters::whisper_model_store::{
    delete_whisper_model, download_whisper_model, get_whisper_model_status, WhisperModelStatus,
};
use crate::domain::market::ApiError;
use crate::handlers::terminal_handler::AppState;

#[derive(Default)]
pub struct VoiceDownloadState {
    active_cancel: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

impl VoiceDownloadState {
    fn begin(&self) -> Result<Arc<AtomicBool>, ApiError> {
        let mut slot = self
            .active_cancel
            .lock()
            .map_err(|_| ApiError::new("VOICE_LOCK", "Download state lock poisoned."))?;
        if slot.is_some() {
            return Err(ApiError::new("VOICE_IN_PROGRESS", "Whisper model download is already running."));
        }
        let flag = Arc::new(AtomicBool::new(false));
        *slot = Some(Arc::clone(&flag));
        Ok(flag)
    }

    fn cancel(&self) -> bool {
        if let Ok(slot) = self.active_cancel.lock() {
            if let Some(flag) = slot.as_ref() {
                flag.store(true, Ordering::Relaxed);
                return true;
            }
        }
        false
    }

    fn finish(&self) {
        if let Ok(mut slot) = self.active_cancel.lock() {
            *slot = None;
        }
    }
}

#[tauri::command]
pub fn get_local_whisper_status(state: State<'_, AppState>) -> WhisperModelStatus {
    get_whisper_model_status(&state.app_dir)
}

#[tauri::command]
pub async fn download_local_whisper_model(
    app: AppHandle,
    state: State<'_, AppState>,
    voice: State<'_, VoiceDownloadState>,
) -> Result<WhisperModelStatus, ApiError> {
    let cancel_flag = voice.begin()?;
    let app_dir = state.app_dir.clone();
    let emit_app = app.clone();
    let result = download_whisper_model(&app_dir, cancel_flag, move |progress| {
        let _ = emit_app.emit("vexel://whisper-download", progress);
    })
    .await;
    voice.finish();
    result
}

#[tauri::command]
pub fn cancel_local_whisper_download(voice: State<'_, VoiceDownloadState>) -> bool {
    voice.cancel()
}

#[tauri::command]
pub fn delete_local_whisper_model(
    state: State<'_, AppState>,
    voice: State<'_, VoiceDownloadState>,
) -> Result<WhisperModelStatus, ApiError> {
    voice.cancel();
    delete_whisper_model(&state.app_dir)
}
