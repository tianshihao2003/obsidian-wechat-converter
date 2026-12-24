/*
## 核心功能

验证样式源文件的职责拆分与构建顺序。

## 输入

读取样式构建脚本与 styles/ 下的 CSS 源文件。

## 输出

断言保留下来的样式片段按稳定顺序参与构建，且隐藏包装容器的显式规则存在。

## 定位

位于 tests/，覆盖样式源文件模块化的静态合同。

## 依赖

关键依赖：Vitest、node:fs、node:path。

## 维护规则

- 本 fork 已移除卡片、贴图、AI 编排、飞书与多平台样式片段，测试同步收敛到保留片段。
- 新增或调整样式片段时同步更新顺序断言。
- 只断言职责和级联合同，不复制具体视觉数值。
*/

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readProjectFile = (filePath) => readFileSync(resolve(process.cwd(), filePath), 'utf8');

describe('stylesheet source structure', () => {
  it('keeps responsibility-specific fragments in stable cascade order', () => {
    const buildScript = readProjectFile('scripts/build-styles.mjs');
    const expectedOrder = [
      'styles/base.css',
      'styles/toolbar.css',
      'styles/style-panel.css',
      'styles/style-controls.css',
      'styles/preview.css',
      'styles/settings-base.css',
      'styles/wechat-settings.css',
      'styles/wechat-publish.css',
      'styles/settings-tabs.css',
      'styles/material-picker.css',
      'styles/custom-theme-modal.css',
      'styles/about-settings.css',
    ];

    let previousIndex = -1;
    for (const fragment of expectedOrder) {
      const currentIndex = buildScript.indexOf(`"${fragment}"`);
      expect(currentIndex, `${fragment} should participate in the stylesheet build`).toBeGreaterThan(-1);
      expect(currentIndex, `${fragment} should follow the previous fragment`).toBeGreaterThan(previousIndex);
      previousIndex = currentIndex;
    }
  });

  it('does not reference removed feature fragments in the build script', () => {
    const buildScript = readProjectFile('scripts/build-styles.mjs');
    const removedFragments = [
      'styles/ai-layout.css',
      'styles/card-preview.css',
      'styles/card-settings.css',
      'styles/card-export.css',
      'styles/card-export-progress.css',
      'styles/card-publish.css',
      'styles/card-media-picker.css',
      'styles/sticker-settings.css',
      'styles/sticker-preview.css',
      'styles/sticker-publish.css',
      'styles/multi-platform.css',
      'styles/multi-platform-empty-state.css',
      'styles/feishu.css',
      'styles/promo.css',
      'styles/ai-settings.css',
    ];
    for (const fragment of removedFragments) {
      expect(buildScript).not.toContain(`"${fragment}"`);
    }
  });

  it('keeps article setting sections spaced after the article mode wrapper', () => {
    const stylePanel = readProjectFile('styles/style-panel.css');

    expect(stylePanel).toMatch(/\.apple-settings-article-wrapper:not\(\.hidden\)\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*24px;/s);
    expect(stylePanel).toMatch(/\.apple-converter-container\.apple-converter-mobile\s+\.apple-settings-article-wrapper:not\(\.hidden\)\s*\{[^}]*gap:\s*12px;/s);
    expect(stylePanel).not.toMatch(/\.apple-settings-article-wrapper\s*\{[^}]*display:\s*flex;/s);
  });

  it('defines explicit display: none for hidden settings wrappers and container elements', () => {
    const baseCss = readProjectFile('styles/base.css');
    const stylePanel = readProjectFile('styles/style-panel.css');

    expect(baseCss).toMatch(/\.apple-converter-container\s+\.hidden[\s\S]*display:\s*none/);
    expect(stylePanel).toMatch(/\.apple-settings-article-wrapper\.hidden[\s\S]*display:\s*none/);
  });
});
