use crate::domain::market::ApiError;
use crate::domain::supervisor::{Mt5AccountProfile, Mt5TerminalInfo, SupervisorStatus};

/// Separates managed background MT5 terminal lifecycle (discovery, EA install,
/// silent boot, watchdog supervision, show/minimize window) from trading policy.
pub trait TerminalSupervisorPort: Send + Sync {
    fn discover_terminals(&self) -> Vec<Mt5TerminalInfo>;
    fn install_bridge_ea(&self, terminal_path: &str) -> Result<String, ApiError>;
    fn launch_background(
        &self,
        profile: &Mt5AccountProfile,
        password: Option<&str>,
    ) -> Result<SupervisorStatus, ApiError>;
    fn notify_bridge_connected(&self);
    fn stop_managed(&self) -> Result<(), ApiError>;
    fn stop_if_managed(&self);
    fn show_window(&self) -> Result<bool, ApiError>;
    fn minimize_window(&self) -> Result<bool, ApiError>;
    fn status(&self) -> SupervisorStatus;
}
