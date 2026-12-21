/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.6.0 */
import { readCommentPageUrl } from '../../../../shared/comment-page-url.js';

function hasCommentPermalink(hash = '') {
  const fragment = String(hash).replace(/^#/, '');
  if (!fragment) return false;
  const params = new URLSearchParams(fragment);
  if (params.getAll('halo-comment').length !== 1 || params.getAll('reply').length > 1) return false;
  try {
    decodeURIComponent(fragment.replace(/\+/g, ' '));
  } catch {
    return false;
  }
  const comment = params.get('halo-comment');
  const reply = params.get('reply');
  const validName = (value) => Boolean(value) && !/[\s\u0000-\u001f\u007f\ufffd]/.test(value);
  return validName(comment) && (reply === null || validName(reply));
}

/**
 * Lazy comment initialization via IntersectionObserver.
 *
 * Sections with `data-lazy-comment` are observed. When they enter
 * the viewport (with 400px rootMargin), the hidden comment shell
 * inside is made visible and its children are activated.
 *
 * Two strategies are supported:
 * 1. `<template data-comment-template>` — content is cloned into the section
 * 2. `[data-comment-hidden]` — display:none is removed to reveal pre-rendered comment
 *
 * Safe to call multiple times (e.g. after pjax re-render).
 */

const OBSERVER_OPTIONS = { rootMargin: '400px 0px' };
const COMMENT_SECTION_SELECTOR = '[data-lazy-comment]';

let _observer = null;
const _observedSections = new Set();

// Swup inserts inert HTML. Only restore Halo's own comment mounts, leaving
// the initial document and other comment providers to their native scripts.
const COMMENT_HOSTS = [
  ['#post-comments .post-comments-shell', 'content.halo.run', 'Post'],
  ['#post-comments .post-comments-shell', 'content.halo.run', 'SinglePage'],
  ['#moment-comments [data-moment-official-comments]', 'moment.halo.run', 'Moment'],
  ['#photos-detail-comments-panel section', 'core.halo.run', 'Photo'],
  ['#comment.docsme-comment', 'doc.halo.run', 'DocTree'],
  ['#links-comments', 'plugin.halo.run', 'Plugin']
];
const COMMENT_IMPORT = /^\s*import\s*\{\s*init\s*\}\s*from\s*["'](\/plugins\/PluginCommentWidget\/assets\/static\/comment-widget\.js(?:\?version=[\w.-]+)?)["']/;
const initializedMounts = new WeakSet();

function restoreCommentWidgets(root, signal, eager, swup) {
  if (!root.querySelector) return;
  for (const [host, group, kind] of COMMENT_HOSTS) {
    const prefix = 'comment-' + group.replaceAll('.', '-') + '-' + kind + '-';
    const mount = root.querySelector(`${host} > div[id^="${prefix}"]`);
    if (!mount?.isConnected || mount.childElementCount !== 0) continue;
    const script = mount.nextElementSibling;
    if (!script?.matches('script[type="module"][data-pjax]:not([src])')) continue;
    const source = script.textContent;
    const url = source.match(COMMENT_IMPORT)?.[1];
    const name = source.match(/\bname:\s*["']([\w.-]+)["']/)?.[1];
    if (!url || !name || mount.id !== (prefix + name).replace(/-+/g, '-')) continue;

    if (source.match(/\bgroup:\s*["']([\w.-]+)["']/)?.[1] !== group ||
        source.match(/\bkind:\s*["']([\w.-]+)["']/)?.[1] !== kind) continue;

    // 3.6.0's own observer checks childElementCount before appending.
    if (eager) {
      const widget = mount.ownerDocument.createElement('comment-widget');
      for (const [key, value] of Object.entries({ group, kind, name, version: 'v1alpha1' }))
        widget.setAttribute(key, value);
      mount.appendChild(widget);
    }
    if (!swup || initializedMounts.has(mount)) continue;
    // Swup's inert module still needs importing to upgrade an eager widget.
    // init owns lazy visibility and permalink observers. An empty mount may
    // already be waiting for the drawer or tab to open.
    import(/* @vite-ignore */ url).then(({ init }) => {
      if (signal?.aborted || !mount.isConnected || mount.childElementCount ||
          initializedMounts.has(mount) || document.getElementById(mount.id) !== mount) return;
      init('#' + CSS.escape(mount.id), { group, kind, name });
      initializedMounts.add(mount);
    }).catch(error => {
      if (!signal?.aborted && mount.isConnected)
        console.warn('[theme] Comment widget initialization failed', error);
    });
  }
}

function revealCommentSection(section) {
  if (!section?.querySelector) return false;

  // Strategy 1: <template> clone
  const template = section.querySelector('template[data-comment-template]');
  if (template) {
    const clone = template.content.cloneNode(true);
    template.parentNode.replaceChild(clone, template);
    return true;
  }

  // Strategy 2: remove hidden style
  const hidden = section.querySelector('[data-comment-hidden]');
  if (hidden) {
    hidden.removeAttribute('data-comment-hidden');
    hidden.style.display = '';
    return true;
  }

  return false;
}

function hasPendingComment(section) {
  return Boolean(
    section?.querySelector?.('template[data-comment-template]')
    || section?.querySelector?.('[data-comment-hidden]')
  );
}

function stopObserving(section) {
  if (!section) return;

  const observer = _observer;
  observer?.unobserve(section);
  _observedSections.delete(section);

  if (_observedSections.size === 0 && observer) {
    observer.disconnect();
    if (_observer === observer) {
      _observer = null;
    }
  }
}

function getObserver() {
  if (_observer) return _observer;

  const observer = new IntersectionObserver((entries) => {
    // A queued callback may outlive a PJAX dispose and a replacement observer.
    if (_observer !== observer) return;
    for (const entry of entries) {
      const section = entry.target;
      if (!_observedSections.has(section)) continue;
      if (section.isConnected === false) {
        stopObserving(section);
        continue;
      }
      if (!entry.isIntersecting) continue;
      revealCommentSection(section);
      stopObserving(section);
    }
  }, OBSERVER_OPTIONS);

  _observer = observer;
  return observer;
}

/**
 * Scan `root` for `[data-lazy-comment]` sections and set up lazy initialization.
 * @param {HTMLElement|Document} root
 */
export function initLazyComments(root = document, { reason, signal } = {}) {
  if (!root?.querySelectorAll || signal?.aborted) return;

  const swup = reason?.startsWith('swup-');
  const sections = Array.from(root.querySelectorAll(COMMENT_SECTION_SELECTOR));
  if (root.matches?.(COMMENT_SECTION_SELECTOR)) {
    sections.unshift(root);
  }

  const location = globalThis.window?.location || globalThis.location;
  if (readCommentPageUrl(location?.href)?.hasCommentPage || location?.hash === '#halo-comment' || hasCommentPermalink(location?.hash)) {
    for (const section of sections) {
      if (section.isConnected === false) continue;
      if (_observedSections.has(section)) stopObserving(section);
      if (hasPendingComment(section)) revealCommentSection(section);
    }
    restoreCommentWidgets(root, signal, true, swup);
    return;
  }

  if (swup) restoreCommentWidgets(root, signal, false, true);
  const pendingSections = sections.filter((section) => (
    section?.isConnected !== false
    && hasPendingComment(section)
    && !_observedSections.has(section)
  ));
  if (pendingSections.length === 0) return;

  if (typeof IntersectionObserver === 'undefined') {
    pendingSections.forEach(revealCommentSection);
    return;
  }

  const observer = getObserver();
  pendingSections.forEach((section) => {
    _observedSections.add(section);
    observer.observe(section);
  });
}

/**
 * Stop observing comments owned by a page root before PJAX replaces it.
 * Disconnected sections are also pruned so the observer cannot retain stale DOM.
 * @param {HTMLElement|Document} root
 */
export function disposeLazyComments(root = document) {
  if (!root) return;

  Array.from(_observedSections).forEach((section) => {
    const belongsToRoot = section === root
      || (typeof root.contains === 'function' && root.contains(section));
    if (belongsToRoot || !section.isConnected) {
      stopObserving(section);
    }
  });
}
