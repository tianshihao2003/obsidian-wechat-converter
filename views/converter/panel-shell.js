/*
## 核心功能

实现转换器悬浮面板、滚动边界与文章模式工具栏。

## 输入

接收 AppleStyleView 实例状态、活动笔记、渲染结果和用户交互事件。

## 输出

输出 `panelShellMethods`，由 AppleStyleView 统一组装。

## 定位

位于 views/converter/，只处理视图壳层状态，不创建具体设置控件。

## 依赖

关键依赖：`../apple-style-view-shared.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查所属目录 README 是否仍准确。
- 保持现有 AppleStyleView 方法签名与 this 语义，业务规则优先委托 services/。
*/

import {
  isElementLike,
  removeElementClass,
} from '../apple-style-view-shared.js';

/** @type {PanelShellMethodsContract & ThisType<AppleStyleViewContract>} */
export const panelShellMethods = {
resetSettingsPanelViewState() {
  const advancedOptions = this.settingsAdvancedOptions || this.settingsOverlay?.querySelector('.apple-settings-details');
  if (advancedOptions) advancedOptions.open = false;
  if (this.settingsSpacingGroup) this.settingsSpacingGroup.open = false;

  const scrollTargets = [
    this.settingsOverlay,
    this.settingsArea,
    this.settingsAdvancedArea,
  ].filter(Boolean);

  const resetScroll = () => {
    scrollTargets.forEach((target) => {
      target.scrollTop = 0;
    });
  };

  resetScroll();
  if (typeof requestAnimationFrame === 'function') {
    window.requestAnimationFrame(resetScroll);
  }
}
,

togglePanel(overlay, button, onOpen) {
  if (!overlay || !button) return;
  const willOpen = !overlay.classList.contains('visible');
  this.closeTransientPanels();
  if (willOpen) {
    overlay.classList.add('visible');
    button.classList.add('active');
    if (typeof onOpen === 'function') onOpen();
  }
}
,

canScrollElementInDirection(element, deltaY) {
  if (!element) return false;
  const maxScroll = Math.max(0, (element.scrollHeight || 0) - (element.clientHeight || 0));
  if (maxScroll <= 0) return false;
  if (deltaY < 0) return (element.scrollTop || 0) > 0;
  if (deltaY > 0) return (element.scrollTop || 0) < maxScroll - 1;
  return true;
}
,

attachOverlayScrollGuard(overlay, nestedSelectors = []) {
  if (!overlay || overlay.__appleScrollGuardAttached) return;
  const normalizedSelectors = Array.isArray(nestedSelectors)
    ? nestedSelectors.filter(Boolean)
    : [];

  /** @param {WheelEvent} event */
  const handleWheel = (event) => {
    if (!overlay.classList.contains('visible')) return;
    const target = isElementLike(event.target) ? event.target : null;
    const nestedScrollable = /** @type {Element | null} */ (target
      ? normalizedSelectors
        .map((selector) => target.closest(selector))
        .find(Boolean)
      : null);
    const activeScrollable = nestedScrollable || overlay;

    if (!this.canScrollElementInDirection(activeScrollable, event.deltaY)) {
      event.preventDefault();
    }
    event.stopPropagation();
  };

  /** @param {TouchEvent} event */
  const handleTouchMove = (event) => {
    if (!overlay.classList.contains('visible')) return;
    event.stopPropagation();
  };

  overlay.addEventListener('wheel', handleWheel, { passive: false });
  overlay.addEventListener('touchmove', handleTouchMove, { passive: false });
  overlay.__appleScrollGuardAttached = true;
}
,

closeTransientPanels() {
  removeElementClass(this.settingsOverlay, 'visible');
  removeElementClass(this.settingsBtn, 'active');
}
,

toggleSettingsPanel() {
  this.togglePanel(this.settingsOverlay, this.settingsBtn, () => this.resetSettingsPanelViewState());
}
,

/**
 * 在预览区渲染可见的错误面板（只读诊断，不影响导出链路）。
 * @param {string} label 模式名
 * @param {Error} error 渲染错误
 */
showModeRenderFailure(label, error) {
  this.setPreviewLoading?.(false);
  if (!this.previewContainer) return;
  this.previewContainer.empty();
  const failure = this.previewContainer.createEl('div', { cls: 'icard-preview-empty is-failure' });
  failure.createEl('div', {
    cls: 'icard-preview-empty-title',
    text: `${label}模式渲染失败`,
  });
  failure.createEl('div', {
    cls: 'icard-preview-empty-desc',
    text: error.message || String(error),
  });
  failure.createEl('div', {
    cls: 'icard-preview-empty-desc',
    text: '请打开开发者控制台（Ctrl/Cmd+Shift+I），把 [wechat-converter] 开头的红色输出发给开发者。',
  });
}
,

/** 文章模式下的操作按钮显隐（单一事实来源）。 */
applyModeActionVisibility() {
  /** @param {unknown} btn @param {boolean} visible */
  const setVisible = (btn, visible) => {
    if (btn && typeof btn === 'object' && 'classList' in /** @type {Element} */ (btn)) {
      const el = /** @type {HTMLElement} */ (btn);
      el.classList.toggle('hidden', !visible);
      if ('hidden' in el) {
        el.hidden = !visible;
      }
    }
  };
  setVisible(this.copyBtn, true);
  setVisible(this.settingsBtn, true);
  setVisible(this.publishBtn, true);
  this.updateSettingsButtonLabel();
  this.updatePublishButtonLabel();
}
,

/** 设置按钮 tooltip/aria-label。 */
updateSettingsButtonLabel() {
  const btn = /** @type {unknown} */ (this.settingsBtn);
  if (!btn || typeof btn !== 'object' || !('setAttribute' in btn)) return;
  const el = /** @type {Element} */ (btn);
  el.setAttribute('aria-label', '公众号排版样式设置');
}
,

/** 发布按钮 tooltip/aria-label。 */
updatePublishButtonLabel() {
  const btn = /** @type {unknown} */ (this.publishBtn);
  if (!btn || typeof btn !== 'object' || !('setAttribute' in btn)) return;
  const el = /** @type {Element} */ (btn);
  el.setAttribute('aria-label', '创建微信公众号草稿');
  el.setAttribute('title', '发到公众号草稿');
}
,
};
