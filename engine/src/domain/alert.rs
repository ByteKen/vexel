use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AlertCondition {
    Crossing,
    CrossingUp,
    CrossingDown,
    GreaterThan,
    LessThan,
}

impl AlertCondition {
    pub fn label(self) -> &'static str {
        match self {
            Self::Crossing => "Crossing",
            Self::CrossingUp => "Crossing up",
            Self::CrossingDown => "Crossing down",
            Self::GreaterThan => "Greater than",
            Self::LessThan => "Less than",
        }
    }

    pub fn verb(self) -> &'static str {
        match self {
            Self::Crossing => "crossed",
            Self::CrossingUp => "crossed up",
            Self::CrossingDown => "crossed down",
            Self::GreaterThan => "rose above",
            Self::LessThan => "fell below",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AlertFrequency {
    OnlyOnce,
    OncePerBar,
    OncePerMinute,
    EveryTime,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceAlert {
    pub id: String,
    pub symbol: String,
    pub condition: AlertCondition,
    pub target_price: f64,
    pub frequency: AlertFrequency,
    pub enabled: bool,
    pub name: String,
    pub message: String,
    pub sound: bool,
    pub desktop_notify: bool,
    #[serde(default)]
    pub expires_at_ms: Option<i64>,
    pub created_at_ms: i64,
    #[serde(default)]
    pub last_triggered_ms: Option<i64>,
    #[serde(default)]
    pub last_triggered_bar_time: Option<i64>,
    #[serde(default)]
    pub trigger_count: u32,
    #[serde(default = "default_precision")]
    pub precision: u8,
}

fn default_precision() -> u8 {
    2
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertTriggerLog {
    pub id: String,
    pub alert_id: String,
    pub symbol: String,
    pub condition: AlertCondition,
    pub target_price: f64,
    pub triggered_price: f64,
    pub name: String,
    pub message: String,
    pub triggered_at_ms: i64,
    pub precision: u8,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertsSnapshot {
    pub alerts: Vec<PriceAlert>,
    pub logs: Vec<AlertTriggerLog>,
}

/// Evaluates whether a price tick satisfies an alert's crossing or threshold condition.
pub fn evaluate_alert_condition(
    condition: AlertCondition,
    target: f64,
    prev_price: Option<f64>,
    curr_price: f64,
) -> bool {
    if !target.is_finite() || !curr_price.is_finite() {
        return false;
    }
    match condition {
        AlertCondition::Crossing => match prev_price {
            Some(prev) => (prev < target && curr_price >= target) || (prev > target && curr_price <= target),
            None => false,
        },
        AlertCondition::CrossingUp => matches!(prev_price, Some(prev) if prev < target && curr_price >= target),
        AlertCondition::CrossingDown => matches!(prev_price, Some(prev) if prev > target && curr_price <= target),
        AlertCondition::GreaterThan => curr_price > target,
        AlertCondition::LessThan => curr_price < target,
    }
}

/// Checks frequency cooldown rules to prevent duplicate/spam desktop alerts.
pub fn passes_frequency_gate(alert: &PriceAlert, bar_time: i64, now_ms: i64) -> bool {
    match alert.frequency {
        AlertFrequency::OnlyOnce => alert.last_triggered_ms.is_none(),
        AlertFrequency::OncePerBar => alert.last_triggered_bar_time != Some(bar_time),
        AlertFrequency::OncePerMinute => match alert.last_triggered_ms {
            Some(prev) => now_ms.saturating_sub(prev) >= 60_000,
            None => true,
        },
        AlertFrequency::EveryTime => match alert.last_triggered_ms {
            Some(prev) => now_ms.saturating_sub(prev) >= 3_000,
            None => true,
        },
    }
}

pub fn format_alert_notification(alert: &PriceAlert, triggered_price: f64) -> (String, String) {
    let prec = usize::from(alert.precision.min(6));
    let title = if !alert.name.trim().is_empty() {
        format!("VEXEL · {}", alert.name.trim())
    } else {
        format!("VEXEL · {} {}", alert.symbol, alert.condition.label())
    };
    let summary = format!(
        "{} {} {:.prec$} (now {:.prec$})",
        alert.symbol,
        alert.condition.verb(),
        alert.target_price,
        triggered_price,
    );
    let body = if !alert.message.trim().is_empty() {
        format!("{} — {}", summary, alert.message.trim())
    } else {
        summary
    };
    (title, body)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(condition: AlertCondition, frequency: AlertFrequency) -> PriceAlert {
        PriceAlert {
            id: "a1".into(),
            symbol: "GOLD".into(),
            condition,
            target_price: 3800.0,
            frequency,
            enabled: true,
            name: String::new(),
            message: String::new(),
            sound: true,
            desktop_notify: true,
            expires_at_ms: None,
            created_at_ms: 1000,
            last_triggered_ms: None,
            last_triggered_bar_time: None,
            trigger_count: 0,
            precision: 2,
        }
    }

    #[test]
    fn evaluates_crossing_and_threshold_conditions() {
        assert!(!evaluate_alert_condition(AlertCondition::Crossing, 100.0, None, 100.0));
        assert!(evaluate_alert_condition(AlertCondition::Crossing, 100.0, Some(99.5), 100.2));
        assert!(evaluate_alert_condition(AlertCondition::Crossing, 100.0, Some(101.0), 100.0));
        assert!(!evaluate_alert_condition(AlertCondition::CrossingUp, 100.0, Some(101.0), 99.0));
        assert!(evaluate_alert_condition(AlertCondition::CrossingUp, 100.0, Some(99.9), 100.0));
        assert!(evaluate_alert_condition(AlertCondition::CrossingDown, 100.0, Some(100.5), 99.8));
        assert!(evaluate_alert_condition(AlertCondition::GreaterThan, 100.0, None, 100.1));
        assert!(evaluate_alert_condition(AlertCondition::LessThan, 100.0, None, 99.9));
    }

    #[test]
    fn enforces_frequency_gates_and_formats_notification() {
        let mut a = sample(AlertCondition::CrossingUp, AlertFrequency::OncePerBar);
        assert!(passes_frequency_gate(&a, 500, 10_000));
        a.last_triggered_bar_time = Some(500);
        assert!(!passes_frequency_gate(&a, 500, 20_000));
        assert!(passes_frequency_gate(&a, 800, 20_000));

        a.frequency = AlertFrequency::OncePerMinute;
        a.last_triggered_ms = Some(10_000);
        assert!(!passes_frequency_gate(&a, 900, 69_999));
        assert!(passes_frequency_gate(&a, 900, 70_000));

        a.message = "London sweep".into();
        let (title, body) = format_alert_notification(&a, 3800.45);
        assert_eq!(title, "VEXEL · GOLD Crossing up");
        assert!(body.contains("3800.00"));
        assert!(body.contains("3800.45"));
        assert!(body.contains("London sweep"));
    }
}
