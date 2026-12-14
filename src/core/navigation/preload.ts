import { resolveCanonicalVisitUrl, shouldIgnoreVisit } from './policy.ts';
import { restoringPostRow } from './window-scroll.ts';
export interface PreloadSetupOptions {
  warmAppAssets?: (appId: string, opts?: {
    speculative?: boolean;
    signal?: AbortSignal;
  }) => Promise<number | void>;
  inferAppId?: (url: string, triggerEl?: Element | null) => string;
}
const SPECULATIVE_DWELL_MS = 80;
const SLOW_CONNECTION_PATTERN = /^(?:slow-2g|2g|3g)$/;
export function isPrivateCacheControl(cacheControlHeader: string | null | undefined): boolean {
  if (!cacheControlHeader) return false;
  return /\b(?:no-store|no-cache|private)\b/i.test(cacheControlHeader);
}
export const isShopPath = (path: string) => /^\/shop(?:[/?]|$)/i.test(path);
export function allowsSpeculativePreload(): boolean {
  if (typeof document !== 'undefined' && document.hidden)
    return false;
  if (typeof navigator === 'undefined')
    return true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean;
    effectiveType?: string;
  } }).connection;
  if (!connection)
    return true;
  if (connection.saveData)
    return false;
  return !SLOW_CONNECTION_PATTERN.test(String(connection.effectiveType || ''));
}
function isKeyboardFocus(target: Element): boolean {
  try {
    return typeof (target as HTMLElement).matches === 'function' && (target as HTMLElement).matches(':focus-visible');
  }
  catch {
    return true;
  }
}
export function installSwupPreloadExtension(swup: any, options: PreloadSetupOptions = {}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined')
    return;
  const warm = options.warmAppAssets;
  const infer = options.inferAppId;
  let disabled = false;
  let idleHandle: number | null = null;
  let timerHandle: number | null = null;
  let dwellHandle: number | null = null;
  let dwellAnchor: HTMLAnchorElement | null = null;
  // Snapshot of the queued navigation target, so a redraw cannot retarget warming.
  let dwellKey = '';
  let dwellSource: 'hover' | 'focus' | null = null;
  let hoverAnchor: HTMLAnchorElement | null = null;
  // The visited target (pathname + search) under a stationary pointer. A redraw or
  // hash-only change cannot re-arm it; a different target or a fresh leave can.
  let suppressedKey = '';
  let lastFocusAt = -Infinity;
  // Only the current link may survive until the idle plugin mount.
  let pendingKey = '';
  // Swup looks up pending page loads by pathname + search. Passing the element
  // instead would register an absolute href (including the fragment) in the plugin.
  const preloadKey = (anchor: HTMLAnchorElement) => {
    if (disabled || !anchor.isConnected || typeof anchor.href !== 'string' ||
        !allowsSpeculativePreload() || shouldIgnoreVisit(anchor.href, { el: anchor }))
      return '';
    const key = resolveCanonicalVisitUrl(anchor.href);
    if (key.startsWith('//') || key === resolveCanonicalVisitUrl(window.location.href))
      return '';
    return key;
  };
  const cancelDwell = () => {
    dwellAnchor = null;
    dwellKey = '';
    dwellSource = null;
    pendingKey = '';
    if (dwellHandle !== null) {
      window.clearTimeout(dwellHandle);
      dwellHandle = null;
    }
  };
  const warmTarget = () => {
    dwellHandle = null;
    const anchor = dwellAnchor;
    // The queued target must still resolve to the original pathname + search, and
    // remain connected, visible and allowed, at the moment speculation fires.
    const key = anchor && dwellKey ? preloadKey(anchor) : '';
    if (!anchor || !key || key !== dwellKey) {
      cancelDwell();
      return;
    }
    const appId = infer?.(anchor.href, anchor);
    if (appId) void warm?.(appId, { speculative: true }).catch(() => {});
    // Shop links only warm JS/CSS. Never queue transaction HTML for idle replay.
    if (isShopPath(key)) return;
    if (typeof swup.preload === 'function')
      void swup.preload(key, { priority: true });
    else
      pendingKey = key;
  };
  const arm = (anchor: HTMLAnchorElement, source: 'hover' | 'focus', immediate: boolean, key = preloadKey(anchor)) => {
    cancelDwell();
    if (!key) return false;
    dwellAnchor = anchor;
    dwellKey = key;
    dwellSource = source;
    if (immediate) warmTarget();
    else dwellHandle = window.setTimeout(warmTarget, SPECULATIVE_DWELL_MS);
    return true;
  };
  const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.buttons) return;
    const anchor = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]') ?? null;
    if (anchor && anchor === hoverAnchor) return;
    hoverAnchor = anchor;
    if (anchor && anchor === dwellAnchor) return;
    const key = anchor && preloadKey(anchor);
    if (!anchor || !key) {
      // No pointerout is seen when content is replaced under the pointer. Moving
      // onto non-link content ends only the hover intent; keyboard stays queued.
      suppressedKey = '';
      if (dwellSource === 'hover') cancelDwell();
      return;
    }
    if (key === suppressedKey) return;
    suppressedKey = '';
    arm(anchor, 'hover', false, key);
  };
  const onLeave = (event: PointerEvent | FocusEvent, source: 'hover' | 'focus') => {
    const target = event.target as Element | null;
    const from = target?.closest?.<HTMLAnchorElement>('a[href]') ?? null;
    if (!from || from.contains(event.relatedTarget as Node | null)) return;
    if (source === 'hover') {
      suppressedKey = '';
      if (hoverAnchor === from) hoverAnchor = null;
      if (dwellAnchor === from && dwellSource === 'hover') cancelDwell();
    }
    else if (dwellAnchor === from && dwellSource === 'focus') cancelDwell();
  };
  const onPointerOut = (event: PointerEvent) => onLeave(event, 'hover');
  const onFocusOut = (event: FocusEvent) => onLeave(event, 'focus');
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target as Element | null;
    if (!target || target === restoringPostRow || !isKeyboardFocus(target)) return;
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (!anchor || (anchor === dwellAnchor && dwellHandle === null)) return;
    // Focus moves immediately. Coalesce only the speculative work during key repeat.
    const now = event.timeStamp ?? performance.now();
    if (!arm(anchor, 'focus', now - lastFocusAt >= SPECULATIVE_DWELL_MS)) return;
    lastFocusAt = now;
  };
  const resetIntent = () => {
    hoverAnchor = null;
    suppressedKey = '';
    cancelDwell();
  };
  const onPointerCancel = () => {
    hoverAnchor = null;
    suppressedKey = '';
    if (dwellSource === 'hover') cancelDwell();
  };
  const onVisibilityChange = () => {
    if (document.hidden) resetIntent();
  };
  const onVisitStart = () => {
    // Keep only the replaced target's pathname + search, and drop the DOM node.
    suppressedKey = hoverAnchor ? resolveCanonicalVisitUrl(hoverAnchor.href) : '';
    hoverAnchor = null;
    cancelDwell();
  };
  const teardown = () => {
    disabled = true;
    resetIntent();
    document.removeEventListener('pointerover', onPointerOver);
    document.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointercancel', onPointerCancel);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener?.('blur', resetIntent);
    window.removeEventListener?.('pagehide', resetIntent);
    if (idleHandle !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
    if (timerHandle !== null) {
      window.clearTimeout(timerHandle);
      timerHandle = null;
    }
  };
  swup.hooks.on('disable', teardown);
  document.addEventListener('pointerover', onPointerOver, { passive: true });
  document.addEventListener('pointerout', onPointerOut, { passive: true });
  document.addEventListener('focusin', onFocusIn, { passive: true });
  document.addEventListener('focusout', onFocusOut, { passive: true });
  document.addEventListener('pointercancel', onPointerCancel, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener?.('blur', resetIntent);
  window.addEventListener?.('pagehide', resetIntent);
  swup.hooks.on('visit:start', onVisitStart);
  const mountPlugin = () => {
    idleHandle = null;
    timerHandle = null;
    if (disabled) return;
    void import('@swup/preload-plugin').then(({ default: SwupPreloadPlugin }) => {
      if (disabled || !swup?.use)
        return;
      swup.use(new SwupPreloadPlugin({
        throttle: 4, preloadHoveredLinks: false, preloadVisibleLinks: false,
        preloadInitialPage: false
      }));
      const anchor = pendingKey ? dwellAnchor : null;
      const key = anchor ? preloadKey(anchor) : '';
      if (key && key === pendingKey)
        void swup.preload?.(key, { priority: true });
      pendingKey = '';
    }).catch(() => { });
  };
  if (typeof window.requestIdleCallback === 'function') {
    idleHandle = window.requestIdleCallback(mountPlugin, { timeout: 1500 });
  }
  else {
    timerHandle = window.setTimeout(mountPlugin, 200);
  }
}
