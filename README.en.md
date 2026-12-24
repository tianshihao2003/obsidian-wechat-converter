[简体中文](./README.md) | English

# 📝 Dumpling WeChat Converter for Obsidian

> **Personal fork notice**: This is a modified fork of [DavidLam-oss/obsidian-wechat-converter](https://github.com/DavidLam-oss/obsidian-wechat-converter) (Wechat Converter), maintained by [tianshihao2003](https://github.com/tianshihao2003), based on upstream version 2.13.2 and licensed under the MIT License. Original project copyright belongs to 林小卫 (DavidLam).

**Technical writing with elegance and pure focus. Longform formatting · Multi-page image cards · Cross-platform publishing.**

An all-in-one publishing and formatting plugin for Obsidian. It not only solves the "last mile" problem of formatting notes for WeChat Official Accounts and Feishu Cloud Documents, but now also introduces the **Multi-page Image Card Studio (Card Mode)** with one-click WeChat image-post drafts, plus multi-platform distribution to Zhihu, Juejin, Xiaohongshu, and CSDN via the companion browser extension.

![Version](https://img.shields.io/badge/version-2.13.2-blue)
![Obsidian](https://img.shields.io/badge/Obsidian-1.4.0+-purple)
![License](https://img.shields.io/badge/license-MIT-green)
![Chrome Companion](https://img.shields.io/badge/Chrome%20Companion-Obsidian%20Publisher%20%E2%80%A2%20Available-7c3aed)

> 📦 **This repository does not contain build artifacts.** This fork is not published to the Obsidian Community Plugins directory; build locally with `npm install && npm run build`, then place `main.js`, `manifest.json`, and `styles.css` into `.obsidian/plugins/dumpling-wechat-converter/`.

---

## 🌟 Three Core Publishing Forms

Switch effortlessly between three publishing modes at the top of the converter panel:

```
                    ┌─ 📱 Longform Article ──► WeChat Official Account (Rich HTML / Direct Draft Sync)
                    │
Obsidian Notes ─────┼─ 🎴 Knowledge Cards ──► Multi-page Image Cards (WeChat Image Drafts / Xiaohongshu / Moments / Social)
                    │
                    └─ 🚀 Multi-Platform ────► Feishu Docs + Browser Extension to Zhihu/Juejin/CSDN
```

| Mode | Best For | Core Highlights |
| :--- | :--- | :--- |
| **📱 Longform Article** | In-depth guides, tech articles, tutorials | Sub-millisecond mobile preview, host MathJax CHTML formula preview with wash-resistant PNG output, rasterized Mermaid diagrams, Mac-style code blocks, direct sync to WeChat drafts. |
| **🎴 Knowledge Cards** *(✨ New)* | WeChat image posts, Xiaohongshu posts, WeChat Moments, Twitter/X cards | 6 curated themes, 3 social aspect ratios (3:4 / 3:5 / 9:16), independent cover picker (AI generation / Unsplash / local illustrations), lossless batch export, one-click WeChat image-post draft. |
| **🚀 Multi-Platform** | Team knowledge base, cross-network distribution | Native Feishu docx OpenAPI sync with in-place overwrite; seamless distribution to Chinese blogging platforms via browser extension without storing credentials in Obsidian. |

---

## 🔥 Killer Features

### 1. 🎴 Multi-Page Image Card Studio (Card Mode)

Turn your Markdown notes into gorgeous multi-page social card stacks with zero design friction.

#### 🎨 6 Curated Themes
Designed with rich contrast and typography for social sharing:

<table>
  <tr>
    <td align="center" width="33%"><b>Simple White</b><br/><img src="images/card-mode/theme_simple_white.webp" /></td>
    <td align="center" width="33%"><b>Gradient Blue</b><br/><img src="images/card-mode/theme_gradient_blue.webp" /></td>
    <td align="center" width="33%"><b>Dark Gold</b><br/><img src="images/card-mode/theme_dark_gold.webp" /></td>
  </tr>
  <tr>
    <td align="center" width="33%"><b>Forest Green</b><br/><img src="images/card-mode/theme_forest_green.webp" /></td>
    <td align="center" width="33%"><b>Neon Purple</b><br/><img src="images/card-mode/theme_neon_purple.webp" /></td>
    <td align="center" width="33%"><b>Rose Gold</b><br/><img src="images/card-mode/theme_rose_gold.webp" /></td>
  </tr>
</table>

#### 🛠️ Comprehensive Card Studio
- **Typography & Layout Tokens**: Freely customize aspect ratio (3:4 / 3:5 / 9:16), font scale, line height, padding, page numbers, and custom watermark text.
- **4 Cover Layout Presets**: Text-only, Adaptive Theme layout, Atmospheric Full-Cover, and Poster Full-Bleed.
- **Cover Media Picker**:
  - Auto-selects the first meaningful image in the note while ignoring functional QR codes or badges.
  - Direct search via Unsplash with bilingual keyword support.
  - Built-in AI generation workshop to summarize key takeaways and generate stylized imagery (3D Clay, Cyberpunk, Warm Sketch, etc.).
- **High-Fidelity Off-screen Export**: One-click copy of individual cards directly to clipboard, or batch export all pages into PNG files without disk residue or cloud dependency.
- **One-Click WeChat Image Draft**: Uploads selected pages in order as a WeChat `newspic` draft with title, caption, and first-page cover. It creates a draft only and never publishes automatically; local card export remains available.
- **Frontmatter Autofill**: Card titles use `title`; captions prefer `description`, then `excerpt`; all values remain editable before publishing.

<table>
  <tr>
    <th align="center">Layout Tokens & Cover Settings</th>
    <th align="center">AI Illustration Workshop</th>
    <th align="center">Batch Export Modal</th>
  </tr>
  <tr>
    <td align="center"><img src="images/card-mode/card_settings_style.webp" height="420" /></td>
    <td align="center"><img src="images/card-mode/card_ai_cover.webp" height="420" /></td>
    <td align="center"><img src="images/card-mode/card_export_dialog.webp" height="420" /></td>
  </tr>
</table>

---

### 2. 📱 WeChat Longform Publishing & Direct Draft Sync

- **Sub-millisecond Real-time Preview**: Faithful iPhone frame preview matching the exact reader perspective on mobile devices, with bidirectional synchronized scrolling.
- **Wash-Resistant Formatting**:
  - **LaTeX Math Formulas**: Follows Obsidian-native `$E=mc^2$` and `$$...$$`; preview uses the host MathJax CHTML runtime, while copy, multi-platform export, and WeChat draft sync rasterize formulas into high-resolution PNGs that survive WeChat's editor.
  - **Mermaid Diagrams**: Auto-rasterized to PNG upon export to bypass WeChat's SVG payload limits while preserving original diagram themes.
  - **Mac-style Code Blocks**: Pixel-perfect window header and line numbers matching the preview.
  - **Scrollable Containers**: Wide tables and image blocks (`> [!image-swipe]`) remain horizontally scrollable on mobile.
- **A Much Lighter Bundle**: Formula preview no longer ships a second MathJax runtime. `main.js` dropped from about 3.90 MB to 2.20 MB, and the embedded dependency snapshot from about 2.15 MB to 0.43 MB, while keeping formula rasterization and draft gates intact.
- **Frontmatter Autofill**: Article publish dialogs prefill title, excerpt, and cover from note properties; every value remains editable.
- **Direct WeChat Draft Box Sync**:
  - Supports multiple WeChat accounts (up to 5).
  - High-concurrency image upload with automatic retry and idempotency protection.
  - Direct cover selection from the WeChat permanent material library.
  - Subsequent syncs overwrite existing drafts to keep the backend tidy.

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

### 3. 📄 Feishu Cloud Document Sync

- One-click docx creation directly inside your designated Feishu folder.
- In-place overwrite sync maintains existing document URLs across edits.
- Fully preserves images, animated GIFs, Callouts, task lists, formulas, and diagrams.

---

### 4. 🌐 Multi-Platform Distribution via Companion Extension

- Send articles to Zhihu, Juejin, CSDN, and Xiaohongshu via the companion browser extension.
- Uses existing browser sessions; **Obsidian never embeds platform logins or touches user cookies**.

---

## 🚀 Quick Start

1. **Open Plugin**: Click the 🪄 icon on the left ribbon, or press `Cmd/Ctrl + P` and search for `Open Wechat Converter`.
2. **Select Mode**:
   - For WeChat articles: Use **Longform Mode**, check the live preview, then click **[📋 Copy to WeChat]** or **[🚀 Sync Draft]**.
   - For social cards: Switch to **Card Mode**, customize theme & ratio, then copy individual cards, click **[Export Cards]**, or click **[Send to WeChat Draft]** to create an image-post draft.
   - For Feishu or other platforms: Click **[Publish & Distribute]** to send drafts.

---

## 🛠️ Advanced Customization

<details>
<summary><b>🎨 Custom CSS</b></summary>

- Open Settings → **WeChat Official Account** → **Custom CSS**.
- Enter CSS directly or reference a Markdown / CSS note in your vault.
- Strictly isolated to standard article previews and drafts; does not interfere with Card Mode.
</details>

<details>
<summary><b>✍️ Chinese Punctuation Normalization</b></summary>

- Enable in the right-hand style settings panel.
- Strictly safe: transforms only during rendering and copy; **never mutates your source Markdown notes**.
- Automatically protects code blocks, inline code, URLs, math, and function calls.
</details>

<details>
<summary><b>🗂️ Publishing Frontmatter</b></summary>

```yaml
---
title: Article title
excerpt: Article summary
description: Card caption
cover: assets/cover.png
---
```

| Field | Used For | Fallback Order |
| :--- | :--- | :--- |
| `title` | Article, card, or image-post title | Article/image post: file name; card: first H1 → file name |
| `excerpt` | Article summary; fallback caption for Card Mode | Article: first 45 characters; card: first paragraph |
| `description` | Preferred Card Mode caption | `excerpt` → first paragraph |
| `cover` | Article cover as a vault-relative image path | First body image (or pick from WeChat material library in the dialog) |

- Card Mode covers are selected or generated in the card workspace and do not use `cover`.
- These fields only prefill the publish dialog and can always be overridden; apart from optional post-publish cleanup that removes published assets, the plugin does not rewrite source frontmatter.
</details>

<details>
<summary><b>📦 Why Is the Main Bundle Smaller?</b></summary>

- Formula preview now uses the host Obsidian MathJax CHTML runtime instead of bundling a second MathJax runtime.
- Copy, multi-platform export, and WeChat draft sync still rasterize formulas to PNG, preserving wash resistance and draft gates.
- `main.js` is about 3.90 MB → 2.20 MB; `services/generated-embedded-deps.js` is about 2.15 MB → 0.43 MB.
- Code blocks, Mermaid, images, tables, and other non-math features are unchanged.
</details>

<details>
<summary><b>🖼️ WeChat Image Post Mode</b></summary>

- Switch to **Image Post Mode** at the top for photo-centric updates (up to 20 images + plain text caption).
- Reorder and curate images before directly syncing to WeChat draft box.
</details>

<details>
<summary><b>🔧 Proxy Setup for WeChat IP Whitelisting</b></summary>

Resolve dynamic IP changes with either the built-in official relay or a self-hosted Cloudflare Worker. See [PROXY_GUIDE.md](./PROXY_GUIDE.md) for step-by-step setup instructions.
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
