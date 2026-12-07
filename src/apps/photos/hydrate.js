import { registerPhotosExplorer } from './runtime/explorer.js';
import { resolvePhotosAppProtocol } from './protocol.js';
import { invokeAlpineDestroyHooks } from '../../shared/alpine-destroy.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
queuePageAppRegistrar((Alpine) => { registerPhotosExplorer(Alpine); });
const showcaseCleanups = new WeakMap();
registerPageAppLifecycle('photos', {
  resolveProtocol: resolvePhotosAppProtocol, hydrate(root) {
    showcaseCleanups.get(root)?.abort();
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
    return null;
  }, dispose(root) { showcaseCleanups.get(root)?.abort(); showcaseCleanups.delete(root); invokeAlpineDestroyHooks(root, '[x-data="photosExplorer"]'); }, getDocumentState(root, context) {
    const shell = root?.matches?.('.photos-shell')
      ? root
      : root?.querySelector('.photos-shell');
    const photosTitle = shell?.dataset.photosChromeTitle || '';
    const photosSubtitle = shell?.dataset.photosChromeSubtitle || '';
    const photosSiteTitle = shell?.dataset.photosSiteTitle || '';
    const resolvedTitle = photosTitle
      ? (photosSiteTitle ? `${photosTitle} - ${photosSiteTitle}` : photosTitle)
      : (context.documentTitle || document.title);
    return { title: resolvedTitle, windowTitle: photosTitle || resolvedTitle, windowSubtitle: photosSubtitle, windowVariant: 'photos' };
  }
});
