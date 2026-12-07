import { registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveShopAppProtocol } from './protocol.js';
import { hydrateShop } from './runtime.js';
const cleanups = new WeakMap();
const showcaseCleanups = new WeakMap();
registerPageAppLifecycle('shop', {
  resolveProtocol: resolveShopAppProtocol, hydrate(root) {
    cleanups.get(root)?.();
    showcaseCleanups.get(root)?.abort();
    cleanups.set(root, hydrateShop(root));
    const stage = root?.querySelector?.('[data-coverflow-stage]');
    if (stage) {
      const ac = new AbortController();
      showcaseCleanups.set(root, ac);
      void Promise.all([
        import('../../core/showcase/coverflow.ts'), typeof document !== 'undefined' ? import('../../core/showcase/coverflow.css') : null
      ]).then(([mod]) => {
        if (!ac.signal.aborted)
          mod.mountCoverFlowStage(stage, { signal: ac.signal });
      });
    }
  }, dispose(root) { showcaseCleanups.get(root)?.abort(); showcaseCleanups.delete(root); cleanups.get(root)?.(); cleanups.delete(root); }, getDocumentState(root, context) {
    const app = root?.matches?.('[data-app-root="shop"]') ? root : root?.querySelector('[data-app-root="shop"]');
    const chromeTitle = app?.querySelector('.shop-page-title')?.textContent.trim() || app?.dataset.shopChromeTitle || '商店';
    const siteTitle = app?.dataset.shopSiteTitle || '';
    return {
      title: siteTitle ? `${chromeTitle} - ${siteTitle}` : (context.documentTitle || chromeTitle),
      windowTitle: chromeTitle, windowSubtitle: '', windowVariant: 'shop'
    };
  }
});
