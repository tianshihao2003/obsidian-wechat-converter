/*
## 核心功能

实现插件设置页中的定时发布配置区块：启用、每日时间、目录选择、账号、默认模式与立即运行。

## 输入

接收插件设置、SettingTab 生命周期与 vault 文件树。

## 输出

输出 `scheduledPublishSettingsMethods`，供 `AppleStyleSettingTab` 装配。

## 定位

位于 views/settings/，负责设置 UI 层；配置归一化与调度规则在 `services/scheduled-publish.js`。

## 依赖

关键依赖：`../apple-style-view-shared.js`、`./section-header.js`、`../../services/scheduled-publish.js`。

## 维护规则

- 设置变更统一通过 `saveScheduledPublishConfig` 保存并调用 `plugin.refreshScheduledPublishScheduler()`。
*/

import {
  Notice,
  Setting,
  getActiveDocumentCompat,
  refreshSettingTabCompat,
} from '../apple-style-view-shared.js';
import { renderSectionHeader } from './section-header.js';
import {
  normalizeScheduledPublishSettings,
  parseDailyTime,
  SCHEDULED_PUBLISH_MODES,
} from '../../services/scheduled-publish.js';

/** @type {ScheduledPublishSettingsMethodsContract & ThisType<AppleStyleSettingTabContract>} */
const scheduledPublishSettingsMethods = {
  /* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call -- reason: 定时发布设置区块读取动态 vault 文件树与插件运行时方法，Obsidian 运行时类型按结构校验 */
  /**
   * 读取 vault 内目录路径（排除根目录与文件），用于定时发布的目录选择。
   * @param {unknown} app
   * @returns {string[]}
   */
  listScheduledPublishVaultFolders(app) {
    const vault = /** @type {{ getAllLoadedFiles?: () => unknown }} */ (app?.vault || {});
    if (typeof vault.getAllLoadedFiles !== 'function') return [];
    const entries = vault.getAllLoadedFiles();
    if (!Array.isArray(entries)) return [];
    const folders = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const record = /** @type {Record<string, unknown>} */ (entry);
      const path = typeof record.path === 'string' ? record.path : '';
      if (!path || path === '/' || path === '') continue;
      // TFolder 有 children 数组；TFile 没有
      if (!Array.isArray(record.children)) continue;
      folders.push(path);
    }
    return folders.sort((left, right) => left.localeCompare(right));
  },

  /**
   * 保存定时发布配置并通知插件刷新调度器。
   * @param {{ enabled: boolean, dailyTime: string, folderPaths: string[], accountId: string, defaultMode: 'draft'|'publish' }} next
   */
  async saveScheduledPublishConfig(next) {
    const normalized = normalizeScheduledPublishSettings(next);
    this.plugin.settings.scheduledPublish = normalized;
    const saved = await this.plugin.saveSettings();
    if (saved && saved.success === false) return false;
    if (typeof this.plugin.refreshScheduledPublishScheduler === 'function') {
      this.plugin.refreshScheduledPublishScheduler();
    }
    return true;
  },

  /**
   * 渲染「定时发布」设置区块：启用、每日时间、目录选择、账号、默认模式与立即运行。
   * @param {ObsidianElementLike} containerEl
   */
  renderScheduledPublishSection(containerEl) {
    renderSectionHeader(containerEl, 'calendar-clock', '定时发布');

    const current = normalizeScheduledPublishSettings(this.plugin.settings.scheduledPublish);
    const accounts = Array.isArray(this.plugin.settings.wechatAccounts) ? this.plugin.settings.wechatAccounts : [];
    const hasValidAccount = accounts.some((account) => account && account.id === current.accountId);
    const effectiveAccountId = hasValidAccount ? current.accountId : (accounts.find((account) => account.id === this.plugin.settings.defaultAccountId)?.id || accounts[0]?.id || '');

    containerEl.createEl('p', {
      text: '按 frontmatter 的 date 字段（YYYY-MM-DD）在每天指定时间自动同步/发布配置目录内的文章；frontmatter 写 wechat_mode: draft 或 publish 可覆盖默认模式。',
      cls: 'setting-item-description',
    });

    new Setting(containerEl)
      .setName('启用定时发布')
      .setDesc('开启后，插件加载时与每日到达时间时自动处理当天文章（每天只自动运行一次；先添加到目录）')
      .addToggle((toggle) => toggle
        .setValue(current.enabled)
        .onChange(async (value) => {
          if (value && current.folderPaths.length === 0) {
            new Notice('请先添加至少一个定时发布目录');
            refreshSettingTabCompat(this);
            return;
          }
          current.enabled = value;
          await this.saveScheduledPublishConfig(current);
          refreshSettingTabCompat(this);
        }));

    new Setting(containerEl)
      .setName('每日运行时间')
      .setDesc('24 小时制 HH:mm，例如 08:00。错过时间后会在插件下次加载时补跑当天一次')
      .addText((text) => text
        .setPlaceholder('08:00')
        .setValue(current.dailyTime || '08:00')
        .onChange(async (value) => {
          const parsed = parseDailyTime(value);
          if (!parsed) {
            new Notice('时间格式无效，请填写 HH:mm（例如 08:00）');
            return;
          }
          current.dailyTime = parsed.text;
          await this.saveScheduledPublishConfig(current);
        }));

    // 目录选择（至少一个）
    const folders = this.listScheduledPublishVaultFolders(this.app);
    const folderSetting = new Setting(containerEl)
      .setName('文章目录')
      .setDesc('选择需要定时处理的 vault 目录（可添加多个，子目录自动包含）');

    let selectedFolder = folders.find((folder) => !current.folderPaths.includes(folder)) || '';
    if (folders.length > 0) {
      folderSetting.addDropdown((dropdown) => {
        for (const folder of folders) {
          dropdown.addOption(folder, folder);
        }
        dropdown.setValue(selectedFolder);
        dropdown.onChange((value) => {
          selectedFolder = value;
        });
      });
      folderSetting.addButton((button) => button
        .setButtonText('添加目录')
        .onClick(async () => {
          const target = selectedFolder || folders.find((folder) => !current.folderPaths.includes(folder)) || '';
          if (!target) {
            new Notice('没有可添加的目录');
            return;
          }
          if (current.folderPaths.includes(target)) {
            new Notice('该目录已在定时发布列表中');
            return;
          }
          current.folderPaths = [...current.folderPaths, target];
          await this.saveScheduledPublishConfig(current);
          refreshSettingTabCompat(this);
        }));
    } else {
      folderSetting.addButton((button) => button
        .setButtonText('手动输入目录')
        .onClick(async () => {
          const activeDocument = getActiveDocumentCompat();
          if (!activeDocument?.body) return;
          const input = /** @type {HTMLInputElement} */ (activeDocument.createElement('input'));
          input.type = 'text';
          input.placeholder = '例如 posts/daily';
          input.setCssStyles({ width: '220px' });
          const confirmBtn = activeDocument.createElement('button');
          confirmBtn.textContent = '添加';
          confirmBtn.onclick = async () => {
            const normalized = this.normalizeVaultPath(input.value);
            if (!normalized) {
              new Notice('请填写 vault 内相对目录');
              return;
            }
            if (current.folderPaths.includes(normalized)) {
              new Notice('该目录已在定时发布列表中');
              return;
            }
            current.folderPaths = [...current.folderPaths, normalized];
            await this.saveScheduledPublishConfig(current);
            refreshSettingTabCompat(this);
          };
          const row = folderSetting.settingEl.createDiv({ cls: 'scheduled-publish-folder-input-row' });
          row.append(input, confirmBtn);
        }));
    }

    if (current.folderPaths.length === 0) {
      containerEl.createEl('p', {
        text: '尚未添加目录。至少添加一个目录后才能启用定时发布。',
        cls: 'setting-item-description',
      });
    } else {
      const listEl = containerEl.createDiv({ cls: 'scheduled-publish-folder-list' });
      for (const folder of current.folderPaths) {
        const item = listEl.createDiv({ cls: 'scheduled-publish-folder-item' });
        item.createSpan({ text: folder, cls: 'scheduled-publish-folder-path' });
        const removeBtn = item.createEl('button', { text: '移除', cls: 'wechat-btn-small' });
        removeBtn.onclick = async () => {
          current.folderPaths = current.folderPaths.filter((entry) => entry !== folder);
          if (current.folderPaths.length === 0) current.enabled = false;
          await this.saveScheduledPublishConfig(current);
          refreshSettingTabCompat(this);
        };
      }
    }

    new Setting(containerEl)
      .setName('发布账号')
      .setDesc(accounts.length === 0 ? '尚未配置公众号账号，请先在上方「微信公众号账号」中添加' : '定时发布使用的公众号账号（留空则使用默认账号）')
      .addDropdown((dropdown) => {
        dropdown.addOption('', '使用默认账号');
        for (const account of accounts) {
          if (!account || !account.id) continue;
          dropdown.addOption(account.id, account.name || account.id);
        }
        dropdown.setValue(effectiveAccountId);
        dropdown.onChange(async (value) => {
          current.accountId = value;
          await this.saveScheduledPublishConfig(current);
        });
      });

    new Setting(containerEl)
      .setName('默认发布模式')
      .setDesc('仅草稿：只创建/更新微信草稿；直接发布：草稿完成后调用 freepublish 正式发布（每篇仅自动提交一次，失败需手动重试）')
      .addDropdown((dropdown) => {
        dropdown.addOption('draft', '仅草稿');
        dropdown.addOption('publish', '直接发布');
        dropdown.setValue(SCHEDULED_PUBLISH_MODES.includes(/** @type {any} */ (current.defaultMode)) ? current.defaultMode : 'draft');
        dropdown.onChange(async (value) => {
          current.defaultMode = value === 'publish' ? 'publish' : 'draft';
          await this.saveScheduledPublishConfig(current);
        });
      });

    new Setting(containerEl)
      .setName('立即运行')
      .setDesc('立即按当前配置处理今天（本地日期）的文章，不影响每日定时运行记录')
      .addButton((button) => button
        .setButtonText('立即运行')
        .onClick(async () => {
          if (typeof this.plugin.runScheduledPublishNow !== 'function') {
            new Notice('当前环境不支持立即运行定时发布');
            return;
          }
          if (current.folderPaths.length === 0) {
            new Notice('请先添加至少一个定时发布目录');
            return;
          }
          await this.plugin.runScheduledPublishNow();
        }));

    new Setting(containerEl)
      .setName('重置今日运行记录')
      .setDesc('清除今日已运行标记；若已过每日运行时间且已启用，会立即重新触发一次（草稿记录中的 media_id 关联保留，重复运行会更新已有草稿）')
      .addButton((button) => button
        .setButtonText('重置')
        .onClick(async () => {
          if (typeof this.plugin.resetScheduledPublishLastRun !== 'function') {
            new Notice('当前环境不支持重置定时发布运行记录');
            return;
          }
          await this.plugin.resetScheduledPublishLastRun();
          refreshSettingTabCompat(this);
        }));
  },

  /* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call -- reason: 结束定时发布设置区块动态边界豁免 */

};

export { scheduledPublishSettingsMethods };
