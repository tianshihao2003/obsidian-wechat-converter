/*
## 核心功能

实现发布弹窗中的 wechat modal shell 交互能力。

## 输入

接收视图状态、账号设置、文章元数据、同步结果和用户在弹窗中的操作。

## 输出

输出 `wechatModalShellMethods`，用于微信公众号草稿同步弹窗的 UI 编排。

## 定位

位于 views/publish-modal/，负责发布弹窗 UI 层；API 调用委托 services/。

## 依赖

关键依赖：`../apple-style-view-shared.js`。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 views/publish-modal 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

/** @type {WechatModalShellMethodsContract & ThisType<AppleStyleViewContract>} */
const wechatModalShellMethods = {
preparePublishModalShell(modal, { mobileSync = false } = {}) {
  modal.titleEl.setText('发布到公众号');
  modal.titleEl.removeClass?.('wechat-multiplatform-title');
  if (typeof modal.contentEl.empty === 'function') {
    modal.contentEl.empty();
  } else {
    modal.contentEl.replaceChildren?.();
  }
  modal.contentEl.addClass('wechat-sync-modal');
  modal.contentEl.removeClass?.('wechat-multiplatform-modal');
  modal.contentEl.removeClass?.('wechat-multiplatform-result-modal');
  modal.modalEl?.addClass('wechat-publish-shell');
  modal.modalEl?.removeClass?.('wechat-multiplatform-shell');
  if (mobileSync) {
    modal.contentEl.addClass('wechat-sync-modal-mobile');
    modal.modalEl?.addClass('wechat-sync-shell-mobile');
  }
},
};

export { wechatModalShellMethods };
