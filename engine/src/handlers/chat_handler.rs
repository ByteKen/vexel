use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, State};
use crate::adapters::ai_config_store::{
    build_settings_response, delete_provider_api_key, load_ai_config, load_provider_api_key,
    save_ai_config, save_provider_api_key,
};
use crate::adapters::mcp_server::McpDeps;
use crate::domain::chat::{
    AiChatConfig, AiChatSettingsResponse, AiProviderId, AiProviderKeyStatus, ChatSendRequest,
};
use crate::domain::market::ApiError;
use crate::handlers::backtest_loop_handler::BacktestLoopRuntimeState;
use crate::handlers::terminal_handler::AppState;
use crate::use_cases::chat_agent::{run_chat_agent_turn, test_provider_connection};
use crate::use_cases::chat_questions::{ChatQuestionSubmission, PendingQuestionBroker};

#[derive(Default)]
pub struct ChatRuntimeState {
    active_cancels: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    questions: Arc<PendingQuestionBroker>,
}

impl ChatRuntimeState {
    fn has_active_request(&self) -> bool {
        self.active_cancels.lock().map(|m| !m.is_empty()).unwrap_or(false)
    }

    fn register(&self, request_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut map) = self.active_cancels.lock() {
            map.insert(request_id.to_string(), Arc::clone(&flag));
        }
        flag
    }

    fn cancel(&self, request_id: &str) -> bool {
        self.questions.cancel_request(request_id);
        if let Ok(map) = self.active_cancels.lock() {
            if let Some(flag) = map.get(request_id) {
                flag.store(true, Ordering::Relaxed);
                return true;
            }
        }
        false
    }

    fn remove(&self, request_id: &str) {
        self.questions.cancel_request(request_id);
        if let Ok(mut map) = self.active_cancels.lock() {
            map.remove(request_id);
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiConnectionTestResult {
    pub ok: bool,
    pub rtt_ms: u64,
    pub reply: String,
    pub model: String,
}

#[tauri::command]
pub async fn get_ai_chat_settings(state: State<'_, AppState>) -> Result<AiChatSettingsResponse, ApiError> {
    let (app_dir, creds) = (state.app_dir.clone(), Arc::clone(&state.credentials));
    tokio::task::spawn_blocking(move || build_settings_response(&app_dir, creds.as_ref()))
        .await
        .map_err(|e| ApiError::new("CHAT_SETTINGS_ERR", format!("Load AI settings task failed: {e}")))
}

#[tauri::command]
pub fn save_ai_chat_config(
    state: State<'_, AppState>,
    config: AiChatConfig,
) -> Result<AiChatConfig, ApiError> {
    save_ai_config(&state.app_dir, config)
}

#[tauri::command]
pub async fn save_ai_api_key(
    state: State<'_, AppState>,
    provider: AiProviderId,
    api_key: String,
) -> Result<AiProviderKeyStatus, ApiError> {
    let creds = Arc::clone(&state.credentials);
    tokio::task::spawn_blocking(move || save_provider_api_key(creds.as_ref(), provider, &api_key))
        .await
        .map_err(|e| ApiError::new("CHAT_KEY_ERR", format!("Save AI key task failed: {e}")))?
}

#[tauri::command]
pub async fn delete_ai_api_key(
    state: State<'_, AppState>,
    provider: AiProviderId,
) -> Result<AiProviderKeyStatus, ApiError> {
    let creds = Arc::clone(&state.credentials);
    tokio::task::spawn_blocking(move || delete_provider_api_key(creds.as_ref(), provider))
        .await
        .map_err(|e| ApiError::new("CHAT_KEY_ERR", format!("Delete AI key task failed: {e}")))?
}

#[tauri::command]
pub async fn test_ai_connection(
    state: State<'_, AppState>,
    config: Option<AiChatConfig>,
    override_api_key: Option<String>,
) -> Result<AiConnectionTestResult, ApiError> {
    let cfg = config.unwrap_or_else(|| load_ai_config(&state.app_dir));
    let key = match override_api_key.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        Some(k) => Some(k),
        None => {
            let (creds, prov) = (Arc::clone(&state.credentials), cfg.provider);
            tokio::task::spawn_blocking(move || load_provider_api_key(creds.as_ref(), prov))
                .await
                .map_err(|e| ApiError::new("CHAT_KEY_ERR", format!("Load AI key task failed: {e}")))??
        }
    };
    let model = cfg.model.clone();
    let (rtt_ms, reply) = test_provider_connection(cfg, key).await?;
    Ok(AiConnectionTestResult { ok: true, rtt_ms, reply, model })
}

#[tauri::command]
pub async fn send_ai_chat_message(
    app: AppHandle,
    state: State<'_, AppState>,
    chat_rt: State<'_, ChatRuntimeState>,
    loop_rt: State<'_, BacktestLoopRuntimeState>,
    request: ChatSendRequest,
) -> Result<(), ApiError> {
    if chat_rt.has_active_request() || loop_rt.is_busy() {
        return Err(ApiError::new(
            "AI_BUSY",
            "An AI request or Backtest Loop is already running. Wait for it to finish or click Stop first.",
        ));
    }
    let cfg = load_ai_config(&state.app_dir);
    let (creds, prov) = (Arc::clone(&state.credentials), cfg.provider);
    let api_key = tokio::task::spawn_blocking(move || load_provider_api_key(creds.as_ref(), prov))
        .await
        .map_err(|e| ApiError::new("CHAT_KEY_ERR", format!("Load AI key task failed: {e}")))??;
    if cfg.provider.requires_api_key() && api_key.is_none() {
        return Err(ApiError::new(
            "AI_NO_KEY",
            format!("No API key saved for {}. Add your key in Settings -> AI Chat.", cfg.provider.as_str()),
        ));
    }

    let req_id = request.request_id.clone();
    let cancel_flag = chat_rt.register(&req_id);
    let cancels_ref = Arc::clone(&chat_rt.active_cancels);
    let questions_ref = Arc::clone(&chat_rt.questions);
    let task_questions = Arc::clone(&chat_rt.questions);
    let deps = Arc::new(McpDeps {
        hub: Arc::clone(&state.agent_hub),
        bridge: Arc::clone(&state.bridge),
        repo: Arc::clone(&state.repo),
    });

    tauri::async_runtime::spawn(async move {
        let emit_app = app.clone();
        let res = run_chat_agent_turn(deps, task_questions, cfg, api_key, request, cancel_flag, move |payload| {
            let _ = emit_app.emit("tavi://chat-stream", payload);
        })
        .await;

        if let Err(err) = res {
            let kind = if err.code == "AI_CANCELLED" { "cancelled" } else { "error" };
            let _ = app.emit(
                "tavi://chat-stream",
                json!({ "requestId": req_id, "kind": kind, "message": err.message }),
            );
        }
        questions_ref.cancel_request(&req_id);
        if let Ok(mut map) = cancels_ref.lock() {
            map.remove(&req_id);
        }
    });

    Ok(())
}

#[tauri::command]
pub fn submit_ai_chat_question_answer(
    chat_rt: State<'_, ChatRuntimeState>,
    submission: ChatQuestionSubmission,
) -> bool {
    chat_rt.questions.submit(submission)
}

#[tauri::command]
pub fn cancel_ai_chat_stream(chat_rt: State<'_, ChatRuntimeState>, request_id: String) -> bool {
    let ok = chat_rt.cancel(&request_id);
    if !ok {
        chat_rt.remove(&request_id);
    }
    ok
}
