# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Language Preferences
- Detect the language of the user's prompt (English or Chinese). Always reply in the same language unless explicitly asked otherwise.
- When drafting replies or documentation intended for Chinese audiences, ensure natural, native-level phrasing.

## Commands

- **Install Dependencies**: `npm install`
- **Build for Production**: `npm run build` (Generates runtime bundles + styles, minifies code, no sourcemaps)
- **Start Development Watcher**: `npm run dev` (Builds `main.js` and watches for changes)
- **Run Tests**: `npm test` (Vitest unit tests)
- **Run Single Test File**: `npm test -- path/to/test.test.js`
- **Test Coverage**: `npm test:coverage`
- **Linting**: `npm run lint`
- **Pre-release Checks**: `npm run review:guard` (Linting + tests + size checks + release validation)
- **Generate Runtime Bundles**: `npm run generate:runtime` (Runs before build, generates embedded deps)
- **Check Build Artifacts**: `npm run check:build-artifacts` (Validates generated files)

## Architecture & Structure

### Project Type
Obsidian Plugin (Node.js environment within Electron).

### Entry Point & Build System
- **Entry**: `input.js` (source) → `main.js` (built artifact, loaded by Obsidian)
- **Build**: esbuild via `esbuild.config.mjs`, targets `es2018` / CommonJS
- **Runtime Generation**: `scripts/generate-embedded-deps.mjs` runs before build to generate embedded runtime bundles (markdown-it, highlight.js, theme, converter)
- **ANY change to `input.js` requires `npm run build` to take effect.** Restarting the plugin alone is not enough.

### Core Modules (WeChat Official Account long-form only)

This fork keeps **only the WeChat Official Account long-form pipeline**: Markdown → WeChat rendered HTML → preview / copy / draft box sync. Image card mode, AI layout, Feishu sync, multi-platform publishing, browser-extension bridge, sticker/image-post mode and sponsor/promo surfaces are removed; there are no Pro/paid gates.

**Services Layer** (`services/`):
- **Article Conversion**: `converter.js` (Markdown → WeChat HTML, legacy monolith)
- **WeChat Integration**: `wechat-api.js`, `wechat-sync.js`, `wechat-html-cleaner.js`, `wechat-media.js`, `wechat-video.js`, `wechat-math-upload.js`, `wechat-draft-cache.js`
- **Image Processing**: `image-source-utils.js`, `article-image-assets.js`, `svg-rasterizer.js`, `screenshot-capture.js`
- **CSS & Styling**: `custom-css-*.js`, `custom-theme-adapter.js`, `theme-token-validator.js`, `themes/apple-theme.js`
- **Math**: `math-renderer.js`, `math-export.js`, `math-capture.js`, `math-source.js`
- **Settings & State**: `plugin-settings.js`, `settings-guard.js`, `publish-cleanup.js`, `publish-autofill-ui`

**Views Layer** (`views/`):
- **Main Panel**: `apple-style-view.js` (sidebar converter panel, settings UI)
- **Converter UI**: `views/converter/` (article preview rendering, style settings, theme modal, math export)
- **Publish Modal**: `views/publish-modal/` (WeChat draft sync modal, material picker)
- **Settings Tabs**: `views/settings/` (WeChat tab + About tab)
- **Shared Utilities**: `views/shared/` (state management, DOM helpers, view contracts)

### Output Architecture

The plugin supports **one rendering mode**: WeChat Official Account long-form article.

- Preview: `views/converter/core.js` → `converter.js` → `views/apple-style-view-shared.js` render runtime
- Copy: inline styles via `custom-css-inliner.js` + `wechat-html-cleaner.js`
- WeChat Sync: `wechat-html-cleaner.js` → `wechat-sync.js` → `wechat-api.js` (`draft/add`, `draft/update`)
- Custom CSS applies to preview, copy and draft targets

### Path Resolution Function Parity
- **Constraint**: `converter.js` contains 4 path processing functions that must stay synchronized with `services/path-utils.js` and `services/image-source-utils.js`:
  - `collapsePathSegments()`
  - `getFileUrlLocalPath()`
  - `getVaultAdapterBasePath()`
  - `getVaultRelativePathFromLocalPath()`
- **Rationale**: `converter.js` is the historical core of article conversion and importing shared modules would break its boundary. Duplication is intentional but must be managed carefully.
- **Test Guard**: `tests/converter_path_utils_parity.test.js` verifies implementation parity with 36 test cases covering edge cases.
- **Maintenance Rule**: When modifying any path resolution logic:
  1. Update both `converter.js` AND the corresponding functions in `services/`
  2. Run `npm test` to ensure the parity test passes
  3. Update function-level comments in both locations
- **Do NOT**: Attempt to extract these functions into a shared module. The test guard is sufficient.

## Development Notes

- **Language**: JavaScript/TypeScript (mixed)
- **External Dependencies**: `obsidian`, `electron`, and `@codemirror/*` packages are peer dependencies provided by the Obsidian app
- **UI/UX**: The plugin adds a ribbon icon and a command "Open Wechat Converter". It uses a side panel for live preview.
- **Image Handling**: Special attention is needed for local image paths (absolute/relative/WikiLink) and GIF handling (size limits)

## Best Practices & Lessons Learned

### 1. Bundling & Dependencies
- **Avoid Dynamic Requires**: Libraries that use `require(path.join(__dirname, 'package.json'))` will crash in Obsidian. Use `esbuild`'s `define` to inject static versions or mock the file system if possible.
- **ESM vs CJS**: When bundling CJS libraries (like `markdown-it` plugins), be wary of default exports. Always check `module.default || module`.
- **Rebuild Requirement**: `input.js` is the source for `main.js`. **ANY change to `input.js` requires `npm run build` to take effect.** Restarting the plugin is not enough if you haven't rebuilt.

### 2. WeChat Compatibility
- **Zero-CSS Strategy**: WeChat strips `<style>` and class-based styling. All visual elements must be inline styles or self-contained SVGs.
- **List Rendering Dual-Pipeline** (critical for v2.11.0+ list fixes):
    - **Preview path**: `views/converter/core.js` → `deriveNativePreviewHtml()` → theme styles (`themes/apple-theme.js`) apply `padding-left` via `resolveListIndent(fontFamily)` shared constant
    - **Copy/Publish path**: `views/converter/clipboard.js` → `enhanceHtmlForWechatPublishing` → `applyCustomCss({target:'wechat-copy'})` → `services/wechat-html-cleaner.js` `cleanHtmlForDraft(html)` → **ul/ol → hanging-indent pseudo-paragraphs** (WeChat editor rewrites `<ul>/<li>` and breaks alignment; fake paragraphs with `padding-left: Npx; text-indent: -14px/-18px/-14px` for unordered/ordered/task + `<span>• </span>` markers defeat this)
    - Top-level `<ol>` preserved (native numbering); all `<ul>` and nested `<ol>` become pseudo-paragraphs (`if (!isUl && depth < 2) return;` at `wechat-html-cleaner.js:767`)
    - `LIST_INDENT` in `themes/apple-theme-config.js` (sans/serif 20px, monospace 32px) is the **single source of truth** consumed by both theme (enum name) and cleaner (font-family string) via `resolveListIndent()` / `resolveDraftListIndent()`; `LIST_HANGING_INDENT` holds the matching `text-indent` values and is resolved by `resolveListHangingIndent()`
    - Test guard: `tests/wechat_html_cleaner_service.test.js` "预览（主题）与发布（清洗）对等宽列表使用同一缩进值"
- **Math Formula Strategy**:
    - **Host Preview**: Use `Obsidian.loadMathJax` / `renderMath` / `finishRenderMath` through `services/math-renderer.js`; preview keeps the host CHTML structure.
    - **Rasterize Before Publish**: WeChat rejects or strips complex CHTML. Copy produces PNG data URLs; WeChat draft sync uploads PNG media and replaces the formula node with a WeChat image URL.
    - **No Bundled Runtime**: `mathjax-full`, `markdown-it-mathjax3`, and `lib/mathjax-plugin.js` are intentionally absent. Do not reintroduce a second MathJax runtime.
- **Circuit Breaker**: Implement fail-fast logic for API rate limits (`45009`) and quota limits (`45001`) to prevent wasted retries and poor UX.

### 3. Architecture (Dynamic Loading)
- **Lazy Runtime Dependencies**: Markdown-it, highlight.js, the host math plugin, theme, and converter are loaded through `services/dependency-loader.js` only when the renderer is needed.
- **Global Scope**: When `eval`-ing code, do not assume `window` is available or writable in the same way. Use a safe global resolver (`const _global = typeof window ...`) to export functions from the dynamic bundle.

### 4. UI/UX & Styling
- **Native Components First**: Always prefer Obsidian's native UI components and browser-default styles (e.g., standard range inputs) over custom CSS hacks.
- **Vertical Alignment**: Avoid manually calculating margins for vertical centering (e.g., `margin-top: -8px`). Use flexbox or grid layouts where possible, or rely on standard form controls which are already optimized for the platform.
- **State Persistence**: For multi-document workflows, use in-memory maps (e.g., `Map<Path, State>`) to temporarily cache UI state (like cover images or toggle positions) per file. Clear this cache on plugin unload or view close to prevent memory leaks.

### 5. Engineering & Quality
- **Unit Testing**: Use `Vitest` + `jsdom`.
    - Mock Obsidian API (`requestUrl`, `Notice`) robustly using `vi.mock` factory functions or file-system mocks in CI.
    - **Always** add unit tests for new core logic (especially regex, data transformation, and error handling).
    - Use the `universal-guardrails` skill to maintain test infrastructure.
- **CI/CD**: Ensure CI environments (Node version) match toolchain requirements (e.g., Node 20+ for Vitest), even if the runtime target is lower (Node 16).

### 6. Modular Architecture
- Adhere to the refactored modular architecture. Do not pile rendering rules or core logic inside the entry file `input.js`.
- Keep the entry file `input.js` lightweight, focused only on plugin lifecycle, view wiring, settings UI, and top-level sync actions.
- Place markdown-it rules and conversion core in `converter.js`.
- Place styling rules in `themes/apple-theme.js`.
- Place preprocessing, path resolution, and cleaner logic in their respective modules under `services/`.

### 7. Constants as Single Source of Truth
- When the same validation logic appears in multiple places (e.g., valid cover modes, block tag whitelists), export a constant from one canonical location and import it everywhere.
- Example: `DEFAULT_WECHAT_ACCOUNT_PUBLISH_OPTIONS` in `views/shared/view-constants.js` is shared by the converter and publish modal.
- This prevents silent regressions where one site is updated but others are missed.

### 8. Settings Persistence & Safety (ADR-5)
- **Empty-Read Protection** (`input.js:452`): When `loadSettings()` reads an existing `data.json` but gets empty content, the plugin enters `SAFE_MODE_LOCKED` and refuses all writes (`saveSettings` returns `{success:false, reason:'SAFE_MODE_LOCKED'}`). This prevents accidental whitening of user settings/credentials due to transient file system errors or plugin conflicts (e.g., MathJax loader issues on Obsidian 1.14.x).
- **Controlled `.bak` Snapshots** (`input.js:627`): Before any **structural change** (adding/removing top-level keys, array elements, nested objects), `saveSettings` writes `${dataPath}.bak` (Fail-Safe ADR-5). The "配置安全与受控快照" section in `views/settings/about-tab.js:113-125` shows a "从 .bak 快照恢复配置" button that calls `restoreFromBackup()` with safe-mode override.
- **Obsidian Sync Conflict Handling**: `onExternalSettingsChange()` reloads settings when Obsidian's sync writes `data.json` externally. Never skip this hook — conflicting writes from other devices can otherwise corrupt in-memory state.
- **Reference Stability**: Use `syncInPlace()` (from `views/shared/view-state-utils.js`) to update settings objects without breaking UI component references. It recursively merges new values into existing objects and preserves array element identities where possible (via `id` field or semantic keys like `name`/`key`/`title`). Never replace the root `plugin.settings` object; always sync in place via `setPluginSettings(plugin, newSettings)`.

### 9. Lint Rules & Architecture Enforcement
- **Custom ESLint Rules** (`.eslintrc.js` + `eslint-local-rules.js`):
    - `no-this-alias`: Prevents detaching methods from their receiver (e.g., `const fn = obj.method; fn()` loses `this`). Enforces `.call(receiver, ...)` or arrow wrappers. Guards against bugs like #81 (`vault.getResourcePath` called without `vault` as receiver → `Cannot read properties of undefined (reading 'adapter')`).
    - `no-console-disable`: Forbids inline `// eslint-disable-next-line no-console` — console statements must be removed, not silenced.
    - `no-unbalanced-eslint-disable`: Ensures every `eslint-disable` has a matching `eslint-enable` within 20 lines. Prevents runaway suppression.
    - `no-css-has`: Bans `:has()` pseudo-class (unsupported in Obsidian's Chromium version at plugin inception).
- **Frozen File Size Guard** (`scripts/check-file-size-baseline.mjs`):
    - Enforces 800-line soft limit on files in `frozen_files_size_baseline.json` (e.g., `services/wechat-html-cleaner.js`, `converter.js`).
    - `npm run check:build-artifacts` fails if any frozen file exceeds its baseline.
    - `npm run check:build-artifacts -- --update` can **only LOWER** bounds, add newly-qualifying files, or prune missing files — it **cannot raise** bounds. This prevents accidental bloat and enforces refactoring discipline.
    - Rationale: Legacy monoliths like `converter.js` are deliberately kept frozen at their current size to signal "do not pile more logic here; extract to services instead."

## Release

发布新版本时，使用 `/project-release` skill 查看完整流程。
