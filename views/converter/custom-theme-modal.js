/*
## 核心功能

自定义主题管理器 Modal 弹窗：支持查看已保存主题、应用主题、复制 Token JSON、
删除自定义主题，以及粘贴 JSON 校验并保存。AI 生成已随 AI 设置一并从本 fork 移除。

## 输入

接收 Obsidian App 实例、插件实例以及主题应用回调函数 `onThemeApplied`。

## 输出

输出 `showCustomThemeModal({ app, plugin, onThemeApplied })` 函数。

## 定位

位于 views/converter/，属于视图交互层。
底层校验依托 services/theme-token-validator.js，适配依托 services/custom-theme-adapter.js。

## 维护规则

- 禁止使用 innerHTML，所有 DOM 节点使用 Obsidian 原生 createEl / createDiv 构建。
- 禁止使用 element.style.xxx 直接赋值，动态属性统一通过 setCssStyles 设置。
- 禁止调用 clipboard.read / clipboard.readText，只写不读。
- 文件行数控制在 800 行以内。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- reason: Obsidian Modal and plugin contracts are dynamically typed in view layer */

import {
  createObsidianModal,
  Notice,
  setElementHtml,
} from '../apple-style-view-shared.js';
import { writeClipboardText } from '../shared/clipboard.js';
import {
  validateCustomThemeToken,
  normalizeCustomThemeToken,
  escapeHtml,
} from '../../services/theme-token-validator.js';
import {
  compileCustomThemeToAppleOptions,
  getCustomThemeCss,
  applyCustomThemeCssToHtml,
} from '../../services/custom-theme-adapter.js';
import { decorateArticleHeadings } from '../../services/heading-style-renderer.js';

const HEADING_STYLE_LABELS = {
  'default': '经典条',
  'serial-number': '现代序号',
  'badge': '胶囊徽标',
  'zen': '留白禅意',
  'left-border': '左侧色块',
  'bottom-line': '底边线',
  'bubble': '浅底卡片',
  'card': '卡片背景',
  'double-line': '双细线',
};

/** @type {Promise<new (options: Record<string, unknown>) => { getStyle: (tagName: string) => string }> | null} */
let appleThemeCtorPromise = null;

/**
 * 自定义主题弹窗可能在转换器视图首次打开前被命令直接唤起；此时按需加载主题类，
 * 避免把 AppleTheme 静态带回插件启动路径。
 * @returns {Promise<new (options: Record<string, unknown>) => { getStyle: (tagName: string) => string }>}
 */
async function getAppleThemeCtor() {
  const loaded = typeof window !== 'undefined'
    ? /** @type {Record<string, unknown>} */ (window).AppleTheme
    : undefined;
  if (typeof loaded === 'function') {
    return /** @type {new (options: Record<string, unknown>) => { getStyle: (tagName: string) => string }} */ (loaded);
  }

  if (!appleThemeCtorPromise) {
    appleThemeCtorPromise = import('../../themes/apple-theme.js')
      .then((module) => {
        if (typeof module.default !== 'function') throw new Error('AppleTheme failed to load');
        return module.default;
      })
      .catch((error) => {
        appleThemeCtorPromise = null;
        throw error;
      });
  }
  return appleThemeCtorPromise;
}

/**
 * 基于当前 Token 生成一段微型真实文章样张 HTML，供弹窗内即时预览排版质感
 * @param {any} token
 * @returns {Promise<string>}
 */
export async function buildCustomThemeSampleHtml(token) {
  const normalized = normalizeCustomThemeToken(token || { name: '预览', colors: { accent: '#2563EB' } });
  const options = compileCustomThemeToAppleOptions(normalized);
  const AppleTheme = await getAppleThemeCtor();
  const theme = new AppleTheme(options);
  const hasThemeCss = Boolean(getCustomThemeCss(normalized));

  const sampleRawHtml = [
    `<section style="${theme.getStyle('section')}">`,
    `  <h1 style="${theme.getStyle('h1')}">${escapeHtml(normalized.name || '主题样张预览')}</h1>`,
    `  <h2 style="${theme.getStyle('h2')}">章节排版与视觉层次</h2>`,
    `  <p style="${theme.getStyle('p')}">这是一段正文排版样张，用于观察字距、行高与<strong style="${theme.getStyle('strong')}">重点强调文字</strong>在阅读时的呼吸感与色彩对比度。</p>`,
    `  <h3 style="${theme.getStyle('h3')}">子节标题风格展示</h3>`,
    `  <blockquote style="${theme.getStyle('blockquote')}"><p style="margin:0;">好的排版应当克制、清晰，让读者专注于文字本身的节奏。</p></blockquote>`,
    `  <ul style="${theme.getStyle('ul')}"><li style="${theme.getStyle('li')}">列表项目一：保持视觉留白与对齐</li><li style="${theme.getStyle('li')}">列表项目二：兼顾手机端阅读体验</li></ul>`,
    `  <hr style="${theme.getStyle('hr')}"/>`,
    `</section>`,
  ].join('\n');

  const themeHeadingStyle = normalized.headingStyle || normalized.heading?.style || 'default';
  let decorated = sampleRawHtml;
  if ((themeHeadingStyle && themeHeadingStyle !== 'default') || normalized.heading) {
    decorated = decorateArticleHeadings(decorated, {
      headingStyle: themeHeadingStyle,
      customHeading: normalized.heading,
      hasThemeCss,
      primaryColor: normalized.colors?.accent,
      titleColor: normalized.colors?.title,
    });
  }

  return hasThemeCss ? applyCustomThemeCssToHtml(decorated, normalized) : decorated;
}

/**
 * 打开自定义主题管理弹窗
 *
 * @param {{
 *   app: any,
 *   plugin: any,
 *   onThemeApplied?: (themeId: string) => void,
 *   onThemesChanged?: () => void,
 * }} options
 */
export function showCustomThemeModal({ app, plugin, onThemeApplied, onThemesChanged }) {
  const modal = createObsidianModal(app);
  modal.modalEl.addClass('custom-theme-modal');

  /** @type {string} */
  let editingInitialJson = '';
  let editingThemeId = '';
  let editingThemeName = '';

  const header = modal.contentEl.createDiv({ cls: 'custom-theme-header' });
  header.createDiv({ cls: 'custom-theme-title', text: '自定义排版主题' });

  const tabsContainer = header.createDiv({ cls: 'custom-theme-tabs' });
  const listTabBtn = tabsContainer.createEl('button', {
    cls: 'custom-theme-tab-btn is-active',
    text: '已保存主题',
  });
  const importTabBtn = tabsContainer.createEl('button', {
    cls: 'custom-theme-tab-btn',
    text: '导入 JSON',
  });

  const bodyEl = modal.contentEl.createDiv({ cls: 'custom-theme-body' });
  const footerEl = modal.contentEl.createDiv({
    cls: 'custom-theme-footer is-hidden',
  });

  const clearEditingState = () => {
    editingInitialJson = '';
    editingThemeId = '';
    editingThemeName = '';
  };

  /**
   * 切换 Tab
   * @param {'list' | 'import'} tab
   */
  const switchTab = (tab) => {
    if (tab === 'list') {
      clearEditingState();
      listTabBtn.addClass('is-active');
      importTabBtn.removeClass('is-active');
      renderListView();
    } else {
      importTabBtn.addClass('is-active');
      listTabBtn.removeClass('is-active');
      renderImportView();
    }
  };

  listTabBtn.onclick = () => switchTab('list');
  importTabBtn.onclick = () => {
    clearEditingState();
    switchTab('import');
  };

  /**
   * 渲染已保存主题列表
   */
  function renderListView() {
    bodyEl.empty();
    footerEl.empty();
    footerEl.addClass('is-hidden');
    const customThemes = Array.isArray(plugin.settings?.customThemes)
      ? plugin.settings.customThemes
      : [];

    if (customThemes.length === 0) {
      const emptyBox = bodyEl.createDiv({ cls: 'custom-theme-empty' });
      emptyBox.createEl('div', {
        text: '暂无自定义主题',
        cls: 'custom-theme-empty-title',
      });
      const promptBtn = emptyBox.createEl('button', {
        cls: 'mod-cta',
        text: '导入一个主题 JSON',
      });
      promptBtn.onclick = () => switchTab('import');
      return;
    }

    const listEl = bodyEl.createDiv({ cls: 'custom-theme-list' });

    customThemes.forEach((theme) => {
      const card = listEl.createDiv({ cls: 'custom-theme-card' });
      const topRow = card.createDiv({ cls: 'custom-theme-card-top' });

      const titleRow = topRow.createDiv({ cls: 'custom-theme-card-title-row' });
      titleRow.createEl('span', { cls: 'custom-theme-card-name', text: theme.name || theme.id });

      const isActive = plugin.settings?.theme === theme.id;
      if (isActive) {
        titleRow.createEl('span', { cls: 'custom-theme-card-active-tag', text: '当前使用中' });
      }

      const actions = topRow.createDiv({ cls: 'custom-theme-card-actions' });

      // 应用按钮
      if (!isActive) {
        const applyBtn = actions.createEl('button', { cls: 'mod-cta', text: '应用' });
        applyBtn.onclick = async () => {
          plugin.settings.theme = theme.id;
          plugin.settings.headingStyle = 'default';
          await plugin.saveSettings();
          if (typeof onThemeApplied === 'function') {
            onThemeApplied(theme.id);
          }
          new Notice(`已应用自定义主题：${theme.name || theme.id}`);
          renderListView();
        };
      }

      // 复制 Token JSON
      const copyBtn = actions.createEl('button', { text: '复制 Token' });
      copyBtn.onclick = async () => {
        const success = await writeClipboardText(JSON.stringify(theme, null, 2));
        if (success) {
          new Notice('主题 Token 已复制到剪贴板');
        } else {
          new Notice('复制失败，请检查剪贴板权限');
        }
      };

      // 调整已有主题
      const editBtn = actions.createEl('button', { text: '调整此主题' });
      editBtn.onclick = () => {
        editingThemeId = theme.id;
        editingThemeName = theme.name || theme.id;
        editingInitialJson = JSON.stringify(theme, null, 2);
        switchTab('import');
      };

      // 删除
      const deleteBtn = actions.createEl('button', { cls: 'mod-warning', text: '删除' });
      deleteBtn.onclick = async () => {
        const nextThemes = customThemes.filter((t) => t.id !== theme.id);
        plugin.settings.customThemes = nextThemes;
        const wasActive = plugin.settings.theme === theme.id;
        if (wasActive) {
          plugin.settings.theme = 'github';
        }
        await plugin.saveSettings();
        if (wasActive) {
          if (typeof onThemeApplied === 'function') {
            onThemeApplied('github');
          }
          new Notice('已删除当前使用的主题，已重置为默认「简约」主题');
        } else {
          if (typeof onThemesChanged === 'function') {
            onThemesChanged();
          }
          new Notice(`已删除主题：${theme.name || theme.id}`);
        }
        renderListView();
      };

      // 描述
      if (theme.description) {
        card.createDiv({ cls: 'custom-theme-card-desc', text: theme.description });
      }

      // 色彩预览条
      const paletteStrip = card.createDiv({ cls: 'custom-theme-palette-strip' });
      const colors = [
        { label: '主色', value: theme.colors?.accent },
        { label: '浅色底', value: theme.colors?.light },
        { label: '标题', value: theme.colors?.title },
        { label: '边框', value: theme.colors?.border },
      ];

      colors.forEach((c) => {
        if (!c.value) return;
        const swatch = paletteStrip.createDiv({ cls: 'custom-theme-color-swatch' });
        swatch.setCssStyles({ backgroundColor: c.value });
        if (typeof swatch.setAttribute === 'function') {
          swatch.setAttribute('title', `${c.label}: ${c.value}`);
        } else {
          swatch.title = `${c.label}: ${c.value}`;
        }
      });

      const hasThemeCss = Boolean(getCustomThemeCss(theme));
      if (hasThemeCss || (theme.headingStyle && theme.headingStyle !== 'default')) {
        const meta = paletteStrip.createDiv({ cls: 'custom-theme-palette-meta' });
        if (hasThemeCss) {
          meta.createEl('span', { text: 'CSS 定制' });
        }
        if (theme.headingStyle && theme.headingStyle !== 'default') {
          const friendlyHeading = HEADING_STYLE_LABELS[theme.headingStyle] || theme.headingStyle;
          meta.createEl('span', { text: `标题风格: ${friendlyHeading}` });
        }
      }
    });
  }

  /**
   * 渲染 JSON 导入视图
   */
  function renderImportView() {
    bodyEl.empty();
    footerEl.empty();
    footerEl.removeClass('is-hidden');

    const editContext = editingThemeId
      ? { id: editingThemeId, name: editingThemeName || editingThemeId }
      : null;

    if (editContext) {
      const banner = bodyEl.createDiv({ cls: 'custom-theme-edit-banner' });
      banner.createEl('strong', { text: `正在调整「${editContext.name}」` });
      banner.createDiv({ text: '保存后会覆盖原主题，不会新建。' });
    }

    // 步骤 1：粘贴主题 JSON
    const step1 = bodyEl.createDiv({ cls: 'custom-theme-ai-step' });
    const step1Header = step1.createDiv({ cls: 'custom-theme-step-title' });
    step1Header.createEl('span', { text: '步骤 1：粘贴主题 JSON' });

    const tipEl = step1.createDiv({ cls: 'custom-theme-debug-tip' });
    tipEl.setText('提示：在下方「JSON 配置」粘贴主题 Token 即可实时渲染样张；如需微调可直接修改 CSS，保存后会应用到当前文章。');

    // 步骤 2：主题样张预览与配置微调
    const step2 = bodyEl.createDiv({ cls: 'custom-theme-ai-step' });
    const step2Header = step2.createDiv({ cls: 'custom-theme-step-title' });
    step2Header.createEl('span', { text: '步骤 2：实时样张预览与微调' });

    // 实时主题预览卡片（含头部摘要 + 真实文章样张预览）
    const previewCard = step2.createDiv({ cls: 'custom-theme-preview-card is-hidden' });
    const previewInfo = previewCard.createDiv({ cls: 'custom-theme-preview-info' });
    const previewSwatch = previewInfo.createDiv({ cls: 'custom-theme-color-swatch' });
    const previewName = previewInfo.createEl('span', { cls: 'custom-theme-preview-name' });
    const previewHeadingTag = previewInfo.createEl('span', { cls: 'custom-theme-preview-tag is-hidden' });
    const samplePreviewEl = previewCard.createDiv({ cls: 'custom-theme-sample-preview' });

    const advanced = step2.createEl('details', { cls: 'custom-theme-advanced' });
    const advancedSummary = advanced.createEl('summary', {
      cls: 'custom-theme-advanced-summary',
    });
    advancedSummary.createEl('span', {
      cls: 'custom-theme-advanced-summary-title',
      text: '高级设置',
    });
    advancedSummary.createEl('span', {
      cls: 'custom-theme-advanced-summary-hint',
      text: 'CSS / JSON，通常无需修改',
    });
    const advancedBody = advanced.createDiv({ cls: 'custom-theme-advanced-body' });

    // CSS 快捷微调区（与 JSON 中的 css / rawCssOverrides 双向同步）
    const cssPanel = advancedBody.createDiv({ cls: 'custom-theme-css-panel is-hidden' });
    cssPanel.createDiv({ cls: 'custom-theme-css-label', text: 'CSS 微调（修改后样张实时更新）' });
    const cssTextarea = cssPanel.createEl('textarea', {
      cls: 'custom-theme-css-textarea',
      placeholder: '在此直接微调主题 CSS（例如 h2、blockquote、p 的字号、颜色与间距）...',
    });

    // JSON 配置区（粘贴主题 Token）
    const jsonPanel = advancedBody.createDiv({ cls: 'custom-theme-json-panel' });
    jsonPanel.createDiv({
      cls: 'custom-theme-json-label',
      text: 'JSON 配置（粘贴主题 Token，通常无需修改）',
    });
    const textarea = jsonPanel.createEl('textarea', {
      cls: 'custom-theme-json-textarea',
      placeholder: '{\n  "id": "my-brand",\n  "name": "品牌专属风",\n  "colors": {\n    "accent": "#007AFF"\n  },\n  "css": "h2 { border-left: 4px solid #007AFF; padding-left: 10px; }"\n}',
    });

    /** @type {any} */
    let currentValidToken = null;
    let syncingFromCss = false;

    /** @param {any} token @param {{ syncCssEditor?: boolean }} [opts] */
    const updatePreviewCard = (token, opts = {}) => {
      const syncCssEditor = opts.syncCssEditor !== false;
      if (token && token.colors?.accent) {
        currentValidToken = token;
        previewCard.removeClass('is-hidden');
        previewSwatch.setCssStyles({
          backgroundColor: token.colors.accent,
        });
        previewName.setText(token.name || '未命名主题');
        const themeCss = getCustomThemeCss(token);
        const headingLabel = token.heading?.style || token.headingStyle || 'default';
        if (themeCss) {
          previewHeadingTag.removeClass('is-hidden');
          previewHeadingTag.setText('CSS 定制主题');
        } else if (headingLabel && headingLabel !== 'default') {
          previewHeadingTag.removeClass('is-hidden');
          const friendly = HEADING_STYLE_LABELS[headingLabel] || headingLabel;
          previewHeadingTag.setText(`标题风格: ${friendly}`);
        } else {
          previewHeadingTag.addClass('is-hidden');
        }

        if (syncCssEditor) {
          cssPanel.removeClass('is-hidden');
          cssTextarea.value = themeCss;
        }

        if (typeof samplePreviewEl.appendChild === 'function' && typeof document !== 'undefined') {
          const previewToken = token;
          buildCustomThemeSampleHtml(previewToken)
            .then((sampleHtml) => {
              if (currentValidToken !== previewToken) return;
              setElementHtml(samplePreviewEl, sampleHtml);
            })
            .catch(() => {
              // 预览渲染失败时不中断编辑
            });
        }
      } else {
        currentValidToken = null;
        previewCard.addClass('is-hidden');
        cssPanel.addClass('is-hidden');
      }
    };

    textarea.addEventListener('input', () => {
      if (syncingFromCss) return;
      const val = validateCustomThemeToken(textarea.value);
      if (val.valid && val.token) {
        updatePreviewCard(val.token, { syncCssEditor: true });
      } else {
        updatePreviewCard(null);
      }
    });

    cssTextarea.addEventListener('input', () => {
      const nextCss = cssTextarea.value;
      let parsedObj;
      try {
        let cleaned = textarea.value.trim();
        if (cleaned.startsWith('```')) {
          cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        }
        parsedObj = JSON.parse(cleaned);
      } catch {
        return;
      }
      if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) return;
      parsedObj.css = nextCss;
      parsedObj.rawCssOverrides = nextCss;
      syncingFromCss = true;
      textarea.value = JSON.stringify(parsedObj, null, 2);
      syncingFromCss = false;

      const updatedVal = validateCustomThemeToken(parsedObj);
      if (updatedVal.valid && updatedVal.token) {
        updatePreviewCard(updatedVal.token, { syncCssEditor: false });
      }
    });

    if (editingInitialJson) {
      textarea.value = editingInitialJson;
      editingInitialJson = '';
      const initialVal = validateCustomThemeToken(textarea.value);
      if (initialVal.valid && initialVal.token) {
        updatePreviewCard(initialVal.token, { syncCssEditor: true });
      }
    }

    // 错误信息显示区（默认隐藏）
    const errorBox = step2.createDiv({ cls: 'custom-theme-error-box is-hidden' });

    // 固定底部操作区
    const actions = footerEl.createDiv({ cls: 'custom-theme-ai-actions' });

    const cancelBtn = actions.createEl('button', { text: '返回列表' });
    cancelBtn.onclick = () => switchTab('list');

    const saveBtn = actions.createEl('button', {
      cls: 'mod-cta',
      text: editContext ? '保存修改并应用' : '校验并保存主题',
    });

    saveBtn.onclick = async () => {
      errorBox.empty();
      errorBox.addClass('is-hidden');

      const validation = validateCustomThemeToken(textarea.value);
      if (!validation.valid || !validation.token) {
        errorBox.removeClass('is-hidden');
        errorBox.createEl('strong', { text: '配置校验未通过：' });
        const list = errorBox.createEl('ul');
        validation.errors.forEach((err) => {
          list.createEl('li', { text: err });
        });
        return;
      }

      const normalized = normalizeCustomThemeToken(validation.token);
      if (editContext?.id) {
        normalized.id = editContext.id;
      }
      const existingThemes = Array.isArray(plugin.settings?.customThemes)
        ? [...plugin.settings.customThemes]
        : [];

      const matchIdx = existingThemes.findIndex((t) => t.id === normalized.id);
      if (matchIdx >= 0) {
        existingThemes[matchIdx] = normalized;
      } else {
        existingThemes.push(normalized);
      }

      plugin.settings.customThemes = existingThemes;
      plugin.settings.theme = normalized.id;
      plugin.settings.headingStyle = 'default';
      await plugin.saveSettings();

      if (typeof onThemesChanged === 'function') {
        onThemesChanged();
      }
      if (typeof onThemeApplied === 'function') {
        onThemeApplied(normalized.id);
      }

      new Notice(
        editContext
          ? `已更新并应用自定义主题「${normalized.name}」！`
          : `自定义主题「${normalized.name}」已成功保存并应用！`
      );
      switchTab('list');
    };
  }

  // 初始渲染
  renderListView();
  modal.open();
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- reason: close the scoped disable block above */
