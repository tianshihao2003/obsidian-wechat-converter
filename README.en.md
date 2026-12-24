[简体中文](./README.md) | English

# 📝 Dumpling WeChat Converter for Obsidian

> **Personal fork notice**: This is a modified fork of [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter) (Wechat Converter), maintained by [tianshihao2003](https://github.com/tianshihao2003), based on upstream version 2.13.2 and licensed under the MIT License. Original project copyright belongs to 林小卫 (DavidLam).

**Focused on WeChat Official Account long-form formatting.** Turn your Obsidian Markdown notes into rich HTML ready to paste into the WeChat editor, or sync them straight to your WeChat draft box.

This fork keeps **only the WeChat Official Account long-form pipeline**: Markdown → WeChat long-form rendering / preview / copy / draft box. Upstream's image card mode, AI layout, Feishu cloud docs, multi-platform publishing, browser-extension bridge and image-post (sticker) mode have all been removed. There are no Pro / paid gates anywhere in the plugin.

![Version](https://img.shields.io/badge/version-2.13.2-blue)
![Obsidian](https://img.shields.io/badge/Obsidian-1.4.0+-purple)
![License](https://img.shields.io/badge/license-MIT-green)

> 📦 **This repository does not contain build artifacts.** This fork is not published to the Obsidian Community Plugins directory; build locally with `npm install && npm run build`, then place `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/dumpling-wechat-converter/`.

---

## 🌟 What's Kept

| Module | Description |
| :--- | :--- |
| **Long-form formatting & live preview** | Markdown rendered to WeChat-safe inline-styled HTML; phone-frame / classic preview with bidirectional scroll sync |
| **Built-in themes + custom themes** | Theme and theme-accent switching; custom theme Token JSON can be pasted in and imported |
| **Custom CSS** | Write CSS directly or reference a note in your vault; applies only to preview, copy and drafts |
| **Math formulas** | Native Obsidian `$...$` / `$$...$$`; preview uses host MathJax CHTML, export & draft sync rasterize to PNG |
| **Mermaid diagrams** | Rasterized to PNG on export while preserving theme colors, avoiding WeChat SVG stripping |
| **Image & video handling** | Local images, hosted images, GIFs, video placeholder cards; image border and caption toggles |
| **Cover upload / material library** | Upload a cover in the dialog, or pick one from the WeChat permanent material library |
| **Multi-account management** | Up to 5 Official Account accounts, default account and quick switching |
| **WeChat draft box** | Direct official API create / update draft (`draft/add`, `draft/update`), draft association and in-place updates |
| **Frontmatter autofill** | Prefills `title` / `excerpt` / `cover` from note properties; every field stays editable |

---

## ❌ What's Removed in This Fork

The following upstream features are entirely removed — no settings tab, publish button, command or code path exposes them:

- **Image card mode** (Card Mode) and card export / card-to-draft
- **AI layout** and AI settings / AI theme generation
- **Feishu cloud docs** sync
- **Multi-platform publishing** (Zhihu / Xiaohongshu / CSDN / Juejin, etc.) and the **browser-extension bridge**
- **WeChat image-post (sticker) mode**
- **Sponsor / promo announcements** and other promotional surfaces
- All **Pro / paid gates**, daily platform quotas and forced-upgrade prompts

If you need card mode, multi-platform distribution or Feishu sync, please use the upstream project [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter).

---

## 🔥 Core Features

### 1. 📱 WeChat Official Account Formatting & Draft Box Sync

True WYSIWYG inside Obsidian.

- **Real-time live preview**:
  - **Phone frame mode (default)**: iPhone frame and safe-area view, matching what readers see in mobile WeChat.
  - **Bidirectional scroll sync**: edit on the left, preview follows on the right.
- **Wash-resistant rendering pipeline**:
  - **LaTeX math**: preview uses Obsidian's host MathJax CHTML; copy, export and draft sync rasterize formulas into high-resolution PNGs that survive WeChat's editor.
  - **Mermaid diagrams**: auto-rasterized to PNG on export while preserving diagram theme colors.
  - **Mac-style code blocks**: traffic-light header and line numbers, preserved after pasting into WeChat.
  - **Scrollable containers**: wide tables are wrapped in horizontal scroll containers; `> [!image-swipe]` blocks support horizontal image swiping.
- **Image borders**: can be enabled in the style panel, drawn with the current theme accent color.
- **Frontmatter autofill**: the WeChat sync dialog prefills title, excerpt and cover from note properties; every value remains editable before syncing.
  - `cover` should be a vault-relative image path (e.g. `assets/cover.png`); if missing or unresolvable it falls back to the first body image.
- **Direct WeChat draft box sync**:
  - Uses the official WeChat API, supports multiple accounts (up to 5) with quick switching.
  - Concurrent image upload, retry and idempotency protection.
  - Pick a cover straight from the WeChat permanent material library; subsequent syncs overwrite the associated draft in place.

<table>
  <tr>
    <th align="center">Phone Simulation Mode</th>
    <th align="center">Math & Code Rendering</th>
    <th align="center">WeChat Draft Sync</th>
  </tr>
  <tr>
    <td align="center"><img src="images/phone_style.png" height="400" /></td>
    <td align="center"><img src="images/math_render.png" height="400" /></td>
    <td align="center"><img src="images/wechat_sync_popup.png" height="400" /></td>
  </tr>
</table>

---

### 2. 🎨 Themes, Custom Themes & Custom CSS

<details>
<summary><b>🎨 Custom CSS</b></summary>

- Open Settings → **WeChat** → **Custom CSS**.
- Enter CSS directly or reference a Markdown / CSS note in your vault.
- Strictly isolated to long-form preview, copy and WeChat article drafts.
</details>

<details>
<summary><b>🧩 Custom Theme Tokens</b></summary>

- Click **+ 自定义** in the style panel to open the custom theme manager.
- View / apply / delete saved themes, copy theme Token JSON, paste JSON to validate and live-preview.
- In-plugin AI theme generation has been removed along with AI settings; you can still paste a theme Token JSON to import one.
</details>

<details>
<summary><b>✍️ Chinese Punctuation Normalization</b></summary>

- Enable in the right-hand style settings panel.
- Strictly safe: transforms only during rendering and copy; **never mutates your source Markdown notes**.
- Automatically protects code blocks, inline code, URLs, math, and function calls.
</details>

---

## 🚀 Quick Start

1. **Open Plugin**: Click the 🪄 icon on the left ribbon, or press `Cmd/Ctrl + P` and search for `Open Wechat Converter`.
2. **Preview & adjust**: Open any Markdown note on the left; the right panel live-previews the WeChat layout. Click the settings icon in the toolbar to adjust theme, font, size, padding, spacing and advanced options.
3. **Copy or sync**:
   - Click **[复制到公众号]** to copy the formatted HTML and paste it into the WeChat editor.
   - Or configure AppID / AppSecret in settings, then click **[发到公众号草稿]** to sync to the draft box.

---

## 🛠️ Advanced Customization

<details>
<summary><b>🗂️ Publishing Frontmatter</b></summary>

```yaml
---
title: Article title
excerpt: Article summary
cover: assets/cover.png
---
```

| Field | Used For | Fallback Order |
| :--- | :--- | :--- |
| `title` | Article title | File name |
| `excerpt` | Article summary | First 45 characters |
| `cover` | Article cover as a vault-relative image path | First body image (or pick from the WeChat material library in the dialog) |

- These fields only prefill the publish dialog and can always be overridden; apart from optional post-publish cleanup that removes published assets, the plugin does not rewrite source frontmatter.
</details>

<details>
<summary><b>🔧 Proxy Setup for WeChat IP Whitelisting</b></summary>

Resolve dynamic IP changes with either the built-in official relay or a self-hosted Cloudflare Worker. See [PROXY_GUIDE.md](./PROXY_GUIDE.md) for step-by-step setup instructions.
</details>

<details>
<summary><b>🔐 Privacy & Permissions</b></summary>

- Runs purely locally by default — no remote telemetry, announcements or license requests, and no note content uploads.
- The system clipboard is only written when you explicitly click a copy button; it is never read.
- The plugin only talks to the official WeChat Official Account API (or the proxy you configure).
</details>

---

## 📦 Installation

### Method 1: BRAT (Beta Testing)
1. Install the BRAT plugin.
2. Add repository: `tianshihao2003/obsidian-wechat-converter`.

### Method 2: Local Build
1. Clone this repository and run `npm install && npm run build`.
2. Place the generated `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/dumpling-wechat-converter/`.
3. Reload plugins and enable.

> Upstream Wechat Converter remains available in the Obsidian Community Plugins directory (search `Wechat converter`). This fork uses a separate plugin ID and does not overwrite it.

---

## 🤝 Upstream & License

- This project is a modified fork of [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter) by DavidLam (林小卫很行), released under the [MIT License](LICENSE); original copyright belongs to 林小卫 (DavidLam).
- Modifications in this fork are maintained by [tianshihao2003](https://github.com/tianshihao2003); please report fork issues via [this repository's Issues](https://github.com/tianshihao2003/obsidian-wechat-converter/issues).
- If you find the upstream project useful, consider visiting the [upstream repository](https://github.com/DavidLam-oss/obsidian-wechat-converter) to learn about and support the original author.
