/*
## 核心功能

覆盖 AppleStyleView settings panel + toolbar 相关行为的 Vitest 测试用例。

## 输入

接收被测模块、mock 的 Obsidian/jsdom 环境、fixture Markdown/HTML 和断言数据。

## 输出

输出自动化断言结果，保护设置面板与移动端工具栏行为不回归。

## 定位

位于 tests/，是回归测试层；测试应描述用户可见或服务契约行为。

## 依赖

关键依赖：Vitest、项目 mock/helper，以及被测的 AppleStyleView 模块。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 tests 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

import { describe, it, expect, vi, afterEach } from 'vitest';

const {
  AppleStyleView,
  createObsidianLikeElement,
  resetViewTestGlobals,
} = require('./helpers/view-test-helpers.js');

describe('AppleStyleView settings panel + toolbar', () => {
  afterEach(() => {
    resetViewTestGlobals(vi);
  });

  it('createSettingsPanel should keep mobile DOM state aligned (overlay + actions)', () => {
    const view = new AppleStyleView(null, {
      settings: {
        theme: 'github',
        themeColor: 'blue',
        customColor: '#0366d6',
        fontFamily: 'sans-serif',
        fontSize: 3,
        coloredHeader: false,
        macCodeBlock: true,
        codeLineNumber: true,
        sidePadding: 16,
        showImageCaption: true,
        enableWatermark: false,
      },
      saveSettings: vi.fn(),
    });
    view.app = { isMobile: true };
    view.theme = { update: vi.fn() };
    view.converter = { updateConfig: vi.fn() };

    global.AppleTheme = {
      getThemeList: () => [
        { value: 'github', label: '简约' },
        { value: 'wechat', label: '经典' },
      ],
      getColorList: () => [{ value: 'blue', color: '#0366d6' }],
    };

    const container = createObsidianLikeElement();
    container.addClass('apple-converter-mobile');
    view.createSettingsPanel(container);

    expect(container.querySelector('.apple-top-toolbar')).toBeTruthy();
    expect(container.querySelector('.apple-settings-overlay')).toBeTruthy();
    expect(container.querySelector('.apple-settings-area')).toBeTruthy();
    expect(container.querySelector('.apple-toolbar-plugin-name')).toBeNull();
    expect(container.querySelector('.apple-icon-btn[aria-label="公众号排版样式设置"]')).toBeTruthy();
    expect(container.querySelector('.apple-icon-btn[aria-label="发到公众号草稿"]')).toBeTruthy();
    expect(container.querySelector('.apple-icon-btn[aria-label="复制到公众号"]')).toBeNull();
    expect(container.querySelector('.apple-preview-mode-segment')).toBeNull();
  });

  it('createSettingsPanel should read theme APIs from the plugin window when activeWindow is a popout', () => {
    const view = new AppleStyleView(null, {
      settings: {
        theme: 'github',
        themeColor: 'blue',
        customColor: '#0366d6',
        fontFamily: 'sans-serif',
        fontSize: 3,
        coloredHeader: false,
        macCodeBlock: true,
        codeLineNumber: true,
        sidePadding: 16,
        showImageCaption: true,
        enableWatermark: false,
      },
      saveSettings: vi.fn(),
    });
    view.app = { isMobile: false };
    view.theme = { update: vi.fn() };
    view.converter = { updateConfig: vi.fn() };

    const themeApi = {
      getThemeList: () => [{ value: 'github', label: '简约' }],
      getColorList: () => [{ value: 'blue', color: '#0366d6' }],
    };
    const previousActiveWindow = window.activeWindow;
    const previousThemeApi = window.AppleTheme;
    window.AppleTheme = themeApi;
    window.activeWindow = {};

    try {
      const container = createObsidianLikeElement();
      view.createSettingsPanel(container);

      expect(container.querySelector('.apple-btn-theme')?.textContent).toBe('简约');
      expect(container.querySelector('.apple-btn-color')).toBeTruthy();
    } finally {
      window.activeWindow = previousActiveWindow;
      window.AppleTheme = previousThemeApi;
    }
  });

  it('createSettingsPanel should continue building when a theme list method throws', () => {
    const view = new AppleStyleView(null, {
      settings: {
        theme: 'github',
        themeColor: 'blue',
        customColor: '#0366d6',
        fontFamily: 'sans-serif',
        fontSize: 3,
        coloredHeader: false,
        macCodeBlock: true,
        codeLineNumber: true,
        sidePadding: 16,
        showImageCaption: true,
        enableWatermark: false,
      },
      saveSettings: vi.fn(),
    });
    view.app = { isMobile: false };
    view.theme = { update: vi.fn() };
    view.converter = { updateConfig: vi.fn() };
    global.AppleTheme = {
      getThemeList: () => {
        throw new Error('stale theme registry');
      },
      getColorList: () => [{ value: 'blue', color: '#0366d6' }],
    };

    const container = createObsidianLikeElement();
    view.createSettingsPanel(container);

    expect(container.querySelector('.apple-setting-label')?.textContent).toContain('主题');
    expect(Array.from(container.querySelectorAll('.apple-setting-label')).some((label) => label.textContent === '字体')).toBe(true);
    expect(container.querySelector('.apple-btn-color')).toBeTruthy();
  });

  it('createSettingsPanel should render a collapsed 排版间距 group with 3 spacing sliders', () => {
    const view = new AppleStyleView(null, {
      settings: {
        theme: 'serif',
        themeColor: 'blue',
        customColor: '#0366d6',
        fontFamily: 'serif',
        fontSize: 3,
        coloredHeader: false,
        macCodeBlock: true,
        codeLineNumber: true,
        sidePadding: 16,
        lineHeight: null,
        paragraphGap: null,
        letterSpacing: null,
        showImageCaption: true,
        enableWatermark: false,
      },
      saveSettings: vi.fn(),
    });
    view.app = { isMobile: false };
    view.theme = {
      update: vi.fn(),
      getThemeConfig: () => ({ lineHeight: 1.8, paragraphGap: 26 }),
    };
    view.converter = { updateConfig: vi.fn() };

    global.AppleTheme = {
      getThemeList: () => [{ value: 'serif', label: '优雅' }],
      getColorList: () => [{ value: 'blue', color: '#0366d6' }],
    };

    const container = createObsidianLikeElement();
    view.createSettingsPanel(container);

    // 找到「排版间距」折叠组
    const groups = Array.from(container.querySelectorAll('details.apple-settings-details'));
    const spacingGroup = groups.find((g) => {
      const summary = g.querySelector('summary');
      return summary && summary.textContent.includes('排版间距');
    });
    expect(spacingGroup).toBeTruthy();

    // 默认收起
    expect(spacingGroup.open).toBeFalsy();

    // 内含 3 个 range 滑块
    const sliders = spacingGroup.querySelectorAll('input[type="range"]');
    expect(sliders.length).toBe(3);

    // 摘要显示标题 + 有效值（标题「排版间距」+ 行距/段距/字距）
    const summary = spacingGroup.querySelector('summary');
    expect(summary.textContent).toContain('排版间距');
    expect(summary.textContent).toContain('行距 1.8');
    expect(summary.textContent).toContain('段距 26');
    expect(summary.textContent).toContain('字距 0');

    // 行间距滑块范围正确
    const lineSlider = sliders[0];
    expect(lineSlider.getAttribute('min')).toBe('1.4');
    expect(lineSlider.getAttribute('max')).toBe('2.2');
    expect(lineSlider.getAttribute('step')).toBe('0.05');
  });

  it('排版间距 slider should reflect a custom override in summary and persist to settings', () => {
    const saveSettings = vi.fn();
    const view = new AppleStyleView(null, {
      settings: {
        theme: 'serif',
        themeColor: 'blue',
        customColor: '#0366d6',
        fontFamily: 'serif',
        fontSize: 3,
        coloredHeader: false,
        macCodeBlock: true,
        codeLineNumber: true,
        sidePadding: 16,
        lineHeight: null,
        paragraphGap: null,
        letterSpacing: null,
        showImageCaption: true,
        enableWatermark: false,
      },
      saveSettings,
    });
    view.app = { isMobile: false };
    const themeUpdate = vi.fn();
    view.theme = {
      update: themeUpdate,
      getThemeConfig: () => ({ lineHeight: 1.8, paragraphGap: 26 }),
    };
    view.converter = { updateConfig: vi.fn() };
    view.convertCurrent = vi.fn();
    view.scheduleSidePaddingPreview = vi.fn();
    global.AppleTheme = {
      getThemeList: () => [{ value: 'serif', label: '优雅' }],
      getColorList: () => [{ value: 'blue', color: '#0366d6' }],
    };

    const container = createObsidianLikeElement();
    view.createSettingsPanel(container);

    const groups = Array.from(container.querySelectorAll('details.apple-settings-details'));
    const spacingGroup = groups.find((g) => {
      const summary = g.querySelector('summary');
      return summary && summary.textContent.includes('排版间距');
    });
    const sliders = spacingGroup.querySelectorAll('input[type="range"]');

    // 拖动段间距滑块到 30
    const paraSlider = sliders[1];
    paraSlider.value = '30';
    paraSlider.dispatchEvent(new window.Event('change'));

    expect(view.plugin.settings.paragraphGap).toBe(30);
    expect(themeUpdate).toHaveBeenCalledWith({ paragraphGap: 30 });
    expect(saveSettings).toHaveBeenCalled();
    const summary = spacingGroup.querySelector('summary');
    expect(summary.textContent).toContain('段距 30');
    expect(summary.textContent).not.toContain('跟随主题');

    // 当主题带有默认字距时，摘要默认显示主题字距，且手动拖动仍可覆盖为 0
    view.theme.getThemeConfig = () => ({ lineHeight: 1.9, paragraphGap: 26, letterSpacing: 0.5 });
    expect(view.getEffectiveLetterSpacing()).toBe(0.5);
    const letterSlider = sliders[2];
    letterSlider.value = '0';
    letterSlider.dispatchEvent(new window.Event('change'));
    expect(view.plugin.settings.letterSpacing).toBe(0);
    expect(view.getEffectiveLetterSpacing()).toBe(0);
    expect(themeUpdate).toHaveBeenCalledWith({ letterSpacing: 0 });
  });

  it('resetSettingsPanelViewState should collapse advanced options and scroll to top without changing settings', () => {
    const settings = { theme: 'wechat', fontSize: 4 };
    const view = new AppleStyleView(null, { settings });

    const overlay = createObsidianLikeElement();
    const settingsArea = createObsidianLikeElement();
    const advancedArea = createObsidianLikeElement();
    const advancedOptions = createObsidianLikeElement('details');
    advancedOptions.open = true;

    view.settingsOverlay = overlay;
    view.settingsArea = settingsArea;
    view.settingsAdvancedArea = advancedArea;
    view.settingsAdvancedOptions = advancedOptions;

    overlay.scrollTop = 180;
    settingsArea.scrollTop = 80;
    advancedArea.scrollTop = 40;

    view.resetSettingsPanelViewState();

    expect(advancedOptions.open).toBe(false);
    expect(overlay.scrollTop).toBe(0);
    expect(settingsArea.scrollTop).toBe(0);
    expect(advancedArea.scrollTop).toBe(0);
    expect(view.plugin.settings).toBe(settings);
    expect(view.plugin.settings).toEqual({ theme: 'wechat', fontSize: 4 });
  });

});
