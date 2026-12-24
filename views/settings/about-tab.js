/*
## 核心功能

实现插件设置页中的“关于”配置界面能力，包含插件名片、配置安全恢复与上游署名信息。

## 输入

接收 AppleStyleSettingTab 实例、DOM 容器元素与插件上下文。

## 输出

输出 `renderAboutSettingsTab`，用于在关于 Tab 中渲染插件名片与配置安全卡片。

## 定位

位于 views/settings/，负责设置 UI 层。

## 依赖

关键依赖：`../apple-style-view-shared.js`。
## 维护规则

- 修改逻辑后同步更新本文件说明书。
- 遵循无 emoji 规范，统一采用 Obsidian 原生 Lucide 图标。
- 版本号动态读取 manifest.json，严禁硬编码。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- reason: JS file handles dynamic Obsidian app and plugin manifest structures without strict typescript annotations */

import {
  GITHUB_REPOSITORY_URL,
  attachIcon,
} from '../apple-style-view-shared.js';

const DOCS_URL = 'https://github.com/DavidLam-oss/obsidian-wechat-converter/blob/main/README.md';
const ISSUES_URL = 'https://github.com/DavidLam-oss/obsidian-wechat-converter/issues';

/**
 * 安全打开外部链接
 * @param {AppleStylePluginLike | undefined} plugin
 * @param {string} url
 */
function openUrl(plugin, url) {
  if (typeof plugin?.openExternalUrl === 'function') {
    plugin.openExternalUrl(url);
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank');
  }
}

/**
 * 渲染“关于”设置页
 * @param {AppleStyleSettingTabContract} tabInstance
 * @param {HTMLElement} containerEl
 */
export function renderAboutSettingsTab(tabInstance, containerEl) {
  containerEl.empty();

  const manifest = /** @type {PluginManifestLike | undefined} */ (tabInstance.plugin?.manifest);
  const version = manifest?.version || '2.10.6';

  // 1. 插件名片区 (About Header - 极简原生排版，层级分明，不抢视觉焦点)
  const headerEl = containerEl.createDiv({ cls: 'apple-settings-about-header' });

  const titleRow = headerEl.createDiv({ cls: 'apple-settings-about-title-row' });
  titleRow.createEl('span', {
    text: 'Obsidian 发布助手',
    cls: 'apple-settings-about-title',
  });
  titleRow.createSpan({
    text: `v${version}`,
    cls: 'apple-settings-about-version-badge',
  });

  headerEl.createEl('div', {
    text: '让技术写作回归优雅与纯粹 · Dumpling WeChat Converter（基于 Wechat Converter 的个人 fork）',
    cls: 'apple-settings-about-tagline',
  });

  const linksContainer = headerEl.createDiv({ cls: 'apple-settings-about-links' });

  const linkItems = [
    { label: 'GitHub 仓库', icon: 'star', url: GITHUB_REPOSITORY_URL },
    { label: '使用文档', icon: 'book-open', url: DOCS_URL },
    { label: '问题反馈', icon: 'message-square', url: ISSUES_URL },
  ];

  linkItems.forEach(({ label, icon, url }, idx) => {
    if (idx > 0) {
      linksContainer.createSpan({ text: '·', cls: 'apple-settings-about-link-sep' });
    }
    const link = linksContainer.createEl('a', { cls: 'apple-settings-about-link' });
    const iconSpan = link.createSpan({ cls: 'apple-settings-about-link-icon' });
    attachIcon(iconSpan, icon);
    link.createSpan({ text: label });
    link.onclick = (e) => {
      e.preventDefault();
      openUrl(tabInstance.plugin, url);
    };
  });

  // 2. 配置安全与灾备恢复 (Disaster Recovery)
  const backupSection = containerEl.createDiv({ cls: 'apple-settings-about-section' });
  const backupHeader = backupSection.createDiv({ cls: 'apple-settings-about-section-header' });
  const backupIcon = backupHeader.createSpan({ cls: 'apple-settings-about-section-icon' });
  attachIcon(backupIcon, 'shield-check');
  backupHeader.createSpan({ text: '配置安全与受控快照' });

  const backupCard = backupSection.createDiv({ cls: 'apple-settings-backup-card' });
  backupCard.createEl('p', {
    text: '插件在每次保存配置实质变更前会自动生成受控快照 (data.json.bak)，并受实体级防清空凭据守卫保护。如遇意外或多端同步冲突，可一键从快照恢复配置。',
  });
  const restoreBtn = backupCard.createEl('button', {
    text: '从 .bak 快照恢复配置',
    cls: 'mod-cta',
  });
  restoreBtn.onclick = async () => {
    if (typeof tabInstance.plugin.restoreFromBackup === 'function') {
      await tabInstance.plugin.restoreFromBackup();
    }
  };

  // 3. 上游项目与许可 (Upstream attribution)
  const authorSection = containerEl.createDiv({ cls: 'apple-settings-about-section' });

  const authorHeader = authorSection.createDiv({ cls: 'apple-settings-about-section-header' });
  const authorIcon = authorHeader.createSpan({ cls: 'apple-settings-about-section-icon' });
  attachIcon(authorIcon, 'user');
  authorHeader.createSpan({ text: '上游项目与许可' });

  const authorCard = authorSection.createDiv({ cls: 'apple-settings-author-card' });
  authorCard.createEl('p', {
    text: '本插件基于 林小卫 (DavidLam) 的开源项目 Wechat Converter 修改而来，遵循 MIT License，原项目版权归原作者所有。',
  });
  authorCard.createEl('p', {
    text: '本 fork 只保留微信公众号长文排版与草稿箱能力，卡片、AI 编排、飞书与多平台分发均已移除。',
  });
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call -- reason: resume typed linting after the dynamic Obsidian settings UI boundary */
