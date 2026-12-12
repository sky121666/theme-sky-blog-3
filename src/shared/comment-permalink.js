/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.5.2 */
import { readCommentPageUrl } from './comment-page-url.js';
export function parseCommentPermalink(hash = '') {
  const fragment = String(hash).replace(/^#/, '');
  const params = new URLSearchParams(fragment);
  if (params.getAll('halo-comment').length !== 1 || params.getAll('reply').length > 1)
    return null;
  try {
    decodeURIComponent(fragment.replace(/\+/g, ' '));
  }
  catch {
    return null;
  }
  const comment = params.get('halo-comment');
  const reply = params.get('reply');
  const validName = (value) => Boolean(value) && !/[\s\u0000-\u001f\u007f\ufffd]/.test(value);
  if (!validName(comment) || (reply !== null && !validName(reply)))
    return null;
  return { comment, reply };
}
function pageKey(location) {
  const key = `${location.pathname || ''}${location.search || ''}`;
  const page = readCommentPageUrl(key, location.origin);
  if (!page)
    return key;
  const url = new URL(page.documentUrl);
  return `${url.pathname}${url.search}`;
}
export function watchCommentPermalink(root, onChange) {
  const host = window;
  const ownerDocument = root?.ownerDocument || document;
  const page = pageKey(host.location);
  let previous;
  let previousTarget = parseCommentPermalink(host.location.hash || '');
  let cleanupChange;
  let disposed = false;
  const sync = (event) => {
    if (disposed)
      return;
    const hash = host.location.hash || '';
    const key = pageKey(host.location);
    const current = `${key}#${hash}`;
    const ownsPage = root?.isConnected !== false && key === page;
    const target = parseCommentPermalink(hash);
    // Links can rebind during popstate. The new watcher has already rendered
    // this hash, but hashchange still needs to claim the native history entry.
    if (ownsPage && target && host.history?.state === null &&
        (event?.type === 'popstate' || event?.type === 'hashchange')) {
      host.__browserSyncUiHistoryState?.({ url: host.location.href, mode: 'replace', nativeEntry: true });
    }
    if (current === previous)
      return;
    previous = current;
    cleanupChange?.();
    cleanupChange = null;
    if (!ownsPage)
      return;
    const notifyWidget = event?.type === 'sky:visit:ready' && (target || previousTarget);
    previousTarget = target;
    const cleanupView = onChange(target);
    const cleanupReply = target?.reply && followReplyLayout(root, target);
    cleanupChange = () => {
      cleanupReply && cleanupReply();
      cleanupView?.();
    };
    if (notifyWidget)
      host.dispatchEvent(new Event('hashchange'));
  };
  host.addEventListener('hashchange', sync);
  host.addEventListener('popstate', sync);
  ownerDocument.addEventListener?.('sky:visit:ready', sync);
  sync();
  return () => {
    disposed = true;
    cleanupChange?.();
    cleanupChange = null;
    host.removeEventListener('hashchange', sync);
    host.removeEventListener('popstate', sync);
    ownerDocument.removeEventListener?.('sky:visit:ready', sync);
  };
}
// The official component positions the reply once. Images and highlighted
// code above it can then grow. Follow only that exact target, briefly, and
// surrender immediately to user input, URL changes or page disposal.
function followReplyLayout(root, target) {
  const mount = root?.querySelector?.('div[id^="comment-"]:has(+ script[type="module"][data-pjax])');
  if (!mount || typeof ResizeObserver !== 'function') return;
  const controller = new AbortController();
  const { signal } = controller;
  const url = window.location.href;
  const observer = new ResizeObserver(() => {
    if (signal.aborted || !mount.isConnected || window.location.href !== url) return;
    const widget = mount.querySelector(':scope > comment-widget');
    const detail = widget?.shadowRoot?.querySelector('comment-detail');
    const item = detail?.shadowRoot?.querySelector('comment-item');
    if (item?.comment?.metadata?.name !== target.comment) return;
    const replies = item.shadowRoot?.querySelector('comment-replies');
    const reply = replies?.shadowRoot?.querySelector('reply-item.target-reply');
    if (reply?.reply?.metadata?.name === target.reply && reply.getClientRects().length) {
      reply.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  });
  const timeout = window.setTimeout(stop, 3000);
  function stop() {
    observer.disconnect();
    window.clearTimeout(timeout);
    controller.abort();
  }
  for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown'])
    window.addEventListener(type, stop, { signal, passive: true, capture: true });
  observer.observe(mount);
  return stop;
}
export function scrollCommentContainer(section, root = section) {
  const host = window;
  const address = `${pageKey(host.location)}#${host.location.hash || ''}`;
  let frame = 0;
  let attempts = 0;
  let disposed = false;
  const cleanup = () => {
    disposed = true;
    host.cancelAnimationFrame(frame);
    host.removeEventListener('wheel', cleanup);
    host.removeEventListener('touchstart', cleanup);
    host.removeEventListener('keydown', onKeyDown);
  };
  const onKeyDown = (event) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key))
      cleanup();
  };
  const position = () => {
    if (disposed)
      return;
    if (root?.isConnected === false || section?.isConnected === false
      || `${pageKey(host.location)}#${host.location.hash || ''}` !== address) {
      cleanup();
      return;
    }
    const rect = section?.getBoundingClientRect?.();
    if (rect?.width > 0 && rect?.height > 0) {
      section.scrollIntoView({ behavior: 'auto', block: 'start' });
      cleanup();
    }
    else if (++attempts < 60) {
      frame = host.requestAnimationFrame(position);
    }
    else
      cleanup();
  };
  host.addEventListener('wheel', cleanup, { passive: true });
  host.addEventListener('touchstart', cleanup, { passive: true });
  host.addEventListener('keydown', onKeyDown);
  frame = host.requestAnimationFrame(position);
  return cleanup;
}
