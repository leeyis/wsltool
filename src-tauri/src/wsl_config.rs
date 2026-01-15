use crate::api_profile::ApiProfile;
use anyhow::{Context, Result};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const CREATE_NO_WINDOW: u32 = 0x08000000;

pub struct WslConfigManager;

impl WslConfigManager {
    /// 将配置写入WSL的 ~/.wslproxy_config 文件
    pub fn write_config(distro: &str, profile: &ApiProfile) -> Result<()> {
        // 使用heredoc语法，避免转义问题
        // 注意：heredoc使用单引号EOF，内容会被当作字面量，不会进行bash变量替换

        // 基础配置
        let mut config_content = format!(
            "# WSLProxy API Configuration - DO NOT EDIT MANUALLY\n\
            export ANTHROPIC_BASE_URL=\"{}\"\n\
            export ANTHROPIC_AUTH_TOKEN=\"{}\"",
            profile.base_url, profile.auth_token
        );

        // 如果有 default_model，添加 ANTHROPIC_MODEL
        if let Some(ref model) = profile.default_model {
            config_content.push_str(&format!("\nexport ANTHROPIC_MODEL=\"{}\"", model));
        }

        let command = format!(
            "cat > ~/.wslproxy_config << 'EOF'\n{}\nEOF\n\
            chmod 600 ~/.wslproxy_config",
            config_content
        );

        Self::execute_wsl_command(distro, &command)?;
        Ok(())
    }

    /// 确保bashrc中包含source语句
    pub fn ensure_source_in_bashrc(distro: &str) -> Result<bool> {
        // 检查是否已存在source语句
        let check_command = "grep -q 'WSLProxy Configuration Block' ~/.bashrc 2>/dev/null && echo 'exists' || echo 'not_exists'";
        let output = Self::execute_wsl_command(distro, check_command)?;

        if output.trim() == "exists" {
            return Ok(true); // 已存在，不需要添加
        }

        // 添加source语句
        let source_block = r#"
# WSLProxy Configuration Block - START
if [ -f ~/.wslproxy_config ]; then
    source ~/.wslproxy_config
fi
# WSLProxy Configuration Block - END
"#;

        let add_command = format!("cat >> ~/.bashrc << 'EOF'\n{}\nEOF", source_block);
        Self::execute_wsl_command(distro, &add_command)?;

        Ok(false)
    }

    /// 激活配置（写入配置文件并确保bashrc集成）
    pub fn activate_profile(distro: &str, profile: &ApiProfile) -> Result<String> {
        // 确保bashrc中有source语句
        Self::ensure_source_in_bashrc(distro)?;

        // 写入配置文件
        Self::write_config(distro, profile)?;

        Ok("配置已激活，请重新打开WSL终端使配置生效".to_string())
    }

    /// 验证配置是否在WSL中生效
    pub fn verify_config(distro: &str, profile: &ApiProfile) -> Result<ConfigVerification> {
        // 直接读取配置文件，而不是检查环境变量（环境变量需要重新打开终端才生效）
        let read_cmd = "cat ~/.wslproxy_config 2>/dev/null || echo ''";
        let config_content = Self::execute_wsl_command(distro, read_cmd)?;

        // 从配置文件中提取 ANTHROPIC_BASE_URL
        let current_base_url = config_content
            .lines()
            .find(|line| line.starts_with("export ANTHROPIC_BASE_URL="))
            .and_then(|line| {
                line.strip_prefix("export ANTHROPIC_BASE_URL=")
                    .and_then(|s| s.strip_prefix('"'))
                    .and_then(|s| s.strip_suffix('"'))
            })
            .map(|s| s.to_string())
            .unwrap_or_default();

        // 从配置文件中提取 ANTHROPIC_AUTH_TOKEN（只检查前缀）
        let current_token = config_content
            .lines()
            .find(|line| line.starts_with("export ANTHROPIC_AUTH_TOKEN="))
            .and_then(|line| {
                line.strip_prefix("export ANTHROPIC_AUTH_TOKEN=")
                    .and_then(|s| s.strip_prefix('"'))
                    .and_then(|s| s.strip_suffix('"'))
            })
            .map(|s| s.to_string())
            .unwrap_or_default();

        let token_prefix = if profile.auth_token.len() > 8 {
            &profile.auth_token[..8]
        } else {
            &profile.auth_token
        };

        let is_active = current_base_url == profile.base_url &&
            (!current_token.is_empty() && current_token.starts_with(token_prefix));

        Ok(ConfigVerification {
            is_active,
            current_base_url: if current_base_url.is_empty() { None } else { Some(current_base_url) },
            current_token_prefix: if current_token.is_empty() { None } else {
                Some(if current_token.len() > 8 {
                    current_token[..8].to_string()
                } else {
                    current_token
                })
            },
        })
    }

    /// 执行WSL命令
    fn execute_wsl_command(distro: &str, command: &str) -> Result<String> {
        #[cfg(target_os = "windows")]
        let output = Command::new("wsl")
            .args(["-d", distro, "--", "bash", "-c", command])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .context("执行WSL命令失败")?;

        #[cfg(not(target_os = "windows"))]
        let output = Command::new("wsl")
            .args(["-d", distro, "--", "bash", "-c", command])
            .output()
            .context("执行WSL命令失败")?;

        if !output.status.success() {
            let error = String::from_utf8_lossy(&output.stderr);
            anyhow::bail!("WSL命令执行失败: {}", error);
        }

        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    }
}

#[derive(Debug, serde::Serialize)]
pub struct ConfigVerification {
    pub is_active: bool,
    pub current_base_url: Option<String>,
    pub current_token_prefix: Option<String>,
}
