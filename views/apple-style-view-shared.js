/*
## 核心功能

实现 Obsidian 插件视图层的 apple style view shared 能力。

## 输入

接收 Obsidian ItemView/PluginSettingTab 生命周期、插件实例、用户事件和服务层结果。

## 输出

输出 `createRenderPipelines`、`buildRenderRuntime`、Markdown 上下文解析器、`normalizeVaultPath`、`isAbsolutePathLike`、`renderObsidianTripletMarkdown`、`canUseNativePreviewFastPath`、`renderNativeMarkdown`、`convertRenderedMermaidDiagramsToImages`、`renderMermaidCodeBlocks`，用于组装主视图、状态栏或共享视图方法。

## 定位

位于 views/，是 UI 编排层；复杂业务规则应委托 converter.js 或 services/。

## 依赖

关键依赖：`../services/render-pipeline.js`、`../services/dependency-loader.js`、`../services/markdown-source.js`、`../services/path-utils.js`、`../services/obsidian-triplet-renderer.js`、`../services/native-renderer.js`、`../services/rendered-mermaid.js`、`../services/wechat-sync.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 views 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/


export {
  createRenderPipelines,
} from '../services/render-pipeline.js';
export {
  buildRenderRuntime,
} from '../services/dependency-loader.js';
export {
  getMarkdownViewFromLeaf,
  isMarkdownFile,
  resolveMarkdownContext,
  resolveMarkdownSource,
} from '../services/markdown-source.js';
export {
  normalizeVaultPath,
  isAbsolutePathLike,
} from '../services/path-utils.js';
export {
  renderObsidianTripletMarkdown,
} from '../services/obsidian-triplet-renderer.js';
export {
  canUseNativePreviewFastPath,
  renderNativeMarkdown,
} from '../services/native-renderer.js';
export {
  convertRenderedMermaidDiagramsToImages,
  renderMermaidCodeBlocks,
} from '../services/rendered-mermaid.js';
export {
  createWechatSyncService,
} from '../services/wechat-sync.js';
export {
  resolveSyncAccount,
  toSyncFriendlyMessage,
  isOfficialProxyUrl,
} from '../services/sync-context.js';
export {
  createEmptyDraftCache,
  normalizeDraftCache,
  getDraftAssociation,
  setDraftAssociation,
  clearDraftAssociation,
} from '../services/wechat-draft-cache.js';
export {
  processAllImages as processAllImagesService,
  processMathFormulas as processMathFormulasService,
} from '../services/wechat-media.js';
export {
  cleanHtmlForDraft as cleanHtmlForDraftService,
} from '../services/wechat-html-cleaner.js';
export {
  rasterizeSvgToPngBlob,
} from '../services/svg-rasterizer.js';
export {
  createObsidianFetchAdapter,
} from '../services/obsidian-fetch-adapter.js';
export {
  stripMarkdownFrontmatter,
} from '../services/markdown-utils.js';
export {
  mapAppUrlImagesToAssetUrls,
} from '../services/article-image-assets.js';
export {
  createHtmlContainer,
  getActiveDocument,
  getActiveWindowValue,
  htmlToText,
  setElementHtml,
} from '../services/dom-utils.js';
export {
  renderAboutSettingsTab,
} from './settings/about-tab.js';
export {
  WechatAPI,
} from '../services/wechat-api.js';
export {
  loadCommonJsDependency,
  obsidianApi,
  Plugin,
  MarkdownView,
  ItemView,
  Notice,
  Platform,
  PluginSettingTab,
  Setting,
  getObsidianModalClass,
  createObsidianModal,
  getObsidianSetIcon,
  attachIcon,
  getObsidianRequestUrl,
  getObsidianRequest,
} from '../services/obsidian-compat.js';
export {
  LEGACY_SETTING_RENDER_KEY,
  revealLeafCompat,
  getPluginSettings,
  setPluginSettings,
  syncInPlace,
  setDestructiveButtonCompat,
  refreshSettingTabCompat,
  isMobileClient as isMobileClientBase,
  generateId,
} from './shared/view-state-utils.js';
export {
  getActiveDocumentCompat,
  createFallbackSvgElement,
  getAppleThemeApi,
  getValueElementFromEvent,
  getEventTargetValue,
  toImageElements,
  isElementLike,
  removeElementClass,
} from './shared/view-dom-helpers.js';
export {
  toReadableError,
} from '../services/readable-error.js';
export {
  isRecord,
  toRecord,
  toOptionalText,
  toOptionalNumber,
  parseJsonRecord,
} from '../services/record-utils.js';
export {
  normalizeRequestUrlResponse,
  getResponseJsonRecord,
  getProxyErrorMessage,
  createProxyError,
} from '../services/request-utils.js';
export {
  formatWechatApiError,
  hasWechatUploadResult,
} from '../services/wechat-api-utils.js';
export {
  readBlobAsBase64Payload,
  dataUrlToBlob,
  bufferFromBinary,
  inferLocalImageMimeType,
  safeDecodeUriText,
  getFileUrlLocalPath,
  isCapacitorFileResourceUrl,
  getVaultAdapterBasePath,
  normalizeAbsoluteLocalPath,
  getVaultRelativePathFromLocalPath,
  getVaultDirnameFromPath,
  resolveVaultImageFile,
  resolveVaultResourceSrc,
} from '../services/image-source-utils.js';
export {
  APPLE_STYLE_VIEW,
  APPLE_STYLE_VIEW_TITLE,
  PLACEHOLDER_ICON_DATA_URL,
  GITHUB_REPOSITORY_URL,
  WECHAT_IP_WHITELIST_GUIDE_URL,
  MAX_ACCOUNTS,
  DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS,
} from './shared/view-constants.js';
export {
  IMAGE_SWIPE_COMMAND_COPY,
  getObsidianLocale,
  isChineseObsidianLocale,
  getImageSwipeCommandCopy,
  quoteLinesForImageSwipeCallout,
  createImageSwipeCalloutMarkdown,
} from '../services/image-swipe-callout.js';
export {
  createDefaultSettings as createDefaultSettingsObject,
} from '../services/plugin-settings.js';
export {
  sleep,
  pMap,
} from '../services/concurrency.js';

import { Platform } from '../services/obsidian-compat.js';
import { createDefaultSettings } from '../services/plugin-settings.js';
import { DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS } from './shared/view-constants.js';
import { isMobileClient as isMobileClientBase } from './shared/view-state-utils.js';

const DEFAULT_SETTINGS = createDefaultSettings();

/**
 * @param {{ contentSourceUrl?: unknown, openComment?: unknown, onlyFansCanComment?: unknown } | null} [account=null]
 * @returns {{ contentSourceUrl: string, openComment: boolean, onlyFansCanComment: boolean }}
 */
function getWechatAccountPublishOptions(account = null) {
  return {
    contentSourceUrl: typeof account?.contentSourceUrl === 'string'
      ? account.contentSourceUrl
      : DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS.contentSourceUrl,
    openComment: typeof account?.openComment === 'boolean'
      ? account.openComment
      : DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS.openComment,
    onlyFansCanComment: typeof account?.onlyFansCanComment === 'boolean'
      ? account.onlyFansCanComment
      : DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS.onlyFansCanComment,
  };
}

/**
 * @param {{ contentSourceUrl?: unknown, openComment?: unknown, onlyFansCanComment?: unknown }} [values={}]
 * @returns {{ contentSourceUrl: string, openComment: boolean, onlyFansCanComment: boolean }}
 */
function normalizeWechatAccountPublishOptions(values = {}) {
  const contentSourceUrl = typeof values.contentSourceUrl === 'string'
    ? values.contentSourceUrl.trim()
    : '';
  const openComment = !!values.openComment;
  return {
    contentSourceUrl,
    openComment,
    onlyFansCanComment: openComment && !!values.onlyFansCanComment,
  };
}

/**
 * @param {{ isMobile?: boolean } | null | undefined} app
 * @returns {boolean}
 */
function isMobileClient(app) {
  return isMobileClientBase(app, Platform);
}

export {
  transformVideosForClipboard,
} from '../services/wechat-video.js';
export {
  writeClipboardText,
} from './shared/clipboard.js';
export {
  fetchCurrentPublicIp,
} from '../services/public-ip.js';

export {
  DEFAULT_SETTINGS,
  getWechatAccountPublishOptions,
  normalizeWechatAccountPublishOptions,
  isMobileClient,
};

