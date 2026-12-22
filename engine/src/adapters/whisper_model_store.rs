use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Serialize;
use crate::domain::market::ApiError;

pub const WHISPER_MODEL_ID: &str = "onnx-community/moonshine-base-ONNX";
const HF_RESOLVE_BASE: &str = "https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/main";
const STORE_SUBDIR: &str = "models/moonshine-base";
const LEGACY_WHISPER_SUBDIR: &str = "models/whisper-base";

/// Exact manifest for `onnx-community/moonshine-base-ONNX` quantized (`q8`) ONNX runtime (~63.8 MiB total).
pub const WHISPER_FILES: &[(&str, u64)] = &[
    ("config.json", 922),
    ("generation_config.json", 147),
    ("preprocessor_config.json", 128),
    ("special_tokens_map.json", 3),
    ("tokenizer.json", 3_761_754),
    ("tokenizer_config.json", 135_735),
    ("onnx/encoder_model_quantized.onnx", 20_513_063),
    ("onnx/decoder_model_merged_quantized.onnx", 42_498_870),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperModelStatus {
    pub installed: bool,
    pub model_id: String,
    pub total_bytes: u64,
    pub installed_bytes: u64,
    pub base_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WhisperDownloadProgress {
    pub file: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: f32,
    pub done: bool,
}

pub fn model_protocol_base_url() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "http://vexel-model.localhost/"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "vexel-model://localhost/"
    }
}

pub fn whisper_store_root(app_dir: &Path) -> PathBuf {
    app_dir.join(STORE_SUBDIR)
}

fn whisper_model_dir(app_dir: &Path) -> PathBuf {
    whisper_store_root(app_dir).join(WHISPER_MODEL_ID)
}

pub fn expected_total_bytes() -> u64 {
    WHISPER_FILES.iter().map(|(_, sz)| *sz).sum()
}

pub fn get_whisper_model_status(app_dir: &Path) -> WhisperModelStatus {
    get_whisper_model_status_with_base(app_dir, None)
}

pub fn get_whisper_model_status_with_base(
    app_dir: &Path,
    base_url_override: Option<&str>,
) -> WhisperModelStatus {
    let dir = whisper_model_dir(app_dir);
    let mut installed_bytes = 0_u64;
    let mut all_present = true;
    for &(rel, _) in WHISPER_FILES {
        let path = dir.join(rel);
        match fs::metadata(&path) {
            Ok(meta) if meta.is_file() && meta.len() > 0 => installed_bytes += meta.len(),
            _ => all_present = false,
        }
    }
    WhisperModelStatus {
        installed: all_present,
        model_id: WHISPER_MODEL_ID.to_string(),
        total_bytes: expected_total_bytes(),
        installed_bytes,
        base_url: base_url_override
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| model_protocol_base_url())
            .to_string(),
    }
}

pub fn delete_whisper_model(app_dir: &Path) -> Result<WhisperModelStatus, ApiError> {
    let root = whisper_store_root(app_dir);
    if root.exists() {
        fs::remove_dir_all(&root)
            .map_err(|e| ApiError::new("VOICE_DELETE_FAILED", format!("Could not remove voice model: {e}")))?;
    }
    let legacy = app_dir.join(LEGACY_WHISPER_SUBDIR);
    if legacy.exists() {
        let _ = fs::remove_dir_all(&legacy);
    }
    Ok(get_whisper_model_status(app_dir))
}

fn build_download_client() -> Result<Client, ApiError> {
    Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(300))
        .user_agent("Vexel-Terminal/1.0")
        .build()
        .map_err(|e| ApiError::new("VOICE_HTTP_INIT", format!("Download client error: {e}")))
}

pub async fn download_whisper_model<F>(
    app_dir: &Path,
    cancelled: Arc<AtomicBool>,
    emit: F,
) -> Result<WhisperModelStatus, ApiError>
where
    F: Fn(WhisperDownloadProgress),
{
    let client = build_download_client()?;
    let model_dir = whisper_model_dir(app_dir);
    let total_bytes = expected_total_bytes();
    let mut completed_bytes: u64 = 0;

    for &(rel, expected_size) in WHISPER_FILES {
        if cancelled.load(Ordering::Relaxed) {
            return Err(ApiError::new("VOICE_CANCELLED", "Whisper model download cancelled."));
        }
        let target = model_dir.join(rel);
        if let Ok(meta) = fs::metadata(&target) {
            if meta.is_file() && meta.len() > 0 {
                completed_bytes += meta.len().min(expected_size);
                continue;
            }
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| ApiError::new("VOICE_IO", format!("Failed to create model directory: {e}")))?;
        }

        let url = format!("{HF_RESOLVE_BASE}/{rel}");
        let resp = client
            .get(&url)
            .send()
            .await
            .map_err(|e| ApiError::new("VOICE_NETWORK", format!("Failed downloading {rel}: {e}")))?;
        if !resp.status().is_success() {
            return Err(ApiError::new(
                "VOICE_HTTP",
                format!("Download failed for {rel} (HTTP {}).", resp.status().as_u16()),
            ));
        }

        let part_path = target.with_extension("part");
        let mut out = fs::File::create(&part_path)
            .map_err(|e| ApiError::new("VOICE_IO", format!("Failed to write {rel}: {e}")))?;
        let mut stream = resp.bytes_stream();
        let mut file_bytes: u64 = 0;
        let mut last_emit = Instant::now();

        while let Some(chunk_res) = stream.next().await {
            if cancelled.load(Ordering::Relaxed) {
                drop(out);
                let _ = fs::remove_file(&part_path);
                return Err(ApiError::new("VOICE_CANCELLED", "Whisper model download cancelled."));
            }
            let chunk = chunk_res
                .map_err(|e| ApiError::new("VOICE_STREAM", format!("Stream interrupted on {rel}: {e}")))?;
            out.write_all(&chunk)
                .map_err(|e| ApiError::new("VOICE_IO", format!("Disk write error on {rel}: {e}")))?;
            file_bytes += chunk.len() as u64;

            if last_emit.elapsed() >= Duration::from_millis(90) {
                let done_now = (completed_bytes + file_bytes).min(total_bytes);
                let pct = ((done_now as f64 / total_bytes.max(1) as f64) * 100.0).min(99.9) as f32;
                emit(WhisperDownloadProgress {
                    file: rel.to_string(),
                    downloaded_bytes: done_now,
                    total_bytes,
                    percent: pct,
                    done: false,
                });
                last_emit = Instant::now();
            }
        }
        out.flush().map_err(|e| ApiError::new("VOICE_IO", format!("Flush error on {rel}: {e}")))?;
        drop(out);

        if file_bytes == 0 {
            let _ = fs::remove_file(&part_path);
            return Err(ApiError::new("VOICE_EMPTY", format!("Empty download received for {rel}.")));
        }
        fs::rename(&part_path, &target)
            .map_err(|e| ApiError::new("VOICE_IO", format!("Could not finalize {rel}: {e}")))?;
        completed_bytes += file_bytes.min(expected_size);

        let pct = ((completed_bytes as f64 / total_bytes.max(1) as f64) * 100.0).min(99.9) as f32;
        emit(WhisperDownloadProgress {
            file: rel.to_string(),
            downloaded_bytes: completed_bytes.min(total_bytes),
            total_bytes,
            percent: pct,
            done: false,
        });
    }

    let status = get_whisper_model_status(app_dir);
    let legacy = app_dir.join(LEGACY_WHISPER_SUBDIR);
    if legacy.exists() {
        let _ = fs::remove_dir_all(&legacy);
    }
    emit(WhisperDownloadProgress {
        file: String::new(),
        downloaded_bytes: status.installed_bytes,
        total_bytes,
        percent: 100.0,
        done: true,
    });
    Ok(status)
}
