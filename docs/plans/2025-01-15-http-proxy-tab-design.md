# HTTP代理TAB设计文档

**日期**: 2025-01-15
**作者**: Claude
**状态**: 设计阶段

## 1. 概述

为WSLProxy工具添加HTTP代理管理TAB，允许用户在WSL系统中配置HTTP/HTTPS代理环境变量。采用水平标签页设计，与现有的端口转发功能并列。

### 目标

- 提供友好的界面管理WSL的HTTP/HTTPS代理配置
- 支持多个WSL发行版的独立代理配置
- 安全地修改用户shell配置文件（~/.bashrc或~/.profile）

### 约束

- **不修改Claude Code配置管理功能**
- 仅支持WSL系统环境变量层面
- 仅支持HTTP/HTTPS代理配置
- 配置持久化到用户shell配置文件

## 2. 整体架构

### 2.1 前端架构

**标签页系统：**
- 水平标签页导航：端口转发 | HTTP代理
- 点击切换TAB时显示/隐藏对应内容区
- 每个TAB独立管理状态和数据

**技术栈：**
- 原生HTML/CSS/JavaScript（与现有代码保持一致）
- Tauri 2.x API调用后端命令

### 2.2 后端架构

**新增Tauri命令（Rust）：**

1. `get_proxy_config`: 读取WSL中的当前代理配置
2. `set_proxy_config`: 写入代理配置到shell文件
3. `remove_proxy_config`: 从shell文件移除代理配置

**数据流：**
```
前端UI → Tauri invoke → Rust命令 → WSL命令执行 → 返回结果 → UI更新
```

## 3. 前端设计

### 3.1 HTML结构

```html
<div class="tabs-container">
  <!-- 标签页导航 -->
  <div class="tabs-nav">
    <button class="tab-button active" data-tab="port-forwarding">端口转发</button>
    <button class="tab-button" data-tab="http-proxy">HTTP代理</button>
  </div>

  <!-- 端口转发内容区（现有功能） -->
  <div class="tab-content active" id="port-forwarding">
    <!-- 现有的所有section内容 -->
  </div>

  <!-- HTTP代理内容区（新增） -->
  <div class="tab-content" id="http-proxy">
    <section class="section">
      <h2>WSL发行版选择</h2>
      <div class="form-group">
        <label for="proxyDistroSelect">选择发行版：</label>
        <select id="proxyDistroSelect">
          <option value="">加载中...</option>
        </select>
      </div>
    </section>

    <section class="section">
      <h2>代理配置</h2>
      <div class="proxy-form">
        <div class="form-group">
          <label for="httpProxy">HTTP代理：</label>
          <input type="text" id="httpProxy" placeholder="http://127.0.0.1:7890">
        </div>
        <div class="form-group">
          <label for="httpsProxy">HTTPS代理：</label>
          <input type="text" id="httpsProxy" placeholder="http://127.0.0.1:7890">
        </div>
        <div class="form-group">
          <label for="shellFile">配置文件：</label>
          <select id="shellFile">
            <option value=".bashrc">~/.bashrc</option>
            <option value=".profile">~/.profile</option>
          </select>
        </div>
      </div>
      <div class="form-hint">
        提示：配置后需要重启终端或执行 source ~/.bashrc 使配置生效
      </div>
    </section>

    <section class="section">
      <div class="section-header">
        <h2>当前配置</h2>
        <button id="refreshProxy" class="btn btn-secondary">刷新</button>
      </div>
      <div id="currentProxyConfig" class="config-display">
        <div class="config-item">
          <span class="label">HTTP代理：</span>
          <span id="currentHttpProxy" class="value">未配置</span>
        </div>
        <div class="config-item">
          <span class="label">HTTPS代理：</span>
          <span id="currentHttpsProxy" class="value">未配置</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="action-buttons">
        <button id="applyProxy" class="btn btn-primary">应用代理</button>
        <button id="removeProxy" class="btn btn-danger">移除代理</button>
      </div>
    </section>
  </div>
</div>
```

### 3.2 CSS样式

```css
/* 标签页容器 */
.tabs-container {
  width: 100%;
}

/* 标签页导航 */
.tabs-nav {
  display: flex;
  gap: 1rem;
  border-bottom: 2px solid var(--border-color);
  margin-bottom: 2rem;
  padding-bottom: 0;
}

.tab-button {
  padding: 0.75rem 1.5rem;
  background: transparent;
  border: none;
  border-bottom: 3px solid transparent;
  cursor: pointer;
  font-size: 1rem;
  font-weight: 500;
  color: var(--secondary-color);
  transition: all 0.2s;
  margin-bottom: -2px;
}

.tab-button:hover {
  color: var(--primary-color);
  background: var(--hover-color);
}

.tab-button.active {
  color: var(--primary-color);
  border-bottom-color: var(--primary-color);
  font-weight: 600;
}

/* 标签页内容 */
.tab-content {
  display: none;
}

.tab-content.active {
  display: block;
  animation: fadeIn 0.3s;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* 配置显示 */
.config-display {
  background: var(--bg-secondary);
  padding: 1rem;
  border-radius: 8px;
  border: 1px solid var(--border-color);
}

.config-item {
  display: flex;
  justify-content: space-between;
  padding: 0.5rem 0;
  border-bottom: 1px solid var(--border-color);
}

.config-item:last-child {
  border-bottom: none;
}

.config-item .label {
  font-weight: 600;
  color: var(--secondary-color);
}

.config-item .value {
  font-family: monospace;
  color: var(--primary-color);
}

.config-item .value.empty {
  color: var(--secondary-color);
  font-style: italic;
}
```

### 3.3 JavaScript逻辑

```javascript
// HTTP代理状态
let proxyDistro = '';
let proxyConfig = {
  http_proxy: '',
  https_proxy: ''
};

// 初始化HTTP代理TAB
async function initHttpProxy() {
  // 加载WSL发行版列表
  await loadProxyDistros();

  // 绑定事件
  document.getElementById('proxyDistroSelect').addEventListener('change', onProxyDistroChange);
  document.getElementById('applyProxy').addEventListener('click', applyProxy);
  document.getElementById('removeProxy').addEventListener('click', removeProxy);
  document.getElementById('refreshProxy').addEventListener('click', loadProxyConfig);
  document.getElementById('httpsProxy').addEventListener('focus', onHttpsProxyFocus);
}

// 加载代理发行版列表
async function loadProxyDistros() {
  try {
    const distros = await invoke('get_wsl_distros');
    const select = document.getElementById('proxyDistroSelect');
    select.innerHTML = '';

    if (!distros || distros.length === 0) {
      select.innerHTML = '<option value="">未找到 WSL 发行版</option>';
      return;
    }

    distros.forEach(distro => {
      const option = document.createElement('option');
      option.value = distro;
      option.textContent = distro;
      select.appendChild(option);
    });

    // 自动选择第一个
    if (distros.length > 0) {
      proxyDistro = distros[0];
      select.value = proxyDistro;
      await loadProxyConfig();
    }
  } catch (error) {
    console.error('加载发行版失败:', error);
    updateStatus('加载发行版失败: ' + error, 'error');
  }
}

// 发行版切换
async function onProxyDistroChange(e) {
  proxyDistro = e.target.value;
  if (proxyDistro) {
    await loadProxyConfig();
  }
}

// 加载当前代理配置
async function loadProxyConfig() {
  if (!proxyDistro) {
    return;
  }

  try {
    const shellFile = document.getElementById('shellFile').value;
    updateStatus('正在读取代理配置...');

    const config = await invoke('get_proxy_config', {
      distro: proxyDistro,
      shellFile: shellFile
    });

    // 显示当前配置
    document.getElementById('currentHttpProxy').textContent =
      config.http_proxy || '未配置';
    document.getElementById('currentHttpProxy').classList.toggle('empty', !config.http_proxy);

    document.getElementById('currentHttpsProxy').textContent =
      config.https_proxy || '未配置';
    document.getElementById('currentHttpsProxy').classList.toggle('empty', !config.https_proxy);

    // 填充表单（如果有配置）
    if (config.http_proxy) {
      document.getElementById('httpProxy').value = config.http_proxy;
    }
    if (config.https_proxy) {
      document.getElementById('httpsProxy').value = config.https_proxy;
    }

    updateStatus('代理配置已加载');
  } catch (error) {
    console.error('读取代理配置失败:', error);
    updateStatus('读取代理配置失败: ' + error, 'error');
  }
}

// HTTPS代理聚焦时，如果为空则复制HTTP代理
function onHttpsProxyFocus() {
  const httpProxy = document.getElementById('httpProxy').value;
  const httpsProxy = document.getElementById('httpsProxy').value;

  if (!httpsProxy && httpProxy) {
    document.getElementById('httpsProxy').value = httpProxy;
  }
}

// 应用代理配置
async function applyProxy() {
  const httpProxy = document.getElementById('httpProxy').value.trim();
  const httpsProxy = document.getElementById('httpsProxy').value.trim();
  const shellFile = document.getElementById('shellFile').value;

  // 验证输入
  if (!httpProxy) {
    updateStatus('请输入HTTP代理地址', 'error');
    return;
  }

  if (!validateProxyUrl(httpProxy)) {
    updateStatus('HTTP代理地址格式无效，应为: http://host:port', 'error');
    return;
  }

  if (httpsProxy && !validateProxyUrl(httpsProxy)) {
    updateStatus('HTTPS代理地址格式无效，应为: http://host:port', 'error');
    return;
  }

  if (!proxyDistro) {
    updateStatus('请先选择WSL发行版', 'error');
    return;
  }

  // 确认对话框
  const message = `将为 ${proxyDistro} 配置以下代理：\n` +
    `HTTP代理: ${httpProxy}\n` +
    `HTTPS代理: ${httpsProxy || httpProxy}\n` +
    `配置文件: ~/${shellFile}\n\n` +
    `是否继续？`;

  if (!confirm(message)) {
    return;
  }

  try {
    updateStatus('正在应用代理配置...');

    await invoke('set_proxy_config', {
      distro: proxyDistro,
      shellFile: shellFile,
      httpProxy: httpProxy,
      httpsProxy: httpsProxy || httpProxy
    });

    updateStatus('代理配置已应用，请重启终端使配置生效', 'success');

    // 刷新显示
    await loadProxyConfig();

    // 保存到localStorage
    localStorage.setItem('lastHttpProxy', httpProxy);
    localStorage.setItem('lastHttpsProxy', httpsProxy || httpProxy);
  } catch (error) {
    console.error('应用代理配置失败:', error);
    updateStatus('应用代理配置失败: ' + error, 'error');
  }
}

// 移除代理配置
async function removeProxy() {
  if (!proxyDistro) {
    updateStatus('请先选择WSL发行版', 'error');
    return;
  }

  const shellFile = document.getElementById('shellFile').value;

  if (!confirm(`确定要移除 ${proxyDistro} 的代理配置吗？\n配置文件: ~/${shellFile}`)) {
    return;
  }

  try {
    updateStatus('正在移除代理配置...');

    await invoke('remove_proxy_config', {
      distro: proxyDistro,
      shellFile: shellFile
    });

    updateStatus('代理配置已移除', 'success');

    // 清空表单
    document.getElementById('httpProxy').value = '';
    document.getElementById('httpsProxy').value = '';

    // 刷新显示
    await loadProxyConfig();
  } catch (error) {
    console.error('移除代理配置失败:', error);
    updateStatus('移除代理配置失败: ' + error, 'error');
  }
}

// 验证代理URL格式
function validateProxyUrl(url) {
  const pattern = /^https?:\/\/[\w\.-]+:\d{1,5}$/;
  return pattern.test(url);
}

// 标签页切换
function initTabs() {
  const tabButtons = document.querySelectorAll('.tab-button');

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      switchTab(tabId);
    });
  });
}

function switchTab(tabId) {
  // 隐藏所有tab内容
  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.remove('active');
  });
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.classList.remove('active');
  });

  // 显示选中的tab
  document.getElementById(tabId).classList.add('active');
  document.querySelector(`[data-tab="${tabId}"]`).classList.add('active');

  // 切换时刷新数据
  if (tabId === 'http-proxy') {
    if (proxyDistro) {
      loadProxyConfig();
    }
  } else {
    loadRules();
  }
}

// 应用启动时初始化
document.addEventListener('DOMContentLoaded', async () => {
  // 初始化标签页
  initTabs();

  // 初始化端口转发（现有逻辑）
  await checkAdmin();
  await loadDistros();
  await loadRules();

  // 初始化HTTP代理
  await initHttpProxy();

  // 加载保存的代理地址
  const lastHttpProxy = localStorage.getItem('lastHttpProxy');
  const lastHttpsProxy = localStorage.getItem('lastHttpsProxy');
  if (lastHttpProxy) {
    document.getElementById('httpProxy').value = lastHttpProxy;
  }
  if (lastHttpsProxy) {
    document.getElementById('httpsProxy').value = lastHttpsProxy;
  }
});
```

## 4. 后端设计（Rust）

### 4.1 数据结构

```rust
#[derive(Debug, Serialize, Deserialize, Clone)]
struct ProxyConfig {
    http_proxy: Option<String>,
    https_proxy: Option<String>,
    exists: bool,
}
```

### 4.2 Tauri命令实现

```rust
/// 获取指定WSL发行版的当前代理配置
#[tauri::command]
fn get_proxy_config(distro: String, shell_file: String) -> Result<ProxyConfig, String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || echo 'FILE_NOT_FOUND'", shell_file)
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || echo 'FILE_NOT_FOUND'", shell_file)
        ])
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    if !output.status.success() {
        return Err("读取配置文件失败".to_string());
    }

    let content = String::from_utf8_lossy(&output.stdout);

    // 检查文件是否存在
    if content.contains("FILE_NOT_FOUND") {
        return Ok(ProxyConfig {
            http_proxy: None,
            https_proxy: None,
            exists: false,
        });
    }

    // 解析代理配置
    let mut http_proxy = None;
    let mut https_proxy = None;

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("export http_proxy=") || trimmed.starts_with("export HTTP_PROXY=") {
            http_proxy = extract_proxy_value(trimmed);
        } else if trimmed.starts_with("export https_proxy=") || trimmed.starts_with("export HTTPS_PROXY=") {
            https_proxy = extract_proxy_value(trimmed);
        }
    }

    Ok(ProxyConfig {
        http_proxy,
        https_proxy,
        exists: true,
    })
}

/// 从export行提取代理值
fn extract_proxy_value(line: &str) -> Option<String> {
    // export http_proxy="http://127.0.0.1:7890"
    // 或 export http_proxy='http://127.0.0.1:7890'
    // 或 export http_proxy=http://127.0.0.1:7890
    let parts: Vec<&str> = line.splitn(2, '=').collect();
    if parts.len() != 2 {
        return None;
    }

    let value = parts[1].trim();
    // 移除引号
    let value = value.trim_matches('"').trim_matches('\'');

    Some(value.to_string())
}

/// 设置代理配置
#[tauri::command]
fn set_proxy_config(
    distro: String,
    shell_file: String,
    http_proxy: String,
    https_proxy: String,
) -> Result<(), String> {
    // 先读取原文件内容
    #[cfg(target_os = "windows")]
    let read_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || true", shell_file)
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("读取文件失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let read_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || true", shell_file)
        ])
        .output()
        .map_err(|e| format!("读取文件失败: {}", e))?;

    let mut content = if read_output.status.success() {
        String::from_utf8_lossy(&read_output.stdout).to_string()
    } else {
        String::new()
    };

    // 移除旧的代理配置行
    let lines: Vec<String> = content
        .lines()
        .filter(|line| {
            let trimmed = line.trim();
            !trimmed.starts_with("export http_proxy=")
                && !trimmed.starts_with("export HTTP_PROXY=")
                && !trimmed.starts_with("export https_proxy=")
                && !trimmed.starts_with("export HTTPS_PROXY=")
        })
        .map(|s| s.to_string())
        .collect();

    // 添加新的代理配置
    lines.push(String::new()); // 空行分隔
    lines.push(format!("# WSL Proxy Configuration - Set by WSLProxy"));
    lines.push(format!("export http_proxy=\"{}\"", http_proxy));
    lines.push(format!("export https_proxy=\"{}\"", https_proxy));

    // 写回文件
    let new_content = lines.join("\n");

    #[cfg(target_os = "windows")]
    let write_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat > ~/{} << 'EOF'\n{}\nEOF", shell_file, new_content)
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("写入文件失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let write_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat > ~/{} << 'EOF'\n{}\nEOF", shell_file, new_content)
        ])
        .output()
        .map_err(|e| format!("写入文件失败: {}", e))?;

    if !write_output.status.success() {
        let error = String::from_utf8_lossy(&write_output.stderr);
        return Err(format!("写入配置失败: {}", error));
    }

    Ok(())
}

/// 移除代理配置
#[tauri::command]
fn remove_proxy_config(distro: String, shell_file: String) -> Result<(), String> {
    // 读取文件
    #[cfg(target_os = "windows")]
    let read_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || true", shell_file)
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("读取文件失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let read_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat ~/{} 2>/dev/null || true", shell_file)
        ])
        .output()
        .map_err(|e| format!("读取文件失败: {}", e))?;

    if !read_output.status.success() {
        return Err("读取配置文件失败".to_string());
    }

    let content = String::from_utf8_lossy(&read_output.stdout);

    // 移除代理配置行
    let lines: Vec<String> = content
        .lines()
        .filter(|line| {
            let trimmed = line.trim();
            // 移除代理配置和相关的注释行
            !trimmed.starts_with("export http_proxy=")
                && !trimmed.starts_with("export HTTP_PROXY=")
                && !trimmed.starts_with("export https_proxy=")
                && !trimmed.starts_with("export HTTPS_PROXY=")
                && !trimmed.contains("WSL Proxy Configuration - Set by WSLProxy")
        })
        .map(|s| s.to_string())
        .collect();

    // 写回文件
    let new_content = lines.join("\n");

    #[cfg(target_os = "windows")]
    let write_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat > ~/{} << 'EOF'\n{}\nEOF", shell_file, new_content)
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("写入文件失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let write_output = Command::new("wsl")
        .args(&[
            "-d",
            &distro,
            "-e",
            "bash",
            "-c",
            &format!("cat > ~/{} << 'EOF'\n{}\nEOF", shell_file, new_content)
        ])
        .output()
        .map_err(|e| format!("写入文件失败: {}", e))?;

    if !write_output.status.success() {
        let error = String::from_utf8_lossy(&write_output.stderr);
        return Err(format!("移除配置失败: {}", error));
    }

    Ok(())
}
```

### 4.3 注册新命令

在`main()`函数中注册新命令：

```rust
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            // 现有命令
            get_wsl_distros,
            get_wsl_ip,
            get_port_rules,
            add_port_rule,
            delete_port_rule,
            clear_all_rules,
            is_admin,
            // 新增命令
            get_proxy_config,
            set_proxy_config,
            remove_proxy_config,
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用时出错");
}
```

## 5. 错误处理和边界情况

### 5.1 WSL发行版未选择
- **检测**: 应用代理前检查`proxyDistro`是否为空
- **处理**: 提示"请先选择WSL发行版"

### 5.2 代理URL格式验证
- **规则**: `^https?:\/\/[\w\.-]+:\d{1,5}$`
- **示例**: `http://127.0.0.1:7890`, `http://proxy.example.com:8080`
- **错误提示**: "代理地址格式无效，应为: http://host:port"

### 5.3 文件操作错误
- **文件不存在**: 自动创建（set_proxy_config时）
- **权限不足**: 捕获错误并显示"权限不足，请检查文件权限"
- **WSL命令失败**: 返回stderr内容给用户

### 5.4 配置冲突处理
- **策略**: 统一移除所有http_proxy/https_proxy行，然后添加新配置
- **标记**: 添加注释`# WSL Proxy Configuration - Set by WSLProxy`便于识别

### 5.5 大小写兼容
- **支持**: 同时处理`http_proxy`和`HTTP_PROXY`
- **统一**: 统一使用小写形式写入

## 6. 用户体验优化

### 6.1 操作确认
- **应用代理**: 显示将要写入的配置，确认对话框
- **移除代理**: 弹出确认对话框，说明将修改的文件

### 6.2 状态反馈
- **加载中**: "正在读取代理配置..."
- **成功**: "代理配置已应用，请重启终端使配置生效"
- **配置状态**: 已配置/未配置（视觉区分）

### 6.3 便捷功能
- **自动填充**: HTTPS代理为空时，聚焦自动复制HTTP代理值
- **历史记录**: 使用localStorage保存最近使用的代理地址
- **快速切换**: 支持不同WSL发行版独立配置

## 7. 实施步骤

1. **重构HTML结构**
   - 添加标签页导航
   - 将现有内容包装到`#port-forwarding`
   - 添加`#http-proxy`内容区

2. **添加CSS样式**
   - 标签页样式
   - 配置显示样式
   - 过渡动画

3. **更新JavaScript**
   - 标签页切换逻辑
   - HTTP代理功能实现
   - 复用现有状态更新函数

4. **扩展Rust后端**
   - 实现`get_proxy_config`
   - 实现`set_proxy_config`
   - 实现`remove_proxy_config`
   - 注册新命令

5. **测试**
   - 多WSL发行版测试
   - 代理配置读写测试
   - 错误处理测试
   - UI交互测试

## 8. 未来扩展（可选）

- 支持no_proxy配置（绕过代理的域名列表）
- 支持SOCKS5代理配置
- 支持临时代理（仅当前会话）
- 配置导入/导出功能
- 代理连接测试
