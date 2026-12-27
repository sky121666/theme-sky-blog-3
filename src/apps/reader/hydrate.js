/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.6.0 */
import { readCommentPageUrl } from '../../shared/comment-page-url.js';
import { bindRichContentPlugins } from '../../shared/rich-content-plugins.js';
import { cleanupPostOutline, initPostOutline } from './runtime/post-outline.js';
import { registerPostComponents } from './runtime/upvote.js';
import { resolveReaderAppProtocol } from './protocol.js';
import { hydrateScheduleCockpit } from './schedule-cockpit.js';
import { bindCopyMorphFeedback, bindInlineUpvoteFeedback } from '../../core/motion/inline-feedback.ts';
import { scrollCommentContainer, watchCommentPermalink } from '../../shared/comment-permalink.js';
import {
  queuePageAppRegistrar,
  registerPageAppLifecycle
} from '../../shared/page-app-bridge.js';

let coldCommentAnchorGeneration = 0;
let coldCommentAnchorCleanup = null;

export function initColdCommentAnchor(root, context) {
  coldCommentAnchorCleanup?.();
  const generation = ++coldCommentAnchorGeneration;
  if (context?.reason !== 'initial-load') return () => {};

  let hash;
  try {
    hash = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return () => {};
  }
  if (hash !== 'post-comments') return () => {};
  const section = root?.querySelector?.('#post-comments');
  const scroller = section?.closest?.('.window-body');
  if (!section || !scroller || scroller.scrollTop > 0) return () => {};

  let frame = 0;
  let attempts = 0;
  let disposed = false;
  const initialHash = window.location.hash;
  const cleanup = () => {
    disposed = true;
    window.cancelAnimationFrame(frame);
    window.removeEventListener('wheel', cleanup);
    window.removeEventListener('touchstart', cleanup);
    window.removeEventListener('keydown', onKeyDown);
    if (coldCommentAnchorCleanup === cleanup) coldCommentAnchorCleanup = null;
  };
  const onKeyDown = (event) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) cleanup();
  };
  const restore = () => {
    if (disposed || generation !== coldCommentAnchorGeneration) return;
    if (!section.isConnected || window.location.hash !== initialHash || scroller.scrollTop > 0) {
      cleanup();
      return;
    }
    const rect = section.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && scroller.clientHeight > 0) {
      // Enter the existing lazy observer's viewport; do not import the shell entry.
      section.scrollIntoView({ behavior: 'auto', block: 'start' });
      cleanup();
      return;
    }
    if (++attempts >= 60) cleanup();
    else frame = window.requestAnimationFrame(restore);
  };
  window.addEventListener('wheel', cleanup, { passive: true });
  window.addEventListener('touchstart', cleanup, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  coldCommentAnchorCleanup = cleanup;
  frame = window.requestAnimationFrame(restore);
  return cleanup;
}

queuePageAppRegistrar((Alpine) => {
  registerPostComponents(Alpine);
});

registerPageAppLifecycle('reader', {
  resolveProtocol: resolveReaderAppProtocol,
  hydrate(root, context) {
    initPostOutline(root);
    hydrateScheduleCockpit(root);
    const feedbackController = new AbortController();
    bindRichContentPlugins(root?.querySelector?.('#article-content'), feedbackController.signal, { isPjax: context?.reason !== 'initial-load' });
    const likeButton = root?.querySelector?.('.post-action-chip--like');
    if (likeButton) {
      bindInlineUpvoteFeedback(likeButton, feedbackController.signal);
    }
    const copyButton = root?.querySelector?.('[data-post-copy-link]');
    if (copyButton) {
      bindCopyMorphFeedback(copyButton, () => {
        const raw = copyButton.dataset?.copyUrl || '';
        if (!raw) return window.location.href;
        try {
          return new URL(raw, window.location.origin).href;
        } catch {
          return window.location.href;
        }
      }, feedbackController.signal);
    }
    const cleanupCommentAnchor = initColdCommentAnchor(root, context);
    const cleanupPermalink = watchCommentPermalink(root, (target) => {
      if (!target && window.location.hash !== '#halo-comment' && !readCommentPageUrl(window.location.href)?.hasCommentPage) return;
      const section = root?.querySelector?.('#post-comments');
      if (!section) return;
      const hidden = section.querySelector('[data-comment-hidden]');
      if (hidden) {
        hidden.removeAttribute('data-comment-hidden');
        hidden.style.display = '';
      }
      if (target || window.location.hash === '#halo-comment') return scrollCommentContainer(section, root);
    });
    return () => {
      feedbackController.abort();
      cleanupCommentAnchor();
      cleanupPermalink();
      cleanupPostOutline();
    };
  },
  getDocumentState(root, context) {
    const title = root?.querySelector('.post-title')?.textContent?.trim() || context.documentTitle || document.title;
    return {
      title: context.documentTitle || document.title,
      windowTitle: title,
      windowVariant: 'browser'
    };
  }
});
