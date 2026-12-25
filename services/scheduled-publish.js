/*
定时发布编排：设置归一化、按日期选文、幂等草稿/发布、轮询状态、每日一次与 catch-up。
不依赖 Obsidian；副作用全部通过依赖注入。
维护规则：publishAttempted 落盘后自动流程绝不再次提交，只能通过 retryPublish/resetPublishAttempt 手动重试。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: 编排服务全部副作用经依赖注入，入参与返回值按结构校验并由单元测试覆盖 */

import { normalizeVaultPath } from './path-utils.js';
import {
  formatLocalDate,
  getTodayLocalDate,
  selectScheduledArticles,
  collectVaultArticles,
  articlesFromMetadataCache,
} from './scheduled-article-selector.js';
import { createScheduledPublishStore } from './scheduled-publish-store.js';

export const SCHEDULED_PUBLISH_SETTINGS_KEY = 'scheduledPublish';

export const DEFAULT_SCHEDULED_PUBLISH_SETTINGS = Object.freeze({
  enabled: false,
  dailyTime: '08:00',
  folderPaths: Object.freeze([]),
  accountId: '',
  defaultMode: 'draft',
});

export const SCHEDULED_PUBLISH_MODES = Object.freeze(['draft', 'publish']);

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {string} */
function toText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {unknown} error @returns {string} */
function toErrorMessage(error) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  if (isRecord(error) && typeof error.message === 'string' && error.message) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/**
 * 解析 HH:mm（24 小时制），无效返回 null。
 * @param {unknown} value
 * @returns {{ hours: number, minutes: number, totalMinutes: number, text: string } | null}
 */
export function parseDailyTime(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return {
    hours,
    minutes,
    totalMinutes: hours * 60 + minutes,
    text: `${pad(hours)}:${pad(minutes)}`,
  };
}

/**
 * 归一化定时发布设置。
 * @param {unknown} raw
 * @returns {{ enabled: boolean, dailyTime: string, folderPaths: string[], accountId: string, defaultMode: 'draft' | 'publish' }}
 */
export function normalizeScheduledPublishSettings(raw) {
  const src = isRecord(raw) ? raw : {};
  const folderSource = Array.isArray(src.folderPaths)
    ? src.folderPaths
    : (typeof src.folderPaths === 'string' ? [src.folderPaths] : []);
  const folderPaths = [];
  const seen = new Set();
  for (const entry of folderSource) {
    if (typeof entry !== 'string') continue;
    const normalized = normalizeVaultPath(entry);
    if (!normalized) continue;
    const key = normalized.normalize('NFC').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    folderPaths.push(normalized);
  }

  let dailyTime = DEFAULT_SCHEDULED_PUBLISH_SETTINGS.dailyTime;
  if (src.dailyTime !== undefined && src.dailyTime !== null && src.dailyTime !== '') {
    dailyTime = typeof src.dailyTime === 'string' ? src.dailyTime.trim() : '';
  }

  return {
    enabled: src.enabled === true,
    dailyTime,
    folderPaths,
    accountId: toText(src.accountId),
    defaultMode: src.defaultMode === 'publish' ? 'publish' : 'draft',
  };
}

/**
 * 从完整插件设置中解析定时发布设置（`settings.scheduledPublish`），也兼容直接传定时设置。
 * @param {unknown} settings
 */
export function resolveScheduledPublishSettings(settings) {
  if (isRecord(settings) && isRecord(settings[SCHEDULED_PUBLISH_SETTINGS_KEY])) {
    return normalizeScheduledPublishSettings(settings[SCHEDULED_PUBLISH_SETTINGS_KEY]);
  }
  if (isRecord(settings) && (
    'enabled' in settings
    || 'dailyTime' in settings
    || 'folderPaths' in settings
    || 'defaultMode' in settings
  )) {
    return normalizeScheduledPublishSettings(settings);
  }
  return normalizeScheduledPublishSettings(null);
}

/**
 * 判断当前是否应执行定时任务：启用 + 到达当日时间 + 今天尚未运行。
 * @param {{ settings?: unknown, now?: Date, lastRunDate?: string }} [input]
 */
export function evaluateScheduledRun(input = {}) {
  const settings = resolveScheduledPublishSettings(input.settings);
  const current = input.now instanceof Date ? input.now : new Date(input.now ?? Date.now());
  const today = formatLocalDate(current);
  const parsedTime = parseDailyTime(settings.dailyTime);
  const lastRunDate = toText(input.lastRunDate);
  const base = {
    today,
    scheduledTime: parsedTime ? parsedTime.text : '',
    settings,
  };
  if (!settings.enabled) return { ...base, due: false, reason: 'disabled' };
  if (!parsedTime) return { ...base, due: false, reason: 'invalid_time' };
  if (!today) return { ...base, due: false, reason: 'invalid_clock' };
  if (lastRunDate === today) return { ...base, due: false, reason: 'already_ran_today' };
  const nowMinutes = current.getHours() * 60 + current.getMinutes();
  if (nowMinutes < parsedTime.totalMinutes) return { ...base, due: false, reason: 'not_due_time' };
  return { ...base, due: true, reason: 'due' };
}

/**
 * @param {{ settings?: unknown, now?: Date, lastRunDate?: string }} [input]
 * @returns {boolean}
 */
export function shouldRunScheduledPublish(input = {}) {
  return evaluateScheduledRun(input).due;
}

/**
 * frontmatter `wechat_mode: draft|publish` 覆盖默认模式，其余值回落默认模式。
 * @param {unknown} frontmatter
 * @param {unknown} [defaultMode='draft']
 * @returns {'draft' | 'publish'}
 */
export function resolveNoteMode(frontmatter, defaultMode = 'draft') {
  const fallback = defaultMode === 'publish' ? 'publish' : 'draft';
  if (!isRecord(frontmatter)) return fallback;
  const raw = frontmatter.wechat_mode;
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (normalized === 'draft' || normalized === 'publish') return normalized;
  return fallback;
}

/**
 * @param {unknown} poll
 * @returns {{ maxAttempts: number, intervalMs: number }}
 */
function normalizePollConfig(poll) {
  if (poll === false) return { maxAttempts: 1, intervalMs: 0 };
  const src = isRecord(poll) ? poll : {};
  const maxAttempts = Number.isInteger(src.maxAttempts) && src.maxAttempts > 0 ? src.maxAttempts : 5;
  const intervalMs = Number.isFinite(src.intervalMs) && src.intervalMs >= 0 ? src.intervalMs : 5000;
  return { maxAttempts, intervalMs };
}

/** @param {number} ms */
function defaultSleep(ms) {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(resolve, ms);
    } else {
      resolve();
    }
  });
}

/**
 * @param {unknown} raw
 * @returns {{ status: 'success' | 'publishing' | 'failed' | 'unknown', articleId: string, articleUrl: string, error: string }}
 */
function normalizePublishStatusResult(raw) {
  const record = isRecord(raw) ? raw : {};
  const statusText = typeof record.status === 'string' ? record.status.trim().toLowerCase() : '';
  let status = 'unknown';
  if (statusText === 'success' || statusText === 'published' || statusText === 'succeeded') status = 'success';
  else if (statusText === 'failed' || statusText === 'fail' || statusText === 'failure') status = 'failed';
  else if (statusText === 'publishing' || statusText === 'pending' || statusText === 'submitted') status = 'publishing';
  else if (record.publish_status !== undefined && record.publish_status !== null) {
    const numeric = Number(record.publish_status);
    if (numeric === 0) status = 'success';
    else if (numeric === 1) status = 'publishing';
    else if (numeric === 2) status = 'failed';
  }

  const detail = isRecord(record.article_detail) ? record.article_detail : {};
  const detailItems = Array.isArray(detail.item) ? detail.item : [];
  const firstItem = isRecord(detailItems[0]) ? detailItems[0] : {};
  const articleId = toText(record.articleId)
    || toText(record.article_id)
    || toText(firstItem.article_id);
  const articleUrl = toText(record.articleUrl)
    || toText(record.article_url)
    || toText(firstItem.article_url);
  const error = toText(record.error)
    || toText(record.errmsg)
    || (status === 'failed' ? '微信发布失败' : '');
  return { status, articleId, articleUrl, error };
}

/**
 * 创建定时发布服务。核心不依赖 Obsidian，所有副作用通过依赖注入。
 * @param {Record<string, any>} deps
 */
export function createScheduledPublishService(deps = {}) {
  if (typeof deps.getSettings !== 'function') {
    throw new Error('createScheduledPublishService 需要注入 getSettings');
  }
  const now = typeof deps.now === 'function' ? deps.now : () => new Date();
  const sleep = typeof deps.sleep === 'function' ? deps.sleep : defaultSleep;
  const log = typeof deps.log === 'function' ? deps.log : () => {};
  const notify = typeof deps.notify === 'function' ? deps.notify : () => {};
  const store = deps.store || createScheduledPublishStore({
    loadData: deps.loadData,
    saveData: deps.saveData,
    now,
  });

  const nowIso = () => {
    const value = now();
    return value instanceof Date && !Number.isNaN(value.getTime())
      ? value.toISOString()
      : new Date().toISOString();
  };

  const logSafe = (/** @type {string} */ message, /** @type {unknown} */ detail) => {
    try {
      log(message, detail);
    } catch {
      // 日志失败不影响主流程
    }
  };
  const notifySafe = (/** @type {string} */ message, /** @type {string} */ level = 'info') => {
    try {
      notify(message, level);
    } catch {
      // 通知失败不影响主流程
    }
  };

  let running = false;

  async function loadArticles() {
    if (typeof deps.listArticles === 'function') {
      const list = await deps.listArticles();
      return Array.isArray(list) ? list : [];
    }
    if (typeof deps.getMarkdownFiles === 'function') {
      return collectVaultArticles({
        getMarkdownFiles: deps.getMarkdownFiles,
        getFileCache: deps.getFileCache,
      });
    }
    if (deps.metadataCache) {
      return articlesFromMetadataCache(deps.metadataCache);
    }
    return [];
  }

  async function pollPublishStatus(publishId, context) {
    if (typeof deps.getPublishStatus !== 'function') {
      return { status: 'unknown', articleId: '', articleUrl: '', error: '缺少 getPublishStatus 依赖' };
    }
    const config = normalizePollConfig(deps.poll);
    let last = { status: 'unknown', articleId: '', articleUrl: '', error: '' };
    for (let attempt = 1; attempt <= config.maxAttempts; attempt++) {
      try {
        const raw = await deps.getPublishStatus(publishId, {
          accountId: context.accountId,
          path: context.path,
          date: context.date,
          publishId,
        });
        last = normalizePublishStatusResult(raw);
      } catch (error) {
        last = { status: 'unknown', articleId: '', articleUrl: '', error: toErrorMessage(error) };
      }
      if (last.status === 'success' || last.status === 'failed') break;
      if (attempt < config.maxAttempts) {
        await sleep(config.intervalMs);
      }
    }
    return last;
  }

  async function persistPublishStatus(record, lastStatus, context) {
    const { path, accountId, date } = context;
    const mode = record.mode || context.mode || 'publish';
    if (lastStatus.status === 'success') {
      const updated = await store.upsertRecord({
        path,
        accountId,
        date,
        state: 'published',
        publishAttempted: true,
        publishSucceeded: true,
        succeeded: true,
        articleId: lastStatus.articleId || record.articleId || '',
        articleUrl: lastStatus.articleUrl || record.articleUrl || '',
        lastError: '',
        publishedAt: nowIso(),
        updatedAt: nowIso(),
      });
      return {
        record: updated,
        result: {
          path,
          mode,
          status: 'published',
          succeeded: true,
          mediaId: updated.mediaId,
          publishId: updated.publishId,
          articleId: updated.articleId,
          articleUrl: updated.articleUrl,
        },
      };
    }
    if (lastStatus.status === 'failed') {
      const message = lastStatus.error || '微信发布失败';
      const updated = await store.upsertRecord({
        path,
        accountId,
        date,
        state: 'publish_failed',
        publishAttempted: true,
        publishSucceeded: false,
        succeeded: false,
        articleId: lastStatus.articleId || '',
        articleUrl: lastStatus.articleUrl || '',
        lastError: message,
        updatedAt: nowIso(),
      });
      return {
        record: updated,
        result: {
          path,
          mode,
          status: 'publish_failed',
          succeeded: false,
          mediaId: updated.mediaId,
          publishId: updated.publishId,
          articleId: updated.articleId,
          articleUrl: updated.articleUrl,
          error: message,
        },
      };
    }
    const message = lastStatus.error || '发布状态未确认';
    const updated = await store.upsertRecord({
      path,
      accountId,
      date,
      state: 'publish_unknown',
      publishAttempted: true,
      publishSucceeded: false,
      succeeded: false,
      articleId: lastStatus.articleId || '',
      articleUrl: lastStatus.articleUrl || '',
      lastError: message,
      updatedAt: nowIso(),
    });
    return {
      record: updated,
      result: {
        path,
        mode,
        status: 'publish_unknown',
        succeeded: false,
        mediaId: updated.mediaId,
        publishId: updated.publishId,
        articleId: updated.articleId,
        articleUrl: updated.articleUrl,
        error: message,
      },
    };
  }

  async function processNote(file, context) {
    const { date, settings, accountId } = context;
    const path = normalizeVaultPath(typeof file.path === 'string' ? file.path : '');
    const frontmatter = isRecord(file.frontmatter) ? file.frontmatter : {};
    const mode = context.modeOverride || resolveNoteMode(frontmatter, settings.defaultMode);
    let record = await store.getRecord(path, accountId, date);

    if (record && record.publishAttempted) {
      if (record.state === 'published') {
        return {
          path,
          mode: record.mode || mode,
          status: 'published',
          succeeded: true,
          skipped: true,
          mediaId: record.mediaId,
          publishId: record.publishId,
          articleId: record.articleId,
          articleUrl: record.articleUrl,
        };
      }
      if (record.publishId && (
        record.state === 'submitting'
        || record.state === 'publishing'
        || record.state === 'publish_unknown'
      )) {
        // 已提交过发布，仅刷新状态，绝不自动重新提交
        const refreshed = await pollPublishStatus(record.publishId, { accountId, path, date });
        const persisted = await persistPublishStatus(record, refreshed, { path, accountId, date, mode: record.mode || mode });
        return persisted.result;
      }
      return {
        path,
        mode: record.mode || mode,
        status: 'needs_manual_retry',
        succeeded: false,
        skipped: true,
        mediaId: record.mediaId,
        publishId: record.publishId,
        articleId: record.articleId,
        articleUrl: record.articleUrl,
        error: record.lastError || '发布已尝试但未确认成功，需手动重试',
      };
    }

    const existingMediaId = record?.mediaId || '';
    let mediaId = existingMediaId;
    try {
      if (typeof deps.syncNote !== 'function') throw new Error('缺少 syncNote 依赖');
      const syncResult = await deps.syncNote({
        path,
        frontmatter,
        accountId,
        date,
        mode,
        settings,
        existingMediaId,
        update: Boolean(existingMediaId),
        record: record ? { ...record } : null,
      });
      const returnedMediaId = toText(syncResult?.mediaId)
        || toText(syncResult?.media_id)
        || existingMediaId;
      if (!returnedMediaId) throw new Error('同步笔记未返回 media_id');
      mediaId = returnedMediaId;
      record = await store.upsertRecord({
        path,
        accountId,
        date,
        mode,
        mediaId,
        state: mode === 'publish' ? 'draft_ready' : 'draft_done',
        attempted: true,
        succeeded: mode === 'draft',
        lastError: '',
        lastAttemptAt: nowIso(),
        updatedAt: nowIso(),
      });
    } catch (error) {
      const message = toErrorMessage(error);
      const updated = await store.upsertRecord({
        path,
        accountId,
        date,
        mode,
        mediaId,
        state: 'draft_failed',
        attempted: true,
        succeeded: false,
        lastError: message,
        lastAttemptAt: nowIso(),
        updatedAt: nowIso(),
      });
      notifySafe(`定时同步草稿失败: ${path}: ${message}`, 'error');
      logSafe('scheduled publish draft failed', { path, error: message });
      return {
        path,
        mode,
        status: 'draft_failed',
        succeeded: false,
        mediaId,
        publishId: updated.publishId || '',
        error: message,
      };
    }

    if (mode === 'draft') {
      return {
        path,
        mode,
        status: 'draft_done',
        succeeded: true,
        mediaId,
        publishId: record.publishId || '',
        articleId: record.articleId || '',
        articleUrl: record.articleUrl || '',
      };
    }

    if (typeof deps.publishDraft !== 'function') {
      const message = '缺少 publishDraft 依赖';
      await store.upsertRecord({
        path,
        accountId,
        date,
        state: 'publish_failed',
        attempted: true,
        succeeded: false,
        publishAttempted: true,
        publishSucceeded: false,
        lastError: message,
        updatedAt: nowIso(),
      });
      return { path, mode, status: 'publish_failed', succeeded: false, mediaId, error: message };
    }

    // 提交前先落盘 publishAttempted，崩溃/超时后也不会自动重提
    record = await store.upsertRecord({
      path,
      accountId,
      date,
      mode,
      state: 'submitting',
      attempted: true,
      succeeded: false,
      publishAttempted: true,
      publishSucceeded: false,
      submittedAt: nowIso(),
      lastError: '',
      lastAttemptAt: nowIso(),
      updatedAt: nowIso(),
    });

    let publishId = '';
    try {
      const submitResult = await deps.publishDraft(mediaId, {
        accountId,
        date,
        path,
        frontmatter,
        record: { ...record },
      });
      publishId = toText(submitResult?.publishId)
        || toText(submitResult?.publish_id)
        || toText(submitResult?.raw?.publish_id);
      if (!publishId) throw new Error('发布接口未返回 publish_id');
    } catch (error) {
      const message = toErrorMessage(error);
      const updated = await store.upsertRecord({
        path,
        accountId,
        date,
        state: 'publish_failed',
        publishAttempted: true,
        publishSucceeded: false,
        succeeded: false,
        lastError: message,
        updatedAt: nowIso(),
      });
      notifySafe(`定时发布提交失败: ${path}: ${message}`, 'error');
      logSafe('scheduled publish submit failed', { path, error: message });
      return {
        path,
        mode,
        status: 'publish_failed',
        succeeded: false,
        mediaId,
        publishId: updated.publishId || '',
        error: message,
      };
    }

    record = await store.upsertRecord({
      path,
      accountId,
      date,
      publishId,
      state: 'publishing',
      publishAttempted: true,
      succeeded: false,
      updatedAt: nowIso(),
    });

    const lastStatus = await pollPublishStatus(publishId, { accountId, path, date });
    const persisted = await persistPublishStatus(record, lastStatus, { path, accountId, date, mode });
    if (persisted.result.status !== 'published') {
      notifySafe(`定时发布未完成: ${path}: ${persisted.result.error || persisted.result.status}`, 'error');
      logSafe('scheduled publish not confirmed', { path, status: persisted.result.status, error: persisted.result.error });
    }
    return persisted.result;
  }

  async function executeRun(date, settings, options = {}) {
    const accountId = settings.accountId || '';
    let files = [];
    try {
      files = await loadArticles();
    } catch (error) {
      const message = toErrorMessage(error);
      logSafe('scheduled publish list failed', { error: message });
      return { ran: false, reason: 'list_failed', date, results: [], error: message };
    }
    const selected = selectScheduledArticles({ files, folderPaths: settings.folderPaths, date });
    const results = [];
    for (const file of selected) {
      try {
        const result = await processNote(file, { date, settings, accountId });
        results.push(result);
      } catch (error) {
        const message = toErrorMessage(error);
        logSafe('scheduled publish note crashed', { path: file?.path, error: message });
        results.push({
          path: normalizeVaultPath(typeof file?.path === 'string' ? file.path : ''),
          mode: resolveNoteMode(file?.frontmatter, settings.defaultMode),
          status: 'failed',
          succeeded: false,
          error: message,
        });
      }
    }
    if (options.updateLastRunDate) {
      try {
        await store.setLastRunDate(date);
      } catch (error) {
        logSafe('scheduled publish setLastRunDate failed', { error: toErrorMessage(error) });
      }
    }
    const summary = {
      total: results.length,
      succeeded: results.filter((item) => item.succeeded === true).length,
      failed: results.filter((item) => item.succeeded !== true).length,
      skipped: results.filter((item) => item.skipped === true).length,
    };
    return { ran: true, date, results, summary };
  }

  async function runScheduledIfDue() {
    if (running) return { ran: false, reason: 'already_running', results: [] };
    running = true;
    try {
      const current = now();
      const settings = resolveScheduledPublishSettings(await deps.getSettings());
      const lastRunDate = await store.getLastRunDate();
      const evaluation = evaluateScheduledRun({ settings, now: current, lastRunDate });
      if (!evaluation.due) {
        return { ran: false, reason: evaluation.reason, today: evaluation.today, results: [] };
      }
      return await executeRun(evaluation.today, settings, { updateLastRunDate: true });
    } catch (error) {
      const message = toErrorMessage(error);
      logSafe('scheduled publish run failed', { error: message });
      return { ran: false, reason: 'error', results: [], error: message };
    } finally {
      running = false;
    }
  }

  async function runNow(options = {}) {
    if (running) return { ran: false, reason: 'already_running', results: [] };
    running = true;
    try {
      const settings = resolveScheduledPublishSettings(await deps.getSettings());
      const date = typeof options.date === 'string' && options.date
        ? options.date
        : getTodayLocalDate(now());
      if (!date) return { ran: false, reason: 'invalid_date', results: [] };
      return await executeRun(date, settings, { updateLastRunDate: options.markRunDate === true });
    } catch (error) {
      const message = toErrorMessage(error);
      logSafe('scheduled publish manual run failed', { error: message });
      return { ran: false, reason: 'error', results: [], error: message };
    } finally {
      running = false;
    }
  }

  async function retryPublish(path, options = {}) {
    if (running) return { ran: false, reason: 'already_running', results: [] };
    running = true;
    try {
      const settings = resolveScheduledPublishSettings(await deps.getSettings());
      const accountId = typeof options.accountId === 'string' ? options.accountId : (settings.accountId || '');
      const date = typeof options.date === 'string' && options.date
        ? options.date
        : getTodayLocalDate(now());
      const normalizedPath = normalizeVaultPath(typeof path === 'string' ? path : '');
      const resetRecord = await store.resetPublishAttempt(normalizedPath, accountId, date);
      if (!resetRecord) return { ran: false, reason: 'record_not_found', results: [] };
      let files = [];
      try {
        files = await loadArticles();
      } catch (error) {
        logSafe('retryPublish list failed', { error: toErrorMessage(error) });
      }
      const comparable = normalizedPath.normalize('NFC').toLowerCase();
      const matched = files.find((file) => normalizeVaultPath(typeof file?.path === 'string' ? file.path : '').normalize('NFC').toLowerCase() === comparable);
      const file = matched || { path: normalizedPath, frontmatter: {} };
      const result = await processNote(file, {
        date,
        settings,
        accountId,
        modeOverride: options.mode === 'draft' ? 'draft' : 'publish',
      });
      return {
        ran: true,
        date,
        results: [result],
        summary: {
          total: 1,
          succeeded: result.succeeded === true ? 1 : 0,
          failed: result.succeeded === true ? 0 : 1,
          skipped: result.skipped === true ? 1 : 0,
        },
      };
    } catch (error) {
      const message = toErrorMessage(error);
      logSafe('retryPublish failed', { path, error: message });
      return { ran: false, reason: 'error', results: [], error: message };
    } finally {
      running = false;
    }
  }

  function startScheduler(options = {}) {
    const intervalMs = Number.isFinite(options.intervalMs) && options.intervalMs > 0
      ? options.intervalMs
      : 60000;
    const setIntervalFn = typeof options.setIntervalFn === 'function'
      ? options.setIntervalFn
      : (/** @type {() => void} */ fn, /** @type {number} */ ms) => (
        typeof window !== 'undefined' && typeof window.setInterval === 'function'
          ? window.setInterval(fn, ms)
          : null
      );
    const clearIntervalFn = typeof options.clearIntervalFn === 'function'
      ? options.clearIntervalFn
      : (/** @type {any} */ handle) => {
        if (handle !== null && handle !== undefined && typeof window !== 'undefined' && typeof window.clearInterval === 'function') {
          window.clearInterval(handle);
        }
      };
    const tick = () => {
      void runScheduledIfDue();
    };
    // 插件加载时立即补跑一次（当天已到点且尚未运行才会执行）
    tick();
    const handle = setIntervalFn(tick, intervalMs);
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      if (handle !== null && handle !== undefined) clearIntervalFn(handle);
    };
  }

  return {
    store,
    runScheduledIfDue,
    runNow,
    retryPublish,
    resetPublishAttempt: (/** @type {string} */ path, /** @type {string} */ accountId, /** @type {string} */ date) => (
      store.resetPublishAttempt(path, accountId, date)
    ),
    /** 清除今日已运行标记（lastRunDate），不改动草稿记录与 publishAttempted 语义。 */
    resetLastRunDate: () => store.setLastRunDate(''),
    startScheduler,
    isRunning: () => running,
  };
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: 结束本文件动态对象边界豁免 */
