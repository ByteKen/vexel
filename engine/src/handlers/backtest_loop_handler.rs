use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use serde_json::json;
use tauri::{AppHandle, Emitter, State};
use crate::adapters::ai_config_store::{load_ai_config, load_provider_api_key};
use crate::adapters::llm_http::LlmStreamChunk;
use crate::domain::market::ApiError;
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::backtest_loop_llm::{
    generate_loop_strategy, LoopProposal, LoopProposeRequest,
};

pub struct BacktestLoopRuntimeState {
    cancelled: Arc<AtomicBool>,
    in_flight: Arc<AtomicBool>,
}

impl Default for BacktestLoopRuntimeState {
    fn default() -> Self {
        Self {
            cancelled: Arc::new(AtomicBool::new(false)),
            in_flight: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl BacktestLoopRuntimeState {
    pub fn is_busy(&self) -> bool {
        self.in_flight.load(Ordering::Acquire)
    }
}

struct InFlightGuard(Arc<AtomicBool>);
impl Drop for InFlightGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

/// Streams TITLE/FAMILY/THESIS prose before the Pine code fence, then emits a single concise coding notice.
struct LoopDraftFilter {
    in_fence: bool,
    pending_ticks: usize,
}

impl LoopDraftFilter {
    fn new() -> Self {
        Self { in_fence: false, pending_ticks: 0 }
    }

    fn push(&mut self, chunk: &str) -> Option<String> {
        if self.in_fence || chunk.is_empty() {
            return None;
        }
        let mut out = String::new();
        for ch in chunk.chars() {
            if ch == '`' {
                self.pending_ticks += 1;
                if self.pending_ticks >= 3 {
                    self.in_fence = true;
                    if !out.trim().is_empty() {
                        out.push_str("\nWriting Pine Script v5 strategy…");
                        return Some(out);
                    }
                    return Some("\nWriting Pine Script v5 strategy…".into());
                }
            } else {
                if self.pending_ticks > 0 {
                    for _ in 0..self.pending_ticks { out.push('`'); }
                    self.pending_ticks = 0;
                }
                out.push(ch);
            }
        }
        if out.is_empty() { None } else { Some(out) }
    }
}

#[tauri::command]
pub async fn backtest_loop_propose_strategy(
    app: AppHandle,
    state: State<'_, AppState>,
    loop_rt: State<'_, BacktestLoopRuntimeState>,
    request: LoopProposeRequest,
) -> Result<LoopProposal, ApiError> {
    if loop_rt.in_flight.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return Err(ApiError::new("LOOP_BUSY", "A Backtest Loop AI request is already running."));
    }
    let _guard = InFlightGuard(Arc::clone(&loop_rt.in_flight));
    loop_rt.cancelled.store(false, Ordering::Relaxed);

    let cfg = load_ai_config(&state.app_dir);
    let (creds, prov) = (Arc::clone(&state.credentials), cfg.provider);
    let api_key = tokio::task::spawn_blocking(move || load_provider_api_key(creds.as_ref(), prov))
        .await
        .map_err(|e| ApiError::new("LOOP_KEY_ERR", format!("Load AI key task failed: {e}")))??;
    if cfg.provider.requires_api_key() && api_key.is_none() {
        return Err(ApiError::new(
            "AI_NO_KEY",
            format!("No API key saved for {}. Add your key in Settings -> AI Chat.", cfg.provider.as_str()),
        ));
    }

    let cancel_flag = Arc::clone(&loop_rt.cancelled);
    let req_id = request.request_id.clone().filter(|s| !s.trim().is_empty());
    let mut draft_filter = LoopDraftFilter::new();

    generate_loop_strategy(cfg, api_key, &request, &cancel_flag, |chunk| {
        let Some(ref id) = req_id else { return };
        match chunk {
            LlmStreamChunk::Thinking(t) if !t.is_empty() => {
                let _ = app.emit(
                    "tavi://chat-stream",
                    json!({ "requestId": id, "kind": "loop_thought", "mode": "thinking", "text": t }),
                );
            }
            LlmStreamChunk::Text(t) => {
                if let Some(filtered) = draft_filter.push(t) {
                    let _ = app.emit(
                        "tavi://chat-stream",
                        json!({ "requestId": id, "kind": "loop_thought", "mode": "drafting", "text": filtered }),
                    );
                }
            }
            _ => {}
        }
    })
    .await
}

#[tauri::command]
pub fn backtest_loop_cancel(loop_rt: State<'_, BacktestLoopRuntimeState>) -> bool {
    loop_rt.cancelled.store(true, Ordering::Relaxed);
    true
}

#[cfg(test)]
mod tests {
    use super::LoopDraftFilter;

    #[test]
    fn draft_filter_streams_headers_and_stops_at_split_code_fence() {
        let mut f = LoopDraftFilter::new();
        assert_eq!(f.push("TITLE: Squeeze\nTHESIS: Trade breaks\n`").as_deref(), Some("TITLE: Squeeze\nTHESIS: Trade breaks\n"));
        assert_eq!(f.push("``pine\n//@version=5").as_deref(), Some("\nWriting Pine Script v5 strategy…"));
        assert_eq!(f.push("strategy(\"X\")"), None);
    }
}
