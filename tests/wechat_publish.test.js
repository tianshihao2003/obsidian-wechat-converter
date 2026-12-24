/*
## 核心功能

覆盖 wechat publish 相关行为的 Vitest 测试用例。

## 输入

接收被测模块与 mock 的 WechatAPI 对象。

## 输出

输出自动化断言结果，保护 freepublish 提交/状态查询与错误格式不回归。

## 定位

位于 tests/，是回归测试层；不依赖真实网络。

## 依赖

关键依赖：Vitest、`../services/wechat-publish.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
*/

import { describe, it, expect, vi } from 'vitest';
import {
  submitFreepublish,
  getFreepublishStatus,
  getFreepublishArticle,
  normalizeFreepublishStatus,
  createWechatPublisher,
} from '../services/wechat-publish.js';

function createMockApi(handler) {
  const calls = [];
  let retryCalls = 0;
  return {
    calls,
    get retryCalls() {
      return retryCalls;
    },
    async actionWithTokenRetry(action) {
      return action('token-123');
    },
    async requestWithRetry(fn) {
      retryCalls += 1;
      return fn();
    },
    async sendRequest(url, options) {
      calls.push({ url, options });
      return handler(url, options);
    },
  };
}

describe('Wechat publish API', () => {
  it('submitFreepublish posts media_id with access_token and returns publishId', async () => {
    const api = createMockApi(async () => ({ errcode: 0, errmsg: 'ok', publish_id: 'pub-1' }));
    const result = await submitFreepublish('media-1', { api });

    expect(result.publishId).toBe('pub-1');
    expect(result.publish_id).toBe('pub-1');
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0].url).toBe('https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=token-123');
    expect(api.calls[0].options.method).toBe('POST');
    expect(JSON.parse(api.calls[0].options.body)).toEqual({ media_id: 'media-1' });
    // 非幂等接口不叠加网络自动重试
    expect(api.retryCalls).toBe(0);
  });

  it('submitFreepublish throws formatted error on errcode or missing publish_id', async () => {
    const api = createMockApi(async () => ({ errcode: 40001, errmsg: 'invalid credential' }));
    await expect(submitFreepublish('media-1', { api })).rejects.toThrow('提交发布失败: invalid credential (40001)');

    const apiNoId = createMockApi(async () => ({ errcode: 0, errmsg: 'ok' }));
    await expect(submitFreepublish('media-1', { api: apiNoId })).rejects.toThrow('提交发布失败');
  });

  it('submitFreepublish supports custom apiBase without trailing slash issues', async () => {
    const api = createMockApi(async () => ({ errcode: 0, errmsg: 'ok', publish_id: 'pub-2' }));
    await submitFreepublish('media-2', { api, apiBase: 'https://proxy.example.com/' });
    expect(api.calls[0].url).toBe('https://proxy.example.com/cgi-bin/freepublish/submit?access_token=token-123');
  });

  it('getFreepublishStatus normalizes success/publishing/failed and article info', async () => {
    const successApi = createMockApi(async () => ({
      errcode: 0,
      errmsg: 'ok',
      publish_id: 'pub-1',
      publish_status: 0,
      article_id: 'art-1',
      article_detail: { item: [{ article_url: 'https://mp.weixin.qq.com/s/abc' }] },
    }));
    const success = await getFreepublishStatus('pub-1', { api: successApi });
    expect(success.status).toBe('success');
    expect(success.articleId).toBe('art-1');
    expect(success.articleUrl).toBe('https://mp.weixin.qq.com/s/abc');
    expect(successApi.retryCalls).toBe(1);

    const publishingApi = createMockApi(async () => ({ errcode: 0, publish_status: 1 }));
    expect((await getFreepublishStatus('pub-2', { api: publishingApi })).status).toBe('publishing');

    const failedApi = createMockApi(async () => ({ errcode: 0, publish_status: 2, fail_idx: [1] }));
    const failed = await getFreepublishStatus('pub-3', { api: failedApi });
    expect(failed.status).toBe('failed');
    expect(failed.failIdx).toEqual([1]);
  });

  it('getFreepublishStatus throws on non-zero errcode and handles unknown status', async () => {
    const errorApi = createMockApi(async () => ({ errcode: 43101, errmsg: 'user refuse to accept the msg' }));
    await expect(getFreepublishStatus('pub-x', { api: errorApi })).rejects.toThrow('获取发布状态失败: user refuse to accept the msg (43101)');

    const unknownApi = createMockApi(async () => ({ errcode: 0, publish_status: 9 }));
    expect((await getFreepublishStatus('pub-y', { api: unknownApi })).status).toBe('unknown');
  });

  it('normalizeFreepublishStatus handles empty input', () => {
    const normalized = normalizeFreepublishStatus(null);
    expect(normalized.status).toBe('unknown');
    expect(normalized.articleId).toBe('');
    expect(normalized.articleUrl).toBe('');
  });

  it('getFreepublishArticle returns title and url', async () => {
    const api = createMockApi(async () => ({
      errcode: 0,
      news_item: { item: [{ title: '标题', url: 'https://mp.weixin.qq.com/s/xyz' }] },
    }));
    const article = await getFreepublishArticle('art-1', { api });
    expect(article.title).toBe('标题');
    expect(article.articleUrl).toBe('https://mp.weixin.qq.com/s/xyz');
  });

  it('createWechatPublisher binds api and forwards calls', async () => {
    const api = createMockApi(async (url) => {
      if (url.includes('freepublish/submit')) return { errcode: 0, publish_id: 'pub-bound' };
      return { errcode: 0, publish_status: 0, article_id: 'art-bound' };
    });
    const publisher = createWechatPublisher(api);
    const submit = await publisher.submitFreepublish('media-bound');
    expect(submit.publishId).toBe('pub-bound');
    const status = await publisher.getFreepublishStatus('pub-bound');
    expect(status.status).toBe('success');
    expect(status.articleId).toBe('art-bound');
    expect(vi.isMockFunction(api.sendRequest)).toBe(false);
  });
});
