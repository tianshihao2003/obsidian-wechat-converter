/*
## 核心功能

提供服务层通用能力：path utils。

## 输入

接收上游视图、转换器、同步服务或工具脚本传入的数据。

## 输出

输出 `normalizeVaultPath`、`isAbsolutePathLike`、`deriveNoteTitle`，供项目内其他模块复用。

## 定位

位于 services/，是共享服务模块；保持输入输出清晰，避免引入 UI 状态耦合。

## 依赖

关键依赖：无直接模块导入；依赖当前运行环境或同文件内工具函数。

## 维护规则

- 修改逻辑后同步更新本文件说明书，并检查 services 的文件夹 README 是否仍准确。
- 保持职责边界清晰，跨层行为优先通过既有服务、视图或测试 helper 协作。
*/

export function normalizeVaultPath(vaultPath) {
  if (typeof vaultPath !== 'string') return '';
  return vaultPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

export function isAbsolutePathLike(vaultPath) {
  if (typeof vaultPath !== 'string') return false;
  const trimmed = vaultPath.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  return /^[a-zA-Z]:[\\/]/.test(trimmed);
}

/**
 * 推导文章标题：显式 frontmatter.title 原样使用；缺失时从文件名（basename 或完整路径）推导，
 * 并去掉开头的数字序号前缀（如 `48-上海便宜的网约车` → `上海便宜的网约车`）。空值回退为「无标题文章」。
 * @param {unknown} frontmatterTitle
 * @param {unknown} [basenameOrPath]
 * @returns {string}
 */
export function deriveNoteTitle(frontmatterTitle, basenameOrPath = '') {
  if (typeof frontmatterTitle === 'string' && frontmatterTitle.trim()) {
    return frontmatterTitle;
  }
  const raw = typeof basenameOrPath === 'string' ? basenameOrPath.trim().replace(/\\/g, '/') : '';
  const lastSegment = raw ? raw.slice(raw.lastIndexOf('/') + 1) : '';
  const stripped = lastSegment
    .replace(/\.md$/i, '')
    .replace(/^\d+-/, '')
    .trim();
  return stripped || '无标题文章';
}

export function collapsePathSegments(path) {
  if (typeof path !== 'string') return '';
  const clean = path.trim().replace(/\\/g, '/');
  const parts = clean.split('/');
  const stack = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0 && stack[stack.length - 1] !== '..') {
        stack.pop();
      } else {
        stack.push('..');
      }
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

