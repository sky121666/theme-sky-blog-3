/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.5.1 */
import { invokeAlpineDestroyHooks } from '../../shared/alpine-destroy.js';
import { scrollCommentContainer, watchCommentPermalink } from '../../shared/comment-permalink.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveDocsmeAppProtocol } from './protocol.js';
import { registerDocsmeApp } from './runtime.js';
queuePageAppRegistrar((Alpine) => { registerDocsmeApp(Alpine); });
const showcaseCleanups = new WeakMap();
const commentPermalinkCleanups = new WeakMap();
registerPageAppLifecycle('docsme', {
  resolveProtocol: resolveDocsmeAppProtocol, hydrate(root) {
    showcaseCleanups.get(root)?.abort();
    commentPermalinkCleanups.get(root)?.();
    if (root?.querySelector?.('[data-showcase="book-card"], [data-book-card]')) {
      const ac = new AbortController();
      showcaseCleanups.set(root, ac);
      void Promise.all([
        import('../../core/showcase/book-card.ts'), typeof document !== 'undefined' ? import('../../core/showcase/book-card.css') : null
      ]).then(([mod]) => {
        if (!ac.signal.aborted)
          mod.mountBookCards(root, { signal: ac.signal });
      });
    }
    const cleanupPermalink = watchCommentPermalink(root, (target) => {
      if (!target)
        return;
      const section = root?.querySelector?.('#comment');
      if (!section)
        return;
      return scrollCommentContainer(section, root);
    });
    commentPermalinkCleanups.set(root, cleanupPermalink);
    return () => {
      cleanupPermalink();
      if (commentPermalinkCleanups.get(root) === cleanupPermalink)
        commentPermalinkCleanups.delete(root);
    };
  }, dispose(root) {
    showcaseCleanups.get(root)?.abort();
    showcaseCleanups.delete(root);
    commentPermalinkCleanups.get(root)?.();
    commentPermalinkCleanups.delete(root);
    invokeAlpineDestroyHooks(root, '[x-data="docsmeApp"]');
  }, getDocumentState(root, context) {
    const app = root?.querySelector('[data-app-root="docsme"]');
    const chromeTitle = app?.dataset.docsmeChromeTitle || '';
    const chromeSubtitle = app?.dataset.docsmeChromeSubtitle || '';
    const siteTitle = app?.dataset.docsmeSiteTitle || '';
    const scene = app?.dataset.docsmeScene || '';
    const titleParts = scene === 'document'
      ? [chromeSubtitle, chromeTitle, siteTitle]
      : [chromeTitle, siteTitle];
    const resolvedTitle = titleParts.map((part) => String(part || '').trim()).filter((part, index, parts) => part && parts.indexOf(part) === index).join(' - ') || context.documentTitle || document.title;
    return { title: resolvedTitle, windowTitle: chromeTitle || resolvedTitle, windowSubtitle: chromeSubtitle, windowVariant: 'docsme' };
  }
});
