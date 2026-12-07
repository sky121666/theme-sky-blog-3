import { invokeAlpineDestroyHooks } from '../../shared/alpine-destroy.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveEquipmentsAppProtocol } from './protocol.js';
import { registerEquipmentsExplorer } from './runtime.js';
queuePageAppRegistrar((Alpine) => { registerEquipmentsExplorer(Alpine); });
const showcaseCleanups = new WeakMap();
registerPageAppLifecycle('equipments', {
  resolveProtocol: resolveEquipmentsAppProtocol, hydrate(root) {
    showcaseCleanups.get(root)?.abort();
    if (root?.querySelector?.('[data-showcase="holo-card"], [data-holo-card]')) {
      const ac = new AbortController();
      showcaseCleanups.set(root, ac);
      void Promise.all([
        import('../../core/showcase/holo-card.ts'), typeof document !== 'undefined' ? import('../../core/showcase/holo-card.css') : null
      ]).then(([mod]) => {
        if (!ac.signal.aborted)
          mod.mountHoloCards(root, { signal: ac.signal });
      });
    }
    return null;
  }, dispose(root) { showcaseCleanups.get(root)?.abort(); showcaseCleanups.delete(root); invokeAlpineDestroyHooks(root, '[x-data="equipmentsExplorer"]'); }, getDocumentState(root, context) {
    const shell = root?.querySelector('.equipments-app-shell');
    const chromeTitle = shell?.dataset.equipmentsChromeTitle || '';
    const chromeSubtitle = shell?.dataset.equipmentsChromeSubtitle || '';
    const siteTitle = shell?.dataset.equipmentsSiteTitle || '';
    const resolvedTitle = chromeTitle
      ? (siteTitle && !chromeTitle.includes(siteTitle) ? `${chromeTitle} - ${siteTitle}` : chromeTitle)
      : (context.documentTitle || document.title);
    return { title: resolvedTitle, windowTitle: chromeTitle || resolvedTitle, windowSubtitle: chromeSubtitle, windowVariant: 'equipments' };
  }
});
