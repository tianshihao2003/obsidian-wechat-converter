/*
## 核心功能

按配置目录与 frontmatter `date` 选择当天需要定时同步/发布的 Markdown 文章。

## 输入

接收 vault 内 Markdown 文件列表（`{ path, frontmatter }`）或 metadataCache 适配器、目录列表与本地日期。

## 输出

输出 `formatLocalDate`、`getTodayLocalDate`、`isPathInFolders`、`getFrontmatterLocalDate`、`selectScheduledArticles`、`articlesFromMetadataCache`、`collectVaultArticles`。

## 定位

位于 services/，是纯逻辑选择器；不直接依赖 Obsidian 运行时或 DOM。

## 依赖

关键依赖：`./path-utils.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
- 日期比较统一按本地日期（YYYY-MM-DD）；无时区的纯日期字符串不做时区偏移。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- reason: metadataCache 适配器接收宿主动态对象，成员按结构校验 */

import { normalizeVaultPath, collapsePathSegments } from './path-utils.js';

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalizeComparablePath(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  const collapsed = collapsePathSegments(normalizeVaultPath(raw));
  if (!collapsed || collapsed === '..' || collapsed.startsWith('../')) return '';
  return collapsed.normalize('NFC').toLowerCase();
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalizeDisplayPath(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  const collapsed = collapsePathSegments(normalizeVaultPath(raw));
  if (!collapsed || collapsed === '..' || collapsed.startsWith('../')) return '';
  return collapsed;
}

/**
 * 本地日期格式化为 YYYY-MM-DD。
 * @param {Date} [date]
 * @returns {string}
 */
export function formatLocalDate(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * @param {Date} [now]
 * @returns {string}
 */
export function getTodayLocalDate(now = new Date()) {
  return formatLocalDate(now);
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @returns {boolean}
 */
function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(year, month - 1, day);
  return check.getFullYear() === year && check.getMonth() === month - 1 && check.getDate() === day;
}

/**
 * @param {string} text
 * @returns {string}
 */
function parseDateString(text) {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (plain) {
    const year = Number(plain[1]);
    const month = Number(plain[2]);
    const day = Number(plain[3]);
    if (!isValidCalendarDate(year, month, day)) return '';
    return `${plain[1]}-${plain[2]}-${plain[3]}`;
  }
  // ISO datetime（可带时区）：按解析后的本地日期比较
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return '';
    return formatLocalDate(parsed);
  }
  return '';
}

/**
 * 归一化 frontmatter.date 为本地 YYYY-MM-DD；无效/缺失返回空字符串。
 * 支持字符串 `2026-12-24`、ISO datetime 字符串与 YAML Date 对象。
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeFrontmatterDateValue(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : formatLocalDate(value);
  }
  if (typeof value === 'string') {
    return parseDateString(value);
  }
  return '';
}

/**
 * @param {unknown} frontmatter
 * @returns {string}
 */
export function getFrontmatterLocalDate(frontmatter) {
  if (!frontmatter || typeof frontmatter !== 'object' || Array.isArray(frontmatter)) return '';
  return normalizeFrontmatterDateValue(/** @type {Record<string, unknown>} */ (frontmatter).date);
}

/**
 * 路径是否位于配置目录（递归包含子目录），Windows 路径大小写/NFC 归一化安全。
 * @param {unknown} filePath
 * @param {unknown} folderPaths
 * @returns {boolean}
 */
export function isPathInFolders(filePath, folderPaths) {
  const file = normalizeComparablePath(filePath);
  if (!file) return false;
  const folders = Array.isArray(folderPaths) ? folderPaths : [folderPaths];
  for (const rawFolder of folders) {
    const folder = normalizeComparablePath(rawFolder);
    if (!folder) continue;
    if (file.startsWith(`${folder}/`)) return true;
  }
  return false;
}

/**
 * 选择目标日期（默认今天本地日期）命中的 Markdown 文件。
 * @param {{
 *   files?: Array<{ path?: unknown, frontmatter?: unknown }>,
 *   folderPaths?: unknown,
 *   today?: string | Date,
 *   date?: string | Date,
 *   getFrontmatter?: (file: any) => unknown,
 * }} [options]
 * @returns {Array<{ path: string, frontmatter: Record<string, unknown> }>}
 */
export function selectScheduledArticles(options = {}) {
  const files = Array.isArray(options.files) ? options.files : [];
  const folderPaths = Array.isArray(options.folderPaths) ? options.folderPaths : [];
  const rawTarget = options.date ?? options.today;
  const targetDate = rawTarget instanceof Date
    ? formatLocalDate(rawTarget)
    : (typeof rawTarget === 'string' ? parseDateString(rawTarget) : '');
  const effectiveTarget = targetDate || (rawTarget === undefined ? getTodayLocalDate() : '');
  if (!effectiveTarget) return [];

  const selected = [];
  const seen = new Set();
  for (const file of files) {
    if (!file || typeof file !== 'object') continue;
    const displayPath = normalizeDisplayPath(file.path);
    if (!displayPath || !/\.md$/i.test(displayPath)) continue;
    if (!isPathInFolders(displayPath, folderPaths)) continue;
    const comparable = displayPath.normalize('NFC').toLowerCase();
    if (seen.has(comparable)) continue;
    const rawFrontmatter = typeof options.getFrontmatter === 'function'
      ? options.getFrontmatter(file)
      : file.frontmatter;
    const frontmatter = rawFrontmatter && typeof rawFrontmatter === 'object' && !Array.isArray(rawFrontmatter)
      ? /** @type {Record<string, unknown>} */ (rawFrontmatter)
      : {};
    if (getFrontmatterLocalDate(frontmatter) !== effectiveTarget) continue;
    seen.add(comparable);
    selected.push({ path: displayPath, frontmatter });
  }
  selected.sort((left, right) => left.path.localeCompare(right.path));
  return selected;
}

/**
 * 从 Obsidian metadataCache 读取 `{ path, frontmatter }` 列表的小适配器。
 * @param {any} metadataCache
 * @returns {Array<{ path: string, frontmatter: Record<string, unknown> }>}
 */
export function articlesFromMetadataCache(metadataCache) {
  if (!metadataCache || typeof metadataCache.getMarkdownFiles !== 'function') return [];
  const files = metadataCache.getMarkdownFiles();
  return collectVaultArticles({
    getMarkdownFiles: () => files,
    getFileCache: (file) => (typeof metadataCache.getFileCache === 'function' ? metadataCache.getFileCache(file) : null),
  });
}

/**
 * @param {{
 *   getMarkdownFiles?: () => Array<{ path?: unknown } | string>,
 *   getFileCache?: (file: any) => { frontmatter?: unknown } | null | undefined,
 * }} [deps]
 * @returns {Array<{ path: string, frontmatter: Record<string, unknown> }>}
 */
export function collectVaultArticles(deps = {}) {
  const rawFiles = typeof deps.getMarkdownFiles === 'function' ? deps.getMarkdownFiles() : [];
  const list = Array.isArray(rawFiles) ? rawFiles : [];
  const result = [];
  for (const entry of list) {
    const path = typeof entry === 'string' ? entry : entry?.path;
    if (typeof path !== 'string' || !path.trim()) continue;
    const cache = typeof deps.getFileCache === 'function' ? deps.getFileCache(entry) : null;
    const frontmatter = cache && typeof cache === 'object' && cache.frontmatter && typeof cache.frontmatter === 'object'
      ? /** @type {Record<string, unknown>} */ (cache.frontmatter)
      : {};
    result.push({ path, frontmatter });
  }
  return result;
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return -- reason: 结束本文件动态对象边界豁免 */
