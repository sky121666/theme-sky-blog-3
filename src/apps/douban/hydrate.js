import { registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { initLazyImages } from '../../shell/desktop-shell/runtime/shared/lazy-media.js';
import { resolveDoubanAppProtocol } from './protocol.js';
import { mountDoubanApp } from './runtime.js';
const showcaseCleanups = new WeakMap();
function syncDoubanBookCards(root, appRoot) {
  if (!appRoot?.querySelector?.('[data-showcase="book-card"], [data-book-card]')) {
    return;
  }
  const prev = showcaseCleanups.get(root);
  prev?.cardAc?.abort();
  const cardAc = new AbortController();
  const entry = prev || { listenerAc: new AbortController(), cardAc };
  entry.cardAc = cardAc;
  showcaseCleanups.set(root, entry);
  void Promise.all([
    import('../../core/showcase/book-card.ts'),
    typeof document !== 'undefined' ? import('../../core/showcase/book-card.css') : null
  ]).then(([mod]) => {
    if (!cardAc.signal.aborted && !entry.listenerAc.signal.aborted) {
      mod.mountBookCards(appRoot, { signal: cardAc.signal });
    }
  });
}
registerPageAppLifecycle('douban', {
  resolveProtocol: resolveDoubanAppProtocol, hydrate(root) {
    const appRoot = root?.querySelector('[data-app-root="douban"]') || root;
    const prev = showcaseCleanups.get(root);
    prev?.cardAc?.abort();
    prev?.listenerAc?.abort();
    const listenerAc = new AbortController();
    showcaseCleanups.set(root, { listenerAc, cardAc: null });
    syncDoubanBookCards(root, appRoot);
    appRoot?.addEventListener?.('douban:items-rendered', () => {
      const grid = appRoot.querySelector?.('[data-douban-grid]');
      if (grid) initLazyImages(grid);
      const list = appRoot.querySelector?.('[data-douban-list-body]');
      if (list) initLazyImages(list);
      syncDoubanBookCards(root, appRoot);
    }, { signal: listenerAc.signal });
    return mountDoubanApp(appRoot);
  }, dispose(root) {
    const entry = showcaseCleanups.get(root);
    entry?.cardAc?.abort();
    entry?.listenerAc?.abort();
    showcaseCleanups.delete(root);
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
