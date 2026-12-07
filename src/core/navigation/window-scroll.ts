export const SCROLL_CONTAINER_SELECTORS = ['.window-body', '[data-window-scroll]', '.docsme-content-scroll', '.docsme-sidebar-scroll', '.photos-grid-scroll', '.photos-sidebar', '.archive-pane-scroll', '.archive-sidebar-nav', '.shop-main',
  '.shop-nav'] as const;
export interface ScrollPosition {
  scrollTop: number;
  scrollLeft: number;
}
export interface ScrollElementLike {
  scrollTop: number;
  scrollLeft: number;
}
export interface WindowScrollStore {
  save(key: string, resolveContainer?: (selector: string) => ScrollElementLike | null): void;
  restore(key: string, resolveContainer?: (selector: string) => ScrollElementLike | null): boolean;
  resetToTop(resolveContainer?: (selector: string) => ScrollElementLike | null): void;
}
const MAX_STORED_SCROLL_ENTRIES = 64;
export function createWindowScrollStore(): WindowScrollStore {
  const snapshots = new Map<string, Map<string, ScrollPosition>>();
  const defaultResolver = (selector: string): ScrollElementLike | null => {
    if (typeof document === 'undefined')
      return null;
    return document.querySelector<HTMLElement>(selector);
  };
  return {
    save(key: string, resolveContainer = defaultResolver): void {
      if (!key)
        return;
      const entry = new Map<string, ScrollPosition>();
      for (const selector of SCROLL_CONTAINER_SELECTORS) {
        const el = resolveContainer(selector);
        if (!el)
          continue;
        entry.set(selector, {
          scrollTop: Number(el.scrollTop) || 0,
          scrollLeft: Number(el.scrollLeft) || 0
        });
      }
      snapshots.delete(key);
      snapshots.set(key, entry);
      if (snapshots.size > MAX_STORED_SCROLL_ENTRIES) {
        const oldest = snapshots.keys().next().value;
        if (oldest)
          snapshots.delete(oldest);
      }
    },
    restore(key: string, resolveContainer = defaultResolver): boolean {
      const entry = key ? snapshots.get(key) : undefined;
      if (!entry)
        return false;
      let restoredAny = false;
      for (const [selector, pos] of entry) {
        const el = resolveContainer(selector);
        if (!el)
          continue;
        el.scrollTop = pos.scrollTop;
        el.scrollLeft = pos.scrollLeft;
        restoredAny = true;
      }
      return restoredAny;
    }, resetToTop(resolveContainer = defaultResolver): void {
      for (const selector of ['.window-body', '[data-window-scroll]', '.docsme-content-scroll', '.photos-grid-scroll', '.shop-main']) {
        const el = resolveContainer(selector);
        if (!el)
          continue;
        el.scrollTop = 0;
        el.scrollLeft = 0;
      }
    }
  };
}
export function scrollHashTargetIntoView(hash: string, root: Document = document): boolean {
  const clean = String(hash || '').replace(/^#/, '');
  if (!clean || typeof root?.getElementById !== 'function')
    return false;
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  }
  catch {
    decoded = clean;
  }
  let target: HTMLElement | null = root.getElementById(decoded);
  if (!target && typeof root.querySelector === 'function') {
    const escaped = typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function'
      ? globalThis.CSS.escape(decoded)
      : decoded.replace(/[\\"\n\r\f]/g, (ch) => `\\${ch.codePointAt(0)?.toString(16) ?? ''} `);
    try {
      target = root.querySelector<HTMLElement>(`[name="${escaped}"]`);
    } catch {
      target = null;
    }
  }
  if (!target)
    return false;
  target.scrollIntoView?.({ block: 'start', behavior: 'instant' as ScrollBehavior });
  return true;
}
export function ensureHistoryScrollKey(win: Window = window): string {
  try {
    const existing = win.history?.state?.__skyScrollKey;
    if (typeof existing === 'string' && existing)
      return existing;
    const generated = `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    win.history?.replaceState?.({ ...(win.history.state || {}), __skyScrollKey: generated }, '', win.location.href);
    return generated;
  }
  catch {
    return 'default';
  }
}
export function createSwupWindowScrollPlugin(store = createWindowScrollStore()) {
  let activeLeaveKey = '';
  return {
    name: 'SkyWindowScrollPlugin', isSwupPlugin: true as const, mount(this: any) {
      const swup = this.swup;
      ensureHistoryScrollKey();
      swup.hooks.on('visit:start', () => { activeLeaveKey = ensureHistoryScrollKey(); store.save(activeLeaveKey); });
      swup.hooks.replace('content:scroll', (visit: any) => {
        const hash = visit?.to?.hash || window.location.hash;
        if (hash && scrollHashTargetIntoView(hash)) {
          return;
        }
        if (visit?.history?.popstate) {
          const targetKey = ensureHistoryScrollKey();
          if (store.restore(targetKey))
            return;
        }
        store.resetToTop();
      });
    }, unmount() { }
  };
}
