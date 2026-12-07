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
    const current = `${pageKey(host.location)}#${hash}`;
    if (current === previous)
      return;
    previous = current;
    cleanupChange?.();
    cleanupChange = null;
    if (root?.isConnected === false || pageKey(host.location) !== page)
      return;
    const target = parseCommentPermalink(hash);
    const notifyWidget = event?.type === 'sky:visit:ready' && (target || previousTarget);
    previousTarget = target;
    cleanupChange = onChange(target) || null;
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
