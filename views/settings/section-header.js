/*
## 核心功能

提供设置页分节标题的统一渲染函数。

## 输入

接收 DOM 容器元素、Lucide 图标名称与标题文本。

## 输出

输出 `renderSectionHeader`。

## 定位

位于 views/settings/，属于轻量 UI 组件，不承载业务逻辑。

## 依赖

关键依赖：`../apple-style-view-shared.js`（attachIcon）。

## 维护规则

- 遵循无 emoji 规范，统一使用 Obsidian 原生 Lucide 图标。
- 修改逻辑后同步更新本文件说明书。
*/

import { attachIcon } from '../apple-style-view-shared.js';

/**
 * 渲染统一样式的带原生 Lucide 图标的 Section Header
 * @param {HTMLElement} containerEl
 * @param {string} iconName Lucide 图标名称
 * @param {string} title 标题文本
 * @returns {HTMLDivElement}
 */
export function renderSectionHeader(containerEl, iconName, title) {
  const header = containerEl.createDiv({ cls: 'apple-settings-about-section-header' });
  const iconSpan = header.createSpan({ cls: 'apple-settings-about-section-icon' });
  attachIcon(iconSpan, iconName);
  header.createSpan({ text: title });
  return header;
}
