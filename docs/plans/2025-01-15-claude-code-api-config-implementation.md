# Claude Code API配置管理功能实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**目标:** 为WSLProxy添加Claude Code API配置管理功能，实现Anthropic API环境变量的快速切换

**架构:** 混合存储架构 - Windows端管理配置方案（JSON），激活时同步到WSL的~/.wslproxy_config文件

**技术栈:** Rust + Tauri (后端), 原生JavaScript + HTML/CSS (前端)

---

## Task 1: 添加依赖项到Cargo.toml

**文件:**
- 修改: `src-tauri/Cargo.toml`

**步骤 1: 添加依赖**

在`[dependencies]`部分添加以下依赖：

```toml
uuid = { version = "1.0", features = ["v4", "serde"] }
chrono = { version = "0.4", features = ["serde"] }
dirs = "5.0"
```

**步骤 2: 运行cargo build验证依赖**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功，无错误

**步骤 3: 提交**

```bash
git add src-tauri/Cargo.toml
git commit -m "feat: add dependencies for API config management (uuid, chrono, dirs)"
```

---

## Task 2: 创建数据结构模块

**文件:**
- 创建: `src-tauri/src/api_profile.rs`

**步骤 1: 创建模块文件并定义数据结构**

```rust
use serde::{Deserialize, Serialize};
use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiProfile {
    pub id: Uuid,
    pub name: String,
    pub base_url: String,
    pub auth_token: String,
    pub created_at: DateTime<Utc>,
    pub last_used: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, Deserialize)]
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
    pub fn new(name: String, base_url: String, auth_token: String) -> Self {
        Self {
            id: Uuid::new_v4(),
            name,
            base_url,
            auth_token,
            created_at: Utc::now(),
            last_used: None,
        }
    }
}
```

**步骤 2: 在main.rs中声明模块**

在`src-tauri/src/main.rs`文件开头添加：

```rust
mod api_profile;
use api_profile::{ApiProfile, ApiProfileConfig};
```

**步骤 3: 运行cargo build验证**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功

**步骤 4: 提交**

```bash
git add src-tauri/src/api_profile.rs src-tauri/src/main.rs
git commit -m "feat: add API profile data structures"
```

---

## Task 3: 实现配置文件管理器

**文件:**
- 创建: `src-tauri/src/profile_manager.rs`

**步骤 1: 创建ProfileManager结构体和基本方法**

```rust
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
    pub fn add_profile(&mut self, name: String, base_url: String, auth_token: String) -> Result<Uuid> {
        let profile = ApiProfile::new(name, base_url, auth_token);
        let id = profile.id;
        self.config.profiles.push(profile);
        self.save()?;
        Ok(id)
    }

    /// 更新配置
    pub fn update_profile(&mut self, id: Uuid, name: String, base_url: String, auth_token: String) -> Result<()> {
        let profile = self.config.profiles.iter_mut()
            .find(|p| p.id == id)
            .context("配置不存在")?;

        profile.name = name;
        profile.base_url = base_url;
        profile.auth_token = auth_token;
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
        let profile = self.config.profiles.iter()
            .find(|p| p.id == id)
            .context("配置不存在")?;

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
    pub fn get_active_profile(&self) -> Option<&ApiProfile> {
        self.config.active_profile_id.and_then(|id| {
            self.config.profiles.iter().find(|p| p.id == id)
        })
    }

    /// 设置WSL发行版
    pub fn set_wsl_distro(&mut self, distro: String) -> Result<()> {
        self.config.wsl_distro = Some(distro);
        self.save()?;
        Ok(())
    }
}
```

**步骤 2: 在main.rs中声明模块**

在`src-tauri/src/main.rs`添加：

```rust
mod profile_manager;
use profile_manager::ProfileManager;
```

**步骤 3: 运行cargo build验证**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功

**步骤 4: 提交**

```bash
git add src-tauri/src/profile_manager.rs src-tauri/src/main.rs
git commit -m "feat: implement profile manager with CRUD operations"
```

---

## Task 4: 实现WSL配置同步模块

**文件:**
- 创建: `src-tauri/src/wsl_config.rs`

**步骤 1: 创建WSL配置管理器**

```rust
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
        let config_content = format!(
            r#"# WSLProxy API Configuration - DO NOT EDIT MANUALLY
export ANTHROPIC_BASE_URL="{}"
export ANTHROPIC_AUTH_TOKEN="{}"
"#,
            profile.base_url, profile.auth_token
        );

        // 使用wsl命令写入配置文件
        let command = format!(
            "echo '{}' > ~/.wslproxy_config && chmod 600 ~/.wslproxy_config",
            config_content.replace('\\', "\\\\")
                .replace('"', "\\\"")
                .replace('$', "\\$")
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

        let add_command = format!("echo '{}' >> ~/.bashrc", source_block.replace('\n', "\\n"));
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
        // 检查ANTHROPIC_BASE_URL
        let base_url_cmd = "echo $ANTHROPIC_BASE_URL";
        let current_base_url = Self::execute_wsl_command(distro, base_url_cmd)?
            .trim()
            .to_string();

        // 检查ANTHROPIC_AUTH_TOKEN（只检查前缀）
        let token_cmd = "echo $ANTHROPIC_AUTH_TOKEN";
        let current_token = Self::execute_wsl_command(distro, token_cmd)?
            .trim()
            .to_string();

        let is_active = current_base_url == profile.base_url &&
            (!current_token.is_empty() && current_token.starts_with(&profile.auth_token[..8.min(profile.auth_token.len())]));

        Ok(ConfigVerification {
            is_active,
            current_base_url: if current_base_url.is_empty() { None } else { Some(current_base_url) },
            current_token_prefix: if current_token.is_empty() { None } else { Some(current_token[..8.min(current_token.len())].to_string()) },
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
```

**步骤 2: 在main.rs中声明模块**

在`src-tauri/src/main.rs`添加：

```rust
mod wsl_config;
use wsl_config::{WslConfigManager, ConfigVerification};
```

**步骤 3: 运行cargo build验证**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功

**步骤 4: 提交**

```bash
git add src-tauri/src/wsl_config.rs src-tauri/src/main.rs
git commit -m "feat: implement WSL config synchronization module"
```

---

## Task 5: 创建Tauri命令接口

**文件:**
- 修改: `src-tauri/src/main.rs`

**步骤 1: 添加所有Tauri命令**

在`fn main()`函数之前添加所有命令函数：

```rust
/// 获取所有API配置
#[tauri::command]
async fn get_api_profiles() -> Result<ApiProfileConfig, String> {
    ProfileManager::load_or_create()
        .map(|manager| manager.get_config().clone())
        .map_err(|e| e.to_string())
}

/// 保存API配置（新增或更新）
#[tauri::command]
async fn save_api_profile(profile: ApiProfile) -> Result<Uuid, String> {
    let mut manager = ProfileManager::load_or_create()
        .map_err(|e| e.to_string())?;

    // 检查是新增还是更新
    if manager.get_config().profiles.iter().any(|p| p.id == profile.id) {
        // 更新现有配置
        manager.update_profile(profile.id, profile.name, profile.base_url, profile.auth_token)
            .map_err(|e| e.to_string())?;
        Ok(profile.id)
    } else {
        // 添加新配置
        manager.add_profile(profile.name, profile.base_url, profile.auth_token)
            .map_err(|e| e.to_string())
    }
}

/// 删除API配置
#[tauri::command]
async fn delete_api_profile(id: String) -> Result<(), String> {
    let mut manager = ProfileManager::load_or_create()
        .map_err(|e| e.to_string())?;

    let uuid = Uuid::parse_str(&id)
        .map_err(|e| format!("无效的UUID: {}", e))?;

    manager.delete_profile(uuid)
        .map_err(|e| e.to_string())
}

/// 激活API配置
#[tauri::command]
async fn activate_api_profile(id: String, distro: String) -> Result<String, String> {
    let mut manager = ProfileManager::load_or_create()
        .map_err(|e| e.to_string())?;

    let uuid = Uuid::parse_str(&id)
        .map_err(|e| format!("无效的UUID: {}", e))?;

    // 获取配置
    let profile = manager.activate_profile(uuid)
        .map_err(|e| e.to_string())?
        .clone();

    // 同步到WSL
    WslConfigManager::activate_profile(&distro, &profile)
        .map_err(|e| e.to_string())
}

/// 验证API配置
#[tauri::command]
async fn verify_api_config(distro: String, profile: ApiProfile) -> Result<ConfigVerification, String> {
    WslConfigManager::verify_config(&distro, &profile)
        .map_err(|e| e.to_string())
}
```

**步骤 2: 注册命令到invoke_handler**

修改`fn main()`中的`invoke_handler`：

```rust
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            // 原有命令
            get_wsl_distros,
            get_wsl_ip,
            get_port_rules,
            add_port_rule,
            delete_port_rule,
            clear_all_rules,
            is_admin,
            // 新增命令
            get_api_profiles,
            save_api_profile,
            delete_api_profile,
            activate_api_profile,
            verify_api_config,
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用时出错");
}
```

**步骤 3: 运行cargo build验证**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功

**步骤 4: 提交**

```bash
git add src-tauri/src/main.rs
git commit -m "feat: add Tauri command interfaces for API config management"
```

---

## Task 6: 修改前端HTML添加新Tab

**文件:**
- 修改: `ui/index.html`

**步骤 1: 添加新的Tab页**

在tab导航区域添加新的tab按钮：

```html
<!-- 在现有tab按钮后添加 -->
<button class="tab-btn" data-tab="api-config">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
        <path d="M2 17l10 5 10-5"></path>
        <path d="M2 12l10 5 10-5"></path>
    </svg>
    Claude Code管理
</button>
```

**步骤 2: 添加Tab内容区域**

在tab内容区域添加新的tab面板：

```html
<!-- Claude Code配置管理 Tab -->
<div class="tab-content" id="api-config-tab">
    <div class="tab-header">
        <h2>Claude Code配置管理</h2>
        <div class="wsl-selector">
            <select id="api-distro-select">
                <option value="">选择WSL发行版...</option>
            </select>
            <button class="btn btn-secondary" id="refresh-api-distro-btn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M23 4v6h-6"></path>
                    <path d="M1 20v-6h6"></path>
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                </svg>
            </button>
        </div>
    </div>

    <div class="api-config-container">
        <!-- 左侧：配置方案列表 -->
        <div class="profiles-list-section">
            <div class="section-header">
                <h3>配置方案</h3>
                <button class="btn btn-primary" id="add-profile-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                    添加配置方案
                </button>
            </div>

            <div class="profiles-table-container">
                <table class="profiles-table" id="profiles-table">
                    <thead>
                        <tr>
                            <th>方案名称</th>
                            <th>Base URL</th>
                            <th>Auth Token</th>
                            <th>最后使用</th>
                            <th>状态</th>
                            <th>操作</th>
                        </tr>
                    </thead>
                    <tbody id="profiles-tbody">
                        <!-- 动态生成 -->
                    </tbody>
                </table>
                <div class="empty-state" id="profiles-empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="3" y1="9" x2="21" y2="9"></line>
                        <line x1="9" y1="21" x2="9" y2="9"></line>
                    </svg>
                    <p>暂无配置方案</p>
                    <button class="btn btn-primary" onclick="showProfileDialog()">添加第一个配置</button>
                </div>
            </div>
        </div>

        <!-- 右侧：当前配置预览 -->
        <div class="current-profile-section">
            <div class="section-header">
                <h3>当前激活配置</h3>
            </div>

            <div class="profile-preview-card" id="current-profile-card">
                <div class="empty-profile-state">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <p>未激活任何配置</p>
                </div>
            </div>
        </div>
    </div>
</div>
```

**步骤 3: 添加配置对话框**

在HTML末尾（body结束前）添加对话框：

```html
<!-- 添加/编辑配置对话框 -->
<div class="modal" id="profile-modal">
    <div class="modal-content">
        <div class="modal-header">
            <h3 id="modal-title">添加配置方案</h3>
            <button class="modal-close" id="modal-close-btn">&times;</button>
        </div>
        <div class="modal-body">
            <form id="profile-form">
                <div class="form-group">
                    <label for="profile-name">方案名称 <span class="required">*</span></label>
                    <input type="text" id="profile-name" name="name" required placeholder="例如：智谱AI生产环境">
                </div>

                <div class="form-group">
                    <label for="profile-base-url">Base URL <span class="required">*</span></label>
                    <select id="profile-base-url-preset" class="form-select">
                        <option value="">自定义</option>
                        <option value="https://open.bigmodel.cn/api/anthropic">智谱AI</option>
                        <option value="https://api.anthropic.com">Anthropic官方</option>
                        <option value="https://api.minimax.chat">MiniMax</option>
                    </select>
                    <input type="url" id="profile-base-url" name="base_url" required placeholder="https://api.anthropic.com">
                </div>

                <div class="form-group">
                    <label for="profile-token">Auth Token <span class="required">*</span></label>
                    <div class="token-input-group">
                        <input type="password" id="profile-token" name="auth_token" required placeholder="sk-ant-xxxxx">
                        <button type="button" class="btn-toggle-token" id="toggle-token-btn" title="显示/隐藏">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                            </svg>
                        </button>
                    </div>
                </div>

                <div class="modal-footer">
                    <button type="button" class="btn btn-secondary" id="modal-cancel-btn">取消</button>
                    <button type="submit" class="btn btn-primary" id="modal-save-btn">保存</button>
                </div>
            </form>
        </div>
    </div>
</div>
```

**步骤 4: 提交**

```bash
git add ui/index.html
git commit -m "feat: add API config management tab to UI"
```

---

## Task 7: 添加CSS样式

**文件:**
- 修改: `ui/styles.css`

**步骤 1: 添加API配置管理相关样式**

在CSS文件末尾添加：

```css
/* API配置管理Tab样式 */
.api-config-container {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 20px;
    padding: 20px 0;
}

.profiles-list-section,
.current-profile-section {
    background: var(--card-bg);
    border-radius: 8px;
    padding: 20px;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 20px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border-color);
}

.section-header h3 {
    margin: 0;
    font-size: 18px;
    color: var(--text-color);
}

.profiles-table-container {
    overflow-x: auto;
}

.profiles-table {
    width: 100%;
    border-collapse: collapse;
}

.profiles-table th,
.profiles-table td {
    padding: 12px;
    text-align: left;
    border-bottom: 1px solid var(--border-color);
}

.profiles-table th {
    background-color: var(--bg-secondary);
    font-weight: 600;
    color: var(--text-secondary);
}

.profiles-table tr:hover {
    background-color: var(--bg-hover);
}

.profiles-table tr.active-profile {
    background-color: rgba(52, 211, 153, 0.1);
    border-left: 3px solid #34d399;
}

.empty-state {
    text-align: center;
    padding: 60px 20px;
    color: var(--text-secondary);
}

.empty-state svg {
    color: var(--text-muted);
    margin-bottom: 20px;
}

.empty-state p {
    font-size: 16px;
    margin: 10px 0 20px;
}

.profile-preview-card {
    background: var(--bg-secondary);
    border-radius: 8px;
    padding: 20px;
    min-height: 200px;
}

.empty-profile-state {
    text-align: center;
    padding: 40px 20px;
    color: var(--text-secondary);
}

.profile-detail {
    margin-bottom: 15px;
}

.profile-detail-label {
    font-size: 12px;
    color: var(--text-secondary);
    margin-bottom: 5px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.profile-detail-value {
    font-size: 14px;
    color: var(--text-color);
    word-break: break-all;
    font-family: 'Courier New', monospace;
}

.token-masked {
    font-family: monospace;
    letter-spacing: 1px;
}

/* 对话框样式 */
.modal {
    display: none;
    position: fixed;
    z-index: 1000;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0, 0, 0, 0.5);
}

.modal.show {
    display: flex;
    align-items: center;
    justify-content: center;
}

.modal-content {
    background-color: var(--card-bg);
    border-radius: 8px;
    width: 90%;
    max-width: 500px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
}

.modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 20px;
    border-bottom: 1px solid var(--border-color);
}

.modal-header h3 {
    margin: 0;
    font-size: 18px;
}

.modal-close {
    background: none;
    border: none;
    font-size: 28px;
    cursor: pointer;
    color: var(--text-secondary);
    padding: 0;
    width: 30px;
    height: 30px;
    display: flex;
    align-items: center;
    justify-content: center;
}

.modal-close:hover {
    color: var(--text-color);
}

.modal-body {
    padding: 20px;
}

.form-group {
    margin-bottom: 20px;
}

.form-group label {
    display: block;
    margin-bottom: 8px;
    font-weight: 500;
    color: var(--text-color);
}

.required {
    color: #ef4444;
}

.form-group input,
.form-group select {
    width: 100%;
    padding: 10px;
    border: 1px solid var(--border-color);
    border-radius: 4px;
    font-size: 14px;
    background-color: var(--input-bg);
    color: var(--text-color);
}

.form-group input:focus,
.form-group select:focus {
    outline: none;
    border-color: #3b82f6;
}

.form-select {
    margin-bottom: 8px;
}

.token-input-group {
    display: flex;
    gap: 8px;
}

.token-input-group input {
    flex: 1;
}

.btn-toggle-token {
    background: var(--bg-secondary);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 10px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
}

.btn-toggle-token:hover {
    background: var(--bg-hover);
}

.modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 20px;
}

/* 操作按钮样式 */
.action-buttons {
    display: flex;
    gap: 5px;
}

.btn-action {
    padding: 5px 10px;
    font-size: 12px;
    border: 1px solid var(--border-color);
    background: var(--bg-secondary);
    border-radius: 4px;
    cursor: pointer;
    transition: all 0.2s;
}

.btn-action:hover {
    background: var(--bg-hover);
}

.btn-activate {
    background-color: #3b82f6;
    color: white;
    border: none;
}

.btn-activate:hover {
    background-color: #2563eb;
}

.btn-delete {
    color: #ef4444;
}

.btn-delete:hover {
    background-color: #ef4444;
    color: white;
}
```

**步骤 2: 提交**

```bash
git add ui/styles.css
git commit -m "feat: add styles for API config management UI"
```

---

## Task 8: 实现前端JavaScript逻辑

**文件:**
- 创建: `ui/api-config.js`
- 修改: `ui/index.html` (引入脚本)

**步骤 1: 创建API配置管理JavaScript模块**

创建`ui/api-config.js`：

```javascript
// API配置管理状态
const apiConfigState = {
    profiles: [],
    activeProfileId: null,
    selectedDistro: '',
    editingProfileId: null
};

// 初始化
function initApiConfigTab() {
    loadProfiles();
    setupEventListeners();
}

// 设置事件监听
function setupEventListeners() {
    // 添加配置按钮
    document.getElementById('add-profile-btn')?.addEventListener('click', () => {
        showProfileDialog();
    });

    // 对话框关闭
    document.getElementById('modal-close-btn')?.addEventListener('click', hideProfileDialog);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', hideProfileDialog);

    // 表单提交
    document.getElementById('profile-form')?.addEventListener('submit', handleProfileSubmit);

    // Token显示切换
    document.getElementById('toggle-token-btn')?.addEventListener('click', toggleTokenVisibility);

    // Base URL预设选择
    document.getElementById('profile-base-url-preset')?.addEventListener('change', handleBaseUrlPreset);

    // WSL发行版选择
    const distroSelect = document.getElementById('api-distro-select');
    distroSelect?.addEventListener('change', (e) => {
        apiConfigState.selectedDistro = e.target.value;
    });

    // 刷新WSL发行版
    document.getElementById('refresh-api-distro-btn')?.addEventListener('click', loadDistroList);
}

// 加载配置列表
async function loadProfiles() {
    try {
        const config = await invoke('get_api_profiles');
        apiConfigState.profiles = config.profiles || [];
        apiConfigState.activeProfileId = config.active_profile_id;
        apiConfigState.selectedDistro = config.wsl_distro || '';

        renderProfilesList();
        renderCurrentProfile();
        loadDistroList();
    } catch (error) {
        console.error('加载配置失败:', error);
        showToast('加载配置失败: ' + error, 'error');
    }
}

// 加载WSL发行版列表
async function loadDistroList() {
    try {
        const distros = await invoke('get_wsl_distros');
        const select = document.getElementById('api-distro-select');

        if (select) {
            select.innerHTML = '<option value="">选择WSL发行版...</option>';
            distros.forEach(distro => {
                const option = document.createElement('option');
                option.value = distro;
                option.textContent = distro;
                if (distro === apiConfigState.selectedDistro) {
                    option.selected = true;
                }
                select.appendChild(option);
            });
        }
    } catch (error) {
        console.error('加载WSL发行版失败:', error);
    }
}

// 渲染配置列表
function renderProfilesList() {
    const tbody = document.getElementById('profiles-tbody');
    const emptyState = document.getElementById('profiles-empty-state');

    if (!tbody) return;

    if (apiConfigState.profiles.length === 0) {
        tbody.innerHTML = '';
        emptyState?.classList.remove('hidden');
        return;
    }

    emptyState?.classList.add('hidden');

    tbody.innerHTML = apiConfigState.profiles.map(profile => {
        const isActive = profile.id === apiConfigState.activeProfileId;
        const maskedToken = maskToken(profile.auth_token);
        const lastUsed = profile.last_used ? formatTime(profile.last_used) : '从未使用';

        return `
            <tr class="${isActive ? 'active-profile' : ''}" data-profile-id="${profile.id}">
                <td>${escapeHtml(profile.name)}</td>
                <td><code style="font-size: 12px;">${escapeHtml(profile.base_url)}</code></td>
                <td><code class="token-masked">${escapeHtml(maskedToken)}</code></td>
                <td>${lastUsed}</td>
                <td>${isActive ? '<span style="color: #34d399;">✓ 已激活</span>' : '未激活'}</td>
                <td class="action-buttons">
                    ${!isActive ? `<button class="btn-action btn-activate" onclick="activateProfile('${profile.id}')">激活</button>` : ''}
                    <button class="btn-action" onclick="editProfile('${profile.id}')">编辑</button>
                    <button class="btn-action btn-delete" onclick="deleteProfile('${profile.id}')">删除</button>
                </td>
            </tr>
        `;
    }).join('');
}

// 渲染当前激活配置
function renderCurrentProfile() {
    const card = document.getElementById('current-profile-card');
    if (!card) return;

    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);

    if (!activeProfile) {
        card.innerHTML = `
            <div class="empty-profile-state">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <p>未激活任何配置</p>
            </div>
        `;
        return;
    }

    card.innerHTML = `
        <h4 style="margin-top: 0; color: #34d399;">${escapeHtml(activeProfile.name)}</h4>

        <div class="profile-detail">
            <div class="profile-detail-label">Base URL</div>
            <div class="profile-detail-value">${escapeHtml(activeProfile.base_url)}</div>
        </div>

        <div class="profile-detail">
            <div class="profile-detail-label">Auth Token</div>
            <div class="profile-detail-value">
                <span id="current-token">${maskToken(activeProfile.auth_token)}</span>
                <button class="btn-action" onclick="toggleCurrentToken()" style="margin-left: 10px;">显示</button>
            </div>
        </div>

        <div style="margin-top: 20px; display: flex; gap: 10px;">
            <button class="btn btn-primary" onclick="copyConfig()">复制配置</button>
            <button class="btn btn-secondary" onclick="verifyCurrentConfig()">验证配置</button>
        </div>
    `;
}

// 显示配置对话框
function showProfileDialog(profile = null) {
    const modal = document.getElementById('profile-modal');
    const title = document.getElementById('modal-title');
    const form = document.getElementById('profile-form');

    if (!modal || !form) return;

    if (profile) {
        title.textContent = '编辑配置方案';
        document.getElementById('profile-name').value = profile.name;
        document.getElementById('profile-base-url').value = profile.base_url;
        document.getElementById('profile-token').value = profile.auth_token;
        apiConfigState.editingProfileId = profile.id;
    } else {
        title.textContent = '添加配置方案';
        form.reset();
        apiConfigState.editingProfileId = null;
    }

    modal.classList.add('show');
}

// 隐藏配置对话框
function hideProfileDialog() {
    const modal = document.getElementById('profile-modal');
    modal?.classList.remove('show');
    apiConfigState.editingProfileId = null;
}

// 处理表单提交
async function handleProfileSubmit(e) {
    e.preventDefault();

    const name = document.getElementById('profile-name').value.trim();
    const base_url = document.getElementById('profile-base-url').value.trim();
    const auth_token = document.getElementById('profile-token').value.trim();

    if (!name || !base_url || !auth_token) {
        showToast('请填写所有必填字段', 'error');
        return;
    }

    try {
        const profile = {
            id: apiConfigState.editingProfileId || crypto.randomUUID(),
            name,
            base_url,
            auth_token,
            created_at: new Date().toISOString(),
            last_used: null
        };

        await invoke('save_api_profile', { profile });
        showToast('配置已保存', 'success');
        hideProfileDialog();
        await loadProfiles();
    } catch (error) {
        showToast('保存配置失败: ' + error, 'error');
    }
}

// 激活配置
async function activateProfile(id) {
    if (!apiConfigState.selectedDistro) {
        showToast('请先选择WSL发行版', 'error');
        return;
    }

    try {
        const message = await invoke('activate_api_profile', {
            id,
            distro: apiConfigState.selectedDistro
        });
        showToast(message, 'success');
        await loadProfiles();
    } catch (error) {
        showToast('激活配置失败: ' + error, 'error');
    }
}

// 编辑配置
function editProfile(id) {
    const profile = apiConfigState.profiles.find(p => p.id === id);
    if (profile) {
        showProfileDialog(profile);
    }
}

// 删除配置
async function deleteProfile(id) {
    if (!confirm('确定要删除这个配置吗？')) {
        return;
    }

    try {
        await invoke('delete_api_profile', { id });
        showToast('配置已删除', 'success');
        await loadProfiles();
    } catch (error) {
        showToast('删除配置失败: ' + error, 'error');
    }
}

// 验证当前配置
async function verifyCurrentConfig() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) {
        showToast('没有激活的配置', 'error');
        return;
    }

    if (!apiConfigState.selectedDistro) {
        showToast('请先选择WSL发行版', 'error');
        return;
    }

    try {
        const result = await invoke('verify_api_config', {
            distro: apiConfigState.selectedDistro,
            profile: activeProfile
        });

        if (result.is_active) {
            showToast('✅ 配置已生效', 'success');
        } else {
            const currentUrl = result.current_base_url || '未设置';
            showToast(`❌ 配置未生效，当前值: ${currentUrl}`, 'error');
        }
    } catch (error) {
        showToast('验证配置失败: ' + error, 'error');
    }
}

// 复制配置
function copyConfig() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) {
        showToast('没有激活的配置', 'error');
        return;
    }

    const config = `export ANTHROPIC_BASE_URL="${activeProfile.base_url}"\nexport ANTHROPIC_AUTH_TOKEN="${activeProfile.auth_token}"`;

    navigator.clipboard.writeText(config).then(() => {
        showToast('配置已复制到剪贴板', 'success');
    }).catch(() => {
        showToast('复制失败', 'error');
    });
}

// Token显示/隐藏切换
function toggleTokenVisibility() {
    const input = document.getElementById('profile-token');
    if (input) {
        input.type = input.type === 'password' ? 'text' : 'password';
    }
}

let currentTokenVisible = false;
function toggleCurrentToken() {
    const activeProfile = apiConfigState.profiles.find(p => p.id === apiConfigState.activeProfileId);
    if (!activeProfile) return;

    const span = document.getElementById('current-token');
    const btn = span?.nextElementSibling;

    if (currentTokenVisible) {
        span.textContent = maskToken(activeProfile.auth_token);
        btn.textContent = '显示';
    } else {
        span.textContent = activeProfile.auth_token;
        btn.textContent = '隐藏';
    }
    currentTokenVisible = !currentTokenVisible;
}

// Base URL预设选择
function handleBaseUrlPreset(e) {
    const input = document.getElementById('profile-base-url');
    if (e.target.value && input) {
        input.value = e.target.value;
    }
}

// 工具函数
function maskToken(token) {
    if (token.length <= 10) return token;
    return `${token.slice(0, 6)}...${token.slice(-4)}`;
}

function formatTime(isoString) {
    const date = new Date(isoString);
    const now = new Date();
    const diff = now - date;

    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
    return `${Math.floor(diff / 86400000)}天前`;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showToast(message, type = 'info') {
    // 复用现有的toast功能
    if (typeof showToast === 'function') {
        showToast(message, type);
    } else {
        alert(message);
    }
}

// 全局暴露函数（用于HTML onclick）
window.showProfileDialog = showProfileDialog;
window.activateProfile = activateProfile;
window.editProfile = editProfile;
window.deleteProfile = deleteProfile;
window.verifyCurrentConfig = verifyCurrentConfig;
window.copyConfig = copyConfig;
window.toggleCurrentToken = toggleCurrentToken;

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    // 检查是否在API配置tab中
    const apiConfigTab = document.getElementById('api-config-tab');
    if (apiConfigTab) {
        initApiConfigTab();
    }
});
```

**步骤 2: 在index.html中引入脚本**

在`ui/index.html`的`</body>`前添加：

```html
<script src="api-config.js"></script>
```

**步骤 3: 提交**

```bash
git add ui/api-config.js ui/index.html
git commit -m "feat: implement API config management frontend logic"
```

---

## Task 9: 集成Tab切换功能

**文件:**
- 修改: `ui/app.js` (或主JavaScript文件)

**步骤 1: 添加Tab切换支持**

在现有的tab切换逻辑中添加对新tab的支持：

```javascript
// 在tab切换事件处理中添加
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tabName = btn.getAttribute('data-tab');

        // 切换tab按钮状态
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // 切换tab内容
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });

        const targetTab = document.getElementById(`${tabName}-tab`);
        if (targetTab) {
            targetTab.classList.add('active');

            // 如果切换到API配置tab，初始化数据
            if (tabName === 'api-config') {
                initApiConfigTab();
            }
        }
    });
});
```

**步骤 2: 提交**

```bash
git add ui/app.js
git commit -m "feat: integrate API config tab with tab switching"
```

---

## Task 10: 最终测试和构建验证

**文件:**
- 无（整体构建测试）

**步骤 1: 构建项目**

```bash
cd src-tauri
cargo build
```

预期输出: 编译成功，无错误和警告

**步骤 2: 检查前端文件**

确保所有HTML、CSS、JS文件都已正确创建和引用

**步骤 3: 运行应用进行手动测试**

```bash
cd src-tauri
cargo tauri dev
```

测试清单：
- ✅ 新Tab页"Claude Code管理"显示正常
- ✅ 可以添加新配置
- ✅ 可以编辑现有配置
- ✅ 可以删除配置
- ✅ 可以激活配置
- ✅ 配置正确写入WSL的~/.wslproxy_config
- ✅ bashrc中正确添加source语句
- ✅ 验证配置功能正常

**步骤 4: 构建发布版本**

```bash
cd src-tauri
cargo tauri build
```

预期输出: 成功生成安装包

**步骤 5: 最终提交**

```bash
cd .worktrees/api-config
git add -A
git commit -m "feat: complete Claude Code API configuration management feature"
```

---

## 实施完成检查清单

- [ ] 所有依赖项已添加并编译通过
- [ ] 数据结构模块创建完成
- [ ] ProfileManager实现完整的CRUD操作
- [ ] WslConfigManager实现WSL配置同步
- [ ] 所有Tauri命令已注册并可用
- [ ] 前端UI正确显示新Tab页
- [ ] CSS样式完整且美观
- [ ] JavaScript功能完整可用
- [ ] Tab切换功能集成
- [ ] 项目构建成功
- [ ] 手动测试通过所有功能

---

## 后续改进建议

1. 添加单元测试覆盖核心逻辑
2. 实现配置导入/导出功能
3. 添加配置历史版本管理
4. 支持更多AI工具的配置
5. 优化错误处理和用户提示

---

**实施完成后，使用 `superpowers:finishing-a-development-branch` 技能来合并分支或清理worktree。**
