/*
## 核心功能

集中维护微信 newspic（图片消息）草稿接口的数量限制。

## 输入

无运行时输入。

## 输出

输出 `STICKER_MAX_IMAGES`、`STICKER_MAX_TITLE_LENGTH`、`WECHAT_NEWSPIC_MAX_TITLE_LENGTH`
与 `STICKER_MAX_CONTENT_LENGTH`。

## 定位

位于 services/，是微信图片消息接口的轻量边界常量模块；不负责内容提取、界面状态或网络请求。
插件侧的贴图/卡片模式已在本 fork 移除，但 `wechat-api.js` 的图片消息草稿能力仍复用这些上限。

## 依赖

无。

## 维护规则

- 微信平台限制变化时只在此处修改，并同步更新对应测试与用户提示。
- 保持模块无运行时依赖，避免共享限制值引入不必要的打包耦合。
*/

/**
 * 微信贴图公共 draft/add 接口的图片上限。
 * 官方文档的 newspic.image_info 约束为最多 20 张。
 */
const STICKER_MAX_IMAGES = 20;

/**
 * 微信图片消息（newspic）草稿标题的官方上限。
 */
const WECHAT_NEWSPIC_MAX_TITLE_LENGTH = 32;
const STICKER_MAX_TITLE_LENGTH = WECHAT_NEWSPIC_MAX_TITLE_LENGTH;

/** 微信贴图文案字数上限 */
const STICKER_MAX_CONTENT_LENGTH = 1000;

export {
  STICKER_MAX_IMAGES,
  STICKER_MAX_TITLE_LENGTH,
  WECHAT_NEWSPIC_MAX_TITLE_LENGTH,
  STICKER_MAX_CONTENT_LENGTH,
};
