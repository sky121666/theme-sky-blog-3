// @ts-check
/**
 * 悬浮滚动条容器选择器注册表。
 * 各业务 App 在入口或水合阶段注册自身的滚动容器选择器，
 * 避免壳层（shell.js）反向硬编码具体 App 的 DOM 选择器。
 */

const REGISTRY_KEY = '__THEME_FLOATING_SCROLLBAR_SELECTORS__';
const RESCAN_KEY = '__THEME_RESCAN_FLOATING_SCROLLBARS__';

/**
 * @param {string | string[]} selectors
 * @returns {string[]}
 */
export function registerFloatingScrollbarSelectors(selectors) {
  if (typeof window === 'undefined') return [];
  const win = /** @type {Record<string, any>} */ (window);
  if (!Array.isArray(win[REGISTRY_KEY])) {
    win[REGISTRY_KEY] = [];
  }
  const bucket = /** @type {string[]} */ (win[REGISTRY_KEY]);
  const list = Array.isArray(selectors) ? selectors : [selectors];
  let added = false;
  for (const item of list) {
    const normalized = typeof item === 'string' ? item.trim() : '';
    if (!normalized || bucket.includes(normalized)) continue;
    bucket.push(normalized);
    added = true;
  }
  if (added && typeof win[RESCAN_KEY] === 'function') {
    win[RESCAN_KEY]();
  }
  return bucket.slice();
}
