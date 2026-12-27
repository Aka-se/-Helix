# Helix 桌面端安装包构建指南

Helix 已内置完整的 Electron 桌面端外壳与跨平台打包配置，安装后具备以下原生能力：

- **系统托盘后台常驻**：关闭主窗口后自动隐藏到托盘，持续在后台监测定时任务、里程碑倒计时与晨间简报。
- **系统级置顶待办浮卡**：任务到点时自动在屏幕右下角弹出与当前主题（`macOS` / `透明仪器` / `经典档案`）一致的悬浮待办卡片，不抢占 CAD/Rhino 焦点，支持直接勾选完成、推迟（10分钟 / 30分钟 / 明天）与一键定位。
- **开机自启动**：可在「偏好设置 → 桌面客户端运行」或托盘右键菜单里随时开关。
- **与本地「清匣」无缝联动**：内置稳定回环源 `http://127.0.0.1:47822`，完整支持 Firebase 云端同步、IndexedDB 总图本地库、以及本地 `127.0.0.1:47821` 清匣文件桥接。

---

## 方式一：GitHub Actions 一键云端打包（推荐，免本地环境）

1. 在 AI Studio 点击 **GitHub** 按钮将当前项目同步推送到你的 GitHub 仓库。
2. 打开 GitHub 仓库页面 → 点击顶部 **Actions** → 左侧选择 **Build Helix Desktop Installers**。
3. 点击右侧 **Run workflow** 按钮，等待约 3–5 分钟。
4. 构建完成后，在页面底部的 **Artifacts** 区域即可直接下载：
   - **Windows**：`Helix-Windows-Installer`（内含 `Helix-1.0.0-win-x64-nsis.exe` 安装包 + 绿色便携版 `.exe`）
   - **macOS**：`Helix-macOS-Installer`（内含 Apple Silicon `arm64` 与 Intel `x64` `.dmg` 安装镜像）

> 如果推送版本标签（例如 `git tag v1.0.0 && git push --tags`），工作流还会自动创建 GitHub Release 并附带安装包下载链接。

---

## 方式二：在本地电脑直接打包

确保本地已安装 **Node.js 20+**，在项目根目录执行：

```bash
npm install

# 打包 Windows 安装包（.exe）
npm run desktop:build:win

# 打包 macOS 安装镜像（.dmg）
npm run desktop:build:mac
```

构建产物将输出在项目根目录的 `release/` 文件夹下。

> **macOS 首次打开提示说明**：个人未签名安装包首次双击若提示「无法验证开发者」，请右键点击 `Helix.app` → 选择「打开」确认一次即可正常启动。
