/*
## 核心功能

覆盖定时发布集成层的 Vitest 测试用例：设置默认值与归一化、设置页「定时发布」区块渲染、真实适配器接线的冒烟（草稿/更新/发布/状态/持久化键隔离）。

## 输入

接收插件设置、mock 的 Obsidian 设置面板与 mock 的 vault/WechatAPI。

## 输出

输出自动化断言结果，保护定时发布配置保存、调度器刷新入口与发布接口调用不回归。

## 定位

位于 tests/，是回归测试层；mock 外部网络与 Obsidian 宿主。

## 依赖

关键依赖：Vitest、`../services/plugin-settings.js`、`../services/scheduled-publish.js`、`../views/scheduled-publish-runtime.js`、`./helpers/input-module.cjs`。

## 维护规则

- 修改集成层行为后同步更新本文件说明书。
*/

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { createObsidianLikeElement } = require('./helpers/obsidian-dom.js');
const { loadInputModule } = require('./helpers/input-module.cjs');

describe('Scheduled publish settings defaults & normalization', () => {
  it('createDefaultSettings includes disabled scheduledPublish defaults', async () => {
    const { createDefaultSettings } = await import('../services/plugin-settings.js');
    const settings = createDefaultSettings();
    expect(settings.scheduledPublish).toEqual({
      enabled: false,
      dailyTime: '08:00',
      folderPaths: [],
      accountId: '',
      defaultMode: 'draft',
    });
  });

  it('createDefaultSettings includes defaultCover with the vault-relative default path', async () => {
    const { createDefaultSettings, DEFAULT_COVER_PATH } = await import('../services/plugin-settings.js');
    const settings = createDefaultSettings();
    expect(DEFAULT_COVER_PATH).toBe('公众号/团子和蛋糕的文章/assets/默认封面.jpeg');
    expect(settings.defaultCover).toBe(DEFAULT_COVER_PATH);
  });

  it('normalizeLoadedSettings normalizes defaultCover and allows empty string (disabled)', async () => {
    const { normalizeLoadedSettings, DEFAULT_COVER_PATH } = await import('../services/plugin-settings.js');
    const normalized = normalizeLoadedSettings({
      clientId: 'client-123456',
      defaultCover: '  /covers\\\\default.jpeg/  ',
    });
    expect(normalized.settings.defaultCover).toBe('covers/default.jpeg');
    expect(normalized.didMigrate).toBe(true);

    const disabled = normalizeLoadedSettings({
      clientId: 'client-123456',
      defaultCover: '',
    });
    expect(disabled.settings.defaultCover).toBe('');
    expect(disabled.didMigrate).toBe(false);

    const absent = normalizeLoadedSettings({ clientId: 'client-123456' });
    expect(absent.settings.defaultCover).toBe(DEFAULT_COVER_PATH);
    expect(absent.didMigrate).toBe(false);
  });

  it('normalizeLoadedSettings normalizes existing scheduledPublish without marking clean data as migrated', async () => {
    const { normalizeLoadedSettings } = await import('../services/plugin-settings.js');
    const clean = normalizeLoadedSettings({
      clientId: 'client-123456',
      scheduledPublish: {
        enabled: true,
        dailyTime: '9:05',
        folderPaths: ['posts\\', '/posts', 'drafts/'],
        accountId: ' acc-1 ',
        defaultMode: 'publish',
      },
    });
    expect(clean.settings.scheduledPublish).toEqual({
      enabled: true,
      dailyTime: '9:05',
      folderPaths: ['posts', 'drafts'],
      accountId: 'acc-1',
      defaultMode: 'publish',
    });
    expect(clean.didMigrate).toBe(true);

    const stable = normalizeLoadedSettings({
      clientId: 'client-123456',
      scheduledPublish: {
        enabled: false,
        dailyTime: '08:00',
        folderPaths: ['posts'],
        accountId: '',
        defaultMode: 'draft',
      },
    });
    expect(stable.didMigrate).toBe(false);
  });
});

describe('Scheduled publish settings UI section', () => {
  let AppleStyleSettingTab;

  beforeEach(() => {
    globalThis.__obsidianSettingNamesRegistry = [];
    globalThis.__obsidianSettingDescriptionsRegistry = [];
    globalThis.__obsidianSettingInstancesRegistry = [];
    globalThis.__obsidianButtonRegistry = [];
    globalThis.__obsidianDropdownRegistry = [];
    globalThis.__obsidianNoticeRegistry = [];
    ({ AppleStyleSettingTab } = loadInputModule());
  });

  function makePlugin(overrides = {}) {
    return {
      app: {
        vault: {
          getAllLoadedFiles: () => [
            { path: '/', children: [] },
            { path: 'posts', children: [{ path: 'posts/a.md' }] },
            { path: 'posts/a.md' },
          ],
        },
      },
      manifest: { dir: '/test', id: 'wechat-converter', version: '0.0.0-test' },
      settings: {
        wechatAccounts: [
          { id: 'acc-1', name: '公众号 A', appId: 'wx1', appSecret: 's1' },
          { id: 'acc-2', name: '公众号 B', appId: 'wx2', appSecret: 's2' },
        ],
        defaultAccountId: 'acc-1',
        scheduledPublish: {
          enabled: false,
          dailyTime: '08:00',
          folderPaths: ['posts'],
          accountId: 'acc-2',
          defaultMode: 'draft',
        },
        ...overrides,
      },
      saveSettings: vi.fn().mockResolvedValue({ success: true }),
      refreshScheduledPublishScheduler: vi.fn(),
      runScheduledPublishNow: vi.fn().mockResolvedValue({ ran: true, summary: { succeeded: 0, failed: 0, skipped: 0 } }),
      resetScheduledPublishLastRun: vi.fn().mockResolvedValue({ reset: true, lastRunDate: '' }),
      openExternalUrl: vi.fn(() => true),
      getConverterView: vi.fn(() => null),
    };
  }

  it('renders 定时发布 section with enabled toggle, time, folders, account, defaultMode and 立即运行', () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab._activeSettingsTab = 'wechat';
    tab.containerEl = createObsidianLikeElement('div');
    tab.renderSettingsContent();

    expect(tab.containerEl.textContent).toContain('定时发布');
    const names = globalThis.__obsidianSettingNamesRegistry;
    expect(names).toContain('启用定时发布');
    expect(names).toContain('每日运行时间');
    expect(names).toContain('文章目录');
    expect(names).toContain('发布账号');
    expect(names).toContain('默认发布模式');
    expect(names).toContain('立即运行');
    expect(globalThis.__obsidianButtonRegistry.some((button) => button.text === '立即运行')).toBe(true);
    expect(tab.containerEl.textContent).toContain('posts');
  });

  it('renders 默认封面图 text setting on the wechat tab', () => {
    const plugin = makePlugin({ defaultCover: '公众号/团子和蛋糕的文章/assets/默认封面.jpeg' });
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab._activeSettingsTab = 'wechat';
    tab.containerEl = createObsidianLikeElement('div');
    tab.renderSettingsContent();

    expect(globalThis.__obsidianSettingNamesRegistry).toContain('默认封面图');
    expect(globalThis.__obsidianSettingDescriptionsRegistry.some((el) => String(el.textContent || '').includes('文章未指定 frontmatter cover 且正文没有图片时使用的默认封面'))).toBe(true);
  });

  it('lists only vault folders (excludes root and files)', () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    expect(tab.listScheduledPublishVaultFolders(plugin.app)).toEqual(['posts']);
  });

  it('saveScheduledPublishConfig normalizes, saves settings and refreshes the scheduler', async () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    const ok = await tab.saveScheduledPublishConfig({
      enabled: true,
      dailyTime: '21:30',
      folderPaths: ['posts\\', '/posts'],
      accountId: 'acc-2',
      defaultMode: 'publish',
    });
    expect(ok).toBe(true);
    expect(plugin.settings.scheduledPublish).toEqual({
      enabled: true,
      dailyTime: '21:30',
      folderPaths: ['posts'],
      accountId: 'acc-2',
      defaultMode: 'publish',
    });
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(plugin.refreshScheduledPublishScheduler).toHaveBeenCalledTimes(1);
  });

  it('立即运行 button invokes plugin.runScheduledPublishNow', async () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab.containerEl = createObsidianLikeElement('div');
    tab.renderSettingsContent();
    const runButton = globalThis.__obsidianButtonRegistry.find((button) => button.text === '立即运行');
    await runButton.clickHandler();
    expect(plugin.runScheduledPublishNow).toHaveBeenCalledTimes(1);
  });

  it('renders 重置今日运行记录 setting with 重置 button that invokes plugin.resetScheduledPublishLastRun', async () => {
    const plugin = makePlugin();
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab._activeSettingsTab = 'wechat';
    tab.containerEl = createObsidianLikeElement('div');
    tab.renderSettingsContent();

    expect(globalThis.__obsidianSettingNamesRegistry).toContain('重置今日运行记录');
    expect(globalThis.__obsidianSettingDescriptionsRegistry.some((el) => String(el.textContent || '').includes('清除今日已运行标记'))).toBe(true);
    const resetButton = globalThis.__obsidianButtonRegistry.find((button) => button.text === '重置');
    expect(resetButton).toBeTruthy();

    await resetButton.clickHandler();
    expect(plugin.resetScheduledPublishLastRun).toHaveBeenCalledTimes(1);
  });

  it('重置 button shows a Notice when plugin.resetScheduledPublishLastRun is unavailable', async () => {
    globalThis.__obsidianNoticeRegistry = [];
    const plugin = makePlugin();
    delete plugin.resetScheduledPublishLastRun;
    const tab = new AppleStyleSettingTab(plugin.app, plugin);
    tab.containerEl = createObsidianLikeElement('div');
    tab.renderSettingsContent();
    const resetButton = globalThis.__obsidianButtonRegistry.find((button) => button.text === '重置');

    await resetButton.clickHandler();
    const notice = globalThis.__obsidianNoticeRegistry.at(-1);
    expect(notice?.message).toContain('不支持重置定时发布运行记录');
  });
});

describe('Scheduled publish runtime adapters (smoke)', () => {
  function ensureBlobArrayBuffer() {
    if (typeof Blob.prototype.arrayBuffer !== 'function') {
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        value() {
          return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error || new Error('Failed to read Blob'));
            reader.readAsArrayBuffer(this);
          });
        },
      });
    }
  }

  function createHarness() {
    ensureBlobArrayBuffer();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
    })));
    let pluginData = {
      scheduledPublish: { enabled: true, dailyTime: '08:00', folderPaths: ['posts'], accountId: 'acc-1', defaultMode: 'draft' },
      theme: 'github',
      wechatAccounts: [{ id: 'acc-1', name: '公众号 A', appId: 'wx1', appSecret: 's1' }],
      defaultAccountId: 'acc-1',
      proxyUrl: 'https://proxy.example.com',
      clientId: 'client-1',
      cleanupAfterSync: false,
    };
    const files = new Map([
      ['cover.png', { path: 'cover.png', name: 'cover.png', extension: 'png', basename: 'cover' }],
      ['posts/a.md', {
        path: 'posts/a.md',
        basename: 'a',
        extension: 'md',
        frontmatter: { date: '2026-12-24', title: '今日文章', excerpt: '摘要', cover: 'cover.png' },
      }],
    ]);
    const app = {
      vault: {
        configDir: '.obsidian',
        adapter: { basePath: '/vault' },
        getAbstractFileByPath: (path) => files.get(path) || null,
        getResourcePath: (target) => `app://local/${target.path}`,
        read: async () => `---\ntitle: 今日文章\ndate: 2026-12-24\n---\n\n# 今日文章\n\n正文内容。`,
        getMarkdownFiles: () => Array.from(files.values()),
        readBinary: async () => new ArrayBuffer(4),
      },
      metadataCache: {
        getFileCache: (file) => ({ frontmatter: file.frontmatter || {} }),
        getFirstLinkpathDest: (linkpath) => files.get(linkpath) || null,
      },
      workspace: { getActiveFile: () => null },
    };
    const plugin = {
      app,
      manifest: { dir: '/vault/.obsidian/plugins/demo', id: 'demo' },
      settings: pluginData,
      loadData: vi.fn(async () => JSON.parse(JSON.stringify(pluginData))),
      saveData: vi.fn(async (data) => {
        pluginData = JSON.parse(JSON.stringify(data));
      }),
    };
    const apiCalls = [];
    const fakeApi = {
      calls: apiCalls,
      uploadCover: vi.fn(async () => {
        apiCalls.push('uploadCover');
        return { media_id: 'thumb-1' };
      }),
      uploadImage: vi.fn(async () => ({ url: 'https://mmbiz.qpic.cn/x.jpg' })),
      createDraft: vi.fn(async (article) => {
        apiCalls.push(['createDraft', article.title, article.thumb_media_id]);
        return { media_id: 'media-new' };
      }),
      updateDraft: vi.fn(async (mediaId) => {
        apiCalls.push(['updateDraft', mediaId]);
        return { errcode: 0 };
      }),
      actionWithTokenRetry: async (action) => action('token-1'),
      async requestWithRetry(fn) {
        return fn();
      },
      async sendRequest(url, options) {
        apiCalls.push(['sendRequest', url, options?.body ? JSON.parse(options.body) : null]);
        if (url.includes('freepublish/submit')) return { errcode: 0, errmsg: 'ok', publish_id: 'pub-1' };
        if (url.includes('freepublish/get')) {
          return {
            publish_status: 0,
            publish_id: 'pub-1',
            article_id: 'art-1',
            article_detail: { item: [{ article_id: 'art-1', article_url: 'https://mp.weixin.qq.com/s/1' }] },
          };
        }
        return {};
      },
    };
    return { app, plugin, fakeApi, getPluginData: () => pluginData };
  }

  it('syncNote creates draft via wechat-sync flow and reuses existing mediaId for update', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p></section>',
        notify: () => {},
        log: () => {},
      },
    });

    const created = await runtime.syncNote({ path: 'posts/a.md', accountId: 'acc-1', existingMediaId: '' });
    expect(created).toEqual({ mediaId: 'media-new' });
    expect(harness.fakeApi.uploadCover).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.createDraft).toHaveBeenCalledTimes(1);
    const article = harness.fakeApi.createDraft.mock.calls[0][0];
    expect(article).toMatchObject({ title: '今日文章', thumb_media_id: 'thumb-1' });
    expect(article.content).toContain('正文内容');

    const updated = await runtime.syncNote({ path: 'posts/a.md', accountId: 'acc-1', existingMediaId: 'media-existing' });
    expect(updated).toEqual({ mediaId: 'media-existing' });
    expect(harness.fakeApi.updateDraft).toHaveBeenCalledWith('media-existing', 0, expect.objectContaining({ title: '今日文章' }));
    expect(harness.fakeApi.createDraft).toHaveBeenCalledTimes(1);
  });

  it('publishDraft calls freepublish/submit and getPublishStatus normalizes freepublish/get', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: { createApi: () => harness.fakeApi, notify: () => {}, log: () => {} },
    });

    const submitted = await runtime.publishDraft('media-new', { accountId: 'acc-1' });
    expect(submitted).toEqual({ publishId: 'pub-1' });
    const submitCall = harness.fakeApi.calls.find((call) => Array.isArray(call) && call[0] === 'sendRequest');
    expect(submitCall[1]).toBe('https://api.weixin.qq.com/cgi-bin/freepublish/submit?access_token=token-1');
    expect(submitCall[2]).toEqual({ media_id: 'media-new' });

    const status = await runtime.getPublishStatus('pub-1', { accountId: 'acc-1' });
    expect(status).toMatchObject({
      status: 'success',
      articleId: 'art-1',
      articleUrl: 'https://mp.weixin.qq.com/s/1',
    });
  });

  it('service end-to-end runNow writes records under scheduledPublishState and preserves settings.scheduledPublish', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p></section>',
        notify: () => {},
        log: () => {},
        now: () => new Date(2026, 11, 24, 9, 0, 0),
      },
    });

    const result = await runtime.service.runNow({ date: '2026-12-24' });
    expect(result.ran).toBe(true);
    expect(result.results[0]).toMatchObject({ path: 'posts/a.md', mode: 'draft', status: 'draft_done', succeeded: true, mediaId: 'media-new' });

    const data = harness.getPluginData();
    expect(data.scheduledPublish).toEqual({ enabled: true, dailyTime: '08:00', folderPaths: ['posts'], accountId: 'acc-1', defaultMode: 'draft' });
    expect(data.scheduledPublishState.lastRunDate).toBe('');
    const records = Object.values(data.scheduledPublishState.records);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ path: 'posts/a.md', accountId: 'acc-1', date: '2026-12-24', mediaId: 'media-new', state: 'draft_done' });
  });

  it('syncNote falls back to first article image as cover and frontmatter wechat_mode=publish triggers freepublish', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
    })));
    const harness = createHarness();
    // 无 cover，只有正文第一张图；frontmatter 指定 publish
    const note = harness.app.vault.getAbstractFileByPath('posts/a.md');
    note.frontmatter = { date: '2026-12-24', title: '今日文章', excerpt: '摘要', wechat_mode: 'publish' };
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p><img src="data:image/png;base64,iVBORw0KGgo="></section>',
        notify: () => {},
        log: () => {},
        now: () => new Date(2026, 11, 24, 9, 0, 0),
        poll: { maxAttempts: 1, intervalMs: 0 },
      },
    });
    const result = await runtime.service.runNow({ date: '2026-12-24' });
    expect(result.results[0]).toMatchObject({ path: 'posts/a.md', mode: 'publish', status: 'published', succeeded: true, publishId: 'pub-1' });
    expect(harness.fakeApi.uploadCover).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.createDraft).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.calls.some((call) => Array.isArray(call) && String(call[1]).includes('freepublish/submit'))).toBe(true);
  });

  it('plugin lifecycle starts scheduler on layout ready, refreshes on settings change, stops on unload', async () => {
    vi.resetModules();
    const { default: AppleStylePlugin } = loadInputModule();
    const plugin = new AppleStylePlugin();
    const created = [];
    plugin.ensureScheduledPublishRuntime = vi.fn(() => {
      const runtime = {
        service: {
          startScheduler: vi.fn(() => {
            const stop = vi.fn();
            created.push(stop);
            return stop;
          }),
        },
      };
      return runtime;
    });
    plugin.startScheduledPublishScheduler();
    expect(plugin._scheduledPublishActive).toBe(true);
    expect(created).toHaveLength(1);
    const firstStop = created[0];

    plugin.refreshScheduledPublishScheduler();
    expect(firstStop).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(2);
    const secondStop = created[1];

    await plugin.onunload();
    expect(secondStop).toHaveBeenCalledTimes(1);
    expect(plugin._scheduledPublishActive).toBe(false);
  });

  it('syncNote derives title from 48- prefixed basename and uploads vault-relative frontmatter cover', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const fetchSpy = vi.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }),
    }));
    const originalWindowFetch = window.fetch;
    window.fetch = fetchSpy;
    vi.stubGlobal('fetch', fetchSpy);
    harness.plugin.settings.scheduledPublish.folderPaths = ['articles'];
    const notePath = 'articles/48-上海便宜的网约车.md';
    const coverPath = 'covers/48-cover.png';
    const note = {
      path: notePath,
      basename: '48-上海便宜的网约车',
      extension: 'md',
      frontmatter: { date: '2026-12-24', cover: coverPath },
    };
    const coverFile = { path: coverPath, name: '48-cover.png', extension: 'png', basename: '48-cover' };
    const originalGet = harness.app.vault.getAbstractFileByPath;
    harness.app.vault.getAbstractFileByPath = (p) => {
      if (p === notePath) return note;
      if (p === coverPath) return coverFile;
      return originalGet(p);
    };
    const originalGetMarkdownFiles = harness.app.vault.getMarkdownFiles;
    harness.app.vault.getMarkdownFiles = () => [...originalGetMarkdownFiles(), note];

    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p></section>',
        notify: () => {},
        log: () => {},
        now: () => new Date(2026, 11, 24, 9, 0, 0),
      },
    });

    const result = await runtime.service.runNow({ date: '2026-12-24' });
    expect(result.ran).toBe(true);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]).toMatchObject({ path: notePath, status: 'draft_done', succeeded: true });
    expect(harness.fakeApi.uploadCover).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.createDraft).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.createDraft.mock.calls[0][0]).toMatchObject({
      title: '上海便宜的网约车',
      thumb_media_id: 'thumb-1',
    });
    expect(fetchSpy).toHaveBeenCalledWith(`app://local/${coverPath}`);
    window.fetch = originalWindowFetch;
  });

  it('syncNote uses settings.defaultCover when frontmatter cover and article images are missing', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const defaultCoverPath = '公众号/团子和蛋糕的文章/assets/默认封面.jpeg';
    harness.plugin.settings.defaultCover = defaultCoverPath;
    const defaultCoverFile = { path: defaultCoverPath, name: '默认封面.jpeg', extension: 'jpeg', basename: '默认封面' };
    const originalGet = harness.app.vault.getAbstractFileByPath;
    harness.app.vault.getAbstractFileByPath = (p) => {
      if (p === defaultCoverPath) return defaultCoverFile;
      return originalGet(p);
    };
    // 去掉 frontmatter cover，且正文无任何图片
    const note = harness.app.vault.getAbstractFileByPath('posts/a.md');
    note.frontmatter = { date: '2026-12-24', title: '今日文章', excerpt: '摘要' };
    const fetchSpy = vi.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>只有文字，没有图片。</p></section>',
        notify: () => {},
        log: () => {},
      },
    });

    const created = await runtime.syncNote({ path: 'posts/a.md', accountId: 'acc-1', existingMediaId: '' });
    expect(created).toEqual({ mediaId: 'media-new' });
    expect(harness.fakeApi.uploadCover).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.uploadCover.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(harness.fakeApi.createDraft).toHaveBeenCalledTimes(1);
    expect(harness.fakeApi.createDraft.mock.calls[0][0]).toMatchObject({
      title: '今日文章',
      thumb_media_id: 'thumb-1',
    });
    expect(fetchSpy).toHaveBeenCalledWith(`app://local/${defaultCoverPath}`);
  });

  it('syncNote frontmatter cover still wins over settings.defaultCover', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    const defaultCoverPath = '公众号/团子和蛋糕的文章/assets/默认封面.jpeg';
    harness.plugin.settings.defaultCover = defaultCoverPath;
    const defaultCoverFile = { path: defaultCoverPath, name: '默认封面.jpeg', extension: 'jpeg', basename: '默认封面' };
    const originalGet = harness.app.vault.getAbstractFileByPath;
    harness.app.vault.getAbstractFileByPath = (p) => {
      if (p === defaultCoverPath) return defaultCoverFile;
      return originalGet(p);
    };
    const fetchSpy = vi.fn(async () => ({
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }),
    }));
    vi.stubGlobal('fetch', fetchSpy);
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p></section>',
        notify: () => {},
        log: () => {},
      },
    });

    await runtime.syncNote({ path: 'posts/a.md', accountId: 'acc-1', existingMediaId: '' });
    expect(harness.fakeApi.uploadCover).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('app://local/cover.png');
    expect(fetchSpy).not.toHaveBeenCalledWith(`app://local/${defaultCoverPath}`);
  });

  it('syncNote keeps the missing-cover error when defaultCover is empty', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    const harness = createHarness();
    harness.plugin.settings.defaultCover = '';
    const note = harness.app.vault.getAbstractFileByPath('posts/a.md');
    note.frontmatter = { date: '2026-12-24', title: '今日文章' };
    const runtime = createScheduledPublishRuntime({
      plugin: harness.plugin,
      app: harness.app,
      overrides: {
        createApi: () => harness.fakeApi,
        renderArticleToHtml: async () => '<section><p>只有文字，没有图片。</p></section>',
        notify: () => {},
        log: () => {},
      },
    });

    await expect(
      runtime.syncNote({ path: 'posts/a.md', accountId: 'acc-1', existingMediaId: '' }),
    ).rejects.toThrow('未设置封面图，同步失败。请在弹窗中上传封面。');
    expect(harness.fakeApi.uploadCover).not.toHaveBeenCalled();
  });
});

describe('Scheduled publish run-now notice', () => {
  let AppleStylePlugin;

  beforeEach(() => {
    globalThis.__obsidianNoticeRegistry = [];
    ({ AppleStylePlugin } = loadInputModule());
  });

  function makePluginWithRunResult(runResult) {
    const plugin = new AppleStylePlugin();
    plugin.settings = { scheduledPublish: { folderPaths: ['公众号/团子和蛋糕的文章'] } };
    plugin.ensureScheduledPublishRuntime = vi.fn(() => ({
      service: { runNow: vi.fn(async () => runResult) },
    }));
    return plugin;
  }

  it('shows a zero-match explanation with folders and date when nothing matched', async () => {
    const plugin = makePluginWithRunResult({
      ran: true,
      date: '2026-12-25',
      results: [],
      summary: { total: 0, succeeded: 0, failed: 0, skipped: 0 },
    });

    await plugin.runScheduledPublishNow();

    const notice = globalThis.__obsidianNoticeRegistry.at(-1);
    expect(notice?.message).toContain('今日没有匹配的文章');
    expect(notice?.message).toContain('公众号/团子和蛋糕的文章');
    expect(notice?.message).toContain('2026-12-25');
    expect(notice?.message).toContain('frontmatter date');
  });

  it('keeps the summary notice when at least one article matched', async () => {
    const plugin = makePluginWithRunResult({
      ran: true,
      date: '2026-12-25',
      results: [{ succeeded: true }],
      summary: { total: 1, succeeded: 1, failed: 0, skipped: 0 },
    });

    await plugin.runScheduledPublishNow();

    const notice = globalThis.__obsidianNoticeRegistry.at(-1);
    expect(notice?.message).toBe('定时发布已执行：成功 1，失败 0，跳过 0');
  });
});

describe('Scheduled publish reset last run date', () => {
  let AppleStylePlugin;

  beforeEach(() => {
    globalThis.__obsidianNoticeRegistry = [];
    ({ AppleStylePlugin } = loadInputModule());
  });

  it('plugin.resetScheduledPublishLastRun calls service.resetLastRunDate, notifies and refreshes active scheduler', async () => {
    const plugin = new AppleStylePlugin();
    plugin.settings = { scheduledPublish: { enabled: true, dailyTime: '08:00', folderPaths: ['posts'] } };
    const resetLastRunDate = vi.fn(async () => '');
    plugin.ensureScheduledPublishRuntime = vi.fn(() => ({
      service: { resetLastRunDate },
    }));
    plugin.refreshScheduledPublishScheduler = vi.fn();
    plugin._scheduledPublishActive = true;

    const result = await plugin.resetScheduledPublishLastRun();

    expect(resetLastRunDate).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ reset: true, lastRunDate: '' });
    expect(plugin.refreshScheduledPublishScheduler).toHaveBeenCalledTimes(1);
    expect(globalThis.__obsidianNoticeRegistry.at(-1)?.message).toBe('已重置今日定时发布运行记录');
  });

  it('plugin.resetScheduledPublishLastRun does not refresh scheduler when inactive', async () => {
    const plugin = new AppleStylePlugin();
    plugin.settings = { scheduledPublish: { enabled: false, dailyTime: '08:00', folderPaths: ['posts'] } };
    plugin.ensureScheduledPublishRuntime = vi.fn(() => ({
      service: { resetLastRunDate: vi.fn(async () => '') },
    }));
    plugin.refreshScheduledPublishScheduler = vi.fn();
    plugin._scheduledPublishActive = false;

    const result = await plugin.resetScheduledPublishLastRun();

    expect(result.reset).toBe(true);
    expect(plugin.refreshScheduledPublishScheduler).not.toHaveBeenCalled();
  });

  it('plugin.resetScheduledPublishLastRun reports unavailable runtime without throwing', async () => {
    const plugin = new AppleStylePlugin();
    plugin.ensureScheduledPublishRuntime = vi.fn(() => null);

    const result = await plugin.resetScheduledPublishLastRun();

    expect(result).toEqual({ reset: false, reason: 'runtime_unavailable' });
    expect(globalThis.__obsidianNoticeRegistry.at(-1)?.message).toContain('无法重置定时发布运行记录');
  });

  it('runtime service resetLastRunDate enables catch-up run today after a previous run', async () => {
    const { createScheduledPublishRuntime } = await import('../views/scheduled-publish-runtime.js');
    let pluginData = {
      scheduledPublish: { enabled: true, dailyTime: '08:00', folderPaths: ['posts'], accountId: 'acc-1', defaultMode: 'draft' },
      wechatAccounts: [{ id: 'acc-1', name: '公众号 A', appId: 'wx1', appSecret: 's1' }],
      defaultAccountId: 'acc-1',
      proxyUrl: 'https://proxy.example.com',
      clientId: 'client-1',
      cleanupAfterSync: false,
    };
    const note = {
      path: 'posts/a.md',
      basename: 'a',
      extension: 'md',
      frontmatter: { date: '2026-12-24', title: '今日文章', excerpt: '摘要', cover: 'cover.png' },
    };
    const cover = { path: 'cover.png', name: 'cover.png', extension: 'png', basename: 'cover' };
    const app = {
      vault: {
        configDir: '.obsidian',
        adapter: { basePath: '/vault' },
        getAbstractFileByPath: (path) => (path === 'posts/a.md' ? note : path === 'cover.png' ? cover : null),
        getResourcePath: (target) => `app://local/${target.path}`,
        read: async () => `---\ntitle: 今日文章\ndate: 2026-12-24\n---\n\n# 今日文章\n\n正文内容。`,
        getMarkdownFiles: () => [note, cover],
        readBinary: async () => new ArrayBuffer(4),
      },
      metadataCache: {
        getFileCache: (file) => ({ frontmatter: file.frontmatter || {} }),
        getFirstLinkpathDest: (linkpath) => (linkpath === 'cover.png' ? cover : null),
      },
      workspace: { getActiveFile: () => null },
    };
    const plugin = {
      app,
      manifest: { dir: '/vault/.obsidian/plugins/demo', id: 'demo' },
      settings: pluginData,
      loadData: vi.fn(async () => JSON.parse(JSON.stringify(pluginData))),
      saveData: vi.fn(async (data) => { pluginData = JSON.parse(JSON.stringify(data)); }),
    };
    const fakeApi = {
      uploadCover: vi.fn(async () => ({ media_id: 'thumb-1' })),
      uploadImage: vi.fn(async () => ({ url: 'https://mmbiz.qpic.cn/x.jpg' })),
      createDraft: vi.fn(async () => ({ media_id: 'media-new' })),
      updateDraft: vi.fn(async () => ({ errcode: 0 })),
      actionWithTokenRetry: async (action) => action('token-1'),
      async requestWithRetry(fn) { return fn(); },
      async sendRequest() { return {}; },
    };
    const runtime = createScheduledPublishRuntime({
      plugin,
      app,
      overrides: {
        createApi: () => fakeApi,
        renderArticleToHtml: async () => '<section><p>正文内容。</p></section>',
        notify: () => {},
        log: () => {},
        now: () => new Date(2026, 11, 24, 9, 0, 0),
      },
    });

    const first = await runtime.service.runScheduledIfDue();
    expect(first.ran).toBe(true);
    expect(pluginData.scheduledPublishState.lastRunDate).toBe('2026-12-24');
    expect(await runtime.service.runScheduledIfDue()).toMatchObject({ ran: false, reason: 'already_ran_today' });

    expect(await runtime.service.resetLastRunDate()).toBe('');
    expect(pluginData.scheduledPublishState.lastRunDate).toBe('');

    const second = await runtime.service.runScheduledIfDue();
    expect(second.ran).toBe(true);
    expect(fakeApi.createDraft).toHaveBeenCalledTimes(1);
    expect(fakeApi.updateDraft).toHaveBeenCalledTimes(1);
  });
});
