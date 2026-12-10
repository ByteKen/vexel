use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tokio::sync::oneshot;
use crate::adapters::ws_codec::base64_decode;
use crate::domain::market::ApiError;
use crate::domain::structure::SnapshotMeta;
use crate::use_cases::market_context::now_iso_utc;

fn norm_symbol(symbol: &str) -> String {
    symbol.trim().to_ascii_uppercase()
}

pub(crate) fn sanitize_filename_segment(raw: &str) -> Option<String> {
    let mut mapped: String = raw
        .trim()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-') { c } else { '_' })
        .collect();
    while mapped.contains("..") {
        mapped = mapped.replace("..", "_");
    }
    let trimmed = mapped.trim_matches(|c| c == '.' || c == '_');
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return None;
    }
    Some(trimmed.chars().take(64).collect())
}

#[derive(Default)]
pub struct SnapshotStore {
    by_symbol: Mutex<HashMap<String, SnapshotMeta>>,
    pending: Mutex<HashMap<String, oneshot::Sender<SnapshotMeta>>>,
    dir: Mutex<Option<PathBuf>>,
}

impl SnapshotStore {
    pub fn set_dir(&self, dir: PathBuf) {
        if let Ok(mut g) = self.dir.lock() { *g = Some(dir); }
    }

    pub fn has_for_symbol(&self, symbol: &str) -> bool {
        let key = norm_symbol(symbol);
        if key.is_empty() { return false; }
        self.by_symbol.lock().map(|g| g.contains_key(&key)).unwrap_or(false)
    }

    pub fn latest_for_symbol(&self, symbol: Option<&str>) -> Option<SnapshotMeta> {
        let guard = self.by_symbol.lock().ok()?;
        if let Some(sym) = symbol.map(str::trim).filter(|s| !s.is_empty()) {
            return guard.get(&norm_symbol(sym)).cloned();
        }
        guard.values().max_by(|a, b| a.captured_at_utc.cmp(&b.captured_at_utc)).cloned()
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
            let safe_sym = sanitize_filename_segment(&symbol)?;
            let safe_tf = sanitize_filename_segment(&timeframe)?;
            let _ = std::fs::create_dir_all(&dir);
            let p = dir.join(format!("vexel_{safe_sym}_{safe_tf}.png"));
            if p.parent() != Some(dir.as_path()) { return None; }
            std::fs::write(&p, &raw).ok().map(|_| p.to_string_lossy().into_owned())
        });
        let key = norm_symbol(&symbol);
        let meta = SnapshotMeta {
            symbol, timeframe, width, height, bytes: raw.len(),
            captured_at_utc: now_iso_utc(), saved_path, data_url,
        };
        if !key.is_empty() {
            if let Ok(mut g) = self.by_symbol.lock() { g.insert(key, meta.clone()); }
        }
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
        expected_symbol: Option<&str>,
        rx: oneshot::Receiver<SnapshotMeta>,
        timeout: Duration,
    ) -> Result<SnapshotMeta, ApiError> {
        let wanted = expected_symbol.map(str::trim).filter(|s| !s.is_empty());
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(meta)) => {
                if let Some(req_sym) = wanted {
                    if norm_symbol(&meta.symbol) != norm_symbol(req_sym) {
                        return self.latest_for_symbol(Some(req_sym)).ok_or_else(|| {
                            ApiError::new(
                                "SNAPSHOT_SYMBOL_MISMATCH",
                                format!("Active chart is {}, not {req_sym}. Switch Vexel to {req_sym} or capture it first.", meta.symbol),
                            )
                        });
                    }
                }
                Ok(meta)
            }
            _ => {
                if let Ok(mut m) = self.pending.lock() { m.remove(req_id); }
                self.latest_for_symbol(wanted).ok_or_else(|| {
                    let msg = match wanted {
                        Some(s) => format!("No chart snapshot available for {s} yet (open {s} in Vexel and capture PNG first)."),
                        None => "No chart snapshot available yet (open the Terminal chart view first).".into(),
                    };
                    ApiError::new("SNAPSHOT_UNAVAILABLE", msg)
                })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TINY_PNG_URL: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    #[test]
    fn snapshots_are_isolated_per_symbol() {
        let store = SnapshotStore::default();
        store.store(None, "GOLD".into(), "5m".into(), TINY_PNG_URL.into(), 100, 100).unwrap();

        assert!(store.has_for_symbol("GOLD"));
        assert!(store.has_for_symbol("gold"));
        assert!(!store.has_for_symbol("BTCUSD"));
        assert!(store.latest_for_symbol(Some("GOLD")).is_some());
        assert!(store.latest_for_symbol(Some("BTCUSD")).is_none());
    }

    #[tokio::test]
    async fn await_or_cached_never_leaks_other_symbol_snapshot() {
        let store = SnapshotStore::default();
        store.store(None, "GOLD".into(), "5m".into(), TINY_PNG_URL.into(), 100, 100).unwrap();

        let rx = store.register_waiter("req-1".into());
        let err = store
            .await_or_cached("req-1", Some("BTCUSD"), rx, Duration::from_millis(20))
            .await
            .expect_err("must not fall back to GOLD snapshot when BTCUSD was requested");
        assert_eq!(err.code, "SNAPSHOT_UNAVAILABLE");

        let rx2 = store.register_waiter("req-2".into());
        store.store(Some("req-2".into()), "GOLD".into(), "5m".into(), TINY_PNG_URL.into(), 100, 100).unwrap();
        let err2 = store
            .await_or_cached("req-2", Some("BTCUSD"), rx2, Duration::from_millis(50))
            .await
            .expect_err("must reject GOLD live capture when BTCUSD was requested");
        assert_eq!(err2.code, "SNAPSHOT_SYMBOL_MISMATCH");
    }

    #[test]
    fn sanitizes_snapshot_filename_segments_against_path_traversal() {
        assert_eq!(sanitize_filename_segment("EUR/USD").as_deref(), Some("EUR_USD"));
        assert_eq!(sanitize_filename_segment("GOLD.pro").as_deref(), Some("GOLD.pro"));
        assert_eq!(sanitize_filename_segment("../etc/passwd").as_deref(), Some("etc_passwd"));
        assert_eq!(sanitize_filename_segment("..\\..\\evil").as_deref(), Some("evil"));
        assert_eq!(sanitize_filename_segment(".."), None);
        assert_eq!(sanitize_filename_segment("///"), None);
        assert_eq!(sanitize_filename_segment(""), None);
    }
}
