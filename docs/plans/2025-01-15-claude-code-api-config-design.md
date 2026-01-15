# Claude Code API配置管理功能设计文档

**日期**: 2025-01-15
**功能**: 为WSLProxy添加Claude Code API配置管理功能
**状态**: 设计已完成，待实施

## 1. 概述

### 1.1 功能目标

在WSLProxy中添加"Claude Code管理"标签页，用于管理WSL中的Anthropic API环境变量配置，实现快速切换不同API配置方案的能力。

### 1.2 核心价值

- **快速切换**: 在多个API配置方案之间快速切换，无需手动编辑配置文件
- **安全管理**: 通过GUI界面管理敏感的API Token，避免误操作
- **配置隔离**: 使用独立配置文件，不影响系统原有配置
- **用户友好**: 简洁直观的界面，降低配置管理的技术门槛

## 2. 整体架构

### 2.1 混合存储架构

**Windows端（配置管理）**:
- 配置方案存储位置: `%APPDATA%/wslproxy/api_profiles.json`
- 存储内容: 多个配置方案的定义和元数据
- 操作: CRUD管理、激活状态跟踪

**WSL端（配置生效）**:
- 配置文件位置: `~/.wslproxy_config`
- 集成方式: 在`~/.bashrc`和`~/.bash_profile`中source配置文件
- 生效时机: 激活配置后，下次打开WSL终端时自动生效

### 2.2 工作流程

```
用户在GUI中管理配置方案
    ↓
选择某个方案并点击"激活"
    ↓
WSLProxy通过wsl命令将配置写入~/.wslproxy_config
    ↓
确保bashrc中有source语句（如无则添加）
    ↓
用户重新打开WSL终端即可使用新配置
```

## 3. 数据结构设计

### 3.1 配置方案数据结构（JSON格式）

```json
{
  "profiles": [
    {
      "id": "uuid-string",
      "name": "智谱AI生产环境",
      "base_url": "https://open.bigmodel.cn/api/anthropic",
      "auth_token": "e5b540d2exxxxxxxxxx3b3ed9.8iA1xcc8xxxx",
      "created_at": "2025-01-15T10:30:00Z",
      "last_used": "2025-01-15T14:20:00Z"
    }
  ],
  "active_profile_id": "uuid-string",
  "wsl_distro": "Ubuntu-22.04"
}
```

**字段说明**:
- `id`: UUID格式的唯一标识符
- `name`: 配置方案名称（用户可编辑）
- `base_url`: ANTHROPIC_BASE_URL的值
- `auth_token`: ANTHROPIC_AUTH_TOKEN的值
- `created_at`: ISO 8601格式的时间戳
- `last_used`: 最后一次激活此配置的时间
- `active_profile_id`: 当前激活的配置ID
- `wsl_distro`: 当前选中的WSL发行版

### 3.2 WSL配置文件格式

**~/.wslproxy_config**:
```bash
# WSLProxy API Configuration - DO NOT EDIT MANUALLY
export ANTHROPIC_BASE_URL="https://open.bigmodel.cn/api/anthropic"
export ANTHROPIC_AUTH_TOKEN="e5b540d2exxxxxxxxxx3b3ed9.8iA1xcc8xxxx"
```

**~/.bashrc / ~/.bash_profile 集成**:
```bash
# WSLProxy Configuration Block - START
if [ -f ~/.wslproxy_config ]; then
    source ~/.wslproxy_config
fi
# WSLProxy Configuration Block - END
```

### 3.3 设计要点

- 使用UUID作为配置方案唯一标识，避免名称冲突
- 记录创建和最后使用时间，方便排序和清理
- bashrc中的source语句有明确的START/END标记，便于识别和管理
- 配置文件头部添加警告注释，防止用户手动编辑

## 4. UI界面设计

### 4.1 页面布局

**Tab标题**: "Claude Code管理"

**页面顶部**:
- 标题: "Claude Code配置管理"
- WSL发行版选择器（复用现有逻辑）
- 刷新按钮（重新获取WSL状态和当前配置）

**配置方案列表区域**（左侧，占60%宽度）:
- 表格形式展示所有已保存的配置方案
- 列：方案名称、BASE_URL、AUTH_TOKEN（脱敏显示）、最后使用时间、状态（激活/未激活）
- 每行操作按钮：[激活] [编辑] [删除]
- 列表顶部："添加新配置方案"按钮

**当前配置预览区域**（右侧，占40%宽度）:
- 卡片式设计，显示当前激活的配置
- 显示完整的BASE_URL和AUTH_TOKEN（可切换显示/隐藏）
- "复制配置"按钮（一键复制export命令）
- "在WSL中验证"按钮（执行wsl命令验证是否生效）

### 4.2 添加/编辑对话框

**字段**:
- 方案名称（必填，文本输入）
- BASE_URL（必填，文本输入，带预设选项下拉）
- AUTH_TOKEN（必填，密码输入框，带显示/隐藏切换）

**BASE_URL预设选项**:
- 智谱AI: `https://open.bigmodel.cn/api/anthropic`
- Anthropic官方: `https://api.anthropic.com`
- MiniMax: [具体的API地址]
- 自定义URL（用户手动输入）

**按钮**:
- [保存] [取消]

### 4.3 交互细节

- 激活配置时显示loading状态和进度提示
- 操作成功/失败显示Toast通知
- TOKEN默认显示为`e5b540...3b3ed9`格式，点击眼睛图标可完整显示
- 删除配置需要二次确认
- 配置列表支持按最后使用时间排序

## 5. 后端实现（Rust）

### 5.1 核心数据结构

```rust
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
```

### 5.2 配置管理器

```rust
pub struct ApiProfileManager {
    config: ApiProfileConfig,
    config_path: PathBuf,
}

impl ApiProfileManager {
    fn load_profiles() -> Result<Self>;
    fn save_profiles(&self) -> Result<()>;
    fn add_profile(&mut self, name: String, base_url: String, token: String) -> Result<Uuid>;
    fn update_profile(&mut self, id: Uuid, name: String, base_url: String, token: String) -> Result<()>;
    fn delete_profile(&mut self, id: Uuid) -> Result<()>;
    fn activate_profile(&mut self, id: Uuid, distro: &str) -> Result<()>;
    fn get_active_profile(&self) -> Option<&ApiProfile>;
}
```

### 5.3 WSL配置同步模块

```rust
pub struct WslConfigManager;

impl WslConfigManager {
    /// 写入配置文件到WSL的 ~/.wslproxy_config
    fn write_config_to_wsl(distro: &str, profile: &ApiProfile) -> Result<()>;

    /// 确保bashrc中包含source语句
    fn ensure_source_in_bashrc(distro: &str) -> Result<()>;

    /// 验证配置是否在WSL中生效
    fn verify_config(distro: &str, profile: &ApiProfile) -> Result<bool>;

    /// 检测bashrc中是否有WSLProxy配置区块
    fn has_wslproxy_block(distro: &str) -> Result<bool>;
}
```

**命令执行示例**:
```rust
fn execute_wsl_command(distro: &str, command: &str) -> Result<String> {
    let output = Command::new("wsl")
        .args(["-d", distro, "--", "bash", "-c", command])
        .output()?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(anyhow!("Command failed: {}", String::from_utf8_lossy(&output.stderr)))
    }
}
```

### 5.4 Tauri命令接口

```rust
#[tauri::command]
async fn get_api_profiles() -> Result<ApiProfileConfig, String> {
    // 返回所有配置方案
}

#[tauri::command]
async fn save_api_profile(profile: ApiProfile) -> Result<Uuid, String> {
    // 保存新配置或更新现有配置
}

#[tauri::command]
async fn delete_api_profile(id: Uuid) -> Result<(), String> {
    // 删除配置
}

#[tauri::command]
async fn activate_api_profile(id: Uuid, distro: String) -> Result<String, String> {
    // 激活指定配置，返回操作结果
}

#[tauri::command]
async fn verify_api_config(distro: String) -> Result<ConfigVerification, String> {
    // 验证当前配置在WSL中的生效状态
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ConfigVerification {
    pub is_active: bool,
    pub current_base_url: Option<String>,
    pub current_token_prefix: Option<String>,
}
```

### 5.5 依赖项

```toml
[dependencies]
serde = { version = "1.0", features = ["derive"] }
serde_json = "1.0"
uuid = { version = "1.0", features = ["v4", "serde"] }
chrono = { version = "0.4", features = ["serde"] }
thiserror = "1.0"
anyhow = "1.0"
```

## 6. 前端实现（JavaScript）

### 6.1 状态管理

```javascript
const state = {
    profiles: [],           // 配置方案列表
    activeProfileId: null,  // 当前激活的配置ID
    selectedDistro: '',     // 选中的WSL发行版
    loading: false,         // 加载状态
    showToken: {}          // 控制每个TOKEN的显示/隐藏 {profileId: boolean}
};
```

### 6.2 核心UI组件函数

```javascript
// 渲染配置方案列表
function renderProfilesList(profiles, activeId) { }

// 渲染当前配置预览卡片
function renderActiveProfileCard(profile) { }

// 显示添加/编辑对话框
function showProfileDialog(profile = null) { }

// TOKEN脱敏显示
function maskToken(token) {
    if (token.length <= 10) return token;
    return `${token.slice(0, 6)}...${token.slice(-4)}`;
}

// 时间格式化
function formatTime(isoString) { }
```

### 6.3 Tauri API调用封装

```javascript
const api = {
    async getProfiles() {
        return await invoke('get_api_profiles');
    },

    async saveProfile(profile) {
        return await invoke('save_api_profile', { profile });
    },

    async deleteProfile(id) {
        return await invoke('delete_api_profile', { id });
    },

    async activateProfile(id, distro) {
        return await invoke('activate_api_profile', { id, distro });
    },

    async verifyConfig(distro) {
        return await invoke('verify_api_config', { distro });
    }
};

// 统一的错误处理
async function handleApiCall(asyncFn, successMsg) {
    try {
        state.loading = true;
        updateUI();
        const result = await asyncFn();
        showToast(successMsg, 'success');
        return result;
    } catch (error) {
        showToast(error.message || '操作失败', 'error');
        throw error;
    } finally {
        state.loading = false;
        updateUI();
    }
}
```

### 6.4 交互逻辑

**激活配置流程**:
```javascript
async function activateProfile(id) {
    await handleApiCall(
        () => api.activateProfile(id, state.selectedDistro),
        '配置已激活，请重新打开WSL终端使配置生效'
    );
    await loadProfiles(); // 刷新列表
}
```

**保存配置流程**:
```javascript
async function saveProfile(profileData) {
    // 表单验证
    if (!profileData.name || !profileData.base_url || !profileData.auth_token) {
        showToast('请填写所有必填字段', 'error');
        return;
    }

    await handleApiCall(
        () => api.saveProfile(profileData),
        '配置已保存'
    );
    closeDialog();
    await loadProfiles();
}
```

**验证配置流程**:
```javascript
async function verifyCurrentConfig() {
    const result = await handleApiCall(
        () => api.verifyConfig(state.selectedDistro),
        null
    );

    if (result.is_active) {
        showToast('✅ 配置已生效', 'success');
    } else {
        showToast(`❌ 配置未生效，当前值: ${result.current_base_url || '未设置'}`, 'error');
    }
}
```

### 6.5 Toast通知组件

```javascript
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 3000);
}
```

## 7. 错误处理与边界情况

### 7.1 WSL命令执行错误

| 错误场景 | 检测方法 | 处理方式 |
|---------|---------|---------|
| WSL服务未启动 | 命令执行失败，错误码特定 | 提示"请先启动WSL服务" |
| 指定发行版不存在 | `wsl -l -v`检查 | 提示"WSL发行版未找到，请刷新列表" |
| 命令执行超时 | 设置30秒超时 | 提示"命令执行超时，请重试" |
| 权限不足 | 文件写入失败 | 提示"权限不足，请检查WSL文件系统" |

### 7.2 配置文件冲突检测

**检测逻辑**:
```bash
# 检查bashrc中是否有ANTHROPIC相关的export
grep -q "export ANTHROPIC_" ~/.bashrc
```

**冲突处理**:
- 如果检测到手动添加的配置，弹出警告对话框
- 提供选项："继续并注释掉现有配置" 或 "取消操作"
- 自动备份原配置文件

### 7.3 数据一致性保证

**并发操作保护**:
- 使用文件锁机制防止多进程同时修改配置文件
- 激活配置时检查WSL命令执行状态

**原子写入操作**:
```rust
// 先写入临时文件，然后原子重命名
write!(&temp_file, content)?;
rename(&temp_file, &config_file)?;
```

### 7.4 安全考虑

**敏感信息保护**:
- TOKEN在UI中以掩码形式显示，用户主动切换才显示完整值
- 日志输出时自动脱敏
- 配置文件权限设置为600（仅所有者可读写）

**命令注入防护**:
- 对所有传入bash的字符串进行转义
- 使用参数化命令而非字符串拼接

**参数转义示例**:
```rust
fn escape_for_bash(s: &str) -> String {
    s.replace('\\', "\\\\")
     .replace('"', "\\\"")
     .replace('$', "\\$")
     .replace('!', "\\!")
     .replace('`', "\\`")
}
```

## 8. 测试策略

### 8.1 单元测试（Rust后端）

**测试覆盖**:
- 配置管理器的CRUD操作
- JSON序列化/反序列化
- 文件读写异常处理
- UUID生成和验证
- 时间戳处理

**测试用例示例**:
```rust
#[test]
fn test_add_profile() {
    let mut manager = ApiProfileManager::new();
    let id = manager.add_profile("测试".to_string(),
                                 "url".to_string(),
                                 "token".to_string()).unwrap();
    assert_eq!(manager.profiles.len(), 1);
}

#[test]
fn test_activate_nonexistent_profile() {
    let mut manager = ApiProfileManager::new();
    let result = manager.activate_profile(uuid::Uuid::new_v4(), "Ubuntu");
    assert!(result.is_err());
}

#[test]
fn test_delete_active_profile() {
    let mut manager = ApiProfileManager::new();
    // 测试删除激活配置时的行为
}
```

### 8.2 集成测试

**WSL命令执行测试**:
- 测试真实的wsl命令调用（需要有WSL环境）
- 测试配置文件的写入和读取
- 测试bashrc修改的正确性
- 测试source语句的添加和检测

**测试环境准备**:
- 使用WSL测试发行版（不影响用户主环境）
- 测试前后自动备份和恢复配置文件

### 8.3 手动测试场景

**基本功能**:
- ✓ 添加新的配置方案
- ✓ 编辑现有配置
- ✓ 删除配置（包含确认对话框）
- ✓ 激活配置并验证WSL中生效
- ✓ 切换不同的配置方案

**边界情况**:
- ✓ 激活不存在的配置ID
- ✓ WSL服务未启动时的操作
- ✓ bashrc权限不足的情况
- ✓ 配置文件格式损坏的恢复
- ✓ 快速连续激活不同配置

**UI交互**:
- ✓ TOKEN显示/隐藏切换
- ✓ 配置列表排序
- ✓ 表单验证（空值、URL格式）
- ✓ Toast通知显示
- ✓ Loading状态展示

### 8.4 安全测试

- ✓ TOKEN在内存和存储中的安全性
- ✓ 配置文件权限设置（600）
- ✓ 敏感信息的日志脱敏
- ✓ 注入攻击防护（bash命令参数转义）

## 9. 性能优化

### 9.1 缓存策略

- 配置方案列表缓存在内存中，5秒内不重复读取文件
- WSL命令执行结果缓存，避免重复查询
- UI状态缓存，减少不必要的重渲染

### 9.2 异步操作

- 激活配置等耗时操作使用async/await
- 不阻塞UI线程，提供流畅的用户体验
- 后台加载配置列表

### 9.3 文件操作优化

- 使用增量写入而非全量重写
- 批量操作时合并文件写入
- 定期清理备份文件（保留最近5个版本）

## 10. 用户体验优化

### 10.1 智能默认值

- BASE_URL默认填充智谱AI地址
- 方案名称自动生成（如"配置方案 1"、"配置方案 2"）
- 自动检测并建议使用上次使用的WSL发行版

### 10.2 快捷操作

- 支持Ctrl+Enter快速保存配置
- 配置列表支持键盘导航（上下箭头选择）
- 双击配置行快速激活

### 10.3 友好的错误提示

- 技术错误翻译成用户可理解的提示
- 提供解决建议（如"请以管理员权限运行"）
- 错误日志记录到文件，方便问题排查

### 10.4 数据迁移

- 检测旧版本配置格式，自动迁移到新格式
- 迁移前自动备份
- 迁移失败时提供回滚选项

## 11. 实施计划

### 11.1 开发阶段

**Phase 1: 后端基础**
1. 创建数据结构（ApiProfile, ApiProfileConfig）
2. 实现ApiProfileManager（CRUD操作）
3. 实现文件存储和加载逻辑
4. 编写单元测试

**Phase 2: WSL集成**
1. 实现WslConfigManager
2. 实现WSL命令执行模块
3. 实现配置文件写入和bashrc集成
4. 实现配置验证功能

**Phase 3: Tauri接口**
1. 创建Tauri命令接口
2. 实现前后端通信
3. 添加错误处理和日志记录

**Phase 4: 前端UI**
1. 创建新的Tab页面
2. 实现配置列表组件
3. 实现添加/编辑对话框
4. 实现配置预览卡片
5. 实现Toast通知组件

**Phase 5: 集成与测试**
1. 集成前后端功能
2. 端到端测试
3. 性能优化
4. 用户体验调优

### 11.2 文件结构

```
wsltool/
├── src-tauri/
│   ├── src/
│   │   ├── api_profile.rs          # 配置方案管理
│   │   ├── wsl_config.rs           # WSL配置同步
│   │   └── commands.rs             # Tauri命令定义
│   └── Cargo.toml
├── ui/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── api-config.js               # API配置管理前端逻辑
└── docs/
    └── plans/
        └── 2025-01-15-claude-code-api-config-design.md
```

## 12. 未来扩展

### 12.1 可能的增强功能

- 支持更多AI工具（OpenAI、DeepSeek等）
- 支持配置方案导入/导出
- 配置方案同步到云端
- 配置历史版本管理
- 支持更多Shell类型（zsh、fish等）
- 批量操作（同时激活多个配置）
- 配置模板功能

### 12.2 技术债务跟踪

- 考虑使用配置管理库（如config-rs）替代手动JSON处理
- 评估是否需要数据库（如SQLite）替代JSON文件
- 考虑添加配置验证和迁移框架

## 13. 附录

### 13.1 环境变量说明

**ANTHROPIC_BASE_URL**:
- Anthropic API的基础URL
- 默认值: `https://api.anthropic.com`
- 智谱AI: `https://open.bigmodel.cn/api/anthropic`

**ANTHROPIC_AUTH_TOKEN**:
- Anthropic API的认证令牌
- 格式: `sk-ant-xxxxx` 或兼容格式
- 敏感信息，需要妥善保管

### 13.2 相关资源

- [Anthropic API文档](https://docs.anthropic.com/)
- [WSL2文档](https://docs.microsoft.com/en-us/windows/wsl/)
- [Tauri文档](https://tauri.app/)
- [bash配置管理最佳实践](https://wiki.archlinux.org/title/Bash

### 13.3 参考资料

- WSLProxy原有架构
- Claude Code配置需求
- 环境变量管理模式
- 文件锁和并发控制

---

**文档版本**: 1.0
**最后更新**: 2025-01-15
**状态**: 待实施
