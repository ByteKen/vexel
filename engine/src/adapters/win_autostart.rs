use crate::domain::market::ApiError;
use crate::ports::secrets::AutostartPort;

pub struct WindowsAutostartAdapter;

#[cfg(windows)]
const RUN_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const VALUE_NAME: &str = "VexelTerminal";

#[cfg(windows)]
impl AutostartPort for WindowsAutostartAdapter {
    fn is_enabled(&self) -> Result<bool, ApiError> {
        use winreg::enums::HKEY_CURRENT_USER;
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(run_key) = hkcu.open_subkey(RUN_SUBKEY) else {
            return Ok(false);
        };
        let val: Result<String, _> = run_key.get_value(VALUE_NAME);
        Ok(val.is_ok())
    }

    fn set_enabled(&self, enabled: bool) -> Result<(), ApiError> {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (run_key, _) = hkcu
            .create_subkey_with_flags(RUN_SUBKEY, KEY_SET_VALUE)
            .map_err(|e| ApiError::new("AUTOSTART_REG_ERROR", format!("Open Run key failed: {e}")))?;

        if enabled {
            let exe = std::env::current_exe().map_err(|e| {
                ApiError::new("AUTOSTART_EXE_ERROR", format!("Resolve executable path failed: {e}"))
            })?;
            let cmd = format!("\"{}\" --background", exe.to_string_lossy());
            run_key.set_value(VALUE_NAME, &cmd).map_err(|e| {
                ApiError::new("AUTOSTART_WRITE_ERROR", format!("Write Run entry failed: {e}"))
            })?;
        } else {
            let _ = run_key.delete_value(VALUE_NAME);
        }
        Ok(())
    }
}

#[cfg(not(windows))]
impl AutostartPort for WindowsAutostartAdapter {
    fn is_enabled(&self) -> Result<bool, ApiError> {
        Ok(false)
    }
    fn set_enabled(&self, _: bool) -> Result<(), ApiError> {
        Ok(())
    }
}
