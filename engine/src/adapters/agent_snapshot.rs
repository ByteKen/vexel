use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::oneshot;
use crate::adapters::ws_codec::base64_decode;
use crate::domain::market::ApiError;
use crate::domain::structure::SnapshotMeta;
use crate::use_cases::market_context::now_iso_utc;

#[derive(Default)]
pub struct SnapshotStore {
    latest: Mutex<Option<SnapshotMeta>>,
    pending: Mutex<HashMap<String, oneshot::Sender<SnapshotMeta>>>,
    dir: Mutex<Option<PathBuf>>,
}

impl SnapshotStore {
    pub fn set_dir(&self, dir: PathBuf) {
        if let Ok(mut g) = self.dir.lock() { *g = Some(dir); }
    }

    pub fn has_latest(&self) -> bool {
        self.latest.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn latest(&self) -> Option<SnapshotMeta> {
        self.latest.lock().ok().and_then(|g| g.clone())
    }

    pub fn store(
        &self,
        req_id: Option<String>,
        symbol: String,
        timeframe: String,
        data_url: String,
        width: u32,
        height: u32,
    ) -> Result<SnapshotMeta, ApiError> {
        let b64 = data_url.split(',').nth(1).unwrap_or(&data_url);
        let raw = base64_decode(b64)
            .ok_or_else(|| ApiError::new("INVALID_PNG_B64", "Invalid base64 PNG snapshot."))?;
        let saved_path = self.dir.lock().ok().and_then(|d| d.clone()).and_then(|dir| {
            let _ = std::fs::create_dir_all(&dir);
            let p = dir.join(format!("vexel_{symbol}_{timeframe}.png"));
            std::fs::write(&p, &raw).ok().map(|_| p.to_string_lossy().into_owned())
        });
        let meta = SnapshotMeta {
            symbol, timeframe, width, height, bytes: raw.len(),
            captured_at_utc: now_iso_utc(), saved_path, data_url,
        };
        if let Ok(mut g) = self.latest.lock() { *g = Some(meta.clone()); }
        if let Some(id) = req_id {
            if let Some(tx) = self.pending.lock().ok().and_then(|mut m| m.remove(&id)) {
                let _ = tx.send(meta.clone());
            }
        }
        Ok(meta)
    }

    pub fn register_waiter(&self, req_id: String) -> oneshot::Receiver<SnapshotMeta> {
        let (tx, rx) = oneshot::channel();
        if let Ok(mut m) = self.pending.lock() { m.insert(req_id, tx); }
        rx
    }

    pub async fn await_or_cached(
        &self,
        req_id: &str,
        rx: oneshot::Receiver<SnapshotMeta>,
        timeout: Duration,
    ) -> Result<SnapshotMeta, ApiError> {
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(meta)) => Ok(meta),
            _ => {
                if let Ok(mut m) = self.pending.lock() { m.remove(req_id); }
                self.latest().ok_or_else(|| {
                    ApiError::new(
                        "SNAPSHOT_UNAVAILABLE",
                        "No chart snapshot available yet (open the Terminal chart view first).",
                    )
                })
            }
        }
    }
}
