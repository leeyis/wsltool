// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod api_profile;
mod profile_manager;
mod wsl_config;
use api_profile::{ApiProfile, ApiProfileConfig};
use profile_manager::ProfileManager;
use wsl_config::{WslConfigManager, ConfigVerification};

use serde::{Deserialize, Serialize};
use std::process::Command;
use uuid::Uuid;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Serialize, Deserialize, Clone)]
struct PortRule {
    listen_address: String,
    listen_port: String,
    connect_address: String,
    connect_port: String,
    enabled: bool,
}

// Windows 常量：CREATE_NO_WINDOW
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// 将 UTF-16 LE 字节转换为 String
fn decode_utf16_le(bytes: &[u8]) -> String {
    // Windows wsl 命令输出 UTF-16 LE 编码
    let u16_vec: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
        .collect();

    String::from_utf16_lossy(&u16_vec)
}

/// 获取所有 WSL 发行版列表
#[tauri::command]
fn get_wsl_distros() -> Result<Vec<String>, String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("wsl")
        .args(&["-l", "-q"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行 wsl 命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("wsl")
        .args(&["-l", "-q"])
        .output()
        .map_err(|e| format!("执行 wsl 命令失败: {}", e))?;

    if !output.status.success() {
        return Err("获取 WSL 发行版列表失败".to_string());
    }

    // 检测编码并解析
    let text = if output.stdout.starts_with(&[0xFF, 0xFE]) ||
                  (output.stdout.len() >= 2 && output.stdout[1] == 0x00) {
        // UTF-16 LE 编码（带或不带 BOM）
        let bytes = if output.stdout.starts_with(&[0xFF, 0xFE]) {
            &output.stdout[2..]  // 跳过 BOM
        } else {
            &output.stdout
        };
        decode_utf16_le(bytes)
    } else {
        // UTF-8 编码
        String::from_utf8_lossy(&output.stdout).to_string()
    };

    let distros: Vec<String> = text
        .lines()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .collect();

    Ok(distros)
}

/// 获取指定 WSL 发行版的 IP 地址
#[tauri::command]
fn get_wsl_ip(distro: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("wsl")
        .args(&["-d", &distro, "hostname", "-I"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("wsl")
        .args(&["-d", &distro, "hostname", "-I"])
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    if !output.status.success() {
        return Err(format!("获取 {} 的 IP 失败", distro));
    }

    let ip = String::from_utf8_lossy(&output.stdout)
        .trim()
        .split_whitespace()
        .next()
        .unwrap_or("")
        .to_string();

    if ip.is_empty() {
        return Err("未找到 IP 地址".to_string());
    }

    Ok(ip)
}

/// 获取当前所有端口转发规则
#[tauri::command]
fn get_port_rules() -> Result<Vec<PortRule>, String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("netsh")
        .args(&["interface", "portproxy", "show", "v4tov4"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行 netsh 命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("netsh")
        .args(&["interface", "portproxy", "show", "v4tov4"])
        .output()
        .map_err(|e| format!("执行 netsh 命令失败: {}", e))?;

    if !output.status.success() {
        return Err("获取端口转发规则失败，请确保以管理员权限运行".to_string());
    }

    // netsh 输出可能是 GBK 或 UTF-16 编码，尝试解析
    let text = if output.stdout.starts_with(&[0xFF, 0xFE]) ||
                  (output.stdout.len() >= 2 && output.stdout[1] == 0x00) {
        decode_utf16_le(&output.stdout[2..])
    } else {
        String::from_utf8_lossy(&output.stdout).to_string()
    };

    let mut rules = Vec::new();

    // 解析 netsh 输出
    let lines: Vec<&str> = text.lines().collect();

    // 跳过标题行，查找实际数据
    let mut found_separator = false;
    for line in lines.iter() {
        // 查找分隔线（包含多个连字符）
        if line.contains("---") {
            found_separator = true;
            continue;
        }

        // 分隔线之后的才是数据
        if !found_separator {
            continue;
        }

        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 4 {
            rules.push(PortRule {
                listen_address: parts[0].to_string(),
                listen_port: parts[1].to_string(),
                connect_address: parts[2].to_string(),
                connect_port: parts[3].to_string(),
                enabled: true,
            });
        }
    }

    Ok(rules)
}

/// 添加端口转发规则
#[tauri::command]
fn add_port_rule(
    listen_port: String,
    connect_address: String,
    connect_port: String,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("netsh")
        .args(&[
            "interface",
            "portproxy",
            "add",
            "v4tov4",
            "listenaddress=0.0.0.0",
            &format!("listenport={}", listen_port),
            &format!("connectaddress={}", connect_address),
            &format!("connectport={}", connect_port),
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("netsh")
        .args(&[
            "interface",
            "portproxy",
            "add",
            "v4tov4",
            "listenaddress=0.0.0.0",
            &format!("listenport={}", listen_port),
            &format!("connectaddress={}", connect_address),
            &format!("connectport={}", connect_port),
        ])
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return Err(format!("添加规则失败: {}", error));
    }

    Ok(())
}

/// 删除端口转发规则
#[tauri::command]
fn delete_port_rule(listen_port: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("netsh")
        .args(&[
            "interface",
            "portproxy",
            "delete",
            "v4tov4",
            "listenaddress=0.0.0.0",
            &format!("listenport={}", listen_port),
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("netsh")
        .args(&[
            "interface",
            "portproxy",
            "delete",
            "v4tov4",
            "listenaddress=0.0.0.0",
            &format!("listenport={}", listen_port),
        ])
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return Err(format!("删除规则失败: {}", error));
    }

    Ok(())
}

/// 清除所有端口转发规则
#[tauri::command]
fn clear_all_rules() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let output = Command::new("netsh")
        .args(&["interface", "portproxy", "reset"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("netsh")
        .args(&["interface", "portproxy", "reset"])
        .output()
        .map_err(|e| format!("执行命令失败: {}", e))?;

    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return Err(format!("清除规则失败: {}", error));
    }

    Ok(())
}

/// 检查是否以管理员权限运行
#[tauri::command]
fn is_admin() -> bool {
    #[cfg(target_os = "windows")]
    {
        // 尝试执行需要管理员权限的命令
        let output = Command::new("net")
            .args(&["session"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();

        match output {
            Ok(output) => output.status.success(),
            Err(_) => false,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

/// 获取所有API配置
#[tauri::command]
async fn get_api_profiles() -> Result<ApiProfileConfig, String> {
    let manager = ProfileManager::load_or_create()
        .map_err(|e| e.to_string())?;
    Ok(manager.get_config().clone())
}

/// 保存API配置（新增或更新）
#[tauri::command]
async fn save_api_profile(profile: ApiProfile) -> Result<String, String> {
    let mut manager = ProfileManager::load_or_create()
        .map_err(|e| e.to_string())?;

    // 检查是新增还是更新
    if manager.get_config().profiles.iter().any(|p| p.id == profile.id) {
        // 更新现有配置
        manager.update_profile(
            profile.id,
            profile.name,
            profile.base_url,
            profile.auth_token,
            profile.default_model
        )
            .map_err(|e| e.to_string())?;
        Ok(profile.id.to_string())
    } else {
        // 添加新配置
        manager.add_profile(
            profile.name,
            profile.base_url,
            profile.auth_token,
            profile.default_model
        )
            .map(|id| id.to_string())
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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            get_wsl_distros,
            get_wsl_ip,
            get_port_rules,
            add_port_rule,
            delete_port_rule,
            clear_all_rules,
            is_admin,
            // API配置管理命令
            get_api_profiles,
            save_api_profile,
            delete_api_profile,
            activate_api_profile,
            verify_api_config,
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用时出错");
}
