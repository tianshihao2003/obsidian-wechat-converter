/*
## 核心功能

覆盖设置页「关于」Tab 的渲染行为：插件名片、版本号动态读取、配置安全卡片与上游署名。

## 输入

接收被测 `renderAboutSettingsTab` 与轻量 DOM/插件替身。

## 输出

输出自动化断言结果，保护版本号动态读取、链接清单与配置恢复入口不回归。

## 定位

位于 tests/，是设置页 UI 回归测试层。

## 依赖

关键依赖：Vitest、被测的 about-tab 模块。

## 维护规则

- 本 fork 已移除赞助、鸣谢榜与社群入口，测试同步收敛到实际渲染内容。
- 修改 about-tab 渲染结构后同步更新本文件。
*/

import { describe, it, expect, vi } from 'vitest';
import { renderAboutSettingsTab } from '../views/settings/about-tab.js';

/**
 * @param {HTMLElement} el
 * @returns {HTMLElement}
 */
function enhanceElement(el) {
  el.empty = () => { el.innerHTML = ''; };
  el.createDiv = (opts = {}) => {
    const div = document.createElement('div');
    if (opts.cls) div.className = opts.cls;
    if (opts.text) div.textContent = opts.text;
    el.appendChild(div);
    return enhanceElement(div);
  };
  el.createEl = (tag, opts = {}) => {
    const child = document.createElement(tag);
    if (opts.cls) child.className = opts.cls;
    if (opts.text) child.textContent = opts.text;
    el.appendChild(child);
    return enhanceElement(child);
  };
  el.createSpan = (opts = {}) => {
    const span = document.createElement('span');
    if (opts.cls) span.className = opts.cls;
    if (opts.text) span.textContent = opts.text;
    el.appendChild(span);
    return enhanceElement(span);
  };
  return el;
}

describe('Settings - About Tab', () => {
  it('renders about tab with dynamic version, links and backup card', () => {
    const containerEl = enhanceElement(document.createElement('div'));

    const mockTabInstance = {
      app: {
        vault: {
          configDir: '.config/obsidian',
          adapter: { getResourcePath: vi.fn((p) => `app://local/${p}`) },
        },
      },
      plugin: {
        manifest: {
          id: 'obsidian-wechat-converter',
          version: '2.10.6',
        },
        openExternalUrl: vi.fn(),
      },
    };

    renderAboutSettingsTab(mockTabInstance, containerEl);

    // 标题与版本徽章：版本号必须来自 manifest
    const titleEl = containerEl.querySelector('.apple-settings-about-title');
    expect(titleEl).not.toBeNull();
    expect(titleEl?.textContent).toBe('Obsidian 发布助手');

    const badgeEl = containerEl.querySelector('.apple-settings-about-version-badge');
    expect(badgeEl?.textContent).toBe('v2.10.6');

    const taglineEl = containerEl.querySelector('.apple-settings-about-tagline');
    expect(taglineEl?.textContent).toContain('Dumpling WeChat Converter');

    // 快捷链接：GitHub / 文档 / 反馈（浏览器扩展入口已摘除）
    const actionLinks = containerEl.querySelectorAll('.apple-settings-about-link');
    expect(actionLinks.length).toBe(3);

    // 配置安全与受控快照模块
    const backupCard = containerEl.querySelector('.apple-settings-backup-card');
    expect(backupCard).not.toBeNull();
    expect(backupCard?.textContent).toContain('受控快照');
    expect(backupCard?.textContent).toContain('从 .bak 快照恢复配置');

    // 上游署名与许可
    const authorCards = containerEl.querySelectorAll('.apple-settings-author-card');
    expect(authorCards.length).toBe(1);
    expect(authorCards[0].textContent).toContain('MIT License');
    expect(authorCards[0].textContent).toContain('DavidLam');

    // 赞助、鸣谢榜与社群模块已移除
    expect(containerEl.querySelector('.apple-settings-sponsor-card')).toBeNull();
    expect(containerEl.querySelector('.apple-settings-fame-item')).toBeNull();
    expect(containerEl.querySelector('.apple-settings-community-card')).toBeNull();
  });
});
