use crate::api_profile::{ApiProfile, ApiProfileConfig};
use anyhow::{Context, Result};
use std::fs;
use std::path::PathBuf;
use uuid::Uuid;

pub struct ProfileManager {
    config: ApiProfileConfig,
    config_path: PathBuf,
}

impl ProfileManager {
    /// 加载配置文件，如果不存在则创建默认配置
    pub fn load_or_create() -> Result<Self> {
        let config_dir = dirs::config_dir()
            .context("无法获取配置目录")?
            .join("wslproxy");

        // 确保配置目录存在
        fs::create_dir_all(&config_dir)
            .context("创建配置目录失败")?;

        let config_path = config_dir.join("api_profiles.json");

        let config = if config_path.exists() {
            // 读取现有配置
            let content = fs::read_to_string(&config_path)
                .context("读取配置文件失败")?;
            serde_json::from_str(&content)
                .context("解析配置文件失败")?
        } else {
            // 创建默认配置
            let config = ApiProfileConfig::default();
            let content = serde_json::to_string_pretty(&config)
                .context("序列化配置失败")?;
            fs::write(&config_path, content)
                .context("写入配置文件失败")?;
            config
        };

        Ok(Self {
            config,
            config_path,
        })
    }

    /// 保存配置到文件
    pub fn save(&self) -> Result<()> {
        let content = serde_json::to_string_pretty(&self.config)
            .context("序列化配置失败")?;
        fs::write(&self.config_path, content)
            .context("写入配置文件失败")?;
        Ok(())
    }

    /// 获取所有配置
    pub fn get_config(&self) -> &ApiProfileConfig {
        &self.config
    }

    /// 添加新配置
    pub fn add_profile(&mut self, name: String, base_url: String, auth_token: String, default_model: Option<String>) -> Result<Uuid> {
        let profile = ApiProfile::new(name, base_url, auth_token, default_model);
        let id = profile.id;
        self.config.profiles.push(profile);
        self.save()?;
        Ok(id)
    }

    /// 更新配置
    pub fn update_profile(&mut self, id: Uuid, name: String, base_url: String, auth_token: String, default_model: Option<String>) -> Result<()> {
        let profile = self.config.profiles.iter_mut()
            .find(|p| p.id == id)
            .context("配置不存在")?;

        profile.name = name;
        profile.base_url = base_url;
        profile.auth_token = auth_token;
        profile.default_model = default_model;
        self.save()?;
        Ok(())
    }

    /// 删除配置
    pub fn delete_profile(&mut self, id: Uuid) -> Result<()> {
        let index = self.config.profiles.iter()
            .position(|p| p.id == id)
            .context("配置不存在")?;

        // 如果删除的是激活的配置，清除激活状态
        if self.config.active_profile_id == Some(id) {
            self.config.active_profile_id = None;
        }

        self.config.profiles.remove(index);
        self.save()?;
        Ok(())
    }

    /// 激活配置
    pub fn activate_profile(&mut self, id: Uuid) -> Result<&ApiProfile> {
        // 检查配置是否存在
        if !self.config.profiles.iter().any(|p| p.id == id) {
            anyhow::bail!("配置不存在");
        }

        // 更新最后使用时间
        let profile = self.config.profiles.iter_mut()
            .find(|p| p.id == id)
            .unwrap();
        profile.last_used = Some(chrono::Utc::now());

        self.config.active_profile_id = Some(id);
        self.save()?;

        // 返回激活的配置的引用
        Ok(self.config.profiles.iter()
            .find(|p| p.id == id)
            .unwrap())
    }

    /// 获取当前激活的配置
    #[allow(dead_code)]
    pub fn get_active_profile(&self) -> Option<&ApiProfile> {
        self.config.active_profile_id.and_then(|id| {
            self.config.profiles.iter().find(|p| p.id == id)
        })
    }

    /// 设置WSL发行版
    #[allow(dead_code)]
    pub fn set_wsl_distro(&mut self, distro: String) -> Result<()> {
        self.config.wsl_distro = Some(distro);
        self.save()?;
        Ok(())
    }
}
