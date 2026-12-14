const windowPanes = ['.window-body', '[data-window-scroll]'];
const tagPanes = ['.tags-sidebar-nav', '.tag-posts-scroll', '.tag-preview-scroll'];
const panesByApp = new Map([
  ['explorer-archives', ['.archive-pane-scroll', '.archive-pane-scroll--posts', '.archive-pane-scroll--preview', '.archive-sidebar-nav']],
  ['explorer-categories', ['.categories-sidebar-nav', '.category-posts-scroll', '.category-preview-scroll']],
  ['explorer-tags', tagPanes],
  ['explorer-author', tagPanes],
  ['docsme', ['.docsme-main', '.docsme-tree', '.docsme-sidebar-nav']],
  ['photos', ['.photos-grid-scroll', '.photos-sidebar', '.photos-albums-view']],
  ['shop', ['.shop-main', '.shop-nav']],
  ['links', ['.links-list-scroll', '.links-detail-scroll']],
  ['bangumis', ['.bangumis-sidebar-scroll', '.bangumis-main-scroll']],
  ['steam', ['.steam-main-scroll']],
  ['equipments', ['.equipments-group-nav', '.equipments-stage-scroller']],
  ['douban', ['.douban-main', '.douban-list-wrap']]
]);
export const SCROLL_CONTAINER_SELECTORS = [...new Set([...windowPanes, ...Array.from(panesByApp.values()).flat()])];
export interface ScrollPosition {
  scrollTop: number;
  scrollLeft: number;
}
export interface ScrollElementLike {
  scrollTop: number;
  scrollLeft: number;
}
interface ScrollSnapshot {
  readonly positions: ReadonlyMap<string, ScrollPosition>;
  readonly appId?: string;
  postKey?: string;
}
export interface WindowScrollStore {
  save(key: string, resolveContainer?: (selector: string) => ScrollElementLike | null): void;
  snapshot(key: string): ScrollSnapshot | undefined;
  restore(key: string, resolveContainer?: (selector: string) => ScrollElementLike | null): boolean;
  resetToTop(resolveContainer?: (selector: string) => ScrollElementLike | null): void;
}
const MAX_STORED_SCROLL_ENTRIES = 64;
function currentApp() {
  const data = document.body?.dataset;
  return data?.appId ?? data?.pageApp;
}
export function createWindowScrollStore(): WindowScrollStore {
  const snapshots = new Map<string, ScrollSnapshot>();
  const defaultResolver = (selector: string): ScrollElementLike | null => {
    if (typeof document === 'undefined')
      return null;
    return document.querySelector<HTMLElement>(selector);
  };
  return {
    snapshot: key => snapshots.get(key),
    save(key: string, resolveContainer = defaultResolver): void {
      if (!key)
        return;
      const positions = new Map<string, ScrollPosition>();
      // Only inspect panes owned by the outgoing app. An injected resolver may target a different document.
      const appId = resolveContainer === defaultResolver && typeof document !== 'undefined' ? currentApp() : undefined;
      const panes = appId == null ? SCROLL_CONTAINER_SELECTORS : [...windowPanes, ...(panesByApp.get(appId) ?? [])];
      for (const selector of panes) {
        const el = resolveContainer(selector);
        if (!el)
          continue;
        positions.set(selector, {
          scrollTop: Number(el.scrollTop) || 0,
          scrollLeft: Number(el.scrollLeft) || 0
        });
      }
      const previous = snapshots.get(key);
      snapshots.delete(key);
      snapshots.set(key, { positions, appId, postKey: previous?.appId === appId ? previous?.postKey : undefined });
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
      for (const [selector, pos] of entry.positions) {
        const el = resolveContainer(selector);
        if (!el)
          continue;
        el.scrollTop = pos.scrollTop;
        el.scrollLeft = pos.scrollLeft;
        restoredAny = true;
      }
      return restoredAny;
    }, resetToTop(resolveContainer = defaultResolver): void {
      for (const selector of [...windowPanes, '.docsme-main', '.photos-grid-scroll', '.shop-main']) {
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
export function ensureHistoryScrollKey(win: Window = window, historyIndex?: number): string {
  try {
    const state = win.history?.state || {};
    const existing = state.__skyScrollKey;
    const key = typeof existing === 'string' && existing
      ? existing : `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    if (key === existing && (historyIndex === undefined || historyIndex === state.__skyHistIdx))
      return key;
    const next = { ...state, __skyScrollKey: key };
    if (historyIndex !== undefined) next.__skyHistIdx = historyIndex;
    win.history?.replaceState?.(next, '', win.location.href);
    return key;
  }
  catch {
    return 'default';
  }
}
const postRow = 'a[data-post-key][href]';
// Only set during synchronous focus dispatch. Other listeners still see focusin.
export let restoringPostRow: HTMLAnchorElement | null = null;
function openedPost(source?: Element) {
  if (currentApp() !== 'reader') return;
  const link = source?.closest<HTMLElement>(`${postRow}, .archive-preview-action, .category-preview-action, .tag-preview-action`);
  if (!link) return;
  const key = document.querySelector<HTMLElement>('.post-reader-frame[data-post-name]')?.dataset.postName;
  if (link.dataset.postKey == null || link.dataset.postKey === key) return key;
}
function focusPost(entry: ScrollSnapshot) {
  if (!entry.postKey || entry.appId !== currentApp() || document.hidden) return false;
  const active = document.activeElement;
  if (active && active !== document.body && !active.matches('h1, [data-window-content-variant]')) return false;
  const row = [...document.querySelectorAll<HTMLAnchorElement>(`[data-app-root="${entry.appId}"] ${postRow}`)]
    .find(el => el.dataset.postKey === entry.postKey);
  if (!row || row.closest('[hidden], [inert], [aria-hidden="true"]') || !row.getClientRects().length ||
      row.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return false;
  restoringPostRow = row;
  try { row.focus({ preventScroll: true }); }
  finally { restoringPostRow = null; }
  return document.activeElement === row;
}
export function createSwupWindowScrollPlugin(store = createWindowScrollStore()) {
  return {
    name: 'SkyWindowScrollPlugin', isSwupPlugin: true as const, mount(this: any) {
      const swup = this.swup;
      let displayedKey = ensureHistoryScrollKey();
      let awaitingSwap = false;
      swup.hooks.on('visit:start', (visit: any) => {
        // Local navigation can change the key between visits. On popstate or an interrupted
        // visit, history already points ahead of the DOM, so keep the last displayed key.
        if (!awaitingSwap && !visit.history.popstate)
          displayedKey = ensureHistoryScrollKey();
        store.save(displayedKey);
        awaitingSwap = true;
      });
      swup.hooks.replace('content:scroll', async (visit: any) => {
        const previous = store.snapshot(displayedKey);
        const pop = visit.history.popstate;
        const hash = visit.to.hash || window.location.hash;
        // A failed visit never reaches this hook. Traversals retain the original opening row.
        if (!pop && previous?.appId?.startsWith('explorer-') && panesByApp.has(previous.appId))
          previous.postKey = hash ? undefined : openedPost(visit.trigger.el || visit.meta.sourceEl);
        // During entry Swup queues the next visit, but popstate has already moved history.
        // Never assign that destination's key to the transient DOM.
        if (swup.onVisitEnd) {
          displayedKey = '';
          return;
        }
        displayedKey = ensureHistoryScrollKey();
        awaitingSwap = false;
        if (hash && scrollHashTargetIntoView(hash)) return;
        const entry = pop && !hash ? store.snapshot(displayedKey) : undefined;
        if (entry && focusPost(entry)) {
          if (visit.a11y) visit.a11y.focus = false;
          // Alpine flushes the selection first, then reveals x-show panels at paint.
          await Promise.resolve();
          if ([...entry.positions].some(([pane, pos]) => pos.scrollTop && pane.includes('preview')))
            await new Promise(resolve => window.requestAnimationFrame(resolve));
          if (visit.done || swup.visit !== visit) return;
        }
        if (pop && store.restore(displayedKey))
          return;
        store.resetToTop();
      });
    }, unmount() { }
  };
}
