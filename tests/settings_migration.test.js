/*
## 核心功能

覆盖 settings migration 相关行为的 Vitest 测试用例。

## 输入

接收被测模块、mock 的 Obsidian/jsdom 环境、fixture Markdown/HTML 和断言数据。

## 输出

输出自动化断言结果，保护渲染、同步、设置、安全或 UI 行为不回归。

## 定位

位于 tests/，是回归测试层；测试应描述用户可见或服务契约行为。

## 依赖

关键依赖：Vitest、项目 mock/helper，以及被测的 settings migration 模块。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 tests 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { loadInputModule } = require('./helpers/input-module.cjs');
describe('AppleStylePlugin - Settings Migration', () => {
  let AppleStylePlugin;

  beforeEach(() => {
    vi.resetModules();
    AppleStylePlugin = loadInputModule().default;
  });

  it('should migrate legacy folder cleanup config to cleanupDirTemplate', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      cleanupAfterSync: true,
      cleanupUseSystemTrash: true,
      cleanupRootDir: 'published',
      cleanupTarget: 'folder',
      cleanupDirTemplate: '',
      wechatAccounts: [],
      defaultAccountId: '',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.cleanupDirTemplate).toBe('published/{{note}}_img');
    expect(plugin.settings.cleanupRootDir).toBeUndefined();
    expect(plugin.settings.cleanupTarget).toBeUndefined();
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('should not override existing cleanupDirTemplate during migration', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      cleanupAfterSync: true,
      cleanupUseSystemTrash: true,
      cleanupRootDir: 'published',
      cleanupTarget: 'folder',
      cleanupDirTemplate: 'articles/{{note}}_img',
      wechatAccounts: [],
      defaultAccountId: '',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.cleanupDirTemplate).toBe('articles/{{note}}_img');
    expect(plugin.settings.cleanupRootDir).toBeUndefined();
    expect(plugin.settings.cleanupTarget).toBeUndefined();
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('should remove deprecated legacy/parity render flags in native-only mode', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      useTripletPipeline: false,
      tripletFallbackToPhase2: false,
      enforceTripletParity: false,
      tripletParityMaxLengthDelta: 8,
      tripletParityMaxSegmentCount: 2,
      tripletParityVerboseLog: true,
      useNativePipeline: true,
      enableLegacyFallback: false,
      enforceNativeParity: false,
      wechatAccounts: [],
      defaultAccountId: '',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.useTripletPipeline).toBeUndefined();
    expect(plugin.settings.tripletFallbackToPhase2).toBeUndefined();
    expect(plugin.settings.enforceTripletParity).toBeUndefined();
    expect(plugin.settings.tripletParityMaxLengthDelta).toBeUndefined();
    expect(plugin.settings.tripletParityMaxSegmentCount).toBeUndefined();
    expect(plugin.settings.tripletParityVerboseLog).toBeUndefined();
    expect(plugin.settings.useNativePipeline).toBeUndefined();
    expect(plugin.settings.enableLegacyFallback).toBeUndefined();
    expect(plugin.settings.enforceNativeParity).toBeUndefined();
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('should not write settings when no migration is needed', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [],
      defaultAccountId: '',
      cleanupDirTemplate: '',
      cleanupAfterSync: false,
      cleanupUseSystemTrash: true,
      clientId: 'client-123456',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.saveData).not.toHaveBeenCalled();
  });

  it('should not inject removed AI/bridge/feishu defaults on load', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [],
      defaultAccountId: '',
      cleanupDirTemplate: '',
      clientId: 'client-123456',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.ai).toBeUndefined();
    expect(plugin.settings.multiPlatformSync).toBeUndefined();
    expect(plugin.settings.feishuSync).toBeUndefined();
    expect(plugin.settings.cardDefaults).toBeUndefined();
    expect(plugin.settings.quoteCalloutStyleMode).toBe('theme');
    expect(plugin.saveData).not.toHaveBeenCalled();
  });

  it('should keep legacy wechat accounts unchanged until publish defaults are explicitly saved', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [{
        id: 'acc-1',
        name: '公众号 A',
        appId: 'wx123',
        appSecret: 'sec',
        author: '作者',
      }],
      defaultAccountId: 'acc-1',
      clientId: 'client-123456',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('contentSourceUrl');
    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('enableOriginal');
    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('allowReprint');
    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('openComment');
    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('onlyFansCanComment');
    expect(plugin.saveData).not.toHaveBeenCalled();
  });

  it('should remove deprecated originality and reprint flags from stored wechat accounts', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [{
        id: 'acc-1',
        name: '公众号 A',
        appId: 'wx123',
        appSecret: 'sec',
        author: '作者',
        enableOriginal: true,
        allowReprint: false,
        openComment: true,
      }],
      defaultAccountId: 'acc-1',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('enableOriginal');
    expect(plugin.settings.wechatAccounts[0]).not.toHaveProperty('allowReprint');
    expect(plugin.settings.wechatAccounts[0].openComment).toBe(true);
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('should normalize legacy flat draft cache shape', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [],
      defaultAccountId: '',
      draftCache: {
        'folder\\note.md': {
          mediaId: 'draft-media',
          accountId: 'acc-1',
          title: 'Note',
          updatedAt: 100,
        },
      },
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.draftCache).toEqual({
      version: 1,
      articles: {
        'folder/note.md': {
          sourcePath: 'folder/note.md',
          mediaId: 'draft-media',
          accountId: 'acc-1',
          title: 'Note',
          index: 0,
          updatedAt: 100,
        },
      },
    });
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('should auto-generate clientId when it is missing and trigger a save', async () => {
    const plugin = new AppleStylePlugin();
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [],
      defaultAccountId: '',
      cleanupDirTemplate: '',
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    expect(plugin.settings.clientId).toBeTruthy();
    expect(plugin.settings.clientId.startsWith('wp_dev_')).toBe(true);
    expect(plugin.saveData).toHaveBeenCalledTimes(1);
  });

  it('tolerates legacy multiPlatformSync settings without crashing or mutating them', async () => {
    const plugin = new AppleStylePlugin();
    const legacyBridge = {
      enabled: true,
      token: 'migration-token',
      connectedClients: [{
        extensionInstanceId: 'browser-A',
        status: 'connected',
        capabilities: { proLicensed: true },
      }],
    };
    plugin.loadData = vi.fn().mockResolvedValue({
      wechatAccounts: [],
      defaultAccountId: '',
      clientId: 'client-123456',
      multiPlatformSync: legacyBridge,
    });
    plugin.saveData = vi.fn().mockResolvedValue(undefined);

    await plugin.loadSettings();

    // 已移除功能的旧字段原样保留在设置对象里，不做运行态改写
    expect(plugin.settings.multiPlatformSync).toEqual(legacyBridge);
    expect(plugin.saveData).not.toHaveBeenCalled();
  });
});
