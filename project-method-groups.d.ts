/*
## 核心功能

从视图合同中选择各拆分模块拥有的方法签名，为方法对象提供静态上下文类型。

## 输入

无运行时输入；静态分析阶段读取视图合同和微信 API 类签名。

## 输出

提供 converter、publish modal 和 settings 各方法组的全局类型别名。

## 定位

位于项目根目录，连接拆分后的视图模块与全局静态合同，不参与插件运行。

## 依赖

依赖 `AppleStyleViewContract` 与 `AppleStyleSettingTabContract` 的类型。

## 维护规则

- 方法移动或改名时同步更新对应 `Pick` 列表。
- 不添加运行时 import、默认值或业务分支。

 * Method-group contracts generated from the current split module exports.
 * They select signatures from the last pre-split class contracts.
 */

type WechatApiContract = InstanceType<typeof import('./services/wechat-api.js').WechatAPI>;

type CoreMethodsContract = Pick<
    AppleStyleViewContract,
    | 'applyCustomCss'
    | 'convertCurrent'
    | 'deriveNativePreviewHtml'
    | 'getActiveRenderPipeline'
    | 'getDisplayText'
    | 'getIcon'
    | 'getMissingRenderNotice'
    | 'getViewType'
    | 'loadDependencies'
    | 'onClose'
    | 'onCodeLineNumberChange'
    | 'onColorChange'
    | 'onFontFamilyChange'
    | 'onFontSizeChange'
    | 'onMacCodeBlockChange'
    | 'onOpen'
    | 'onQuoteCalloutStyleModeChange'
    | 'onResize'
    | 'onThemeChange'
    | 'refreshCustomCssPreview'
    | 'registerActiveFileChange'
    | 'registerScrollSync'
    | 'renderMarkdownForPreview'
    | 'renderPlaceholderIcon'
    | 'scheduleActiveLeafRender'
    | 'scheduleSidePaddingPreview'
    | 'setPlaceholder'
    | 'setPreviewLoading'
    | 'showRenderFailurePlaceholder'
    | 'simpleHash'
    | 'updateButtonActive'
    | 'updateCurrentDoc'
>;

type SettingsPanelMethodsContract = Pick<
    AppleStyleViewContract,
    | 'createSection'
    | 'createSettingsPanel'
    | 'formatSpacingValue'
    | 'getEffectiveLetterSpacing'
    | 'getEffectiveLineHeight'
    | 'getEffectiveParagraphGap'
    | 'getThemeConfigSafe'
    | 'openCustomThemeManager'
    | 'refreshHeadingStyleSection'
    | 'refreshSpacingSliders'
    | 'refreshThemeColorSection'
    | 'refreshThemeSection'
    | 'updateSpacingSummary'
>;

type PanelShellMethodsContract = Pick<
    AppleStyleViewContract,
    | 'applyModeActionVisibility'
    | 'attachOverlayScrollGuard'
    | 'canScrollElementInDirection'
    | 'closeTransientPanels'
    | 'resetSettingsPanelViewState'
    | 'showModeRenderFailure'
    | 'togglePanel'
    | 'toggleSettingsPanel'
    | 'updatePublishButtonLabel'
    | 'updateSettingsButtonLabel'
>;

type ClipboardMethodsContract = Pick<
    AppleStyleViewContract,
    | 'blobToDataUrl'
    | 'blobToJpegDataUrl'
    | 'cleanHtmlForDraft'
    | 'convertImageToLocally'
    | 'copyHTML'
    | 'copyRichHTMLByClipboard'
    | 'enhanceHtmlForWechatPublishing'
    | 'prepareHtmlForWechatDraft'
    | 'processAllImages'
    | 'processImagesToDataURL'
    | 'processMathFormulas'
    | 'renderHTML'
    | 'resolveLocalImageFileForUpload'
    | 'setCopyButtonIcon'
    | 'setCopyButtonSpinner'
    | 'srcToBlob'
    | 'svgToPngBlob'
    | 'transformCodeBlocksForClipboard'
    | 'vaultFileToBlob'
>;

type PublishContextMethodsContract = Pick<
    AppleStyleViewContract,
    | 'cleanupConfiguredDirectory'
    | 'clearInvalidPublishMetaAfterCleanup'
    | 'clearInvalidPublishMetaByTextFallback'
    | 'clearInvalidPublishMetaInFrontmatter'
    | 'createAccountSelector'
    | 'getCleanupDirTemplate'
    | 'getDefaultCoverSrc'
    | 'getFirstImageFromArticle'
    | 'getFrontmatterKeyMap'
    | 'getFrontmatterPublishMeta'
    | 'getFrontmatterString'
    | 'getPublishContextFile'
    | 'getVaultConfigDir'
    | 'isPathInsideDirectory'
    | 'isPathInsideDirectoryByTail'
    | 'isSafeCleanupDirPath'
    | 'normalizeFrontmatterKey'
    | 'normalizeVaultPath'
    | 'resolveCleanupDirPath'
    | 'resolveVaultPathToResourceSrc'
    | 'shouldClearFrontmatterPathAfterCleanup'
>;

type MaterialPickerMethodsContract = Pick<
    AppleStyleViewContract,
    | 'getWechatMaterialCacheKey'
    | 'loadWechatMaterialPage'
    | 'showMaterialPickerModal'
>;

type WechatAccountStateMethodsContract = Pick<
    AppleStyleViewContract,
    | 'promptConfigureWechatAccount'
    | 'showAccountSetupEmptyState'
    | 'showSyncFailureActions'
>;

type WechatModalShellMethodsContract = Pick<
    AppleStyleViewContract,
    | 'preparePublishModalShell'
>;

type WechatPreviewExportMethodsContract = Pick<
    AppleStyleViewContract,
    | 'getCurrentExportHtml'
    | 'openExternalUrl'
    | 'openPluginSettings'
    | 'resolveArticleHtmlSource'
>;

type WechatSyncActionMethodsContract = Pick<
    AppleStyleViewContract,
    | 'onSyncToWechat'
>;

type WechatSyncModalMethodsContract = Pick<
    AppleStyleViewContract,
    | 'showSyncModal'
>;

type SettingsTabShellMethodsContract = Pick<
    AppleStyleSettingTabContract,
    | 'renderGitHubStarBanner'
    | 'renderSettingsContent'
    | 'renderSettingsTabIntro'
>;

type WechatSettingsMethodsContract = Pick<
    AppleStyleSettingTabContract,
    | 'renderCustomCssSection'
    | 'renderEngagementCardSection'
    | 'renderFrontmatterInterpolationSection'
    | 'renderHeadingStyleSection'
    | 'renderWechatSettingsTab'
>;

type ScheduledPublishSettingsMethodsContract = Pick<
    AppleStyleSettingTabContract,
    | 'listScheduledPublishVaultFolders'
    | 'renderScheduledPublishSection'
    | 'saveScheduledPublishConfig'
>;

type WechatAccountModalMethodsContract = Pick<
    AppleStyleSettingTabContract,
    | 'showEditAccountModal'
>;

type ConfirmModalMethodsContract = Pick<
    AppleStyleSettingTabContract,
    | 'confirmDestructiveAction'
>;

