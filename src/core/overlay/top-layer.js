// 展示视图把 Escape 留给当前可见的上层浮层。检查计算样式和实际尺寸，以覆盖 x-show 隐藏的弹层。
export const TOP_OVERLAY_SELECTOR = [
  '.menubar-dropdown',
  '.menubar-mobile-dropdown',
  '.menubar-ncm-popover',
  '#notification-center-panel',
  '.desktop-context-menu',
  '.desktop-widget-center',
  '[data-douban-quicklook].is-open',
  '[role="dialog"]:not([hidden]):not([aria-hidden="true"]):not([inert])'
].join(', ');

export function hasOpenTopLayerOverlay(doc) {
  const candidates = doc?.querySelectorAll?.(TOP_OVERLAY_SELECTOR) || [];
  for (const el of candidates) {
    if (!el || el.hidden || el.getAttribute?.('aria-hidden') === 'true') continue;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) continue;
    const rect = el.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}
