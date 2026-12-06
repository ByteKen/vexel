use crate::domain::market::ApiError;
use crate::ports::secrets::CredentialStorePort;

pub struct WindowsCredentialStore;

#[cfg(any(windows, target_os = "macos"))]
pub(crate) fn target_key(server: &str, login: &str) -> String {
    format!("VEXEL:MT5:{}:{}", server.trim(), login.trim())
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
impl CredentialStorePort for WindowsCredentialStore {
    fn save_password(&self, server: &str, login: &str, password: &str) -> Result<(), ApiError> {
        use std::ptr;
        use windows_sys::Win32::Security::Credentials::{
            CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
        };

        if server.trim().is_empty() || login.trim().is_empty() {
            return Err(ApiError::new("CRED_INVALID_KEY", "Server and MT5 login ID are required."));
        }

        let mut target = to_wide_null(&target_key(server, login));
        let mut user = to_wide_null(login.trim());
        let mut secret = password.as_bytes().to_vec();

        let cred = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            Comment: ptr::null_mut(),
            LastWritten: unsafe { std::mem::zeroed() },
            CredentialBlobSize: secret.len() as u32,
            CredentialBlob: secret.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: ptr::null_mut(),
            TargetAlias: ptr::null_mut(),
            UserName: user.as_mut_ptr(),
        };

        let ok = unsafe { CredWriteW(&cred, 0) };
        secret.fill(0);

        if ok == 0 {
            return Err(ApiError::new(
                "CRED_WRITE_FAILED",
                "Failed to write credential into Windows Credential Manager.",
            ));
        }
        Ok(())
    }

    fn load_password(&self, server: &str, login: &str) -> Result<Option<String>, ApiError> {
        use std::ptr;
        use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
        use windows_sys::Win32::Security::Credentials::{
            CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
        };

        if server.trim().is_empty() || login.trim().is_empty() {
            return Ok(None);
        }

        let target = to_wide_null(&target_key(server, login));
        let mut raw_ptr: *mut CREDENTIALW = ptr::null_mut();
        let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut raw_ptr) };

        if ok == 0 {
            let err = unsafe { GetLastError() };
            if err == ERROR_NOT_FOUND {
                return Ok(None);
            }
            return Err(ApiError::new(
                "CRED_READ_FAILED",
                format!("Windows Credential Manager read failed (code {err})."),
            ));
        }

        let password = unsafe {
            let cred = &*raw_ptr;
            let bytes = if cred.CredentialBlob.is_null() || cred.CredentialBlobSize == 0 {
                &[]
            } else {
                std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize)
            };
            let text = String::from_utf8(bytes.to_vec()).map_err(|_| {
                ApiError::new("CRED_DECODE_ERROR", "Stored credential is not valid UTF-8.")
            });
            CredFree(raw_ptr.cast());
            text?
        };

        Ok(Some(password))
    }

    fn delete_password(&self, server: &str, login: &str) -> Result<(), ApiError> {
        use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
        use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};

        let target = to_wide_null(&target_key(server, login));
        let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok == 0 {
            let err = unsafe { GetLastError() };
            if err != ERROR_NOT_FOUND {
                return Err(ApiError::new(
                    "CRED_DELETE_FAILED",
                    format!("Windows Credential Manager delete failed (code {err})."),
                ));
            }
        }
        Ok(())
    }
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
impl CredentialStorePort for WindowsCredentialStore {
    fn save_password(&self, server: &str, login: &str, password: &str) -> Result<(), ApiError> {
        super::unix_credentials::save_password(server, login, password)
    }
    fn load_password(&self, server: &str, login: &str) -> Result<Option<String>, ApiError> {
        super::unix_credentials::load_password(server, login)
    }
    fn delete_password(&self, server: &str, login: &str) -> Result<(), ApiError> {
        super::unix_credentials::delete_password(server, login)
    }
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
impl CredentialStorePort for WindowsCredentialStore {
    fn save_password(&self, _: &str, _: &str, _: &str) -> Result<(), ApiError> {
        Err(ApiError::new("UNSUPPORTED_OS", "No native credential store is available on this OS."))
    }
    fn load_password(&self, _: &str, _: &str) -> Result<Option<String>, ApiError> { Ok(None) }
    fn delete_password(&self, _: &str, _: &str) -> Result<(), ApiError> { Ok(()) }
}
