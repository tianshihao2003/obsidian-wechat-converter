/*
## 核心功能

封装微信公众号 `freepublish` 发布接口（提交发布、查询发布状态、查询已发布文章）。

## 输入

接收草稿 `media_id` / `publish_id` / `article_id`，以及复用现有 `WechatAPI` 的 `api` 或账号凭证选项。

## 输出

输出 `DEFAULT_WECHAT_API_BASE`、`normalizeFreepublishStatus`、`submitFreepublish`、`getFreepublishStatus`、`getFreepublishArticle`、`createWechatPublisher`。

## 定位

位于 services/，属于微信发布服务层；复用 `wechat-api.js` 的 token 刷新、代理转发与错误格式，不直接操作设置或 DOM。

## 依赖

关键依赖：`./wechat-api.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
- `freepublish/submit` 非幂等，禁止在其上叠加网络自动重试。
*/

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: freepublish 封装接受 WechatAPI 实例或最小 mock 结构，响应按 Record 校验 */

import { WechatAPI, formatWechatApiError } from './wechat-api.js';

export const DEFAULT_WECHAT_API_BASE = 'https://api.weixin.qq.com';

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {string} */
function toText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {unknown} base @returns {string} */
function normalizeApiBase(base) {
  const text = typeof base === 'string' ? base.trim().replace(/\/+$/, '') : '';
  return text || DEFAULT_WECHAT_API_BASE;
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function toOptionalNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * 构造/解析底层 API 对象。优先使用注入的 `api`（WechatAPI 实例或 mock），
 * 否则复用现有 `WechatAPI` 以保留 token 缓存、代理与错误处理。
 * @param {Record<string, any>} options
 */
function resolveApi(options) {
  if (options.api && typeof options.api.actionWithTokenRetry === 'function' && typeof options.api.sendRequest === 'function') {
    return options.api;
  }
  const accessToken = toText(options.accessToken);
  const appId = toText(options.appId);
  const appSecret = toText(options.appSecret);
  const proxyUrl = toText(options.proxyUrl);
  if (!accessToken && !appId && !appSecret && !proxyUrl) {
    throw new Error('缺少微信 API 访问凭证：请传入 api、accessToken 或 appId/appSecret');
  }
  const api = new WechatAPI(appId, appSecret, proxyUrl, toText(options.clientId));
  if (accessToken) {
    api.accessToken = accessToken;
    api.expireTime = Date.now() + 7200 * 1000;
  }
  return api;
}

/**
 * @param {Record<string, any>} api
 * @param {string} path
 * @param {Record<string, unknown>} body
 * @param {{ apiBase?: string, retryOnNetwork?: boolean }} options
 * @returns {Promise<Record<string, unknown>>}
 */
async function requestWechatJson(api, path, body, options = {}) {
  const apiBase = normalizeApiBase(options.apiBase ?? api.apiBase);
  const retryOnNetwork = options.retryOnNetwork !== false;
  return api.actionWithTokenRetry(async (/** @type {string} */ token) => {
    const url = `${apiBase}/${path.replace(/^\/+/, '')}?access_token=${encodeURIComponent(token)}`;
    const send = () => api.sendRequest(url, {
      method: 'POST',
      body: JSON.stringify(body || {}),
    });
    const data = retryOnNetwork && typeof api.requestWithRetry === 'function'
      ? await api.requestWithRetry(send)
      : await send();
    return isRecord(data) ? data : {};
  });
}

/**
 * 将 `freepublish/get` 响应归一化为统一状态。
 * 微信 `publish_status`: 0 成功, 1 发布中, 2 失败。
 * @param {unknown} raw
 */
export function normalizeFreepublishStatus(raw) {
  const record = isRecord(raw) ? raw : {};
  const publishStatus = toOptionalNumber(record.publish_status);
  let status = 'unknown';
  if (publishStatus === 0) status = 'success';
  else if (publishStatus === 1) status = 'publishing';
  else if (publishStatus === 2) status = 'failed';

  const articleDetail = isRecord(record.article_detail) ? record.article_detail : {};
  const detailItems = Array.isArray(articleDetail.item) ? articleDetail.item : [];
  const firstItem = isRecord(detailItems[0]) ? detailItems[0] : {};
  const articleId = toText(record.article_id) || toText(firstItem.article_id);
  const articleUrl = toText(record.article_url) || toText(firstItem.article_url);
  const failIdx = Array.isArray(record.fail_idx) ? record.fail_idx : [];

  return {
    status,
    publishId: toText(record.publish_id),
    publishStatus,
    articleId,
    articleUrl,
    errcode: toOptionalNumber(record.errcode),
    errmsg: typeof record.errmsg === 'string' ? record.errmsg : '',
    failIdx,
    raw: record,
  };
}

/**
 * 提交草稿发布：POST cgi-bin/freepublish/submit
 * 该接口非幂等，不叠加网络自动重试，避免重复发布。
 * @param {string} mediaId
 * @param {Record<string, any>} [options]
 */
export async function submitFreepublish(mediaId, options = {}) {
  const id = toText(mediaId);
  if (!id) throw new Error('提交发布失败: 缺少草稿 media_id');
  const api = resolveApi(options);
  const data = await requestWechatJson(api, 'cgi-bin/freepublish/submit', { media_id: id }, {
    apiBase: options.apiBase,
    retryOnNetwork: false,
  });
  const errcode = toOptionalNumber(data.errcode) ?? 0;
  const publishId = toText(data.publish_id);
  if (errcode !== 0 || !publishId) {
    throw new Error(`提交发布失败: ${formatWechatApiError(data)}`);
  }
  return {
    publishId,
    publish_id: publishId,
    errcode,
    errmsg: typeof data.errmsg === 'string' ? data.errmsg : '',
    raw: data,
  };
}

/**
 * 查询发布状态：POST cgi-bin/freepublish/get
 * @param {string} publishId
 * @param {Record<string, any>} [options]
 */
export async function getFreepublishStatus(publishId, options = {}) {
  const id = toText(publishId);
  if (!id) throw new Error('获取发布状态失败: 缺少 publish_id');
  const api = resolveApi(options);
  const data = await requestWechatJson(api, 'cgi-bin/freepublish/get', { publish_id: id }, {
    apiBase: options.apiBase,
    retryOnNetwork: true,
  });
  const errcode = toOptionalNumber(data.errcode) ?? 0;
  if (errcode !== 0) {
    throw new Error(`获取发布状态失败: ${formatWechatApiError(data)}`);
  }
  const normalized = normalizeFreepublishStatus(data);
  return {
    ...normalized,
    publishId: normalized.publishId || id,
  };
}

/**
 * 查询已发布文章详情：POST cgi-bin/freepublish/getarticle
 * @param {string} articleId
 * @param {Record<string, any>} [options]
 */
export async function getFreepublishArticle(articleId, options = {}) {
  const id = toText(articleId);
  if (!id) throw new Error('获取已发布文章失败: 缺少 article_id');
  const api = resolveApi(options);
  const data = await requestWechatJson(api, 'cgi-bin/freepublish/getarticle', { article_id: id }, {
    apiBase: options.apiBase,
    retryOnNetwork: true,
  });
  const errcode = toOptionalNumber(data.errcode) ?? 0;
  if (errcode !== 0) {
    throw new Error(`获取已发布文章失败: ${formatWechatApiError(data)}`);
  }
  const newsItem = isRecord(data.news_item) && Array.isArray(data.news_item.item)
    ? data.news_item.item
    : [];
  const firstItem = isRecord(newsItem[0]) ? newsItem[0] : {};
  return {
    articleId: id,
    title: toText(firstItem.title),
    articleUrl: toText(firstItem.url) || toText(firstItem.article_url),
    raw: data,
  };
}

/**
 * 绑定 api/options 的发布器，便于注入到定时发布服务。
 * @param {Record<string, any>} api
 * @param {Record<string, any>} [options]
 */
export function createWechatPublisher(api, options = {}) {
  const baseOptions = { ...options, api };
  return {
    submitFreepublish: (mediaId, callOptions = {}) => submitFreepublish(mediaId, { ...baseOptions, ...callOptions }),
    getFreepublishStatus: (publishId, callOptions = {}) => getFreepublishStatus(publishId, { ...baseOptions, ...callOptions }),
    getFreepublishArticle: (articleId, callOptions = {}) => getFreepublishArticle(articleId, { ...baseOptions, ...callOptions }),
  };
}

/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- reason: 结束本文件动态对象边界豁免 */
