use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use serde_json::{json, Value};
use tokio::sync::oneshot;

const UNSUPPORTED_NAMESPACES: &[(&str, &str)] = &[
    ("table.", "`table.*` is not supported in Tavi's local Pine runtime"),
    ("polyline.", "`polyline.*` is not supported in Tavi's local Pine runtime"),
    ("map.", "`map.*` is not supported in Tavi's local Pine runtime"),
    ("matrix.", "`matrix.*` is not supported in Tavi's local Pine runtime"),
    ("array.box", "Use `array<box>` or `array.new_box()` instead of Pine v4 `array.box`"),
    ("shortname=", "Use Pine v5 `shorttitle=` instead of `shortname=`"),
    ("study(", "Use Pine v5 `indicator(...)` instead of deprecated `study(...)`"),
];

#[derive(Default)]
pub struct ScriptValidationStore {
    pending: Mutex<HashMap<String, oneshot::Sender<Value>>>,
}

impl ScriptValidationStore {
    pub fn register_waiter(&self, req_id: String) -> oneshot::Receiver<Value> {
        let (tx, rx) = oneshot::channel();
        if let Ok(mut m) = self.pending.lock() {
            m.insert(req_id, tx);
        }
        rx
    }

    pub fn submit(&self, req_id: &str, result: Value) -> bool {
        if let Some(tx) = self.pending.lock().ok().and_then(|mut m| m.remove(req_id)) {
            return tx.send(result).is_ok();
        }
        false
    }

    pub async fn await_result(
        &self,
        req_id: &str,
        rx: oneshot::Receiver<Value>,
        timeout: Duration,
    ) -> Option<Value> {
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(val)) => Some(val),
            _ => {
                if let Ok(mut m) = self.pending.lock() {
                    m.remove(req_id);
                }
                None
            }
        }
    }
}

/// Deterministic static Pine v5 fallback used when the desktop WebView runtime is not attached.
pub fn static_pine_fallback(code: &str) -> Value {
    let trimmed = code.trim();
    if trimmed.is_empty() {
        return json!({
            "ok": false,
            "engine": "static-fallback",
            "error": { "line": 1, "col": 1, "message": "Pine Script source is empty." },
            "warnings": []
        });
    }
    let mut warnings: Vec<String> = Vec::new();
    let mut first_err: Option<(usize, String)> = None;
    for (idx, line) in trimmed.lines().enumerate() {
        let stripped = line.split("//").next().unwrap_or("");
        for (needle, msg) in UNSUPPORTED_NAMESPACES {
            if stripped.contains(needle) {
                if matches!(*needle, "table." | "polyline." | "map." | "matrix." | "array.box") && first_err.is_none() {
                    first_err = Some((idx + 1, (*msg).to_string()));
                } else {
                    warnings.push(format!("Line {}: {msg}", idx + 1));
                }
            }
        }
    }
    let has_header = trimmed.contains("indicator(") || trimmed.contains("strategy(");
    if !has_header {
        warnings.push("Missing `indicator(...)` or `strategy(...)` declaration.".into());
    }
    if let Some((line, message)) = first_err {
        return json!({
            "ok": false,
            "engine": "static-fallback",
            "error": { "line": line, "col": 1, "message": message },
            "warnings": warnings
        });
    }
    json!({
        "ok": true,
        "engine": "static-fallback",
        "isStrategy": trimmed.contains("strategy("),
        "warnings": warnings,
        "note": "Live WebView Pine runtime unavailable; passed static v5 compatibility checks."
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn static_fallback_flags_unsupported_pine_features_and_accepts_clean_v5() {
        let bad = static_pine_fallback("//@version=5\nindicator('X')\nvar t = table.new(position.top_right, 2, 2)");
        assert_eq!(bad["ok"], false);
        assert_eq!(bad["error"]["line"], 3);

        let good = static_pine_fallback("//@version=5\nindicator('EMA Cross', overlay=true)\nplot(ta.ema(close, 21))");
        assert_eq!(good["ok"], true);
        assert_eq!(good["isStrategy"], false);
    }

    #[tokio::test]
    async fn waiter_delivers_submitted_validation_result() {
        let store = ScriptValidationStore::default();
        let rx = store.register_waiter("sv-1".into());
        assert!(store.submit("sv-1", json!({ "ok": true, "engine": "tavi-local-runtime" })));
        let res = store.await_result("sv-1", rx, Duration::from_millis(50)).await.unwrap();
        assert_eq!(res["ok"], true);
    }
}
