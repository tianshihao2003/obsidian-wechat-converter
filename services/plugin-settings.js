/*
## 核心功能

归一化和维护插件设置相关的 plugin settings 能力。

## 输入

接收持久化设置、默认值、历史版本字段和用户表单输入。

## 输出

输出 `createDefaultSettings`、`normalizeLoadedSettings`（含文章图片边框开关、默认封面图与定时发布配置的归一化、迁移标记），
供入口、设置页和同步服务共享。

## 定位

位于 services/，属于设置数据层；不直接渲染 UI。

## 依赖

关键依赖：`./path-utils.js`、`./wechat-draft-cache.js`、`./theme-token-validator.js`、`./heading-style-renderer.js`、`./image-border-settings.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 services 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

import { normalizeVaultPath } from './path-utils.js';
import {
  createEmptyDraftCache,
  normalizeDraftCache,
} from './wechat-draft-cache.js';
import { normalizeCustomThemesList } from './theme-token-validator.js';
import { VALID_HEADING_STYLES } from './heading-style-renderer.js';
import {
  DEFAULT_IMAGE_BORDER_ENABLED,
  normalizeImageBorderEnabled,
} from './image-border-settings.js';
import {
  DEFAULT_SCHEDULED_PUBLISH_SETTINGS,
  SCHEDULED_PUBLISH_SETTINGS_KEY,
  normalizeScheduledPublishSettings,
} from './scheduled-publish.js';

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {Record<string, unknown>} */
function toRecord(value) {
  return isRecord(value) ? value : {};
}

/**
 * 间距微调值校验：合法值 = null/undefined（表示继承主题默认）或在 [min, max] 内的有限数字。
 * 越界 / NaN / 非数 → 重置为 null（继承主题默认）。
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @returns {number | null}
 */
function normalizeSpacingValue(value, min, max) {
  if (value === null || value === undefined) return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  if (num < min || num > max) return null;
  return num;
}

function generateFallbackId() {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

/** 文章默认封面（vault 相对路径）；设为空字符串表示禁用默认封面回退。 */
export const DEFAULT_COVER_PATH = '公众号/团子和蛋糕的文章/assets/默认封面.jpeg';

/** @returns {PluginSettingsLike} */
export function createDefaultSettings() {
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
    imageBorderEnabled: DEFAULT_IMAGE_BORDER_ENABLED,
    normalizeChinesePunctuation: true,
    wechatAccounts: [],
    defaultAccountId: '',
    proxyUrl: '',
    defaultCover: DEFAULT_COVER_PATH,
    clientId: '',
    draftCache: createEmptyDraftCache(),
    usePhoneFrame: true,
    sidePadding: 16,
    // 间距微调（全局覆盖；null = 跟随当前主题默认）
    lineHeight: null,
    paragraphGap: null,
    letterSpacing: null,
    // 两端对齐（text-align: justify）。默认开启：这是 2.5.5 起延续至今的既有观感
    // （主题里 p / section 一直硬编码 justify），关掉会让正文变成普通左对齐，
    // 实测观感差异明显。仅当用户明确关闭时才输出 text-align: left。
    // 独立于主题——切主题不重置（它是排版意图，不是主题风格）。
    justifyText: true,
    coloredHeader: false,
    cleanupAfterSync: false,
    cleanupUseSystemTrash: true,
    cleanupDirTemplate: '',
    // 自定义 CSS（Phase 1）
    enableCustomCss: false,
    customCss: '',
    customCssNote: '',
    // 文章末尾互动三连卡（Opt-in，默认关闭）
    enableEngagementCard: false,
    engagementCtaText: '',
    // 自定义主题 Token 预设库（Phase 2）
    customThemes: [],
    // 标题分节样式扩展（Phase 3）
    headingStyle: 'default',
    // 动态 Frontmatter 变量插值（Phase 3，默认开启）
    enableFrontmatterInterpolation: true,
    wechatAppId: '',
    wechatAppSecret: '',
    // 定时发布配置（默认关闭；字段归一化由 scheduled-publish.js 负责）
    [SCHEDULED_PUBLISH_SETTINGS_KEY]: {
      ...DEFAULT_SCHEDULED_PUBLISH_SETTINGS,
      folderPaths: [],
    },
  };
}

/**
 * @param {unknown} loadedData
 * @param {{ generateId?: () => string }} [options]
 * @returns {{ settings: PluginSettingsLike, didMigrate: boolean }}
 */
export function normalizeLoadedSettings(loadedData, options = {}) {
  const data = toRecord(loadedData);
  const settings = Object.assign(createDefaultSettings(), data);
  const generateId = typeof options.generateId === 'function'
    ? options.generateId
    : generateFallbackId;
  const isVirginInstall = Boolean(options.isVirginInstall);
  let didMigrate = false;

  if (!settings.clientId) {
    settings.clientId = `wp_dev_${generateId()}`;
    if (!isVirginInstall && isRecord(loadedData) && Object.keys(loadedData).length > 0) {
      didMigrate = true;
    }
  }

  const normalizedDraftCache = normalizeDraftCache(settings.draftCache);
  settings.draftCache = normalizedDraftCache.cache;
  if (normalizedDraftCache.changed) {
    didMigrate = true;
  }

  if (!Array.isArray(settings.wechatAccounts)) {
    settings.wechatAccounts = [];
    didMigrate = true;
  }

  if (settings.wechatAppId && settings.wechatAccounts.length === 0) {
    const migratedAccount = {
      id: 'wx_legacy_primary',
      name: '我的公众号',
      appId: String(settings.wechatAppId || ''),
      appSecret: String(settings.wechatAppSecret || ''),
    };
    settings.wechatAccounts.push(migratedAccount);
    settings.defaultAccountId = migratedAccount.id;
    settings.wechatAppId = '';
    settings.wechatAppSecret = '';
    didMigrate = true;
    console.debug('[设置迁移] 已将旧账号配置迁移到新格式');
  }

  settings.wechatAccounts = settings.wechatAccounts.map((account) => {
    if (!isRecord(account)) {
      didMigrate = true;
      return { id: '', name: '', appId: '', appSecret: '' };
    }
    const nextAccount = { ...account };
    let changed = false;

    if (Object.prototype.hasOwnProperty.call(nextAccount, 'enableOriginal')) {
      delete nextAccount.enableOriginal;
      changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(nextAccount, 'allowReprint')) {
      delete nextAccount.allowReprint;
      changed = true;
    }

    if (changed) {
      didMigrate = true;
    }
    return nextAccount;
  });

  const currentTemplate = normalizeVaultPath(settings.cleanupDirTemplate || '');
  const legacyRootDir = normalizeVaultPath(settings.cleanupRootDir || '');
  const legacyTarget = settings.cleanupTarget;

  if (!currentTemplate && legacyRootDir && legacyTarget === 'folder') {
    settings.cleanupDirTemplate = `${legacyRootDir}/{{note}}_img`;
    didMigrate = true;
    console.debug('[设置迁移] 已将旧清理配置迁移为目录模板 cleanupDirTemplate');
  }

  if (Object.prototype.hasOwnProperty.call(settings, 'cleanupRootDir')) {
    delete settings.cleanupRootDir;
    didMigrate = true;
  }
  if (Object.prototype.hasOwnProperty.call(settings, 'cleanupTarget')) {
    delete settings.cleanupTarget;
    didMigrate = true;
  }

  // 间距微调：越界 / 非数 → 回退继承（null）
  settings.lineHeight = normalizeSpacingValue(settings.lineHeight, 1.4, 2.2);
  settings.paragraphGap = normalizeSpacingValue(settings.paragraphGap, 8, 40);
  settings.letterSpacing = normalizeSpacingValue(settings.letterSpacing, 0, 2);
  // 两端对齐：只有显式 false 才关闭；缺键的旧数据一律按默认「开启」处理。
  // 注意不能写成 `=== true`：那会让缺键的旧数据落到 false，而 2.11.2 之前
  // 主题是硬编码 justify 的，等于凭空改变了老用户的正文观感。
  settings.justifyText = settings.justifyText !== false;

  // 文章末尾互动三连卡（默认关闭）
  settings.enableEngagementCard = Boolean(settings.enableEngagementCard);
  settings.engagementCtaText = typeof settings.engagementCtaText === 'string'
    ? settings.engagementCtaText.trim()
    : '';

  // 默认封面图：vault 相对路径；空字符串合法（表示禁用默认封面回退）。
  const rawDefaultCover = settings.defaultCover;
  const normalizedDefaultCover = typeof rawDefaultCover === 'string'
    ? normalizeVaultPath(rawDefaultCover)
    : '';
  if (typeof rawDefaultCover === 'string' && rawDefaultCover !== normalizedDefaultCover) {
    didMigrate = true;
  }
  settings.defaultCover = normalizedDefaultCover;

  // 自定义主题 Token 预设库（Phase 2）
  settings.customThemes = normalizeCustomThemesList(settings.customThemes);

  // 标题分节样式扩展与动态变量插值（Phase 3）
  settings.headingStyle = typeof settings.headingStyle === 'string' && VALID_HEADING_STYLES.includes(/** @type {any} */ (settings.headingStyle))
    ? settings.headingStyle
    : 'default';
  settings.enableFrontmatterInterpolation = settings.enableFrontmatterInterpolation !== false;

  // 定时发布配置：未配置时保留默认值且不触发迁移写盘；已有值时归一化，仅在字段被改写时标记迁移。
  const rawScheduled = isRecord(settings[SCHEDULED_PUBLISH_SETTINGS_KEY])
    ? settings[SCHEDULED_PUBLISH_SETTINGS_KEY]
    : null;
  const normalizedScheduled = normalizeScheduledPublishSettings(rawScheduled);
  if (rawScheduled && JSON.stringify(rawScheduled) !== JSON.stringify(normalizedScheduled)) {
    didMigrate = true;
  }
  settings[SCHEDULED_PUBLISH_SETTINGS_KEY] = normalizedScheduled;

  // 图片边框默认关闭；只有显式 true 才开启，避免旧配置阻断文章渲染。
  const normalizedImageBorderEnabled = normalizeImageBorderEnabled(settings.imageBorderEnabled);
  if (
    settings.imageBorderEnabled !== undefined
    && settings.imageBorderEnabled !== normalizedImageBorderEnabled
  ) {
    didMigrate = true;
  }
  settings.imageBorderEnabled = normalizedImageBorderEnabled;

  const deprecatedRenderKeys = [
    'useTripletPipeline',
    'tripletFallbackToPhase2',
    'enforceTripletParity',
    'tripletParityMaxLengthDelta',
    'tripletParityMaxSegmentCount',
    'tripletParityVerboseLog',
    'useNativePipeline',
    'enableLegacyFallback',
    'enforceNativeParity',
  ];
  for (const key of deprecatedRenderKeys) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) {
      delete settings[key];
      didMigrate = true;
    }
  }

  return { settings, didMigrate: isVirginInstall ? false : didMigrate };
}
