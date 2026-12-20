use serde::{Deserialize, Serialize};
use serde_json::Value;
use crate::domain::market::ApiError;
pub use super::chat_presets::{provider_presets, ActiveChatSkill, ProviderPreset, ReasoningEffort};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AiProviderId {
    Openai,
    Anthropic,
    Gemini,
    Openrouter,
    Deepseek,
    Groq,
    Ollama,
    Custom,
}

impl AiProviderId {
    pub const ALL: [Self; 8] = [
        Self::Openai, Self::Anthropic, Self::Gemini, Self::Openrouter,
        Self::Deepseek, Self::Groq, Self::Ollama, Self::Custom,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Openai => "openai",
            Self::Anthropic => "anthropic",
            Self::Gemini => "gemini",
            Self::Openrouter => "openrouter",
            Self::Deepseek => "deepseek",
            Self::Groq => "groq",
            Self::Ollama => "ollama",
            Self::Custom => "custom",
        }
    }

    pub fn requires_api_key(self) -> bool {
        !matches!(self, Self::Ollama | Self::Custom)
    }

    pub fn default_base_url(self) -> &'static str {
        match self {
            Self::Openai => "https://api.openai.com/v1",
            Self::Anthropic => "https://api.anthropic.com/v1",
            Self::Gemini => "https://generativelanguage.googleapis.com/v1beta",
            Self::Openrouter => "https://openrouter.ai/api/v1",
            Self::Deepseek => "https://api.deepseek.com/v1",
            Self::Groq => "https://api.groq.com/openai/v1",
            Self::Ollama => "http://127.0.0.1:11434/v1",
            Self::Custom => "https://api.openai.com/v1",
        }
    }

    pub fn default_model(self) -> &'static str {
        match self {
            Self::Openai => "gpt-6.2-sol",
            Self::Anthropic => "claude-sonnet-5-5",
            Self::Gemini => "gemini-4-neon",
            Self::Openrouter => "anthropic/claude-sonnet-5.5",
            Self::Deepseek => "deepseek-flash",
            Self::Groq => "openai/gpt-oss-120b",
            Self::Ollama => "qwen3.8:27b",
            Self::Custom => "gpt-6-luna",
        }
    }
}

/// Automatically upgrades retired/shut-down legacy model IDs in saved user configs to active successors.
pub fn migrate_retired_model(provider: AiProviderId, model: &str) -> String {
    let m = model.trim();
    if m.is_empty() {
        return provider.default_model().into();
    }
    match (provider, m) {
        (AiProviderId::Openai, "gpt-4o" | "gpt-4.1" | "gpt-5" | "o3" | "o3-pro") => "gpt-6.2-sol".into(),
        (AiProviderId::Openai, "gpt-4o-mini" | "gpt-4.1-mini" | "gpt-5-mini" | "gpt-5-nano" | "o3-mini") => "gpt-6-luna".into(),
        (AiProviderId::Anthropic, "claude-sonnet-4-20250514" | "claude-3-7-sonnet-20250219" | "claude-sonnet-4-5") => "claude-sonnet-5-5".into(),
        (AiProviderId::Anthropic, "claude-3-5-haiku-20241022") => "claude-haiku-5-5".into(),
        (AiProviderId::Gemini, "gemini-2.5-flash" | "gemini-2.0-flash" | "gemini-2.5-pro") => "gemini-4-neon".into(),
        (AiProviderId::Deepseek, "deepseek-chat") => "deepseek-flash".into(),
        (AiProviderId::Deepseek, "deepseek-reasoner") => "deepseek-v4-pro".into(),
        (AiProviderId::Groq, "llama-3.3-70b-versatile" | "llama-3.1-8b-instant" | "meta-llama/llama-4-scout-17b-16e-instruct") => "openai/gpt-oss-120b".into(),
        (AiProviderId::Openrouter, "anthropic/claude-sonnet-4") => "anthropic/claude-sonnet-5.5".into(),
        (AiProviderId::Openrouter, "openai/gpt-4o") => "openai/gpt-6.2-sol".into(),
        (AiProviderId::Openrouter, "google/gemini-2.5-pro") => "google/gemini-4-neon".into(),
        (AiProviderId::Openrouter, "deepseek/deepseek-chat-v3-0324") => "deepseek/deepseek-v4-flash".into(),
        _ => m.to_string(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatConfig {
    pub provider: AiProviderId,
    pub model: String,
    #[serde(default)]
    pub custom_base_url: String,
    #[serde(default = "default_chat_temperature")]
    pub temperature: f32,
    #[serde(default = "default_max_tokens")]
    pub max_tokens: u32,
    #[serde(default = "default_true")]
    pub enable_tools: bool,
    #[serde(default = "default_true")]
    pub enable_web_search: bool,
    #[serde(default)]
    pub reasoning_effort: ReasoningEffort,
    #[serde(default)]
    pub custom_instructions: String,
}

pub fn default_chat_temperature() -> f32 { 0.2 }
fn default_max_tokens() -> u32 { 0 }
fn default_true() -> bool { true }

impl Default for AiChatConfig {
    fn default() -> Self {
        Self {
            provider: AiProviderId::Openai,
            model: AiProviderId::Openai.default_model().into(),
            custom_base_url: String::new(),
            temperature: default_chat_temperature(),
            max_tokens: default_max_tokens(),
            enable_tools: true,
            enable_web_search: true,
            reasoning_effort: ReasoningEffort::Auto,
            custom_instructions: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiProviderKeyStatus {
    pub provider: AiProviderId,
    pub configured: bool,
    pub key_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatSettingsResponse {
    pub config: AiChatConfig,
    pub key_statuses: Vec<AiProviderKeyStatus>,
    pub presets: Vec<ProviderPreset>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatHistoryTurn {
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub image_base64: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatSendRequest {
    pub request_id: String,
    pub symbol: String,
    pub timeframe: String,
    pub messages: Vec<ChatHistoryTurn>,
    #[serde(default)]
    pub attach_chart_png: Option<String>,
    #[serde(default)]
    pub replay_active: bool,
    #[serde(default)]
    pub chart_context: Option<String>,
    #[serde(default)] pub chart_tz_offset_min: Option<i32>,
    #[serde(default)] pub chart_tz_label: Option<String>,
    #[serde(default)] pub active_skills: Vec<ActiveChatSkill>,
}

#[derive(Debug, Clone)]
pub struct LlmToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
}

#[derive(Debug, Clone)]
pub enum LlmMessage {
    User { text: String, image_base64: Option<String> },
    Assistant { text: String, tool_calls: Vec<LlmToolCall> },
    ToolResult { call_id: String, name: String, text: String, image_base64: Option<String> },
}

#[derive(Debug, Clone)]
pub struct LlmTurnOutput {
    pub text: String,
    pub tool_calls: Vec<LlmToolCall>,
    pub finish_reason: Option<String>,
}

/// Masks an API key into a safe display hint (never reveals the full secret).
pub fn mask_api_key(raw: &str) -> String {
    let chars: Vec<char> = raw.trim().chars().collect();
    if chars.len() <= 8 {
        return "••••".into();
    }
    let prefix: String = chars.iter().take(4).collect();
    let suffix: String = chars.iter().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    format!("{prefix}…{suffix}")
}

/// Enforces HTTPS for remote providers and allows HTTP strictly for local loopback hosts (Ollama/LM Studio).
pub fn validate_base_url(raw: &str) -> Result<String, ApiError> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err(ApiError::new("AI_INVALID_URL", "Provider Base URL cannot be empty."));
    }
    if trimmed.chars().any(char::is_control) {
        return Err(ApiError::new("AI_INVALID_URL", "Base URL contains invalid characters."));
    }
    if trimmed.starts_with("https://") {
        return Ok(trimmed.to_string());
    }
    if let Some(rest) = trimmed.strip_prefix("http://") {
        let host = rest.split('/').next().unwrap_or("");
        let is_local = host == "localhost"
            || host.starts_with("localhost:")
            || host == "127.0.0.1"
            || host.starts_with("127.0.0.1:")
            || host == "[::1]"
            || host.starts_with("[::1]:");
        if is_local {
            return Ok(trimmed.to_string());
        }
        return Err(ApiError::new(
            "AI_INSECURE_URL",
            "Remote AI endpoints must use https:// (http:// is allowed only for localhost / 127.0.0.1).",
        ));
    }
    Err(ApiError::new("AI_INVALID_URL", "Base URL must start with https:// (or http://localhost for local models)."))
}

pub fn resolve_effective_base_url(cfg: &AiChatConfig) -> Result<String, ApiError> {
    let custom = cfg.custom_base_url.trim();
    let chosen = if !custom.is_empty() && matches!(cfg.provider, AiProviderId::Ollama | AiProviderId::Custom) {
        custom
    } else {
        cfg.provider.default_base_url()
    };
    validate_base_url(chosen)
}
