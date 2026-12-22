use serde::{Deserialize, Serialize};
use crate::domain::market::TransportKind;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SupervisorState {
    Stopped,
    Starting,
    WaitingHandshake,
    Updating,
    Connected,
    Reconnecting,
    Error,
}

impl SupervisorState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stopped => "STOPPED",
            Self::Starting => "STARTING",
            Self::WaitingHandshake => "WAITING_HANDSHAKE",
            Self::Updating => "UPDATING",
            Self::Connected => "CONNECTED",
            Self::Reconnecting => "RECONNECTING",
            Self::Error => "ERROR",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mt5TerminalInfo {
    pub executable_path: String,
    #[serde(default)]
    pub metaeditor_path: Option<String>,
    #[serde(default)]
    pub is_portable: bool,
    pub data_dir: Option<String>,
    pub ea_installed: bool,
    pub detected: bool,
    pub saved_login: Option<String>,
    pub saved_server: Option<String>,
    #[serde(default)]
    pub known_servers: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mt5AccountProfile {
    pub login: String,
    pub server: String,
    #[serde(default)]
    pub account_type: String,
    pub terminal_path: String,
    pub transport: TransportKind,
    pub auto_start_on_boot: bool,
    pub isolated_portable: bool,
    #[serde(default)]
    pub wine_runner_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupervisorStatus {
    pub state: SupervisorState,
    pub managed_pid: Option<u32>,
    pub terminal_path: Option<String>,
    pub last_error: Option<String>,
    pub temp_ini_shredded: bool,
}
