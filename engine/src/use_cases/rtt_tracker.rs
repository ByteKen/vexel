use std::collections::VecDeque;

const MAX_SAMPLES: usize = 64;

#[derive(Debug, Default)]
pub struct RttTracker {
    samples: VecDeque<f64>,
}

impl RttTracker {
    pub fn record(&mut self, rtt_ms: f64) {
        if !rtt_ms.is_finite() || rtt_ms < 0.0 {
            return;
        }
        let rounded = (rtt_ms * 100.0).round() / 100.0;
        if self.samples.len() >= MAX_SAMPLES {
            self.samples.pop_front();
        }
        self.samples.push_back(rounded);
    }

    pub fn last(&self) -> f64 {
        self.samples.back().copied().unwrap_or(0.0)
    }

    pub fn p99(&self) -> f64 {
        if self.samples.is_empty() {
            return 0.0;
        }
        let mut sorted: Vec<f64> = self.samples.iter().copied().collect();
        sorted.sort_by(|a, b| a.total_cmp(b));
        let idx = ((sorted.len() as f64) * 0.99).ceil().max(1.0) as usize - 1;
        sorted[idx.min(sorted.len() - 1)]
    }

    pub fn recent(&self, limit: usize) -> Vec<f64> {
        let skip = self.samples.len().saturating_sub(limit);
        self.samples.iter().skip(skip).copied().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tracks_last_and_p99_latency() {
        let mut tracker = RttTracker::default();
        for v in [0.22, 0.31, 0.28, 0.35, 0.29, 0.74, 0.30] {
            tracker.record(v);
        }
        assert!((tracker.last() - 0.30).abs() < 1e-6);
        assert!((tracker.p99() - 0.74).abs() < 1e-6);
        assert_eq!(tracker.recent(3), vec![0.29, 0.74, 0.30]);
    }
}
