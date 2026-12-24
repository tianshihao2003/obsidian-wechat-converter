/*
## 核心功能

定义仓库 ESLint 规则、扫描边界、Obsidian review 风险约束并接入上游 `eslint-plugin-obsidianmd` recommended 配置。

## 输入

接收 ESLint flat config 运行上下文、源码路径、上游推荐规则与项目 lint 脚本。

## 输出

输出 lint 配置数组，供 npm run lint 与 scan:guard 使用。

## 定位

位于根目录，是质量工具配置，不参与插件运行时。

## 依赖

关键依赖：`@eslint/js`、`globals`、`eslint-plugin-obsidianmd`、`@microsoft/eslint-plugin-sdl`、`@typescript-eslint/eslint-plugin`、`@typescript-eslint/parser`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 根目录 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
- 遵循 disable-reason 规范，任何规则例外与目录 override 均须提供清晰的原因注释。
*/

import js from "@eslint/js";
import globals from "globals";
import obsidianmd from "eslint-plugin-obsidianmd";
import sdl from "@microsoft/eslint-plugin-sdl";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * @param {unknown} pluginModule
 * @returns {Record<string, unknown>}
 */
function normalizePluginModule(pluginModule) {
  if (isRecord(pluginModule) && isRecord(pluginModule.default)) {
    return pluginModule.default;
  }
  return isRecord(pluginModule) ? pluginModule : {};
}

const typedParserOptions = {
  project: "./tsconfig.json",
  tsconfigRootDir: import.meta.dirname,
};

const upstream = normalizePluginModule(/** @type {unknown} */ (obsidianmd));
const upstreamRecommended = Array.isArray(upstream.configs?.recommended)
  ? upstream.configs.recommended
  : [];

export default [
  {
    files: ["**/*.{js,mjs,cjs,ts}"],
    rules: js.configs.recommended.rules,
  },
  ...upstreamRecommended,
  {
    plugins: {
      obsidianmd: normalizePluginModule(/** @type {unknown} */ (obsidianmd)),
      "@microsoft/sdl": normalizePluginModule(/** @type {unknown} */ (sdl)),
      "@typescript-eslint": normalizePluginModule(/** @type {unknown} */ (tsPlugin)),
    },
  },
  // Default CommonJS settings for plugin source files
  {
    files: ["**/*.js"],
    languageOptions: {
      parser: tsParser,
      parserOptions: typedParserOptions,
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.commonjs,
        // Obsidian APIs & globals
        obsidian: "readonly",
        moment: "readonly",
        createFragment: "readonly",
        // Third-party globals loaded by the app
        hljs: "readonly",
        markdownit: "readonly",
        // Project specific globals to ignore
        AppleTheme: "readonly",
        AppleStyleConverter: "readonly",
        ActiveTripletRenderer: "readonly",
        ActiveTripletSerializer: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "no-empty": "warn",
      "no-prototype-builtins": "off",
      // 社区扫描用 ESLint 内置规则默认值跑一遍，会把这些报成 "Unnecessary escape character"。
      // 本地关掉它等于把问题留到提交后才暴露（Round 20 就是这么漏的），所以三处规则块统一开启。
      "no-useless-escape": "error",
      "no-constant-condition": "off",
      "no-cond-assign": "off",
      "no-redeclare": "off",
      "no-extra-semi": "off",
      "no-inner-declarations": "off",
      "no-control-regex": "off", // Allow regex to check control characters like \x00
      "no-console": ["warn", { allow: ["warn", "error", "debug"] }],
      "obsidianmd/no-static-styles-assignment": "error",
      "obsidianmd/no-unsupported-api": "error",
      "obsidianmd/settings-tab/require-display": "warn",
      "obsidianmd/settings-tab/prefer-setting-definitions": "warn",
      "@microsoft/sdl/no-inner-html": "error",
      "@typescript-eslint/triple-slash-reference": ["warn", { path: "never" }],
      "@typescript-eslint/no-unsafe-assignment": "warn",
      "@typescript-eslint/no-unsafe-call": "warn",
      "@typescript-eslint/no-unsafe-return": "warn",
      "@typescript-eslint/no-unsafe-member-access": "warn",
      "@typescript-eslint/no-unsafe-argument": "warn",
    },
  },
  // Targeted ESM leaf modules. Keep this list explicit so the plugin entry
  // and dynamic Obsidian integration files can stay CommonJS until migrated.
  {
    files: [
      "eslint.config.mjs",
      "input.js",
      "services/article-image-assets.js",
      "services/chinese-punctuation.js",
      "services/concurrency.js",
      "services/custom-css-compiler.js",
      "services/custom-css-inliner.js",
      "services/custom-css-source.js",
      "services/custom-theme-adapter.js",
      "services/dependency-loader.js",
      "services/dom-utils.js",
      "services/engagement-card.js",
      "services/frontmatter-interpolator.js",
      "services/heading-ornaments.js",
      "services/heading-style-renderer.js",
      "services/html-subtree-protection.js",
      "services/image-border-settings.js",
      "services/image-source-utils.js",
      "services/image-swipe-callout.js",
      "services/markdown-it-math.js",
      "services/markdown-source.js",
      "services/markdown-utils.js",
      "services/math-capture.js",
      "services/math-delimiter-rules.js",
      "services/math-export-error.js",
      "services/math-export.js",
      "services/math-fingerprint.js",
      "services/math-host-error.js",
      "services/math-jax-tags.js",
      "services/math-renderer.js",
      "services/math-source.js",
      "services/mermaid-render-state.js",
      "services/native-renderer.js",
      "services/obsidian-compat.js",
      "services/obsidian-fetch-adapter.js",
      "services/obsidian-triplet-renderer-images.js",
      "services/obsidian-triplet-renderer-videos.js",
      "services/obsidian-triplet-renderer.js",
      "services/obsidian-triplet-serializer-dom.js",
      "services/obsidian-triplet-serializer-images.js",
      "services/obsidian-triplet-serializer-parity.js",
      "services/obsidian-triplet-serializer-utils.js",
      "services/obsidian-triplet-serializer.js",
      "services/path-utils.js",
      "services/plugin-settings.js",
      "services/pseudo-element-renderer.js",
      "services/public-ip.js",
      "services/publish-cleanup.js",
      "services/readable-error.js",
      "services/record-utils.js",
      "services/render-pipeline.js",
      "services/rendered-mermaid.js",
      "services/request-utils.js",
      "services/scheduled-article-selector.js",
      "services/scheduled-publish-store.js",
      "services/scheduled-publish.js",
      "services/screenshot-capture.js",
      "services/settings-guard.js",
      "services/sticker-constants.js",
      "services/svg-rasterizer.js",
      "services/sync-context.js",
      "services/theme-token-validator.js",
      "services/triplet-render-host.js",
      "services/wechat-api-utils.js",
      "services/wechat-api.js",
      "services/wechat-draft-cache.js",
      "services/wechat-html-cleaner.js",
      "services/wechat-image-transcoder.js",
      "services/wechat-list-indent.js",
      "services/wechat-math-upload.js",
      "services/wechat-media.js",
      "services/wechat-publish.js",
      "services/wechat-sync.js",
      "services/wechat-video.js",
      "services/wechat-whitespace-cleaner.js",
      "themes/apple-theme-config.js",
      "themes/apple-theme-headings.js",
      "themes/apple-theme.js",
      "views/apple-style-view-shared.js",
      "views/apple-style-view.js",
      "views/converter/clipboard.js",
      "views/converter/core.js",
      "views/converter/custom-theme-modal.js",
      "views/converter/heading-style-controls.js",
      "views/converter/image-border-controls.js",
      "views/converter/math-export.js",
      "views/converter/pane-min-width.js",
      "views/converter/panel-shell.js",
      "views/converter/phone-frame.js",
      "views/converter/settings-panel.js",
      "views/converter/style-panel.js",
      "views/converter/theme-color-controls.js",
      "views/publish-modal/material-picker.js",
      "views/publish-modal/publish-autofill-ui.js",
      "views/publish-modal/publish-context.js",
      "views/publish-modal/wechat-account-state.js",
      "views/publish-modal/wechat-modal-shell.js",
      "views/publish-modal/wechat-preview-export.js",
      "views/publish-modal/wechat-sync-action.js",
      "views/publish-modal/wechat-sync-modal.js",
      "views/publish-modal/wechat.js",
      "views/scheduled-publish-runtime.js",
      "views/settings/about-tab.js",
      "views/settings/apple-style-setting-tab.js",
      "views/settings/confirm-modal.js",
      "views/settings/scheduled-publish-section.js",
      "views/settings/section-header.js",
      "views/settings/settings-tab-shell.js",
      "views/settings/wechat-account-modal.js",
      "views/settings/wechat-tab.js",
      "views/shared/clipboard.js",
      "views/shared/view-constants.js",
      "views/shared/view-dom-helpers.js",
      "views/shared/view-state-utils.js",
    ],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "no-empty": "warn",
      "no-prototype-builtins": "off",
      "no-useless-escape": "error",
      "no-constant-condition": "off",
      "no-cond-assign": "off",
      "no-extra-semi": "off",
      "no-inner-declarations": "off",
      "no-control-regex": "off",
      "obsidianmd/no-static-styles-assignment": "error",
      "@microsoft/sdl/no-inner-html": "error",
    },
  },
  // ES Modules settings for tests, scripts, and .mjs files
  {
    files: ["tests/**/*.js", "**/scripts/**/*.mjs", "**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
        ...globals.browser,
        console: "readonly",
        process: "readonly",
        // vitest globals
        describe: "readonly",
        test: "readonly",
        it: "readonly",
        expect: "readonly",
        vi: "readonly",
        beforeEach: "readonly",
        afterEach: "readonly",
        beforeAll: "readonly",
        afterAll: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "no-empty": "warn",
      "no-prototype-builtins": "off",
      "no-useless-escape": "error",
      "no-constant-condition": "off",
      "no-cond-assign": "off",
      "no-extra-semi": "off",
      "no-inner-declarations": "off",
      "no-control-regex": "off",
      "no-console": "off",
      "@microsoft/sdl/no-inner-html": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "obsidianmd/no-unsupported-api": "off",
      "obsidianmd/settings-tab/require-display": "off",
      "obsidianmd/settings-tab/prefer-setting-definitions": "off",
    }
  },
  {
    files: ["__mocks__/**/*.js", "eslint.config.mjs"],
    rules: {
      "no-console": "off",
      "@microsoft/sdl/no-inner-html": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "obsidianmd/no-unsupported-api": "off",
      "obsidianmd/settings-tab/require-display": "off",
      "obsidianmd/settings-tab/prefer-setting-definitions": "off",
    },
  },
  {
    files: ["**/*.d.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: typedParserOptions,
    },
    plugins: {
      "@typescript-eslint": normalizePluginModule(/** @type {unknown} */ (tsPlugin)),
    },
    rules: {
      "no-undef": "off",
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-redundant-type-constituents": "warn",
      "@typescript-eslint/no-duplicate-type-constituents": "warn",
      "@typescript-eslint/triple-slash-reference": ["warn", { path: "never" }],
    },
  },
  // CommonJS override for .cjs files
  {
    files: ["**/*.cjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "no-empty": "warn",
      "no-control-regex": "off",
    }
  },
  // Tooling, tests, mocks, scripts, and type declarations overrides
  {
    files: [
      "tests/**",
      "__mocks__/**",
      "scripts/**",
      "**/*.mjs",
      "**/*.cjs",
      "**/*.d.ts",
    ],
    rules: {
      "obsidianmd/no-global-this": "off", // -- reason: test harnesses and tooling rely on globalThis in jsdom/Node environments
      "@typescript-eslint/no-require-imports": "off", // -- reason: test fixtures and scripts dynamically load modules using CommonJS require
      "@microsoft/sdl/no-inner-html": "off", // -- reason: test assertions construct and inspect direct HTML fixtures
      "no-unsanitized/property": "off", // -- reason: test fixtures directly assign HTML properties
      "no-unsanitized/method": "off", // -- reason: test fixtures use DOM insertion methods
      "no-eval": "off", // -- reason: tests evaluate runtime snippets to verify generated bundles
      "obsidianmd/hardcoded-config-path": "off", // -- reason: tests and mocks verify paths containing .obsidian configuration folder
      "obsidianmd/no-nodejs-modules": "off", // -- reason: test suites, benchmarks, and build scripts run in Node.js environment
      "obsidianmd/prefer-window-timers": "off", // -- reason: tests and tooling scripts use Node.js timer globals
      "obsidianmd/rule-custom-message": "off", // -- reason: scripts and tests define or inspect custom error messages
      "no-implicit-globals": "off", // -- reason: mocks and top-level scripts run in isolated script contexts
    },
  },
  // Legacy CommonJS conversion core override
  {
    files: ["converter.js"],
    rules: {
      "no-implicit-globals": "off", // -- reason: legacy markdown-it conversion core runs inside CommonJS module scope
    },
  },
  // Targeted UI sentence-case overrides for Chinese UI text
  {
    files: [
      "views/converter/custom-theme-modal.js",
      "views/converter/heading-style-controls.js",
      "views/converter/settings-panel.js",
      "views/publish-modal/wechat-account-state.js",
      "views/settings/about-tab.js",
      "views/settings/scheduled-publish-section.js",
      "views/settings/settings-tab-shell.js",
      "views/settings/wechat-account-modal.js",
      "views/settings/wechat-tab.js",
    ],
    rules: {
      "obsidianmd/ui/sentence-case": "off", // -- reason: Chinese UI copy triggers high false positives on technical acronyms and terms; copy review scheduled separately
    },
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
  },
  {
    ignores: [
      "main.js",
      "node_modules/",
      "coverage/",
      "lib/",
      "services/generated-embedded-deps.js",
      "dist/",
      "server/",
      // Tool-generated working dirs and agent skills: not project source,
      // skip linting so their generated code does not pollute CI output.
      ".agents/",
      ".codex/",
      ".openprd/",
      ".workbuddy/",
      ".alma-snapshots/",
    ],
  }
];
