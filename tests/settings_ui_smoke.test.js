/*
## 核心功能

覆盖 settings UI smoke 相关行为的 Vitest 测试用例。

## 输入

接收被测模块、mock 的 Obsidian/jsdom 环境、fixture Markdown/HTML 和断言数据。

## 输出

输出自动化断言结果，保护渲染、同步、设置、安全或 UI 行为不回归。

## 定位

位于 tests/，是回归测试层；测试应描述用户可见或服务契约行为。

## 依赖

关键依赖：Vitest、项目 mock/helper，以及被测的 settings UI smoke 模块。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 tests 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

// tests/settings_ui_smoke.test.js
//
// Smoke test for AppleStyleSettingTab settings rendering. Goal: any future refactor
// that accidentally drops a Setting from the wechat tab or the about tab
// will be caught here. This was motivated by commit d115abd silently
// dropping「使用系统回收站」and「API 代理地址」when refactoring 高级设置 into the
// wechat tab — neither change had a test, so the regression went unnoticed.
//
// Invariant: when the test fails, fix the SettingTab UI, not the test —
// unless the field has been intentionally retired.

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { createObsidianLikeElement } = require('./helpers/obsidian-dom.js');
const { loadInputModule } = require('./helpers/input-module.cjs');
const { AppleStyleSettingTab } = loadInputModule();

function makeMinimalSettings(overrides = {}) {
  return {
    theme: 'github',
    themeColor: 'blue',
    customColor: '#0366d6',
    quoteCalloutStyleMode: 'theme',
    fontFamily: 'sans-serif',
    fontSize: 3,
    macCodeBlock: true,
    codeLineNumber: true,
    avatarUrl: '',
    avatarBase64: '',
    enableWatermark: false,
    showImageCaption: true,
    normalizeChinesePunctuation: true,
    wechatAccounts: [],
    defaultAccountId: '',
    proxyUrl: '',
    usePhoneFrame: true,
    sidePadding: 16,
    coloredHeader: false,
    cleanupAfterSync: false,
    cleanupUseSystemTrash: true,
    cleanupDirTemplate: '',
    wechatAppId: '',
    wechatAppSecret: '',
    ...overrides,
  };
}

function makePlugin(settingsOverrides = {}) {
  return {
    app: {},
    manifest: { dir: '/test', id: 'wechat-converter', version: '0.0.0-test' },
    settings: makeMinimalSettings(settingsOverrides),
    saveSettings: vi.fn().mockResolvedValue(undefined),
    openExternalUrl: vi.fn(() => true),
    getConverterView: vi.fn(() => null),
  };
}

function renderTab(plugin, activeTab = 'wechat') {
  const tab = new AppleStyleSettingTab(plugin.app, plugin);
  tab._activeSettingsTab = activeTab;
  tab.containerEl = createObsidianLikeElement('div');
  tab.renderSettingsContent();
  return tab;
}

describe('AppleStyleSettingTab settings rendering - smoke test', () => {
  beforeEach(() => {
    globalThis.__obsidianSettingNamesRegistry = [];
    globalThis.__obsidianSettingDescriptionsRegistry = [];
    globalThis.__obsidianSettingInstancesRegistry = [];
    globalThis.__obsidianButtonRegistry = [];
    globalThis.__obsidianModalRegistry = [];
    globalThis.__obsidianDisableSetDestructiveForButtons = false;
  });

  it('loads via the resolver patch (sanity check)', () => {
    expect(globalThis.__obsidianMockLoaded).toBe(true);
  });

  it('uses the imperative full-page fallback on Obsidian 1.13+', () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab.containerEl = createObsidianLikeElement('div');

    // Obsidian 1.13 only calls display() when getSettingDefinitions() is
    // empty. A non-empty definition would render the custom multi-tab page
    // inside one setting row and leave only its title/description visible.
    const definitions = tab.getSettingDefinitions();
    expect(definitions).toEqual([]);

    tab.display();

    expect(globalThis.__obsidianSettingNamesRegistry.length).toBeGreaterThan(5);
    expect(tab.containerEl.querySelector('.apple-settings-tabs')).not.toBeNull();
    expect(tab.containerEl.textContent).toContain('暂无账号，请点击下方按钮添加');
    expect(tab.containerEl.querySelector('.wechat-btn-add')?.textContent).toBe('+ 添加账号');
  });

  it('renders the wechat-tab core sections without throwing', () => {
    const plugin = makePlugin();
    expect(() => renderTab(plugin)).not.toThrow();
    expect(globalThis.__obsidianSettingNamesRegistry.length).toBeGreaterThan(5);
  });

  it('keeps the公众号首次配置指南 inline with the account heading', () => {
    const plugin = makePlugin();
    const tab = renderTab(plugin);

    expect(globalThis.__obsidianSettingNamesRegistry).not.toContain('公众号首次配置指南');
    expect(
      globalThis.__obsidianButtonRegistry.some(
        (button) => button.text === '查看图文指南 →'
      )
    ).toBe(false);
    expect(
      globalThis.__obsidianButtonRegistry.some(
        (button) => button.text === '查看使用指南 →'
      )
    ).toBe(false);

    const accountGuideLink = tab.containerEl.querySelector('a.apple-settings-guide-link');
    expect(accountGuideLink).not.toBeNull();
    expect(accountGuideLink?.textContent).toContain('查看图文指南 →');
    expect(accountGuideLink?.href).toBe(
      'https://xiaoweibox.top/obsidian-publisher/guide#wechat-api'
    );

    accountGuideLink?.click();

    expect(plugin.openExternalUrl).toHaveBeenCalledWith(
      'https://xiaoweibox.top/obsidian-publisher/guide#wechat-api'
    );

    const customCssGuideDescription = globalThis.__obsidianSettingInstancesRegistry.find(
      (setting) => setting.name === '使用指南'
    )?.descEl;
    expect(customCssGuideDescription?.textContent).toContain(
      '可直接复制的示例与禁忌坑位。 查看使用指南 →'
    );
    expect(customCssGuideDescription?.textContent).not.toContain('[object DocumentFragment]');
    const customCssGuideLink = customCssGuideDescription?.querySelector('a');
    expect(customCssGuideLink?.classList.contains('apple-settings-guide-link')).toBe(true);
    expect(customCssGuideLink?.href).toBe(
      'https://xiaoweibox.top/obsidian-publisher/guide/custom-css'
    );

    customCssGuideLink.click();

    expect(plugin.openExternalUrl).toHaveBeenCalledWith(
      'https://xiaoweibox.top/obsidian-publisher/guide/custom-css'
    );
  });

  it('preserves the settings scroll position across a background refresh', () => {
    const plugin = makePlugin();
    const tab = renderTab(plugin);
    tab.containerEl.scrollTop = 480;

    tab.renderSettingsContent();

    expect(tab.containerEl.scrollTop).toBe(480);
  });

  it('shows a quiet custom CSS status row without rebuilding the settings tab', async () => {
    const plugin = makePlugin({
      enableCustomCss: true,
      customCss: 'h2 { color: red; }',
      customCssNote: '',
    });
    plugin.getConverterView = vi.fn(() => ({
      customCssStatus: {
        state: 'unmatched',
        sourceIdentity: 'textarea',
        diagnostics: [],
      },
    }));

    const tab = renderTab(plugin);
    expect(tab.containerEl.querySelector('.owc-custom-css-status')?.textContent)
      .toContain('当前状态');
    await vi.waitFor(() => {
      expect(tab.containerEl.querySelector('.owc-custom-css-status')?.textContent)
        .not.toContain('正在检查自定义 CSS');
    });
  });

  it('exposes a GitHub star shortcut at the top of settings', () => {
    const plugin = makePlugin();
    const tab = renderTab(plugin);

    const banner = tab.containerEl.querySelector('.apple-settings-github-banner');
    const starButton = banner?.querySelector('.apple-settings-github-button');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('喜欢这个插件？');
    expect(starButton).not.toBeNull();
    expect(tab.containerEl.querySelector('.apple-settings-intro')).toBeNull();
    expect(tab.containerEl.querySelector('.apple-settings-tab-intro')?.textContent).toContain('配置公众号账号、封面摘要和微信预览相关选项');
    expect(tab.containerEl.querySelector('.apple-settings-tab-intro')?.textContent).not.toContain('不会改变');

    starButton.click();

    expect(plugin.openExternalUrl).toHaveBeenCalledWith('https://github.com/DavidLam-oss/obsidian-wechat-converter');
  });

  it('pins the GitHub banner and tab bar inside a sticky header shell', () => {
    const tab = renderTab(makePlugin());

    const sticky = tab.containerEl.querySelector('.apple-settings-sticky-header');
    expect(sticky).not.toBeNull();
    // Both the banner and the tab bar must live inside the sticky shell so
    // they stay pinned together while the settings body scrolls.
    expect(sticky.querySelector('.apple-settings-github-banner')).not.toBeNull();
    expect(sticky.querySelector('.apple-settings-tabs')).not.toBeNull();
    // Tab contents must stay outside the sticky shell.
    expect(sticky.querySelector('.apple-settings-tab-content')).toBeNull();
  });

  it('covers the full Obsidian settings top padding without widening the visual inset', () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab.containerEl = createObsidianLikeElement('div');
    tab.containerEl.setCssStyles({ paddingTop: '48px' });

    tab.renderSettingsContent();

    const sticky = tab.containerEl.querySelector('.apple-settings-sticky-header');
    expect(sticky.style.top).toBe('-48px');
    expect(sticky.style.marginTop).toBe('-48px');
    // Keep the CSS-defined 32px visual inset instead of expanding it to the
    // 48px scrollport mask used by Obsidian 1.13.4.
    expect(sticky.style.paddingTop).toBe('');
  });

  it('paints the sticky header with the pane\u2019s real opaque background', () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab.containerEl = createObsidianLikeElement('div');
    // Simulate a theme that keeps the settings pane transparent and paints
    // the actual color on an outer modal layer.
    const modalLayer = createObsidianLikeElement('div');
    modalLayer.setCssStyles({ backgroundColor: 'rgb(24, 25, 26)' });
    modalLayer.appendChild(tab.containerEl);
    tab.renderSettingsContent();

    const sticky = tab.containerEl.querySelector('.apple-settings-sticky-header');
    expect(sticky.style.backgroundColor).toBe('rgb(24, 25, 26)');
  });

  it('keeps 高级设置 fields that earlier refactors silently dropped', () => {
    // Regression guard for commit d115abd. If you remove either of these,
    // either restore them (recommended) or update this test deliberately.
    renderTab(makePlugin());
    const names = globalThis.__obsidianSettingNamesRegistry;
    expect(names).toContain('发送成功后自动清理资源');
    expect(names).toContain('清理目录');
    expect(names).toContain('使用系统回收站');
    expect(names).toContain('API 代理地址');
  });

  it('renders the preview / watermark section headers and settings on the wechat tab', () => {
    const tab = renderTab(makePlugin());
    expect(tab.containerEl.textContent).toContain('界面与预览模式');
    expect(tab.containerEl.textContent).toContain('图片水印与头像');
    const names = globalThis.__obsidianSettingNamesRegistry;
    expect(names).toContain('使用手机仿真框');
    expect(names).toContain('启用图片水印');
  });

  it('falls back to setWarning when setDestructive is unavailable on older Obsidian buttons', () => {
    globalThis.__obsidianDisableSetDestructiveForButtons = true;
    renderTab(makePlugin({
      avatarBase64: 'data:image/png;base64,ZmFrZQ==',
    }));

    const clearButton = globalThis.__obsidianButtonRegistry.find((button) => button.text === '清除');
    expect(clearButton).toBeDefined();
    expect(clearButton.destructive).toBeUndefined();
    expect(clearButton.warning).toBe(true);
  });

});

// 回归守卫：本 fork 设置页只保留「微信」与「关于」两页，
// 卡片、飞书、AI/第三方服务、多平台页签均已随功能移除，不应回流。
describe('设置页只保留微信与关于页签（回归守卫）', () => {
  beforeEach(() => {
    globalThis.__obsidianSettingNamesRegistry = [];
    globalThis.__obsidianButtonRegistry = [];
  });

  it('页签列表只含「微信」与「关于」，不再渲染已移除功能的页签', () => {
    const plugin = makePlugin();
    const tab = renderTab(plugin, 'wechat');

    const labels = Array.from(tab.containerEl.querySelectorAll('.apple-settings-tab'))
      .map((el) => el.textContent);
    expect(labels).toEqual(['微信', '关于']);

    // 已移除功能的表单名不得再出现在设置页
    expect(globalThis.__obsidianSettingNamesRegistry).not.toContain('默认主题');
    expect(globalThis.__obsidianSettingNamesRegistry).not.toContain('默认导出目录');
  });

  it('历史遗留的 "card" / "multi" / "feishu" / "ai" 活跃页签回落微信，不停在空白内容区', () => {
    for (const staleTab of ['card', 'multi', 'feishu', 'ai']) {
      const plugin = makePlugin();
      const tab = new AppleStyleSettingTab(plugin.app, plugin);
      tab._activeSettingsTab = staleTab;
      tab.containerEl = createObsidianLikeElement('div');
      tab.renderSettingsContent();
      expect(tab._activeSettingsTab).toBe('wechat');
    }
  });

});
