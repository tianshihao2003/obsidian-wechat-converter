/*
## 核心功能

持久化定时发布记录：按 `path + accountId + date` 保存草稿/发布状态、错误与幂等标记。

## 输入

接收注入的插件数据读写接口 `loadData` / `saveData`（写入插件 data 的 `scheduledPublish` 字段）。

## 输出

输出 `SCHEDULED_PUBLISH_DATA_KEY`、`SCHEDULED_PUBLISH_STORE_DATA_KEY`、`SCHEDULED_PUBLISH_STORE_VERSION`、`buildScheduledPublishRecordKey`、`normalizeScheduledPublishState`、`createScheduledPublishStore`。

## 定位

位于 services/，属于定时发布持久化层；不写 frontmatter，不直接依赖 Obsidian。

## 依赖

关键依赖：`./path-utils.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
- 记录一旦写入 `publishAttempted: true`，只能通过 `resetPublishAttempt` 手动清除。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment -- reason: 持久化记录字段来自注入式 loadData 的未知 JSON，合并后由 normalizeScheduledPublishRecord 归一化 */

import { normalizeVaultPath } from './path-utils.js';

export const SCHEDULED_PUBLISH_DATA_KEY = 'scheduledPublish';
/** 插件集成层使用的独立运行状态键，避免与 settings.scheduledPublish 配置互相覆盖 */
export const SCHEDULED_PUBLISH_STORE_DATA_KEY = 'scheduledPublishState';
export const SCHEDULED_PUBLISH_STORE_VERSION = 1;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {string} */
function toText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {unknown} value @returns {string} */
function toIsoTimestamp(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value).toISOString();
  }
  return '';
}

/** @param {unknown} value @returns {boolean} */
function isYmdDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(year, month - 1, day);
  return check.getFullYear() === year && check.getMonth() === month - 1 && check.getDate() === day;
}

/**
 * @param {unknown} path
 * @param {unknown} accountId
 * @param {unknown} date
 * @returns {string}
 */
export function buildScheduledPublishRecordKey(path, accountId, date) {
  const normalizedPath = normalizeVaultPath(typeof path === 'string' ? path : '');
  const normalizedAccountId = toText(accountId);
  const normalizedDate = toText(date);
  if (!normalizedPath || !normalizedDate) return '';
  return `${normalizedDate}|${normalizedAccountId}|${normalizedPath}`;
}

/**
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function normalizeScheduledPublishRecord(raw) {
  if (!isRecord(raw)) return null;
  const path = normalizeVaultPath(typeof raw.path === 'string' ? raw.path : '');
  const date = toText(raw.date);
  if (!path || !isYmdDate(date)) return null;
  const accountId = toText(raw.accountId);
  const mode = raw.mode === 'publish' ? 'publish' : 'draft';
  return {
    path,
    accountId,
    date,
    mode,
    mediaId: toText(raw.mediaId) || toText(raw.media_id),
    publishId: toText(raw.publishId) || toText(raw.publish_id),
    articleId: toText(raw.articleId) || toText(raw.article_id),
    articleUrl: toText(raw.articleUrl) || toText(raw.article_url),
    state: toText(raw.state) || 'pending',
    lastError: toText(raw.lastError),
    attempted: raw.attempted === true,
    succeeded: raw.succeeded === true,
    publishAttempted: raw.publishAttempted === true || raw.publish_attempted === true,
    publishSucceeded: raw.publishSucceeded === true,
    createdAt: toIsoTimestamp(raw.createdAt),
    updatedAt: toIsoTimestamp(raw.updatedAt),
    lastAttemptAt: toIsoTimestamp(raw.lastAttemptAt),
    submittedAt: toIsoTimestamp(raw.submittedAt),
    publishedAt: toIsoTimestamp(raw.publishedAt),
  };
}

/**
 * @param {unknown} rawState
 * @returns {{ version: number, lastRunDate: string, records: Record<string, Record<string, any>> }}
 */
export function normalizeScheduledPublishState(rawState) {
  const state = {
    version: SCHEDULED_PUBLISH_STORE_VERSION,
    lastRunDate: '',
    records: /** @type {Record<string, Record<string, any>>} */ ({}),
  };
  if (!isRecord(rawState)) return state;
  const lastRunDate = toText(rawState.lastRunDate);
  state.lastRunDate = isYmdDate(lastRunDate) ? lastRunDate : '';
  const rawRecords = isRecord(rawState.records) ? rawState.records : {};
  for (const rawRecord of Object.values(rawRecords)) {
    const record = normalizeScheduledPublishRecord(rawRecord);
    if (!record) continue;
    const key = buildScheduledPublishRecordKey(record.path, record.accountId, record.date);
    if (!key) continue;
    state.records[key] = record;
  }
  return state;
}

/**
 * @param {Record<string, any>} record
 * @returns {Record<string, any>}
 */
function cloneRecord(record) {
  return { ...record };
}

/**
 * 注入式存储：读写插件 data 中 `scheduledPublish` 字段。
 * @param {{
 *   loadData: () => Promise<unknown> | unknown,
 *   saveData: (data: any) => Promise<void> | void,
 *   dataKey?: string,
 *   now?: () => Date,
 * }} deps
 */
export function createScheduledPublishStore(deps = /** @type {any} */ ({})) {
  const { loadData, saveData } = deps;
  if (typeof loadData !== 'function' || typeof saveData !== 'function') {
    throw new Error('createScheduledPublishStore 需要注入 loadData 与 saveData');
  }
  const dataKey = typeof deps.dataKey === 'string' && deps.dataKey.trim()
    ? deps.dataKey.trim()
    : SCHEDULED_PUBLISH_DATA_KEY;
  const now = typeof deps.now === 'function' ? deps.now : () => new Date();
  const nowIso = () => {
    const value = now();
    return value instanceof Date && !Number.isNaN(value.getTime())
      ? value.toISOString()
      : new Date().toISOString();
  };

  async function readPluginData() {
    const raw = await loadData();
    return isRecord(raw) ? { ...raw } : {};
  }

  async function readState() {
    const data = await readPluginData();
    return normalizeScheduledPublishState(data[dataKey]);
  }

  async function writeState(state) {
    const data = await readPluginData();
    const normalized = normalizeScheduledPublishState(state);
    data[dataKey] = normalized;
    await saveData(data);
    return normalized;
  }

  return {
    dataKey,

    async loadState() {
      return readState();
    },

    async getLastRunDate() {
      const state = await readState();
      return state.lastRunDate;
    },

    async setLastRunDate(date) {
      const state = await readState();
      state.lastRunDate = isYmdDate(date) ? date : '';
      await writeState(state);
      return state.lastRunDate;
    },

    /**
     * @param {string} path
     * @param {string} [accountId='']
     * @param {string} date
     */
    async getRecord(path, accountId = '', date) {
      const key = buildScheduledPublishRecordKey(path, accountId, date);
      if (!key) return null;
      const state = await readState();
      const record = state.records[key];
      return record ? cloneRecord(record) : null;
    },

    /**
     * 按 path/accountId/date 合并写入记录字段。
     * @param {Record<string, any>} patch
     */
    async upsertRecord(patch) {
      if (!isRecord(patch)) throw new Error('upsertRecord 需要记录对象');
      const state = await readState();
      const date = toText(patch.date);
      const path = normalizeVaultPath(typeof patch.path === 'string' ? patch.path : '');
      if (!path || !isYmdDate(date)) {
        throw new Error('upsertRecord 需要合法的 path 与 date (YYYY-MM-DD)');
      }
      const existingKey = buildScheduledPublishRecordKey(path, typeof patch.accountId === 'string' ? patch.accountId : '', date);
      const existing = state.records[existingKey] || null;
      const accountId = typeof patch.accountId === 'string'
        ? patch.accountId.trim()
        : (existing?.accountId || '');
      const key = buildScheduledPublishRecordKey(path, accountId, date);
      const previous = state.records[key] || existing || null;
      const timestamp = nowIso();
      const merged = {
        ...(previous || {}),
        ...patch,
        path,
        accountId,
        date,
        createdAt: previous?.createdAt || toIsoTimestamp(patch.createdAt) || timestamp,
        updatedAt: toIsoTimestamp(patch.updatedAt) || timestamp,
      };
      const record = normalizeScheduledPublishRecord(merged);
      if (!record) throw new Error('upsertRecord 生成的记录无效');
      state.records[key] = record;
      await writeState(state);
      return cloneRecord(record);
    },

    /**
     * @param {string} path
     * @param {string} accountId
     * @param {string} date
     * @param {Record<string, any> | ((record: Record<string, any>) => Record<string, any> | null)} patchOrUpdater
     */
    async updateRecord(path, accountId, date, patchOrUpdater) {
      const key = buildScheduledPublishRecordKey(path, accountId, date);
      if (!key) return null;
      const state = await readState();
      const existing = state.records[key];
      if (!existing) return null;
      const patch = typeof patchOrUpdater === 'function'
        ? patchOrUpdater(cloneRecord(existing))
        : patchOrUpdater;
      if (!isRecord(patch)) return cloneRecord(existing);
      const merged = {
        ...existing,
        ...patch,
        path: existing.path,
        accountId: existing.accountId,
        date: existing.date,
        createdAt: existing.createdAt,
        updatedAt: toIsoTimestamp(patch.updatedAt) || nowIso(),
      };
      const record = normalizeScheduledPublishRecord(merged);
      if (!record) return null;
      state.records[key] = record;
      await writeState(state);
      return cloneRecord(record);
    },

    async listRecords() {
      const state = await readState();
      return Object.values(state.records).map(cloneRecord);
    },

    /**
     * 手动重置发布尝试标记，允许 owner 主动重新提交发布；不会清除已创建的草稿 mediaId。
     * @param {string} path
     * @param {string} accountId
     * @param {string} date
     */
    async resetPublishAttempt(path, accountId, date) {
      const key = buildScheduledPublishRecordKey(path, accountId, date);
      if (!key) return null;
      const state = await readState();
      const existing = state.records[key];
      if (!existing) return null;
      const record = normalizeScheduledPublishRecord({
        ...existing,
        publishAttempted: false,
        publishSucceeded: false,
        publishId: '',
        articleId: '',
        articleUrl: '',
        lastError: '',
        state: existing.mediaId ? 'draft_ready' : 'pending',
        succeeded: existing.mode === 'draft' ? Boolean(existing.mediaId) : false,
        submittedAt: '',
        publishedAt: '',
        updatedAt: nowIso(),
      });
      if (!record) return null;
      state.records[key] = record;
      await writeState(state);
      return cloneRecord(record);
    },
  };
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment -- reason: 结束本文件动态对象边界豁免 */
