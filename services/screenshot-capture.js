/*
## 核心功能

把任意 DOM 子树截图为 PNG Blob，供公式/矢量图导出到微信素材库使用。
内部串行化捕获（单槽 + 等待队列），避免宿主内并发截图互相干扰；支持超时与 AbortSignal。

## 输入

- `captureElement(root, { pixelRatio?, timeoutMs?, signal? })`
- `drainCaptureQueue(reason?)`：清空排队并以 AbortError 中止等待中的任务（卸载用）。

## 输出

PNG Blob。

## 定位

位于 services/，是通用截图适配层；只负责排队、超时与引擎调用，
不做资源预算、不做公式识别、不改调用方 DOM。

## 依赖

`modern-screenshot@4.7.0`（MIT，动态 import，不进入插件启动路径）。

## 维护规则

- 捕获引擎单点化：新增截图需求一律走本模块，不要在业务层直接 import 截图库。
- 修改逻辑后同步更新本文件说明书。
*/

export const DEFAULT_CAPTURE_TIMEOUT_MS = 15000;

const CAPTURE_QUEUE_LIMIT = 100;

/**
 * @typedef {{ resolve: () => void, reject: (error: Error) => void, cleanup?: () => void }} CaptureWaiter
 */

const captureSlot = {
  busy: false,
  /** @type {CaptureWaiter[]} */
  queue: [],
};

/**
 * @param {string} message
 * @returns {Error}
 */
function abortedError(message) {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

/**
 * 取得唯一捕获槽；忙时排队，超过上限立即拒绝。
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<void>}
 */
function acquireCaptureSlot(options = {}) {
  const signal = options.signal;
  if (signal?.aborted) return Promise.reject(abortedError('capture aborted before queueing'));
  return new Promise((resolve, reject) => {
    if (!captureSlot.busy) {
      captureSlot.busy = true;
      resolve();
      return;
    }
    if (captureSlot.queue.length >= CAPTURE_QUEUE_LIMIT) {
      const error = new Error(`capture queue limit reached (${CAPTURE_QUEUE_LIMIT})`);
      error['code'] = 'CAPTURE_QUEUE_FULL';
      reject(error);
      return;
    }
    /** @type {CaptureWaiter} */
    const waiter = { resolve, reject };
    if (signal) {
      const onAbort = () => {
        const index = captureSlot.queue.indexOf(waiter);
        if (index >= 0) captureSlot.queue.splice(index, 1);
        reject(abortedError('capture aborted while queued'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
    }
    captureSlot.queue.push(waiter);
  });
}

function releaseCaptureSlot() {
  const next = captureSlot.queue.shift();
  if (next && typeof next.resolve === 'function') {
    if (typeof next.cleanup === 'function') next.cleanup();
    next.resolve();
    return;
  }
  captureSlot.busy = false;
}

/**
 * 清空排队中的捕获任务，全部以 AbortError 拒绝。
 * 正在占槽的底层任务不中断，但不再接受新的排队等待者。
 * @param {string} [reason]
 */
export function drainCaptureQueue(reason = 'capture queue drained') {
  const waiters = captureSlot.queue.splice(0, captureSlot.queue.length);
  for (const waiter of waiters) {
    if (typeof waiter.cleanup === 'function') waiter.cleanup();
    waiter.reject(abortedError(reason));
  }
}

/**
 * 竞速包装：底层 promise / 超时 / abort 三选一。
 * @template T
 * @param {Promise<T>} promise
 * @param {number} timeoutMs
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>}
 */
function withTimeout(promise, timeoutMs, signal) {
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  /** @type {(() => void) | null} */
  let onAbort = null;
  const abortPromise = new Promise((_, reject) => {
    if (!signal) return;
    if (signal.aborted) {
      reject(abortedError('capture aborted'));
      return;
    }
    onAbort = () => reject(abortedError('capture aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
  });
  const timeoutPromise = new Promise((_, reject) => {
    timer = window.setTimeout(() => {
      const error = Object.assign(new Error(`capture timeout (${timeoutMs}ms)`), { code: 'CAPTURE_TIMEOUT' });
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise, abortPromise]).finally(() => {
    if (timer) window.clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  });
}

/**
 * @param {HTMLElement} root
 * @param {number} pixelRatio
 * @returns {Promise<Blob>}
 */
async function captureWithModernScreenshot(root, pixelRatio) {
  const mod = /** @type {{domToBlob: (el: HTMLElement, opts: {scale: number}) => Promise<Blob|null>}} */ (
    await import('modern-screenshot')
  );
  const blob = await mod.domToBlob(root, { scale: pixelRatio });
  if (!blob) throw new Error('capture engine returned empty blob');
  return /** @type {Blob} */ (blob);
}

/**
 * 捕获 DOM 子树为 PNG Blob。
 * @param {HTMLElement} root
 * @param {{ pixelRatio?: number, timeoutMs?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<Blob>}
 */
export async function captureElement(root, options = {}) {
  const pixelRatio = Number(options.pixelRatio) || 2;
  const timeoutMs = Number(options.timeoutMs) || DEFAULT_CAPTURE_TIMEOUT_MS;
  const signal = options.signal;
  await acquireCaptureSlot({ signal });
  /** @type {Promise<Blob>} */
  const task = captureWithModernScreenshot(root, pixelRatio);
  // 槽位跟随底层任务生命周期：逻辑超时提前返回，但槽位等底层真正结束才释放。
  let slotReleased = false;
  const releaseOnce = () => {
    if (slotReleased) return;
    slotReleased = true;
    releaseCaptureSlot();
  };
  task.then(releaseOnce, releaseOnce);
  const blob = await withTimeout(task, timeoutMs, signal);
  if (!blob || blob.type !== 'image/png') {
    throw new Error(`capture returned non-PNG blob (type: ${blob ? blob.type : 'null'})`);
  }
  return blob;
}
