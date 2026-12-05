use crate::domain::market::ApiError;

pub trait CredentialStorePort: Send + Sync {
    fn save_password(&self, server: &str, login: &str, password: &str) -> Result<(), ApiError>;
    fn load_password(&self, server: &str, login: &str) -> Result<Option<String>, ApiError>;
    fn delete_password(&self, server: &str, login: &str) -> Result<(), ApiError>;
}

pub trait AutostartPort: Send + Sync {
    fn is_enabled(&self) -> Result<bool, ApiError>;
    fn set_enabled(&self, enabled: bool) -> Result<(), ApiError>;
}
