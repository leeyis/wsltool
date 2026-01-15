# 图标设置说明

## 当前状态
您已经准备了 `logo.png` 和 `logo2.png` 作为应用图标。

## 生成 Tauri 所需图标

Tauri 需要多个尺寸的图标文件。您可以使用以下方式生成：

### 方法 1: 使用 Tauri CLI（推荐）

```bash
# 安装 Tauri CLI
cargo install tauri-cli

# 使用您的 logo 生成所有尺寸的图标
# 将 logo.png 或 logo2.png 放到项目根目录，然后运行：
cargo tauri icon path/to/logo.png
```

这会自动生成 `src-tauri/icons/` 目录下的所有所需图标。

### 方法 2: 手动创建

在 `src-tauri/icons/` 目录下放置以下尺寸的图标：

- `32x32.png` - 32x32 像素
- `128x128.png` - 128x128 像素
- `128x128@2x.png` - 256x256 像素
- `icon.icns` - macOS 图标（可选）
- `icon.ico` - Windows 图标

### 方法 3: 在线工具

使用在线图标生成器：
- https://www.icoconverter.com/
- https://favicon.io/

上传您的 logo.png，下载生成的 .ico 文件，重命名为 `icon.ico` 放到 `src-tauri/icons/` 目录。

## 临时解决方案

如果暂时不需要自定义图标，可以使用 Tauri 的默认图标（但建议在发布前更换）。

## 图标要求

- **格式**: PNG（透明背景）或 ICO
- **尺寸**: 至少 512x512 像素的高质量图片
- **建议**: 简洁、易识别的设计
