# Helix ↔ 清匣（NanoFile）协同对接协议与局域网同传规范

> **版本**：`v1.0`  
> **适用仓库**：  
> - **Helix**（项目档案、日程排期、总图空间工作台）  
> - **清匣 / NanoFile**（本地深度文件管理、图纸/模型预览、跨平台局域网文件同传 — `https://github.com/Aka-se/NanoFile_for_PC`）

---

## 0. 给清匣（NanoFile）端 AI / 开发者的直接执行提示词

你可以直接把以下说明（或本文件全文）交给清匣项目的开发会话：

> 请阅读本协议文档，在 **清匣（NanoFile）** 桌面端中实现两项能力，且保持与 **Helix** 的完全解耦：
> 1. **Helix 本地桥接服务（HTTP Bridge）**：默认监听 `http://127.0.0.1:47821`（允许在设置中修改端口），实现第 2 节定义的 5 个 REST 接口，并正确返回 CORS 与 Chrome Private Network Access（`Access-Control-Allow-Private-Network: true`）响应头，以便网页版 / PWA 版 Helix 直接调用。
> 2. **跨平台同局域网文件同传（LAN Sync）**：按第 4 节实现覆盖 Windows / macOS / iOS / Android 的局域网快传（桌面端开启局域网服务 + 二维码，移动端浏览器扫码直传，免装原生 App），并在接收到项目新文件时自动归档至对应项目目录、标记 `changed: true`，供 Helix 总图「文件雷达」自动感知。

---

## 1. 双端边界与协作架构

| 维度 | Helix（项目与空间中枢） | 清匣 NanoFile（文件与同传引擎） |
| :--- | :--- | :--- |
| **核心职责** | 项目档案、任务排期、总图底图标注（点位/改图区/效果图机位）、轻量文件雷达 | 本地目录树、大文件管理、CAD/3D/渲染原文件打开、多设备局域网快传 |
| **数据归属** | 任务、排期、总图标注坐标、轻量 `fileRefs` 引用（支持 Firebase 云同步） | 真实本地文件、文件变更监听（mtime/hash）、局域网收发队列 |
| **通信方式** | 主动请求本机 `http://127.0.0.1:47821/api/helix/*` | 提供轻量本地 HTTP 服务 + 文件系统监听 |
| **离线降级** | 清匣未运行时 Helix 完全独立工作，不阻塞任何操作 | Helix 未打开时清匣完全独立工作 |

---

## 2. 本地桥接 HTTP 协议（Helix → NanoFile）

- **默认地址**：`http://127.0.0.1:47821`
- **编码格式**：`application/json; charset=utf-8`（文件流接口除外）
- **必须返回的跨域与内网访问响应头**（因为 Helix 运行在 HTTPS 域名下，浏览器访问 `127.0.0.1` 会触发 PNA 预检）：

```http
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Allow-Private-Network: true
```

> **重要**：所有 `/api/helix/*` 路径必须响应 `OPTIONS` 预检请求并返回状态码 `204 No Content` 及上述响应头。

### 2.1 健康检查与能力探测

- **Endpoint**: `GET /api/helix/health`
- **用途**：Helix 探测清匣是否在线，并读取当前局域网同传入口地址。
- **Response (`200 OK`)**:

```json
{
  "ok": true,
  "app": "NanoFile",
  "protocolVersion": "1.0",
  "appVersion": "0.5.0",
  "lanTransferUrl": "http://192.168.1.24:47822/transfer",
  "deviceName": "MacBook-Pro-Studio"
}
```

### 2.2 拉取指定项目的文件索引与变动状态

- **Endpoint**: `GET /api/helix/projects/:projectCode/files`
- **Query（可选）**: `?projectName=<URL编码的项目名>`（用于按项目编号或项目名称模糊匹配本地项目文件夹）
- **用途**：Helix 在总图「文件雷达」点击「从清匣同步」时拉取最新文件列表；凡是清匣监听到近期修改（或刚通过局域网收到新版）的文件，将 `changed` 设为 `true`，Helix 会自动点亮总图上的朱红雷达预警并锁定受影响的标注。
- **Response (`200 OK`)**:

```json
{
  "ok": true,
  "projectCode": "01",
  "folderPath": "/Users/studio/Projects/01_星河文化中心",
  "files": [
    {
      "id": "nf_9a8f12c0",
      "name": "01_总平面_V4.pdf",
      "role": "drawing",
      "version": "V4",
      "changed": true,
      "note": "今日 14:20 由 iPad 局域网传回，西入口退线更新",
      "relativePath": "01_图纸/01_总平面_V4.pdf",
      "updatedAt": "2026-12-24T14:20:00Z",
      "sizeBytes": 4281920,
      "canUseAsBlueprint": true
    },
    {
      "id": "nf_3b7c44e1",
      "name": "01_主楼主体_v05.3dm",
      "role": "model",
      "version": "v05",
      "changed": false,
      "relativePath": "02_模型/01_主楼主体_v05.3dm",
      "updatedAt": "2026-12-23T18:10:00Z",
      "sizeBytes": 182450112,
      "canUseAsBlueprint": false
    }
  ]
}
```

#### 字段约束（与 Helix `BlueprintFileRef` 完全对齐）

| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `string` | 清匣内部稳定 ID（建议基于相对路径哈希生成，保证同一文件多次同步 ID 一致） |
| `name` | `string` | 文件名（最长 120 字符） |
| `role` | `"drawing" \| "model" \| "render" \| "other"` | 角色分类：底图/图纸、三维模型、渲染/效果图、其他资料 |
| `version` | `string?` | 可选版本号，如 `V3` / `v05`（可从文件名正则 `/[vV]\d+(?:\.\d+)?/` 自动提取） |
| `changed` | `boolean` | 自上次确认以来是否有新变动（`true` 时 Helix 总图自动高亮关联标注） |
| `note` | `string?` | 可选简短变动说明（最长 160 字符） |
| `canUseAsBlueprint` | `boolean?` | 若文件是 `pdf / png / jpg / webp / svg`，置为 `true`，Helix 支持一键拉取并替换总图底图 |

### 2.3 在清匣中定位或打开文件

- **Endpoint**: `POST /api/helix/reveal`
- **用途**：用户在 Helix 总图文件雷达或标注引出链上点击某文件时，立即唤起清匣定位该文件（或在清匣内打开预览 / 在系统资源管理器中选中）。
- **Request Body**:

```json
{
  "projectCode": "01",
  "projectName": "星河文化中心",
  "fileId": "nf_9a8f12c0",
  "fileName": "01_总平面_V4.pdf",
  "role": "drawing",
  "action": "reveal"
}
```

- `action`: `"reveal"`（在清匣中聚焦/高亮并置顶窗口，默认）或 `"open"`（调用系统默认程序打开，如 Rhino / AutoCAD / D5）。
- **Response (`200 OK`)**:

```json
{
  "ok": true,
  "opened": true,
  "resolvedPath": "/Users/studio/Projects/01_星河文化中心/01_图纸/01_总平面_V4.pdf"
}
```

### 2.4 确认已处理文件变动（消除红点）

- **Endpoint**: `POST /api/helix/ack-change`
- **用途**：用户在 Helix 总图中手动取消某个文件的「有变动」标记后，通知清匣同步清除该文件的未读变动状态，避免下次拉取又重新变红。
- **Request Body**:

```json
{
  "projectCode": "01",
  "fileId": "nf_9a8f12c0",
  "fileName": "01_总平面_V4.pdf"
}
```

- **Response (`200 OK`)**:

```json
{
  "ok": true
}
```

### 2.5 拉取底图文件流（供 Helix 一键「换底图」）

- **Endpoint**: `GET /api/helix/file-blob?projectCode=01&fileName=01_总平面_V4.pdf`（也支持 `&fileId=nf_9a8f12c0`）
- **用途**：当清匣中有新版总图 PDF/图片时，Helix 可直接拉取二进制流并调用原地换底图（保留 100% 已有标注坐标）。
- **Response (`200 OK`)**:
  - `Content-Type`: 原始 MIME 类型（如 `application/pdf`、`image/png`、`image/jpeg`、`image/webp`、`image/svg+xml`）
  - `Content-Disposition`: `inline; filename*=UTF-8''...`
  - Body: 文件原始字节流（安全限制：仅允许读取清匣受管工作区内的文件，禁止路径穿越 `..`）。

---

## 3. 角色与版本自动识别建议（清匣端）

为了避免用户手动分类，清匣扫描项目目录时可按后缀自动映射 `role`：

| `role` | 推荐扩展名 |
| :--- | :--- |
| `drawing` | `.pdf`, `.dwg`, `.dxf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`, `.ai` |
| `model` | `.3dm`, `.skp`, `.rvt`, `.blend`, `.fbx`, `.obj`, `.max`, `.c4d`, `.glb`, `.gltf` |
| `render` | `.d5a`, `.psd`, `.psb`, `.tif`, `.tiff`, `.exr`, `.mp4`, `.mov` |
| `other` | `.docx`, `.xlsx`, `.pptx`, `.md`, `.txt`, `.zip` 等其余文件 |

---

## 4. 清匣（NanoFile）跨平台局域网同传设计建议

目标是覆盖 **Windows ↔ macOS ↔ iOS ↔ Android**（包含电脑到电脑、电脑到手机、手机到手机），且尽量零门槛：

1. **桌面端内置局域网传输服务（例如端口 `47822`）**
   - 启动时自动获取本机局域网 IP（优先 Wi-Fi / 以太网 IPv4），生成配对二维码与 4 位一次性配对码（防止同网段陌生设备误连）。
   - 同时通过 mDNS / Bonjour（如 `_nanofile._tcp`）实现桌面端之间自动发现，无需手动输 IP。
2. **移动端零安装接入（iOS Safari / Android Chrome / PWA）**
   - 手机扫码直接打开桌面端托管的轻量移动端快传页面（支持多文件分片上传、断点续传、一键下载桌面推送文件）。
   - **移动端 ↔ 移动端**场景：若两台手机同在工作室 Wi-Fi 下，桌面清匣可作为高速局域网中转/暂存站，或进一步采用同网段 WebRTC DataChannel 点对点直传（由桌面端仅负责信令交换，不占磁盘）。
3. **传完自动归档 + 触发 Helix 雷达**
   - 移动端上传界面允许选择「目标项目（项目编号/名称）」；
   - 文件落盘到对应项目文件夹后，清匣自动将其 `changed` 标为 `true`；
   - 用户切回 Helix 总图点击「同步清匣」时，即可看到新传回的图纸标红，并一键「从清匣换底图」更新到最新 `V2 / V3`。

---

## 5. 安全基线（清匣实现本地服务时请务必遵守）

1. **绑定范围分离**：
   - `/api/helix/*` 桥接接口**仅绑定 `127.0.0.1`**（只允许本机 Helix 访问，不暴露到局域网）。
   - 局域网同传服务独立监听 `0.0.0.0:47822`，并强制校验一次性配对码或局域网会话 Token。
2. **防路径穿越**：所有 `projectCode` / `fileName` / `fileId` 解析必须严格限制在清匣配置的项目根目录之内（`path.resolve` 后校验 `startsWith(workspaceRoot)`）。
3. **不泄露敏感系统路径**：`file-blob` 接口仅允许读取白名单扩展名的图纸/图片文件，不对外开放任意文件读取。
