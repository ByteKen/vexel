use std::path::Path;
use crate::domain::chat::{
    default_chat_temperature, mask_api_key, migrate_retired_model, provider_presets,
    resolve_effective_base_url, AiChatConfig, AiChatSettingsResponse, AiProviderId,
    AiProviderKeyStatus,
};
use crate::domain::market::ApiError;
use crate::ports::secrets::CredentialStorePort;

const CONFIG_FILE_NAME: &str = "ai_chat_config.json";
const VAULT_SERVER_NAMESPACE: &str = "AI_PROVIDER";

/// Enforces managed defaults for settings hidden from the UI so legacy config files
/// cannot trap users with disabled tools, token caps, or noisy temperature.
fn normalize_managed_defaults(cfg: &mut AiChatConfig) {
    cfg.temperature = default_chat_temperature();
    cfg.max_tokens = 0;
    cfg.enable_tools = true;
    cfg.enable_web_search = true;
}

pub fn load_ai_config(app_dir: &Path) -> AiChatConfig {
    let path = app_dir.join(CONFIG_FILE_NAME);
    let Ok(text) = std::fs::read_to_string(path) else {
        return AiChatConfig::default();
    };
    let mut cfg = serde_json::from_str::<AiChatConfig>(&text).unwrap_or_default();
    cfg.model = migrate_retired_model(cfg.provider, &cfg.model);
    normalize_managed_defaults(&mut cfg);
    cfg
}

pub fn save_ai_config(app_dir: &Path, mut cfg: AiChatConfig) -> Result<AiChatConfig, ApiError> {
    cfg.model = cfg.model.trim().to_string();
    if cfg.model.is_empty() {
        cfg.model = cfg.provider.default_model().into();
    }
    cfg.custom_base_url = cfg.custom_base_url.trim().to_string();
    cfg.custom_instructions = cfg.custom_instructions.chars().take(2000).collect();
    normalize_managed_defaults(&mut cfg);
    let _ = resolve_effective_base_url(&cfg)?;

    let _ = std::fs::create_dir_all(app_dir);
    let path = app_dir.join(CONFIG_FILE_NAME);
    let json = serde_json::to_string_pretty(&cfg)
        .map_err(|e| ApiError::new("AI_CONFIG_SERIALIZE", format!("Failed to serialize AI config: {e}")))?;
    std::fs::write(&path, json)
        .map_err(|e| ApiError::new("AI_CONFIG_WRITE", format!("Failed to write AI config: {e}")))?;
    Ok(cfg)
}

pub fn save_provider_api_key(
    creds: &dyn CredentialStorePort,
    provider: AiProviderId,
    raw_key: &str,
) -> Result<AiProviderKeyStatus, ApiError> {
    let key = raw_key.trim();
    if key.is_empty() {
        return Err(ApiError::new("AI_EMPTY_KEY", "API key cannot be empty."));
    }
    if key.chars().any(char::is_control) {
        return Err(ApiError::new("AI_INVALID_KEY", "API key contains invalid control characters."));
    }
    creds.save_password(VAULT_SERVER_NAMESPACE, provider.as_str(), key)?;
    Ok(AiProviderKeyStatus {
        provider,
        configured: true,
        key_hint: Some(mask_api_key(key)),
    })
}

pub fn load_provider_api_key(
    creds: &dyn CredentialStorePort,
    provider: AiProviderId,
) -> Result<Option<String>, ApiError> {
    let found = creds.load_password(VAULT_SERVER_NAMESPACE, provider.as_str())?;
    Ok(found.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()))
}

pub fn delete_provider_api_key(
    creds: &dyn CredentialStorePort,
    provider: AiProviderId,
) -> Result<AiProviderKeyStatus, ApiError> {
    creds.delete_password(VAULT_SERVER_NAMESPACE, provider.as_str())?;
    Ok(AiProviderKeyStatus {
        provider,
        configured: false,
        key_hint: None,
    })
}

pub fn load_all_key_statuses(creds: &dyn CredentialStorePort) -> Vec<AiProviderKeyStatus> {
    AiProviderId::ALL
        .iter()
        .map(|&provider| {
            let key = load_provider_api_key(creds, provider).ok().flatten();
            AiProviderKeyStatus {
                provider,
                configured: key.is_some(),
                key_hint: key.as_deref().map(mask_api_key),
            }
        })
        .collect()
}

pub fn build_settings_response(
    app_dir: &Path,
    creds: &dyn CredentialStorePort,
) -> AiChatSettingsResponse {
    AiChatSettingsResponse {
        config: load_ai_config(app_dir),
        key_statuses: load_all_key_statuses(creds),
        presets: provider_presets(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::chat::ReasoningEffort;

    #[test]
    fn load_and_save_enforce_managed_defaults() {
        let dir = std::env::temp_dir().join(format!("vexel_ai_defaults_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let saved = save_ai_config(
            &dir,
            AiChatConfig {
                provider: AiProviderId::Openai,
                model: "gpt-6.2-sol".into(),
                custom_base_url: String::new(),
                temperature: 1.1,
                max_tokens: 2048,
                enable_tools: false,
                enable_web_search: false,
                reasoning_effort: ReasoningEffort::High,
                custom_instructions: "Rule 1".into(),
            },
        )
        .unwrap();
        let loaded = load_ai_config(&dir);
        for cfg in [&saved, &loaded] {
            assert_eq!(cfg.max_tokens, 0);
            assert!(cfg.enable_tools && cfg.enable_web_search);
            assert_eq!(cfg.reasoning_effort, ReasoningEffort::High);
            assert!((cfg.temperature - default_chat_temperature()).abs() < 1e-6);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
