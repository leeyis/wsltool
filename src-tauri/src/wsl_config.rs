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

        // 添加智能source语句（包含自动重载和便捷命令）
        let source_block = r#"
# WSLProxy Configuration Block - START
# 保存配置文件的修改时间，用于检测变化
WSLPROXY_CONFIG_FILE="$HOME/.wslproxy_config"
WSLPROXY_CONFIG_MTIME=""

# 重新加载配置的函数
reload-wslproxy-config() {
    if [ -f "$WSLPROXY_CONFIG_FILE" ]; then
        source "$WSLPROXY_CONFIG_FILE"
        export WSLPROXY_CONFIG_MTIME=$(stat -c %Y "$WSLPROXY_CONFIG_FILE" 2>/dev/null || stat -f %m "$WSLPROXY_CONFIG_FILE" 2>/dev/null || echo "0")
        echo "✓ Claude Code 配置已重新加载"
    else
        echo "✗ 配置文件不存在: $WSLPROXY_CONFIG_FILE" >&2
    fi
}

# 首次加载配置
if [ -f "$WSLPROXY_CONFIG_FILE" ]; then
    source "$WSLPROXY_CONFIG_FILE"
    export WSLPROXY_CONFIG_MTIME=$(stat -c %Y "$WSLPROXY_CONFIG_FILE" 2>/dev/null || stat -f %m "$WSLPROXY_CONFIG_FILE" 2>/dev/null || echo "0")
fi

# 在每次显示提示符时检查配置文件是否变化
# 如果变化了，自动重新加载
precmd_wslproxy() {
    if [ -f "$WSLPROXY_CONFIG_FILE" ]; then
        local current_mtime=$(stat -c %Y "$WSLPROXY_CONFIG_FILE" 2>/dev/null || stat -f %m "$WSLPROXY_CONFIG_FILE" 2>/dev/null || echo "0")
        if [ "$current_mtime" != "$WSLPROXY_CONFIG_MTIME" ]; then
            reload-wslproxy-config
        fi
    fi
}

# 根据不同的shell使用不同的钩子
if [ -n "$BASH_VERSION" ]; then
    PROMPT_COMMAND="precmd_wslproxy;$PROMPT_COMMAND"
elif [ -n "$ZSH_VERSION" ]; then
    precmd_functions+=(precmd_wslproxy)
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
        let was_existing = Self::ensure_source_in_bashrc(distro)?;

        // 写入配置文件
        Self::write_config(distro, profile)?;

        // 根据是否是首次添加返回不同的消息
        if was_existing {
            Ok("配置已激活！在已打开的终端中按回车键即可自动加载新配置".to_string())
        } else {
            Ok("配置已激活！重新打开终端或在当前终端中运行: source ~/.bashrc".to_string())
        }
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

        // 从配置文件中提取 ANTHROPIC_MODEL（可选）
        let current_model = config_content
            .lines()
            .find(|line| line.starts_with("export ANTHROPIC_MODEL="))
            .and_then(|line| {
                line.strip_prefix("export ANTHROPIC_MODEL=")
                    .and_then(|s| s.strip_prefix('"'))
                    .and_then(|s| s.strip_suffix('"'))
            })
            .map(|s| s.to_string());

        let token_prefix = if profile.auth_token.len() > 8 {
            &profile.auth_token[..8]
        } else {
            &profile.auth_token
        };

        // 检查配置是否匹配
        let url_match = current_base_url == profile.base_url;
        let token_match = !current_token.is_empty() && current_token.starts_with(token_prefix);
        let model_match = profile.default_model.is_none() || // 如果配置中没有 default_model，则跳过检查
                             current_model.as_ref() == profile.default_model.as_ref();

        let is_active = url_match && token_match && model_match;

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
            current_model,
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
    pub current_model: Option<String>,
}
