简体中文 | [English README](./README.en.md)

# 📝 Dumpling WeChat Converter（微信公众号排版转换器）

> **个人 fork 声明**：本项目是 [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter)（Wechat Converter）的修改版 fork，由 [tianshihao2003](https://github.com/tianshihao2003) 维护，基于上游 2.13.2 版本，沿用 MIT License。原项目版权归 林小卫（DavidLam）所有。

**专注微信公众号长文排版。** 把 Obsidian 里的 Markdown 笔记排成可直接粘贴进公众号编辑器的富文本，或一键同步到公众号草稿箱。

本 fork 只保留**微信公众号长文**这一条链路：Markdown → 公众号长文渲染 / 预览 / 复制 / 草稿箱。上游的图片卡片模式、AI 排版、飞书云文档、多平台分发、浏览器扩展桥接与贴图模式均已移除，插件侧也不再有任何 Pro / 付费门禁。

![Version](https://img.shields.io/badge/version-2.13.2-blue)
![Obsidian](https://img.shields.io/badge/Obsidian-1.4.0+-purple)
![License](https://img.shields.io/badge/license-MIT-green)

> 📦 **本仓库不包含构建产物。** 本 fork 尚未发布到 Obsidian 社区插件市场；本地开发请克隆后执行 `npm install && npm run build`，再将 `main.js`、`manifest.json`、`styles.css` 放入 `.obsidian/plugins/dumpling-wechat-converter/`。

---

## 🌟 保留能力一览

| 模块 | 说明 |
| :--- | :--- |
| **长文排版与实时预览** | Markdown 渲染成微信公众号兼容的内联样式 HTML；手机仿真框 / 经典双模预览与双向滚动同步 |
| **多套内置主题 + 自定义主题** | 内置主题与主题色切换；自定义主题 Token 可口述或用外部 AI 生成后粘贴 JSON 导入 |
| **自定义 CSS** | 直接填写 CSS 或引用 Vault 内笔记，仅作用于长文预览、复制与草稿 |
| **数学公式** | Obsidian 原生 `$...$` / `$$...$$`；预览走宿主 MathJax CHTML，导出与草稿同步时栅格化为 PNG |
| **Mermaid 图表** | 导出时栅格化为 PNG，保留配色，避开微信对 SVG 的清洗 |
| **图片与视频处理** | 本地图片、图床图片、GIF、视频占位卡片；图片边框与说明文字开关 |
| **封面上传 / 素材库选择** | 弹窗内上传封面，或从公众号永久素材库直接选图 |
| **多账号管理** | 最多 5 个公众号账号，默认账号与快速切换 |
| **公众号草稿箱** | 直连官方 API 创建 / 更新草稿（`draft/add`、`draft/update`），带草稿关联与覆盖更新 |
| **Frontmatter 自动填充** | 从笔记属性读取 `title` / `excerpt` / `cover` 预填弹窗，均可手动修改 |

---

## ❌ 本 fork 已移除的能力

以下上游功能已整体移除，设置页、发布弹窗与命令面板里都不再出现对应入口：

- **图片卡片模式**（Card Mode）与卡片导出 / 卡片发草稿
- **AI 排版编排**（AI Layout）与 AI 设置、AI 主题生成
- **飞书云文档**同步
- **多平台分发**（知乎 / 小红书 / CSDN / 掘金等）与 **浏览器扩展桥接**
- **微信贴图模式**（图片消息）
- **赞助 / 促销公告**等推广入口
- 所有 **Pro / 付费门禁**、每日平台额度与强制升级提示

如果你需要卡片模式、多平台分发或飞书同步，请使用上游项目 [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter)。

---

## 🔥 核心特性

### 1. 📱 微信公众号排版与草稿箱直连

在 Obsidian 内实现真正的“所见即所得”。

- **毫秒级实时双模预览**：
  - **手机仿真模式（默认）**：iPhone 边框与安全区视图，还原读者在手机微信中的观感。
  - **双向同步滚动**：左侧编辑，右侧预览随之定位。
- **抗清洗渲染管线**：
  - **LaTeX 数学公式**：预览使用 Obsidian 宿主 MathJax CHTML；复制、导出与草稿同步时自动栅格化为高清 PNG，避免微信编辑器清洗。
  - **Mermaid 智能栅格化**：导出时转为高清 PNG，保留原图配色。
  - **Mac 风格代码块**：三色控制按钮与行号展示，复制到公众号后保持一致。
  - **横向滑动容器**：宽表格自动包裹横向滚动容器；支持 `> [!image-swipe]` 多图横向滑动。
- **图片边框**：可在排版设置中开启，使用当前主题强调色绘制边框。
- **Frontmatter 元数据自动填充**：打开公众号同步弹窗时，自动读取笔记属性中的 `title`、`excerpt` 与 `cover`，预填标题、摘要和封面；同步前仍可手动修改。
  - `cover` 需填写 Vault 内本地图片路径（如 `assets/cover.png`）；缺失或无法解析时回退到正文第一张图。
- **一键直连微信草稿箱**：
  - 走微信官方 API，支持多账号切换（最多 5 个）。
  - 图片并发上传、断点重试与幂等防重。
  - 支持从微信永久素材库直接选封面，再次同步会覆盖更新已关联的草稿。

<table>
  <tr>
    <th align="center">手机仿真模式</th>
    <th align="center">数学公式与图表</th>
    <th align="center">一键同步草稿箱</th>
  </tr>
  <tr>
    <td align="center"><img src="images/phone_style.png" height="400" /></td>
    <td align="center"><img src="images/math_render.png" height="400" /></td>
    <td align="center"><img src="images/wechat_sync_popup.png" height="400" /></td>
  </tr>
</table>

---

### 2. 🎨 主题、自定义主题与自定义 CSS

<details>
<summary><b>🎨 自定义 CSS（扩展与覆盖内置主题）</b></summary>

- 打开插件设置 → **微信** → **自定义 CSS**。
- 支持直接填写 CSS 代码，或指定 Vault 内的 Markdown / CSS 笔记作为外部样式源。
- 样式安全隔离：自定义 CSS 仅作用于长文预览、复制与公众号文章草稿。
</details>

<details>
<summary><b>🧩 自定义主题 Token</b></summary>

- 在排版设置面板点击 **+ 自定义** 打开自定义主题管理器。
- 支持查看 / 应用 / 删除已保存主题、复制主题 Token JSON，以及粘贴 JSON 校验并实时预览样张。
- 内置在 Obsidian 内调用 AI 生成主题的能力已随 AI 设置一起移除；你仍可把主题 Token JSON 粘贴进来导入。
</details>

<details>
<summary><b>✍️ 中文标点标准化规则（仅影响输出，保护源码）</b></summary>

- 开启位置：排版设置面板 → `正文标点标准化`。
- **严格安全**：仅在预览、复制与同步输出时替换，**绝不修改原始 Markdown 笔记**。
- **自动转全角**：常见英文标点 `, . : ? ! ; ( ) "` 在中文语境下自动转换为标准中文标点。
- **技术场景智能保护**：自动避开行内代码、代码块、URL、邮箱、数学记号、函数调用（如 `foo(x, y)`）、浮点数与英文原句。
</details>

---

## 🚀 极简上手指南

1. **唤起插件**：点击 Obsidian 左侧 Ribbon 工具栏的 🪄 图标，或按下 `Cmd/Ctrl + P` 运行 `Open Wechat Converter`。
2. **预览与调整**：在左侧打开任意 Markdown 笔记，右侧实时预览公众号排版；点击顶部设置图标调整主题、字体、字号、留白、间距与高级选项。
3. **复制或同步**：
   - 点击 **[复制到公众号]**，粘贴到公众号编辑器。
   - 或在设置中配置公众号 AppID / AppSecret 后，点击 **[发到公众号草稿]** 同步到草稿箱。

---

## 🛠️ 高级功能与定制

<details>
<summary><b>🗂️ 公众号 frontmatter 元数据</b></summary>

```yaml
---
title: 文章标题
excerpt: 文章摘要
cover: assets/cover.png
---
```

| 字段 | 用途 | 回退顺序 |
| :--- | :--- | :--- |
| `title` | 公众号文章标题 | 文件名 |
| `excerpt` | 公众号文章摘要 | 正文前 45 字 |
| `cover` | 公众号文章封面，填写 Vault 内本地图片路径 | 正文首图（弹窗可改选微信素材库） |

- 以上字段只作为发布弹窗的初始值，均可手动覆盖；除启用「发布后清理」并删除对应资源外，插件不会改写源笔记属性。
</details>

<details>
<summary><b>🔧 微信 IP 白名单代理支持（解决动态 IP 报错）</b></summary>

微信开放平台要求在公众号后台配置 IP 白名单。若你的网络经常变动（家庭宽带、移动热点、VPN），可以在设置中配置 API 代理：
- **官方中转**：支持直接使用免部署的官方中转 Token。
- **自建代理**：支持通过 Cloudflare Worker 自行部署，详细步骤请参见 [PROXY_GUIDE.md](./PROXY_GUIDE.md)。
</details>

<details>
<summary><b>🔐 隐私安全与权限保障</b></summary>

- 插件默认纯本地运行，不含任何远程遥测或远程公告 / 许可请求，不上传笔记内容。
- 系统剪贴板仅在用户主动点击“复制”按钮时单向写入，绝不读取剪贴板。
- 插件只与微信公众号官方 API（或你自行配置的代理）通信。
</details>

---

## 📦 安装方式

### 方式一：BRAT 安装（尝鲜版）
1. 安装并启用社区插件 BRAT。
2. 添加 GitHub 仓库：`tianshihao2003/obsidian-wechat-converter`。

### 方式二：本地构建安装
1. 克隆本仓库并执行 `npm install && npm run build`。
2. 将生成的 `main.js`、`manifest.json`、`styles.css` 放入 Obsidian 仓库的 `.obsidian/plugins/dumpling-wechat-converter/` 目录中。
3. 重启 Obsidian 或在设置中刷新并启用插件。

> 上游 Wechat Converter 仍可通过 Obsidian 社区插件市场安装（搜索 `Wechat converter`）。本 fork 使用独立插件 ID，不会覆盖上游版本。

---

## 🤝 上游与许可

- 本项目是 [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter) 的修改版 fork，原作者为 DavidLam（林小卫很行），原项目采用 [MIT License](LICENSE) 授权，版权归 林小卫（DavidLam）所有。
- 本 fork 的修改与维护由 [tianshihao2003](https://github.com/tianshihao2003) 负责；本 fork 的 Issue 请提交至 [本仓库 Issues](https://github.com/tianshihao2003/obsidian-wechat-converter/issues)。
- 如原项目对您有帮助，欢迎前往 [上游仓库](https://github.com/DavidLam-oss/obsidian-wechat-converter) 了解与支持原作者。
