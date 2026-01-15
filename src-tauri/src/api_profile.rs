use serde::{Deserialize, Serialize};
use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiProfile {
    pub id: Uuid,
    pub name: String,
    pub base_url: String,
    pub auth_token: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default_model: Option<String>,
    pub created_at: DateTime<Utc>,
    pub last_used: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiProfileConfig {
    pub profiles: Vec<ApiProfile>,
    pub active_profile_id: Option<Uuid>,
    pub wsl_distro: Option<String>,
}

impl Default for ApiProfileConfig {
    fn default() -> Self {
        Self {
            profiles: Vec::new(),
            active_profile_id: None,
            wsl_distro: None,
        }
    }
}

impl ApiProfile {
    pub fn new(name: String, base_url: String, auth_token: String, default_model: Option<String>) -> Self {
        Self {
            id: Uuid::new_v4(),
            name,
            base_url,
            auth_token,
            default_model,
            created_at: Utc::now(),
            last_used: None,
        }
    }
}
