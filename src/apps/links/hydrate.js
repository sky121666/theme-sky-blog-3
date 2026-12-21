/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.6.0 */
import { readCommentPageUrl } from '../../shared/comment-page-url.js';
import { parseCommentPermalink, scrollCommentContainer } from '../../shared/comment-permalink.js';
import { invokeAlpineDestroyHooks } from '../../shared/alpine-destroy.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../shared/page-app-bridge.js';
import { resolveLinksAppProtocol } from './protocol.js';
import { registerLinksExplorer, registerLinkSubmitForm, prepareLinksLocalNavigation } from './runtime.js';

queuePageAppRegistrar((Alpine) => {
  registerLinksExplorer(Alpine);
  registerLinkSubmitForm(Alpine);
});

registerPageAppLifecycle('links', {
  resolveProtocol: resolveLinksAppProtocol,
  hydrate(root) {
    if (window.location.hash !== '#halo-comment' && (!readCommentPageUrl(window.location.href)?.hasCommentPage || parseCommentPermalink(window.location.hash))) return null;
    const section = root?.querySelector?.('#links-comments');
    if (!section) return null;
    // Open the board without committing a second navigation or losing comment-page.
    const explorer = section.closest('[x-data^="linksExplorer"]');
    const state = explorer && window.Alpine?.$data?.(explorer);
    if (state) state.activeView = 'board';
    return window.location.hash === '#halo-comment' ? scrollCommentContainer(section, root) : null;
  },
  prepareLocalNavigation: prepareLinksLocalNavigation,
  dispose(root) {
    invokeAlpineDestroyHooks(root, '[x-data="linksExplorer"], [x-data="linkSubmitForm"]');
  },
  getDocumentState(root, context) {
    const shell = root?.querySelector('.links-app-shell');
    const liveTitle = shell && window.Alpine?.$data?.(shell)?.activeHeaderTitle?.();
    const chromeTitle = shell?.dataset.linksChromeTitle || '';
    const resolvedTitle = context.documentTitle || document.title;

    return {
      title: resolvedTitle,
      windowTitle: liveTitle || chromeTitle || resolvedTitle,
      windowSubtitle: '',
      windowVariant: 'links'
    };
  }
});
