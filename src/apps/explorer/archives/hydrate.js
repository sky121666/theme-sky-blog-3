import { registerArchiveExplorer, initArchiveSidebar } from './runtime.js';
import { resolveExplorerArchivesProtocol } from './protocol.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../../shared/page-app-bridge.js';
import { invokeAlpineDestroyHooks } from '../../../shared/alpine-destroy.js';
queuePageAppRegistrar((Alpine) => { registerArchiveExplorer(Alpine); });
const showcaseCleanups = new WeakMap();
registerPageAppLifecycle('explorer-archives', {
  resolveProtocol: resolveExplorerArchivesProtocol, hydrate(root) {
    showcaseCleanups.get(root)?.abort();
    if (root?.querySelector?.('[data-time-machine-active="true"], [data-time-machine-stage]')) {
      const ac = new AbortController();
      showcaseCleanups.set(root, ac);
      void Promise.all([
        import('../../../core/showcase/time-machine.ts'), typeof document !== 'undefined' ? import('../../../core/showcase/time-machine.css') : null
      ]).then(([mod]) => {
        const stage = root.querySelector('[data-time-machine-stage]') || root;
        if (!ac.signal.aborted)
          mod.mountTimeMachineArchive(stage, { signal: ac.signal });
      });
    }
    return initArchiveSidebar(root);
  }, dispose(root) { showcaseCleanups.get(root)?.abort(); showcaseCleanups.delete(root); invokeAlpineDestroyHooks(root, '[x-data="archiveExplorer"]'); }, getDocumentState(_root, context) {
    return {
      title: context.documentTitle || document.title, windowTitle: context.documentTitle || document.title, windowVariant: 'browser'
    };
  }
});
