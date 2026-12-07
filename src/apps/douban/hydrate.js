import { registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveDoubanAppProtocol } from './protocol.js';
import { mountDoubanApp } from './runtime.js';
const showcaseCleanups = new WeakMap();
registerPageAppLifecycle('douban', {
  resolveProtocol: resolveDoubanAppProtocol, hydrate(root) {
    const appRoot = root?.querySelector('[data-app-root="douban"]') || root;
    showcaseCleanups.get(root)?.abort();
    if (appRoot?.querySelector?.('[data-showcase="book-card"], [data-book-card]')) {
      const ac = new AbortController();
      showcaseCleanups.set(root, ac);
      void Promise.all([
        import('../../core/showcase/book-card.ts'), typeof document !== 'undefined' ? import('../../core/showcase/book-card.css') : null
      ]).then(([mod]) => {
        if (!ac.signal.aborted)
          mod.mountBookCards(appRoot, { signal: ac.signal });
      });
    }
    return mountDoubanApp(appRoot);
  }, dispose(root) {
    showcaseCleanups.get(root)?.abort();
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
