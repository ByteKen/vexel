use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use crate::domain::alert::{
    evaluate_alert_condition, passes_frequency_gate, AlertFrequency, AlertTriggerLog,
    AlertsSnapshot, PriceAlert,
};

const MAX_ALERT_LOGS: usize = 200;

struct EngineInner {
    snapshot: AlertsSnapshot,
    last_price: HashMap<String, f64>,
    seq: u64,
}

/// Thread-safe price alert store and live tick evaluator persisted to `alerts.json`.
/// Runs directly in the Rust engine so alerts fire even when Vexel is minimized or hidden to tray.
pub struct AlertEngine {
    path: PathBuf,
    inner: Mutex<EngineInner>,
}

impl AlertEngine {
    pub fn open(path: PathBuf) -> Self {
        let snapshot = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<AlertsSnapshot>(&raw).ok())
            .unwrap_or_default();
        Self {
            path,
            inner: Mutex::new(EngineInner {
                snapshot,
                last_price: HashMap::new(),
                seq: 1,
            }),
        }
    }

    pub fn snapshot(&self) -> AlertsSnapshot {
        self.inner
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .snapshot
            .clone()
    }

    pub fn upsert(&self, mut alert: PriceAlert) -> AlertsSnapshot {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        alert.symbol = alert.symbol.trim().to_uppercase();
        if let Some(slot) = g.snapshot.alerts.iter_mut().find(|a| a.id == alert.id) {
            *slot = alert;
        } else {
            g.snapshot.alerts.insert(0, alert);
        }
        let snap = g.snapshot.clone();
        drop(g);
        self.persist(&snap);
        snap
    }

    pub fn delete(&self, id: &str) -> AlertsSnapshot {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.snapshot.alerts.retain(|a| a.id != id);
        let snap = g.snapshot.clone();
        drop(g);
        self.persist(&snap);
        snap
    }

    pub fn set_enabled(&self, id: &str, enabled: bool) -> AlertsSnapshot {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(a) = g.snapshot.alerts.iter_mut().find(|a| a.id == id) {
            a.enabled = enabled;
            if enabled && a.frequency == AlertFrequency::OnlyOnce {
                a.last_triggered_ms = None;
            }
        }
        let snap = g.snapshot.clone();
        drop(g);
        self.persist(&snap);
        snap
    }

    pub fn clear_logs(&self) -> AlertsSnapshot {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.snapshot.logs.clear();
        let snap = g.snapshot.clone();
        drop(g);
        self.persist(&snap);
        snap
    }

    /// Evaluates every active alert matching `symbol` against `price` (`bid`).
    /// Returns fired `(alert, log)` entries plus an updated snapshot when state changed.
    pub fn on_tick(
        &self,
        symbol: &str,
        price: f64,
        bar_time: i64,
        now_ms: i64,
    ) -> (Vec<(PriceAlert, AlertTriggerLog)>, Option<AlertsSnapshot>) {
        if !price.is_finite() || price <= 0.0 {
            return (Vec::new(), None);
        }
        let sym_key = symbol.trim().to_uppercase();
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let prev_price = g.last_price.insert(sym_key.clone(), price);

        let mut fired: Vec<(PriceAlert, AlertTriggerLog)> = Vec::new();
        let mut dirty = false;
        let mut next_seq = g.seq;

        for alert in &mut g.snapshot.alerts {
            if !alert.enabled || !alert.symbol.eq_ignore_ascii_case(&sym_key) {
                continue;
            }
            if let Some(exp) = alert.expires_at_ms {
                if now_ms >= exp {
                    alert.enabled = false;
                    dirty = true;
                    continue;
                }
            }
            if !passes_frequency_gate(alert, bar_time, now_ms) {
                continue;
            }
            if !evaluate_alert_condition(alert.condition, alert.target_price, prev_price, price) {
                continue;
            }
            alert.last_triggered_ms = Some(now_ms);
            alert.last_triggered_bar_time = Some(bar_time);
            alert.trigger_count = alert.trigger_count.saturating_add(1);
            if alert.frequency == AlertFrequency::OnlyOnce {
                alert.enabled = false;
            }
            next_seq = next_seq.wrapping_add(1);
            let log = AlertTriggerLog {
                id: format!("alog-{now_ms}-{next_seq}"),
                alert_id: alert.id.clone(),
                symbol: alert.symbol.clone(),
                condition: alert.condition,
                target_price: alert.target_price,
                triggered_price: price,
                name: alert.name.clone(),
                message: alert.message.clone(),
                triggered_at_ms: now_ms,
                precision: alert.precision,
            };
            fired.push((alert.clone(), log));
            dirty = true;
        }
        g.seq = next_seq;

        for (_, log) in fired.iter().rev() {
            g.snapshot.logs.insert(0, log.clone());
        }
        if g.snapshot.logs.len() > MAX_ALERT_LOGS {
            g.snapshot.logs.truncate(MAX_ALERT_LOGS);
        }

        let snap = if dirty { Some(g.snapshot.clone()) } else { None };
        drop(g);
        if let Some(ref s) = snap {
            self.persist(s);
        }
        (fired, snap)
    }

    fn persist(&self, snap: &AlertsSnapshot) {
        if let Some(parent) = self.path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(snap) {
            let tmp = self.path.with_extension("json.tmp");
            if fs::write(&tmp, &json).is_ok() {
                if fs::rename(&tmp, &self.path).is_err() {
                    let _ = fs::write(&self.path, &json);
                    let _ = fs::remove_file(&tmp);
                }
            }
        }
    }
}
