# WSLProxy - WSL 端口映射管理工具

一个用于管理 Windows 与 WSL2（NAT 模式）之间端口转发的 GUI 工具。

## 功能特性

- 🔍 自动获取 WSL 发行版的 IP 地址
- ➕ 快速添加端口转发规则
- 📋 查看和管理现有的端口转发规则
- 🗑️ 删除或清除端口转发规则
- 🎨 简洁友好的用户界面

## 为什么需要这个工具？

WSL2 在 NAT 模式下，局域网内的其他设备无法直接访问 WSL 中运行的服务。需要通过 `netsh interface portproxy` 命令手动配置端口转发。

WSLProxy 让这个过程变得简单直观！

## 使用前提

- Windows 11（或 Windows 10 with WSL2）
- 已安装 WSL2 并设置为 NAT 模式
- 需要管理员权限运行

## 开发环境

### 安装依赖

1. 安装 Rust: https://rustup.rs/
2. 安装 Tauri 依赖: https://tauri.app/v1/guides/getting-started/prerequisites

### 开发运行

```bash
# 以管理员权限打开终端
cd wslproxy

# 运行开发版本
cargo tauri dev
```

### 构建发布版

```bash
# 构建 Windows 安装包
cargo tauri build
```

构建完成后，可执行文件和安装包位于 `src-tauri/target/release/` 目录。

## 使用说明

1. **以管理员身份运行**应用（必须！）
2. 选择你的 WSL 发行版，程序会自动获取其 IP 地址
3. 在"添加端口转发规则"区域输入：
   - Windows 端口：宿主机监听的端口
   - WSL 端口：WSL 中服务的端口
4. 点击"添加规则"
5. 在规则列表中查看和管理已添加的规则

## 技术栈

- **后端**: Rust + Tauri
- **前端**: 原生 HTML/CSS/JavaScript
- **打包**: Tauri bundler

## 注意事项

- ⚠️ 必须以管理员权限运行，否则无法修改端口转发规则
- ⚠️ WSL 重启后 IP 可能变化，需要手动刷新并重新添加规则
- ⚠️ 确保 Windows 防火墙允许对应端口的入站连接

## 常见问题

### 1. 提示需要管理员权限
右键程序 → 以管理员身份运行

### 2. 无法获取 WSL IP
确保 WSL 正常运行：`wsl -l -v`

### 3. 添加规则后无法访问
检查 Windows 防火墙入站规则是否允许该端口

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！
