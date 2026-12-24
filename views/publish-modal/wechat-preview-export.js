/*
## 核心功能

实现发布弹窗中的 wechat preview export 交互能力。

## 输入

接收视图状态、账号设置、文章元数据、同步结果和用户在弹窗中的操作。

## 输出

输出 `wechatPreviewExportMethods`，用于微信公众号草稿同步流程的 UI 编排。

## 定位

位于 views/publish-modal/，负责发布弹窗 UI 层；API 调用委托 services/。

## 依赖

关键依赖：`../apple-style-view-shared.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 views/publish-modal 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

import {
  Notice,
  getActiveDocumentCompat,
} from '../apple-style-view-shared.js';

/**
 * @typedef {{
 *   _activeSettingsTab?: string,
 *   containerEl?: unknown,
 *   display?: () => void,
 * }} InternalSettingsTabLike
 */

/** @type {WechatPreviewExportMethodsContract & ThisType<AppleStyleViewContract>} */
const wechatPreviewExportMethods = {
/**
 * 返回当前可导出的文章 HTML（基础渲染结果）。
 * @param {{ target?: 'wechat-copy'|'wechat-draft' }} [options]
 */
resolveArticleHtmlSource(options = {}) {
  const { target } = options;
  const resolvedTarget = target || 'wechat-copy';
  if (!['wechat-copy', 'wechat-draft'].includes(resolvedTarget)) {
    return null;
  }
  if (!this.baseRenderedHtml) return null;
  return {
    html: this.baseRenderedHtml,
    sourceKind: 'base',
  };
}
,

getCurrentExportHtml() {
  return this.resolveArticleHtmlSource({ target: 'wechat-copy' })?.html || null;
}
,

/**
 * @param {{ tab?: string } | string} [options]
 */
openPluginSettings(options = {}) {
  const settingApi = this.app?.setting;
  if (!settingApi || typeof settingApi.open !== 'function') return false;

  const requestedTab = typeof options === 'string'
    ? options
    : (typeof options?.tab === 'string' ? options.tab : '');
  const plugin = /** @type {{ _settingsTab?: InternalSettingsTabLike } | null | undefined} */ (
    /** @type {unknown} */ (this.plugin)
  );
  const settingsTab = plugin?._settingsTab;
  if (requestedTab && settingsTab && typeof settingsTab === 'object') {
    settingsTab._activeSettingsTab = requestedTab;
  }

  settingApi.open();
  const tabId = this.plugin?.manifest?.id || 'wechat-converter';
  if (typeof settingApi.openTabById === 'function') {
    settingApi.openTabById(tabId);
  }
  if (
    requestedTab
    && settingsTab
    && typeof settingsTab.display === 'function'
    && settingsTab.containerEl
  ) {
    settingsTab.display();
  }
  return true;
}
,

openExternalUrl(url, options = {}) {
  const target = String(url || '').trim();
  const allowExtensionUrls = options?.allowExtensionUrls === true;
  const isHttpUrl = /^https?:\/\//i.test(target);
  const isExtensionUrl = /^(chrome|edge|brave|moz)-extension:\/\//i.test(target);
  if (!isHttpUrl && !(allowExtensionUrls && isExtensionUrl)) {
    new Notice('草稿链接不可用');
    return false;
  }

  if (typeof window !== 'undefined') {
    try {
      const activeDoc = getActiveDocumentCompat();
      if (!activeDoc) return false;
      const a = activeDoc.createElement('a');
      a.href = target;
      a.target = '_blank';
      a.click();
      return true;
    } catch {
      if (typeof window.open === 'function') {
        window.open(target, '_blank', 'noopener');
        return true;
      }
    }
  }

  new Notice('无法打开草稿链接，请在浏览器插件中查看同步结果');
  return false;
}
,

};

export { wechatPreviewExportMethods };
