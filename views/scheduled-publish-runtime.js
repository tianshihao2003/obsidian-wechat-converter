/*
## 核心功能

把 `services/scheduled-publish.js` 的纯编排服务接到 Obsidian 运行时：无面板渲染 Markdown、复用公众号草稿同步链路、调用 freepublish 发布/状态接口、读写插件数据。

## 输入

接收插件实例（settings / loadData / saveData / manifest）、Obsidian app（vault / metadataCache），以及可选的测试覆盖依赖。

## 输出

输出 `createScheduledPublishRuntime` 与 `resolveScheduledPublishConfig`。

## 定位

位于 views/，属于运行时接线层；定时判定、选文与持久化规则在 `services/scheduled-publish*.js`。不修改 `services/wechat-api.js`。

## 依赖

关键依赖：`./converter/clipboard.js`、`./converter/math-export.js`、`./publish-modal/publish-context.js`、`../services/scheduled-publish.js`、`../services/wechat-publish.js`、`../services/wechat-sync.js`、`../services/wechat-api.js`、`../services/scheduled-publish-store.js`。

## 维护规则

- 仅做依赖注入与视图方法复用；渲染/清洗/上传规则以现有同步链路为准。
- 运行状态写入插件数据独立键 `scheduledPublishState`，不写进 `settings.scheduledPublish`（那是配置）。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: 运行时接线层跨 Obsidian 动态 app、混合视图方法与注入适配器边界，结构由现有同步链路与测试保证 */

import { clipboardMethods } from './converter/clipboard.js';
import { mathExportMethods } from './converter/math-export.js';
import { publishContextMethods } from './publish-modal/publish-context.js';
import {
  buildRenderRuntime,
  createRenderPipelines,
  canUseNativePreviewFastPath,
  renderNativeMarkdown,
  renderObsidianTripletMarkdown,
  renderMermaidCodeBlocks,
  obsidianApi,
  toRecord,
  htmlToText,
  isRecord,
  createHtmlContainer,
  toReadableError,
} from './apple-style-view-shared.js';
import {
  createScheduledPublishService,
  normalizeScheduledPublishSettings,
} from '../services/scheduled-publish.js';
import {
  createScheduledPublishStore,
  SCHEDULED_PUBLISH_STORE_DATA_KEY,
} from '../services/scheduled-publish-store.js';
import { collectVaultArticles } from '../services/scheduled-article-selector.js';
import { submitFreepublish, getFreepublishStatus, normalizeFreepublishStatus } from '../services/wechat-publish.js';
import { createWechatSyncService } from '../services/wechat-sync.js';
import { WechatAPI } from '../services/wechat-api.js';
import { resolveSyncAccount } from '../services/sync-context.js';
import { applyActiveCustomThemeCss } from '../services/custom-theme-adapter.js';
import { compileCustomCss } from '../services/custom-css-compiler.js';
import { applyCompiledCustomCss } from '../services/custom-css-inliner.js';
import { resolveCustomCssSource } from '../services/custom-css-source.js';
import { decorateArticleWithEngagementCard } from '../services/engagement-card.js';
import { deriveNoteTitle } from '../services/path-utils.js';

/**
 * 与 core.js `simpleHash` 同算法的轻量哈希，供 Mermaid/公式缓存使用。
 * @param {string} input
 * @returns {number}
 */
function simpleHash(input) {
  const text = String(input || '');
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 33) ^ text.charCodeAt(i);
  }
  return hash >>> 0;
}

/**
 * 无面板视图：复用现有 clipboard / math / publish-context 方法。
 * @param {any} plugin
 * @param {any} app
 */
function createHeadlessView(plugin, app) {
  const view = {
    app,
    plugin,
    converter: null,
    theme: null,
    nativeRenderPipeline: null,
    currentHtml: '',
    baseRenderedHtml: null,
    lastActiveFile: null,
    scheduledActiveFile: null,
    sessionTitle: '',
    sessionDigest: '',
    sessionCoverBase64: '',
    sessionThumbMediaId: '',
    sessionDraftMediaId: '',
    sessionDraftIndex: 0,
    svgUploadCache: new Map(),
    mathDataUrlCache: new Map(),
    mathUploadCache: new Map(),
    imageUploadCache: new Map(),
    coverUploadCache: new Map(),
    videoUploadCache: new Map(),
    mermaidImageCache: new Map(),
    customCssStatus: {
      state: 'disabled',
      sourceKind: '',
      sourcePath: '',
      diagnostics: [],
      matchedRuleCount: 0,
      matchedElementCount: 0,
    },
  };
  Object.assign(view, clipboardMethods, mathExportMethods, publishContextMethods, {
    getPublishContextFile() {
      return this.scheduledActiveFile || this.app?.workspace?.getActiveFile?.() || this.lastActiveFile || null;
    },
    simpleHash(value) {
      return simpleHash(String(value || ''));
    },
  });
  return view;
}

/**
 * 按 wechat-draft 目标应用自定义主题与自定义 CSS（与 core.applyCustomCss 同口径）。
 * @param {any} plugin
 * @param {string} html
 * @returns {Promise<string>}
 */
async function applyCustomCssForDraft(plugin, html) {
  const output = applyActiveCustomThemeCss(html, plugin?.settings);
  const source = await resolveCustomCssSource(plugin);
  if (source.kind === 'disabled' || source.kind === 'empty') return output;
  if (source.diagnostics.some((item) => item.severity === 'fatal')) return output;
  const compiled = compileCustomCss(source.cssText, { sourceIdentity: source.identity });
  if (!compiled?.usable) return output;
  const result = applyCompiledCustomCss(output, compiled);
  return result.html || output;
}

/**
 * 创建定时发布运行时。
 * @param {{ plugin: any, app: any, overrides?: Record<string, any> }} options
 */
export function createScheduledPublishRuntime({ plugin, app, overrides = {} }) {
  const getSettings = async () => {
    if (typeof overrides.getSettings === 'function') return overrides.getSettings();
    return isRecord(plugin?.settings) ? plugin.settings : {};
  };

  const resolveAccount = (/** @type {string} */ accountId = '') => resolveSyncAccount({
    accounts: plugin?.settings?.wechatAccounts || [],
    selectedAccountId: accountId || '',
    defaultAccountId: plugin?.settings?.defaultAccountId || '',
  });

  const resolveProxyUrl = (/** @type {any} */ account) => String(
    account?.proxyUrl || plugin?.settings?.proxyUrl || '',
  ).trim();

  const createApi = overrides.createApi || ((/** @type {any} */ account) => new WechatAPI(
    account.appId,
    account.appSecret,
    resolveProxyUrl(account),
    plugin?.settings?.clientId || '',
  ));

  const view = createHeadlessView(plugin, app);
  /** @type {{ signature: string, ready: Promise<void> } | null} */
  let renderRuntime = null;

  async function ensureRenderReady() {
    const settings = plugin.settings;
    const signature = JSON.stringify({
      theme: settings.theme,
      themeColor: settings.themeColor,
      customColor: settings.customColor,
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      macCodeBlock: settings.macCodeBlock,
      codeLineNumber: settings.codeLineNumber,
      sidePadding: settings.sidePadding,
      showImageCaption: settings.showImageCaption,
      enableWatermark: settings.enableWatermark,
    });
    if (renderRuntime && renderRuntime.signature === signature) {
      await renderRuntime.ready;
      return;
    }
    const ready = (async () => {
      const runtime = await buildRenderRuntime({
        settings,
        app,
        adapter: app?.vault?.adapter,
        basePath: plugin?.manifest?.dir || '',
      });
      view.theme = runtime.theme;
      view.converter = runtime.converter;
      const pipelines = createRenderPipelines({
        candidateRenderer: async (markdown, context = {}) => {
          const renderContext = toRecord(context);
          const contextSettings = isRecord(renderContext.settings) ? renderContext.settings : plugin.settings;
          const sourcePath = typeof renderContext.sourcePath === 'string' ? renderContext.sourcePath : '';
          const text = String(markdown || '');
          if (canUseNativePreviewFastPath(text)) {
            return String(await renderNativeMarkdown({ converter: view.converter, markdown: text, sourcePath }) || '');
          }
          try {
            return await renderObsidianTripletMarkdown({
              app,
              converter: view.converter,
              markdown: text,
              sourcePath,
              settings: contextSettings,
              component: plugin,
              markdownRenderer: obsidianApi.MarkdownRenderer,
              mermaidCodeRenderer: renderMermaidCodeBlocks,
              rasterizeMermaid: false,
              preserveSvgStyleTags: true,
            });
          } catch (error) {
            // Obsidian MarkdownRenderer 不可用时回退到宿主转换器原生渲染
            console.warn('[scheduled-publish] triplet 渲染失败，回退原生渲染:', toReadableError(error).message);
            return String(await renderNativeMarkdown({ converter: view.converter, markdown: text, sourcePath }) || '');
          }
        },
      });
      view.nativeRenderPipeline = pipelines.nativePipeline;
    })();
    renderRuntime = { signature, ready };
    try {
      await ready;
    } catch (error) {
      renderRuntime = null;
      throw error;
    }
  }

  async function renderArticleToHtml(file, markdown) {
    if (typeof overrides.renderArticleToHtml === 'function') {
      return overrides.renderArticleToHtml({ file, markdown, view });
    }
    await ensureRenderReady();
    const rawHtml = await view.nativeRenderPipeline.renderForPreview(markdown, {
      sourcePath: file.path,
      settings: plugin.settings,
    });
    return decorateArticleWithEngagementCard(view, rawHtml);
  }

  /**
   * 草稿预处理：与 clipboard.prepareHtmlForWechatDraft 同步骤，但按 wechat-draft 目标应用自定义 CSS。
   * @param {string} html
   * @returns {Promise<string>}
   */
  async function prepareHtmlForDraftTarget(html) {
    const tempDiv = createHtmlContainer('div', html);
    if (!tempDiv) return html;
    await view.enhanceHtmlForWechatPublishing(tempDiv, { target: 'draft' });
    return applyCustomCssForDraft(plugin, String(tempDiv.innerHTML || ''));
  }

  async function syncNote({ path, accountId, existingMediaId }) {
    const account = resolveAccount(accountId);
    if (!account) throw new Error('未配置微信公众号账号');
    const file = app?.vault?.getAbstractFileByPath?.(path);
    if (!file || typeof app?.vault?.read !== 'function') {
      throw new Error(`找不到笔记文件: ${path}`);
    }
    const markdown = await app.vault.read(file);
    view.scheduledActiveFile = file;
    const baseHtml = String(await renderArticleToHtml(file, markdown));
    view.currentHtml = baseHtml;
    const publishMeta = view.getFrontmatterPublishMeta(file) || {};
    // getFrontmatterPublishMeta 已解析 vault 相对路径、笔记相对路径以及 http(s)/data:image 封面地址；
    // 若仍缺失，再接受 frontmatter.cover 的远程/data 原文作为兜底。
    if (!publishMeta.coverSrc) {
      const cacheFrontmatter = app?.metadataCache?.getFileCache?.(file)?.frontmatter;
      const rawCover = cacheFrontmatter && typeof cacheFrontmatter.cover === 'string' ? cacheFrontmatter.cover.trim() : '';
      if (/^(https?:|data:image\/)/i.test(rawCover)) publishMeta.coverSrc = rawCover;
    }
    // 默认封面：frontmatter 未指定封面且正文无图片时使用 settings.defaultCover（vault 相对/笔记相对/绝对路径解析为资源地址）
    const defaultCoverSrc = view.getDefaultCoverSrc(file) || '';
    const title = deriveNoteTitle(publishMeta.title, file.basename || file.path || path);
    const digestSource = String(publishMeta.excerpt || htmlToText(baseHtml)).replace(/\s+/g, ' ').trim();
    const digest = digestSource.substring(0, 45) || '一键同步自 Obsidian';

    const syncService = typeof overrides.createSyncService === 'function'
      ? overrides.createSyncService({ view, account })
      : createWechatSyncService({
        createApi: () => createApi(account),
        srcToBlob: (src) => view.srcToBlob(String(src || '')),
        coverUploadCache: view.coverUploadCache,
        videoUploadCache: view.videoUploadCache,
        processAllImages: (html, api, progressCallback, options) => view.processAllImages(String(html || ''), api, progressCallback, options),
        processMathFormulas: (html, api, progressCallback) => view.processMathFormulas(String(html || ''), api, progressCallback, {
          cacheNamespace: account.id || '',
          themeContext: view.buildMathCacheContext?.() || '',
          width: 800,
        }),
        prepareHtmlForDraft: async (html) => prepareHtmlForDraftTarget(String(html || '')),
        cleanHtmlForDraft: (html) => view.cleanHtmlForDraft(String(html || '')),
        cleanupConfiguredDirectory: (targetFile) => view.cleanupConfiguredDirectory(isRecord(targetFile) ? targetFile : null),
        getFirstImageFromArticle: () => view.getFirstImageFromArticle(),
      });

    const result = await syncService.syncToDraft({
      account,
      proxyUrl: resolveProxyUrl(account),
      currentHtml: baseHtml,
      activeFile: file,
      publishMeta,
      sessionTitle: title,
      sessionCoverBase64: '',
      sessionThumbMediaId: '',
      sessionDigest: digest,
      defaultCoverSrc,
      draftMediaId: existingMediaId || '',
      draftIndex: 0,
    });
    const mediaId = String(result?.mediaId || '');
    if (!mediaId) throw new Error('同步笔记未返回 media_id');
    return { mediaId };
  }

  async function publishDraft(mediaId, context = {}) {
    const account = resolveAccount(String(context.accountId || ''));
    if (!account) throw new Error('未配置微信公众号账号');
    const api = createApi(account);
    const result = await submitFreepublish(mediaId, { api });
    return { publishId: result.publishId };
  }

  async function getPublishStatus(publishId, context = {}) {
    const account = resolveAccount(String(context.accountId || ''));
    if (!account) throw new Error('未配置微信公众号账号');
    const api = createApi(account);
    const result = await getFreepublishStatus(publishId, { api });
    return normalizeFreepublishStatus(result?.raw || result);
  }

  async function listArticles() {
    return collectVaultArticles({
      getMarkdownFiles: () => (typeof app?.vault?.getMarkdownFiles === 'function' ? app.vault.getMarkdownFiles() : []),
      getFileCache: (file) => (typeof app?.metadataCache?.getFileCache === 'function' ? app.metadataCache.getFileCache(file) : null),
    });
  }

  const notify = typeof overrides.notify === 'function'
    ? overrides.notify
    : (message, level) => {
      const NoticeCtor = obsidianApi?.Notice;
      if (typeof NoticeCtor === 'function') {
        new NoticeCtor(message, level === 'error' ? 8000 : 5000);
      }
    };
  const log = typeof overrides.log === 'function'
    ? overrides.log
    : (message, detail) => {
      if (detail === undefined) console.debug(`[scheduled-publish] ${message}`);
      else console.debug(`[scheduled-publish] ${message}`, detail);
    };

  /**
   * 运行状态写入插件 data 的独立键，同时串行到 plugin._saveQueue，
   * 避免与 saveSettings 并发写盘时互相覆盖。
   */
  const storeSaveData = async (data) => {
    const write = async () => {
      let latest = {};
      try {
        latest = typeof plugin?.loadData === 'function' ? await plugin.loadData() : {};
      } catch {
        latest = {};
      }
      const base = isRecord(latest) ? { ...latest } : {};
      base[SCHEDULED_PUBLISH_STORE_DATA_KEY] = data?.[SCHEDULED_PUBLISH_STORE_DATA_KEY];
      if (typeof plugin?.saveData === 'function') await plugin.saveData(base);
    };
    const queue = plugin?._saveQueue && typeof plugin._saveQueue.then === 'function'
      ? plugin._saveQueue.then(write, write)
      : write();
    if (plugin && typeof plugin === 'object') {
      plugin._saveQueue = Promise.resolve(queue).catch(() => {});
    }
    await queue;
  };

  const store = isRecord(overrides.store) && overrides.store
    ? overrides.store
    : createScheduledPublishStore({
      loadData: async () => (typeof plugin?.loadData === 'function' ? plugin.loadData() : {}),
      saveData: storeSaveData,
      dataKey: SCHEDULED_PUBLISH_STORE_DATA_KEY,
    });

  const service = createScheduledPublishService({
    getSettings,
    store,
    listArticles,
    syncNote: overrides.syncNote || syncNote,
    publishDraft: overrides.publishDraft || publishDraft,
    getPublishStatus: overrides.getPublishStatus || getPublishStatus,
    notify,
    log,
    now: overrides.now,
    sleep: overrides.sleep,
    poll: overrides.poll,
  });

  return {
    service,
    store,
    view,
    syncNote,
    publishDraft,
    getPublishStatus,
    listArticles,
  };
}

/**
 * 解析当前插件设置中的定时发布配置（供调用方/测试复用）。
 * @param {unknown} settings
 */
export function resolveScheduledPublishConfig(settings) {
  const record = isRecord(settings) ? settings : {};
  return normalizeScheduledPublishSettings(record.scheduledPublish);
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: 结束运行时接线层动态对象边界豁免 */
