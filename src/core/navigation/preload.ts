import { shouldIgnoreVisit } from './policy.ts';
export interface PreloadSetupOptions {
  warmAppAssets?: (appId: string, opts?: {
    signal?: AbortSignal;
  }) => Promise<number | void>;
  inferAppId?: (url: string, triggerEl?: Element | null) => string;
}
export function isPrivateCacheControl(cacheControlHeader: string | null | undefined): boolean {
  if (!cacheControlHeader)
    return false; return /\b(?:no-store|private)\b/i.test(cacheControlHeader);
}
export function installSwupPreloadExtension(swup: any, options: PreloadSetupOptions = {}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined')
    return;
  const warm = options.warmAppAssets;
  const infer = options.inferAppId;
  if (warm && infer) {
    const handleTrigger = (el?: Element | null) => {
      if (!el)
        return;
      const anchor = el.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor?.href)
        return;
      if (shouldIgnoreVisit(anchor.href, { el: anchor }))
        return;
      const appId = infer(anchor.href, anchor);
      if (appId) {
        void warm(appId).catch(() => { });
      }
    };
    const onPointerOver = (event: Event) => handleTrigger(event.target as Element | null);
    const onFocusIn = (event: Event) => handleTrigger(event.target as Element | null);
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    document.addEventListener('focusin', onFocusIn, { passive: true });
    swup.hooks.on('disable', () => {
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('focusin', onFocusIn);
    });
  }
  let disabled = false;
  let idleHandle: number | null = null;
  let timerHandle: number | null = null;
  swup.hooks.on('disable', () => {
    disabled = true;
    if (idleHandle !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
    if (timerHandle !== null) {
      window.clearTimeout(timerHandle);
      timerHandle = null;
    }
  });
  const mountPlugin = () => {
    idleHandle = null;
    timerHandle = null;
    if (disabled) return;
    void import('@swup/preload-plugin').then(({ default: SwupPreloadPlugin }) => {
      if (disabled || !swup?.use)
        return;
      swup.use(new SwupPreloadPlugin({
        throttle: 4, preloadHoveredLinks: true, preloadVisibleLinks: false,
        preloadInitialPage: false
      }));
    }).catch(() => { });
  };
  if (typeof window.requestIdleCallback === 'function') {
    idleHandle = window.requestIdleCallback(mountPlugin, { timeout: 1500 });
  }
  else {
    timerHandle = window.setTimeout(mountPlugin, 200);
  }
}
