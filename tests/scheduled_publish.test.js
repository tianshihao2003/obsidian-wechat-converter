/*
## 核心功能

覆盖 scheduled publish 编排与持久化的 Vitest 测试用例。

## 输入

接收被测服务、fake 时钟/存储与 mock 的同步/发布/状态查询回调。

## 输出

输出自动化断言结果，保护默认草稿、frontmatter 覆盖、草稿更新幂等、发布只提交一次、失败不自动重提、每日一次与单篇失败隔离。

## 定位

位于 tests/，是回归测试层；不依赖真实网络与真实定时器延迟。

## 依赖

关键依赖：Vitest、`../services/scheduled-publish.js`、`../services/scheduled-publish-store.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书。
*/

import { describe, it, expect, vi } from 'vitest';
import {
  createScheduledPublishService,
  evaluateScheduledRun,
  shouldRunScheduledPublish,
  parseDailyTime,
  normalizeScheduledPublishSettings,
  resolveNoteMode,
} from '../services/scheduled-publish.js';
import { buildScheduledPublishRecordKey } from '../services/scheduled-publish-store.js';

const DATE = '2026-12-24';

function jsonClone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function createHarness(options = {}) {
  let pluginData = {};
  const loadData = vi.fn(async () => jsonClone(pluginData));
  const saveData = vi.fn(async (data) => {
    pluginData = jsonClone(data);
  });
  let current = options.now || new Date(2026, 11, 24, 9, 0, 0);
  const now = vi.fn(() => current);
  const sleep = vi.fn(async () => {});
  const syncNote = options.syncNote || vi.fn(async ({ existingMediaId, path }) => ({
    mediaId: existingMediaId || `media-${path}`,
  }));
  const publishDraft = options.publishDraft || vi.fn(async () => ({ publishId: 'pub-1' }));
  const getPublishStatus = options.getPublishStatus || vi.fn(async () => ({
    status: 'success',
    articleId: 'art-1',
    articleUrl: 'https://mp.weixin.qq.com/s/article-1',
  }));
  const notify = vi.fn();
  const log = vi.fn();
  const settings = {
    enabled: true,
    dailyTime: '08:00',
    folderPaths: ['posts'],
    accountId: 'acc-1',
    defaultMode: 'draft',
    ...(options.settings || {}),
  };
  const files = options.files || [
    { path: 'posts/a.md', frontmatter: { date: DATE } },
  ];
  const service = createScheduledPublishService({
    getSettings: async () => ({ scheduledPublish: settings }),
    loadData,
    saveData,
    listArticles: async () => files,
    syncNote,
    publishDraft,
    getPublishStatus,
    notify,
    log,
    now,
    sleep,
    poll: options.poll || { maxAttempts: 3, intervalMs: 1000 },
  });
  return {
    service,
    settings,
    files,
    syncNote,
    publishDraft,
    getPublishStatus,
    notify,
    log,
    sleep,
    now,
    loadData,
    saveData,
    getPluginData: () => pluginData,
    setNow: (value) => {
      current = value;
    },
  };
}

describe('Scheduled publish settings and helpers', () => {
  it('normalizes settings with safe defaults (draft mode, disabled)', () => {
    const defaults = normalizeScheduledPublishSettings(null);
    expect(defaults).toEqual({
      enabled: false,
      dailyTime: '08:00',
      folderPaths: [],
      accountId: '',
      defaultMode: 'draft',
    });
    const normalized = normalizeScheduledPublishSettings({
      enabled: true,
      dailyTime: '9:05',
      folderPaths: ['posts\\', '/posts', 'drafts/'],
      accountId: ' acc ',
      defaultMode: 'publish',
    });
    expect(normalized.folderPaths).toEqual(['posts', 'drafts']);
    expect(normalized.accountId).toBe('acc');
    expect(normalized.defaultMode).toBe('publish');
    expect(parseDailyTime('9:05')).toMatchObject({ hours: 9, minutes: 5, text: '09:05' });
    expect(parseDailyTime('24:00')).toBeNull();
    expect(parseDailyTime('bad')).toBeNull();
  });

  it('resolves per-note wechat_mode override only for draft/publish', () => {
    expect(resolveNoteMode({ wechat_mode: 'publish' }, 'draft')).toBe('publish');
    expect(resolveNoteMode({ wechat_mode: 'draft' }, 'publish')).toBe('draft');
    expect(resolveNoteMode({ wechat_mode: 'PUBLISH' }, 'draft')).toBe('publish');
    expect(resolveNoteMode({ wechat_mode: 'other' }, 'publish')).toBe('publish');
    expect(resolveNoteMode({}, 'draft')).toBe('draft');
  });

  it('evaluates once-per-day due logic including catch-up', () => {
    const settings = { enabled: true, dailyTime: '08:00', folderPaths: ['posts'] };
    expect(evaluateScheduledRun({ settings, now: new Date(2026, 11, 24, 7, 59), lastRunDate: '' })).toMatchObject({
      due: false,
      reason: 'not_due_time',
    });
    expect(evaluateScheduledRun({ settings, now: new Date(2026, 11, 24, 8, 0), lastRunDate: '' })).toMatchObject({
      due: true,
      reason: 'due',
      today: DATE,
    });
    expect(evaluateScheduledRun({ settings, now: new Date(2026, 11, 24, 15, 30), lastRunDate: '' })).toMatchObject({
      due: true,
      reason: 'due',
    });
    expect(evaluateScheduledRun({ settings, now: new Date(2026, 11, 24, 15, 30), lastRunDate: DATE })).toMatchObject({
      due: false,
      reason: 'already_ran_today',
    });
    expect(shouldRunScheduledPublish({ settings: { ...settings, enabled: false }, now: new Date(2026, 11, 24, 9, 0) })).toBe(false);
    expect(shouldRunScheduledPublish({ settings: { ...settings, dailyTime: 'bad' }, now: new Date(2026, 11, 24, 9, 0) })).toBe(false);
  });
});

describe('Scheduled publish orchestration', () => {
  it('defaults to draft mode and does not submit publish', async () => {
    const harness = createHarness();
    const result = await harness.service.runNow({ date: DATE });

    expect(result.ran).toBe(true);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({
      path: 'posts/a.md',
      mode: 'draft',
      status: 'draft_done',
      succeeded: true,
      mediaId: 'media-posts/a.md',
    });
    expect(harness.syncNote).toHaveBeenCalledTimes(1);
    expect(harness.syncNote.mock.calls[0][0]).toMatchObject({
      path: 'posts/a.md',
      accountId: 'acc-1',
      existingMediaId: '',
      update: false,
      mode: 'draft',
    });
    expect(harness.publishDraft).not.toHaveBeenCalled();

    const record = await harness.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(record).toMatchObject({
      path: 'posts/a.md',
      accountId: 'acc-1',
      date: DATE,
      mediaId: 'media-posts/a.md',
      state: 'draft_done',
      attempted: true,
      succeeded: true,
      publishAttempted: false,
    });
    expect(harness.getPluginData().scheduledPublish.records[
      buildScheduledPublishRecordKey('posts/a.md', 'acc-1', DATE)
    ]).toBeTruthy();
  });

  it('honors per-note wechat_mode override and publishes once then polls to success', async () => {
    const statuses = [
      { status: 'publishing' },
      { status: 'success', articleId: 'art-9', articleUrl: 'https://mp.weixin.qq.com/s/9' },
    ];
    let statusIndex = 0;
    const getPublishStatus = vi.fn(async () => statuses[Math.min(statusIndex++, statuses.length - 1)]);
    const harness = createHarness({
      settings: { defaultMode: 'draft' },
      files: [
        { path: 'posts/a.md', frontmatter: { date: DATE, wechat_mode: 'publish' } },
        { path: 'posts/b.md', frontmatter: { date: DATE, wechat_mode: 'draft' } },
      ],
      publishDraft: vi.fn(async () => ({ publishId: 'pub-9' })),
      getPublishStatus,
      poll: { maxAttempts: 3, intervalMs: 500 },
    });
    const result = await harness.service.runNow({ date: DATE });

    expect(result.results.map((item) => [item.path, item.mode, item.status])).toEqual([
      ['posts/a.md', 'publish', 'published'],
      ['posts/b.md', 'draft', 'draft_done'],
    ]);
    expect(harness.publishDraft).toHaveBeenCalledTimes(1);
    expect(harness.publishDraft.mock.calls[0][0]).toBe('media-posts/a.md');
    expect(getPublishStatus).toHaveBeenCalledTimes(2);
    expect(harness.sleep).toHaveBeenCalledTimes(1);
    expect(harness.sleep).toHaveBeenCalledWith(500);

    const record = await harness.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(record).toMatchObject({
      state: 'published',
      publishAttempted: true,
      publishSucceeded: true,
      succeeded: true,
      publishId: 'pub-9',
      articleId: 'art-9',
      articleUrl: 'https://mp.weixin.qq.com/s/9',
    });

    // 同日再次运行：已发布记录跳过，不重复提交
    const again = await harness.service.runNow({ date: DATE });
    expect(again.results[0]).toMatchObject({ status: 'published', skipped: true });
    expect(harness.publishDraft).toHaveBeenCalledTimes(1);
  });

  it('defaultMode publish can be overridden back to draft per note', async () => {
    const harness = createHarness({
      settings: { defaultMode: 'publish' },
      files: [
        { path: 'posts/a.md', frontmatter: { date: DATE, wechat_mode: 'draft' } },
        { path: 'posts/b.md', frontmatter: { date: DATE } },
      ],
    });
    const result = await harness.service.runNow({ date: DATE });
    expect(result.results.map((item) => [item.path, item.mode])).toEqual([
      ['posts/a.md', 'draft'],
      ['posts/b.md', 'publish'],
    ]);
    expect(harness.publishDraft).toHaveBeenCalledTimes(1);
    expect(harness.publishDraft.mock.calls[0][0]).toBe('media-posts/b.md');
  });

  it('updates existing draft instead of creating a duplicate when media_id exists for same note+account+date', async () => {
    const harness = createHarness();
    await harness.service.store.upsertRecord({
      path: 'posts/a.md',
      accountId: 'acc-1',
      date: DATE,
      mediaId: 'existing-media',
      state: 'draft_done',
      attempted: true,
      succeeded: true,
    });
    const syncNote = vi.fn(async ({ existingMediaId }) => ({ mediaId: existingMediaId }));
    // recreate service with spy syncNote but same store/data
    const service2 = createScheduledPublishService({
      getSettings: async () => ({ scheduledPublish: harness.settings }),
      store: harness.service.store,
      listArticles: async () => harness.files,
      syncNote,
      publishDraft: harness.publishDraft,
      getPublishStatus: harness.getPublishStatus,
      now: harness.now,
      sleep: harness.sleep,
      poll: { maxAttempts: 1, intervalMs: 0 },
    });
    const result = await service2.runNow({ date: DATE });

    expect(syncNote).toHaveBeenCalledTimes(1);
    expect(syncNote.mock.calls[0][0]).toMatchObject({
      path: 'posts/a.md',
      existingMediaId: 'existing-media',
      update: true,
    });
    expect(result.results[0]).toMatchObject({
      status: 'draft_done',
      mediaId: 'existing-media',
    });
    expect(harness.publishDraft).not.toHaveBeenCalled();
  });

  it('never auto-resubmits publish after submit failure; manual retry works deliberately', async () => {
    let failSubmit = true;
    const publishDraft = vi.fn(async () => {
      if (failSubmit) throw new Error('提交发布失败: system error (-1)');
      return { publishId: 'pub-retry' };
    });
    const publishFiles = [{ path: 'posts/a.md', frontmatter: { date: DATE, wechat_mode: 'publish' } }];
    const h2 = createHarness({ files: publishFiles, publishDraft });
    const run1 = await h2.service.runNow({ date: DATE });
    expect(run1.results[0]).toMatchObject({
      status: 'publish_failed',
      succeeded: false,
      error: '提交发布失败: system error (-1)',
    });
    expect(publishDraft).toHaveBeenCalledTimes(1);
    const failedRecord = await h2.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(failedRecord).toMatchObject({
      state: 'publish_failed',
      publishAttempted: true,
      succeeded: false,
    });

    // 后续自动运行绝不重新提交
    const run2 = await h2.service.runNow({ date: DATE });
    expect(run2.results[0]).toMatchObject({
      status: 'needs_manual_retry',
      succeeded: false,
      skipped: true,
    });
    expect(publishDraft).toHaveBeenCalledTimes(1);

    // owner 手动 retry 才会再次提交
    failSubmit = false;
    const retried = await h2.service.retryPublish('posts/a.md', { date: DATE });
    expect(retried.ran).toBe(true);
    expect(retried.results[0]).toMatchObject({
      status: 'published',
      succeeded: true,
      publishId: 'pub-retry',
    });
    expect(publishDraft).toHaveBeenCalledTimes(2);
    const published = await h2.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(published).toMatchObject({
      state: 'published',
      publishAttempted: true,
      publishSucceeded: true,
      succeeded: true,
      publishId: 'pub-retry',
    });
  });

  it('persists unknown publish status and never auto-resubmits submit', async () => {
    const publishDraft = vi.fn(async () => ({ publishId: 'pub-unknown' }));
    const getPublishStatus = vi.fn(async () => ({ status: 'publishing' }));
    const harness = createHarness({
      files: [{ path: 'posts/a.md', frontmatter: { date: DATE, wechat_mode: 'publish' } }],
      publishDraft,
      getPublishStatus,
      poll: { maxAttempts: 2, intervalMs: 0 },
    });

    const first = await harness.service.runNow({ date: DATE });
    expect(first.results[0]).toMatchObject({ status: 'publish_unknown', succeeded: false });
    expect(publishDraft).toHaveBeenCalledTimes(1);
    expect(getPublishStatus).toHaveBeenCalledTimes(2);
    const record = await harness.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(record).toMatchObject({
      state: 'publish_unknown',
      publishAttempted: true,
      publishId: 'pub-unknown',
    });

    const second = await harness.service.runNow({ date: DATE });
    expect(second.results[0]).toMatchObject({ status: 'publish_unknown', succeeded: false });
    expect(publishDraft).toHaveBeenCalledTimes(1);
  });

  it('runs at most once per day and catches up when scheduled time passed', async () => {
    const harness = createHarness({ now: new Date(2026, 11, 24, 7, 59, 0) });
    const early = await harness.service.runScheduledIfDue();
    expect(early).toMatchObject({ ran: false, reason: 'not_due_time' });
    expect(harness.syncNote).not.toHaveBeenCalled();

    // 插件加载时补跑：15:30 已过 08:00 且今天未运行
    harness.setNow(new Date(2026, 11, 24, 15, 30, 0));
    const catchUp = await harness.service.runScheduledIfDue();
    expect(catchUp.ran).toBe(true);
    expect(catchUp.results).toHaveLength(1);
    expect(await harness.service.store.getLastRunDate()).toBe(DATE);

    const second = await harness.service.runScheduledIfDue();
    expect(second).toMatchObject({ ran: false, reason: 'already_ran_today' });
    expect(harness.syncNote).toHaveBeenCalledTimes(1);
  });

  it('does not run scheduled task when disabled or when no notes match', async () => {
    const disabled = createHarness({ settings: { enabled: false } });
    expect(await disabled.service.runScheduledIfDue()).toMatchObject({ ran: false, reason: 'disabled' });

    const noMatch = createHarness({
      files: [{ path: 'posts/a.md', frontmatter: { date: '2026-12-25' } }],
    });
    const result = await noMatch.service.runScheduledIfDue();
    expect(result.ran).toBe(true);
    expect(result.results).toEqual([]);
    expect(result.summary).toEqual({ total: 0, succeeded: 0, failed: 0, skipped: 0 });
    expect(await noMatch.service.store.getLastRunDate()).toBe(DATE);
  });

  it('isolates single-note failure and continues other notes', async () => {
    const syncNote = vi.fn(async ({ path, existingMediaId }) => {
      if (path === 'posts/a.md') throw new Error('render failed');
      return { mediaId: existingMediaId || `media-${path}` };
    });
    const harness = createHarness({
      files: [
        { path: 'posts/a.md', frontmatter: { date: DATE } },
        { path: 'posts/b.md', frontmatter: { date: DATE } },
      ],
      syncNote,
    });
    const result = await harness.service.runNow({ date: DATE });

    expect(result.results).toHaveLength(2);
    expect(result.results[0]).toMatchObject({
      path: 'posts/a.md',
      status: 'draft_failed',
      succeeded: false,
      error: 'render failed',
    });
    expect(result.results[1]).toMatchObject({
      path: 'posts/b.md',
      status: 'draft_done',
      succeeded: true,
    });
    expect(result.summary).toMatchObject({ total: 2, succeeded: 1, failed: 1 });
    const failedRecord = await harness.service.store.getRecord('posts/a.md', 'acc-1', DATE);
    expect(failedRecord).toMatchObject({
      state: 'draft_failed',
      attempted: true,
      succeeded: false,
      publishAttempted: false,
      lastError: 'render failed',
    });

    // 草稿失败允许下次重试
    const retry = await harness.service.runNow({ date: DATE });
    expect(retry.results[0].status).toBe('draft_failed');
    expect(syncNote.mock.calls.filter((call) => call[0].path === 'posts/a.md')).toHaveLength(2);
  });

  it('guards concurrent runs', async () => {
    let resolveSync;
    const pending = new Promise((resolve) => {
      resolveSync = resolve;
    });
    const syncNote = vi.fn(async () => {
      await pending;
      return { mediaId: 'media-a' };
    });
    const harness = createHarness({ syncNote });
    const firstPromise = harness.service.runScheduledIfDue();
    const second = await harness.service.runScheduledIfDue();
    expect(second).toMatchObject({ ran: false, reason: 'already_running' });
    resolveSync();
    const first = await firstPromise;
    expect(first.ran).toBe(true);
    expect(harness.service.isRunning()).toBe(false);
  });

  it('resetLastRunDate clears lastRunDate and allows the scheduled run to fire again today', async () => {
    const harness = createHarness({ now: new Date(2026, 11, 24, 9, 0, 0) });
    const first = await harness.service.runScheduledIfDue();
    expect(first.ran).toBe(true);
    expect(await harness.service.store.getLastRunDate()).toBe(DATE);

    const cleared = await harness.service.resetLastRunDate();
    expect(cleared).toBe('');
    expect(await harness.service.store.getLastRunDate()).toBe('');

    const second = await harness.service.runScheduledIfDue();
    expect(second.ran).toBe(true);
    expect(harness.syncNote).toHaveBeenCalledTimes(2);
  });

  it('resetLastRunDate keeps existing draft records and publishAttempted flags intact', async () => {
    const harness = createHarness();
    await harness.service.store.setLastRunDate(DATE);
    await harness.service.store.upsertRecord({
      path: 'posts/a.md',
      accountId: 'acc-1',
      date: DATE,
      mediaId: 'media-keep',
      state: 'published',
      publishAttempted: true,
      succeeded: true,
    });

    await harness.service.resetLastRunDate();

    const state = await harness.service.store.loadState();
    expect(state.lastRunDate).toBe('');
    expect(Object.values(state.records)).toHaveLength(1);
    expect(Object.values(state.records)[0]).toMatchObject({
      mediaId: 'media-keep',
      publishAttempted: true,
      state: 'published',
    });
  });

  it('resetPublishAttempt clears publish flags but keeps media_id', async () => {
    const harness = createHarness({
      files: [{ path: 'posts/a.md', frontmatter: { date: DATE, wechat_mode: 'publish' } }],
    });
    await harness.service.store.upsertRecord({
      path: 'posts/a.md',
      accountId: 'acc-1',
      date: DATE,
      mediaId: 'media-keep',
      publishId: 'pub-old',
      state: 'publish_failed',
      publishAttempted: true,
      lastError: 'boom',
      attempted: true,
    });
    const reset = await harness.service.resetPublishAttempt('posts/a.md', 'acc-1', DATE);
    expect(reset).toMatchObject({
      mediaId: 'media-keep',
      publishAttempted: false,
      publishId: '',
      state: 'draft_ready',
      lastError: '',
    });
  });
});
