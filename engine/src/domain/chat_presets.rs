use serde::{Deserialize, Serialize};
use super::chat::AiProviderId;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReasoningEffort {
    #[default]
    Auto,
    Low,
    Medium,
    High,
}

impl ReasoningEffort {
    pub fn as_api_str(self) -> Option<&'static str> {
        match self {
            Self::Auto => None,
            Self::Low => Some("low"),
            Self::Medium => Some("medium"),
            Self::High => Some("high"),
        }
    }

    /// Returns `None` when `configured == 0` (Auto / No Limit — let the provider use model max).
    pub fn effective_max_tokens(self, configured: u32) -> Option<u32> {
        if configured == 0 {
            return None;
        }
        Some(match self {
            Self::High => configured.max(8192),
            Self::Medium => configured.max(4096),
            Self::Low | Self::Auto => configured,
        })
    }

    /// Anthropic's Messages API requires an explicit numeric `max_tokens`; `0` maps to a generous 16k ceiling.
    pub fn effective_anthropic_max_tokens(self, configured: u32) -> u32 {
        self.effective_max_tokens(configured).unwrap_or(16_384)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveChatSkill {
    pub name: String,
    pub instructions: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderPreset {
    pub id: AiProviderId,
    pub label: &'static str,
    pub default_base_url: &'static str,
    pub default_model: &'static str,
    pub models: &'static [&'static str],
    pub requires_key: bool,
    pub supports_vision: bool,
}

pub fn provider_presets() -> Vec<ProviderPreset> {
    vec![
        ProviderPreset {
            id: AiProviderId::Anthropic, label: "Anthropic",
            default_base_url: AiProviderId::Anthropic.default_base_url(),
            default_model: AiProviderId::Anthropic.default_model(),
            models: &["claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2", "claude-haiku-5-5"],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Openai, label: "OpenAI",
            default_base_url: AiProviderId::Openai.default_base_url(),
            default_model: AiProviderId::Openai.default_model(),
            models: &["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6.1-terra", "gpt-6-luna", "gpt-5.4"],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Gemini, label: "Google Gemini",
            default_base_url: AiProviderId::Gemini.default_base_url(),
            default_model: AiProviderId::Gemini.default_model(),
            models: &["gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.5-flash-lite"],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Openrouter, label: "OpenRouter",
            default_base_url: AiProviderId::Openrouter.default_base_url(),
            default_model: AiProviderId::Openrouter.default_model(),
            models: &[
                "anthropic/claude-sonnet-5.5",
                "anthropic/claude-opus-5.5",
                "anthropic/claude-fable-5.2",
                "openai/gpt-6.2-sol",
                "google/gemini-4-neon",
                "google/gemini-3.8-flash",
                "deepseek/deepseek-v4-flash",
            ],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Deepseek, label: "DeepSeek",
            default_base_url: AiProviderId::Deepseek.default_base_url(),
            default_model: AiProviderId::Deepseek.default_model(),
            models: &["deepseek-flash", "deepseek-v4-pro"],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Groq, label: "Groq",
            default_base_url: AiProviderId::Groq.default_base_url(),
            default_model: AiProviderId::Groq.default_model(),
            models: &["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
            requires_key: true, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Ollama, label: "Ollama (Local)",
            default_base_url: AiProviderId::Ollama.default_base_url(),
            default_model: AiProviderId::Ollama.default_model(),
            models: &["qwen3.8:27b", "qwen3-coder", "gemma4:12b", "deepseek-r1:14b", "llama3.1:8b"],
            requires_key: false, supports_vision: true,
        },
        ProviderPreset {
            id: AiProviderId::Custom, label: "Custom (OpenAI API)",
            default_base_url: AiProviderId::Custom.default_base_url(),
            default_model: AiProviderId::Custom.default_model(),
            models: &["gpt-6-luna"],
            requires_key: false, supports_vision: true,
        },
    ]
}
