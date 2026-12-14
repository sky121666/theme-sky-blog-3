import { registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { initLazyImages } from '../../shell/desktop-shell/runtime/shared/lazy-media.js';
import { resolveDoubanAppProtocol } from './protocol.js';
import { mountDoubanApp } from './runtime.js';
const showcaseCleanups = new WeakMap();
function releaseBookCards(entry) {
  entry.cardAc?.abort();
  entry.cardAc = null;
  entry.refresh = null;
}
function syncDoubanBookCards(entry, appRoot) {
  if (appRoot?.dataset?.['enable-3dBooks'] === 'false' || !appRoot?.querySelector?.('[data-showcase="book-card"], [data-book-card]')) {
    releaseBookCards(entry);
    return;
  }
  if (entry.cardAc || entry.failed) {
    entry.refresh?.();
    return;
  }
  const cardAc = new AbortController();
  entry.cardAc = cardAc;
  void Promise.all([
    import('../../core/showcase/book-card.ts'),
    typeof document !== 'undefined' ? import('../../core/showcase/book-card.css') : null
  ]).then(([mod]) => {
    if (!cardAc.signal.aborted)
      entry.refresh = mod.mountBookCards(appRoot, { signal: cardAc.signal });
  }).catch(() => {
    if (entry.cardAc === cardAc) {
      entry.failed = true;
      releaseBookCards(entry);
    }
  });
}
function disposeShowcase(root, entry) {
  if (!entry) return;
  entry.listenerAc.abort();
  releaseBookCards(entry);
  if (showcaseCleanups.get(root) === entry)
    showcaseCleanups.delete(root);
}
registerPageAppLifecycle('douban', {
  resolveProtocol: resolveDoubanAppProtocol, hydrate(root) {
    const appRoot = root?.querySelector('[data-app-root="douban"]') || root;
    disposeShowcase(root, showcaseCleanups.get(root));
    const entry = { listenerAc: new AbortController(), cardAc: null, refresh: null, failed: false };
    showcaseCleanups.set(root, entry);
    syncDoubanBookCards(entry, appRoot);
    appRoot?.addEventListener?.('douban:items-rendered', () => {
      const grid = appRoot.querySelector?.('[data-douban-grid]');
      if (grid) initLazyImages(grid);
      const list = appRoot.querySelector?.('[data-douban-list-body]');
      if (list) initLazyImages(list);
      syncDoubanBookCards(entry, appRoot);
    }, { signal: entry.listenerAc.signal });
    const cleanup = mountDoubanApp(appRoot);
    return () => {
      disposeShowcase(root, entry);
      cleanup?.();
    };
  }, dispose(root) {
    disposeShowcase(root, showcaseCleanups.get(root));
    const appRoot = root?.matches?.('[data-app-root="douban"]')
      ? root
      : root?.querySelector?.('[data-app-root="douban"]');
    appRoot?.__doubanAppDispose?.();
  }, getDocumentState(root, context) {
    const shell = root?.querySelector('[data-app-root="douban"]');
    const chromeTitle = shell?.dataset.doubanTitle || '';
    const siteTitle = shell?.dataset.doubanSiteTitle || '';
    const resolvedTitle = chromeTitle
      ? (siteTitle ? `${chromeTitle} - ${siteTitle}` : chromeTitle)
      : (context.documentTitle || document.title);
    return { title: resolvedTitle, windowTitle: chromeTitle || resolvedTitle, windowSubtitle: '电影、图书、音乐、游戏和舞台剧', windowVariant: 'douban' };
  }
});
