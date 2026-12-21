/**
 * Lazy media loading via IntersectionObserver.
 *
 * Images with `data-src` / `data-srcset` will have their responsive
 * sources set when they enter the viewport (with 200px rootMargin for
 * early loading).
 *
 * Safe to call multiple times (e.g. after pjax re-render).
 */

import { bindOpticalMediaReveal } from '../../../../design-system/primitives/index.ts';
import { isPlaceholderImageSrc, prepareDocumentRichTextMedia } from '../../../../shared/rich-text-media.js';

const OBSERVER_OPTIONS = { rootMargin: '200px 0px' };
const IMAGE_SELECTOR = 'img:not([data-no-lazy])';
const LAZY_IMAGE_SELECTOR = [
  'img[data-src]:not([data-no-lazy])',
  'img[data-srcset]:not([data-no-lazy])'
].join(', ');

let _observer = null;
const _observedImages = new Set();
const _fallbackDocs = new WeakSet();

export function applyLoadedImageState(img) {
  if (!img || img.nodeType !== 1 || String(img.tagName || '').toUpperCase() !== 'IMG') return false;
  const cls = (img.dataset?.loadClass || '').trim();
  if (!cls) return false;
  img.classList?.add?.(cls);
  return true;
}

export function applyBrokenImageFallback(img) {
  if (!img || img.nodeType !== 1 || String(img.tagName || '').toUpperCase() !== 'IMG') return false;

  const fallbackSrc = (img.dataset?.fallbackSrc || '').trim();
  if (fallbackSrc) {
    img.dataset.fallbackSrc = '';
    const currentAttr = img.getAttribute?.('src') || '';
    if (currentAttr !== fallbackSrc && img.src !== fallbackSrc) {
      img.src = fallbackSrc;
      return true;
    }
  }

  let handled = false;

  const avatarWrap = img.closest?.('.wg-friends-avatar');
  if (avatarWrap) {
    const initial = (avatarWrap.dataset?.fallbackInitial || '友').trim().slice(0, 1) || '友';
    avatarWrap.classList.add('is-fallback');
    img.remove();
    if (!avatarWrap.querySelector('span')) {
      const span = (avatarWrap.ownerDocument || document).createElement('span');
      span.textContent = initial;
      avatarWrap.appendChild(span);
    }
    return true;
  }

  if (img.matches?.('img.wg-friends-bg') || img.dataset?.bgFallback === 'true') {
    img.classList.add('is-broken');
    img.hidden = true;
    img.style.display = 'none';
    handled = true;
  }

  if (img.dataset?.hideOnError === 'true') {
    img.style.display = 'none';
    handled = true;
  }

  if (img.dataset?.fallbackSibling === 'true') {
    img.style.display = 'none';
    const sibling = img.nextElementSibling;
    if (sibling && sibling.style) {
      sibling.style.display = img.dataset?.fallbackSiblingDisplay || 'flex';
    }
    handled = true;
  }

  if (img.closest?.('.sky-media-frame') || img.hasAttribute?.('data-optical-reveal')) {
    if (img.dataset) {
      img.dataset.mediaReady = 'error';
    }
    handled = true;
  }

  return handled;
}

function installImageFallbackDelegation(doc) {
  if (!doc || typeof doc.addEventListener !== 'function' || _fallbackDocs.has(doc)) return;
  _fallbackDocs.add(doc);
  doc.addEventListener('load', (event) => {
    const target = event?.target;
    if (target && String(target.tagName || '').toUpperCase() === 'IMG') {
      applyLoadedImageState(target);
    }
  }, true);
  doc.addEventListener('error', (event) => {
    const target = event?.target;
    if (target && String(target.tagName || '').toUpperCase() === 'IMG') {
      applyBrokenImageFallback(target);
    }
  }, true);
}

function scanAlreadySettledImages(images) {
  for (const img of images) {
    if (!img || !img.complete) continue;
    if ((img.naturalWidth ?? 0) > 0) {
      applyLoadedImageState(img);
      continue;
    }
    const hasSrc = Boolean(img.getAttribute?.('src') || img.currentSrc);
    if (!hasSrc) continue;
    applyBrokenImageFallback(img);
  }
}

function isGallerySource(img) {
  return img.dataset?.lgSrcManaged === 'true'
    || (img.dataset?.src && img.closest?.('#article-content')
      && !img.hasAttribute('data-srcset') && !img.hasAttribute('data-sizes')
      && !isPlaceholderImageSrc(img.getAttribute('src')));
}

function prepareLazyImage(el) {
  if (!el) return;
  // The detached Swup article chose its native image policy before insertion.
  // Keep supporting explicit deferred sources; do not retag its other images.
  if (el.closest?.('[data-swup-post-native-media]') && !el.matches?.(LAZY_IMAGE_SELECTOR)) return;
  if (!el.hasAttribute('loading')) {
    el.setAttribute('loading', 'lazy');
  }
  if (!el.hasAttribute('decoding')) {
    el.setAttribute('decoding', 'async');
  }
  if ((el.dataset.src || el.dataset.srcset) && !isGallerySource(el)
    && el.getAttribute('loading') !== 'eager' && !el.hasAttribute('fetchpriority')) {
    el.setAttribute('fetchpriority', 'low');
  }
}

function loadLazyImage(el) {
  if (!el || isGallerySource(el)) return;

  // `sizes` must be present before `srcset`, otherwise the browser can select
  // a candidate against the default 100vw and start an unnecessary request.
  const sizes = el.dataset.sizes;
  if (sizes) {
    el.setAttribute('sizes', sizes);
  }

  const srcset = el.dataset.srcset;
  if (srcset) {
    el.setAttribute('srcset', srcset);
  }

  const src = el.dataset.src;
  if (src) {
    el.setAttribute('src', src);
  }

  el.removeAttribute('data-sizes');
  el.removeAttribute('data-srcset');
  el.removeAttribute('data-src');
  if (el.closest?.('.sky-media-frame') || el.hasAttribute?.('data-optical-reveal')) {
    bindOpticalMediaReveal({ querySelectorAll: () => [el] });
  }
}

function stopObserving(el) {
  if (!el) return;
  _observer?.unobserve(el);
  _observedImages.delete(el);
}

function getObserver() {
  if (_observer) return _observer;

  _observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target;
      // unobserve() does not retract entries already queued before a page swap.
      if (!_observedImages.has(el)) continue;
      if (el.isConnected === false || el.hasAttribute('data-no-lazy')) {
        stopObserving(el);
        continue;
      }
      if (!entry.isIntersecting) continue;
      prepareLazyImage(el);
      loadLazyImage(el);
      stopObserving(el);
    }
  }, OBSERVER_OPTIONS);

  return _observer;
}

/**
 * Scan `root` for responsive lazy images and set up lazy loading.
 * @param {HTMLElement|Document} root
 */
export function initLazyImages(root = document) {
  if (!root?.querySelectorAll) return;

  const doc = root.nodeType === 9 ? root : (root.ownerDocument || (typeof document !== 'undefined' ? document : null));
  prepareDocumentRichTextMedia(doc);
  installImageFallbackDelegation(doc);

  const allImages = Array.from(root.querySelectorAll(IMAGE_SELECTOR));
  if (root.matches?.(IMAGE_SELECTOR)) {
    allImages.unshift(root);
  }
  allImages.forEach(prepareLazyImage);
  scanAlreadySettledImages(allImages);
  bindOpticalMediaReveal(root);

  const lazyImages = allImages.filter((img) => !isGallerySource(img) && (img.matches?.(LAZY_IMAGE_SELECTOR)
    || img.dataset.src
    || img.dataset.srcset));

  if (typeof IntersectionObserver === 'undefined') {
    lazyImages.forEach(loadLazyImage);
    return;
  }

  const observer = getObserver();
  lazyImages.forEach((img) => {
    if (_observedImages.has(img)) return;
    _observedImages.add(img);
    observer.observe(img);
  });
}

/**
 * Stop observing lazy images owned by a page root before PJAX replaces it.
 * Other page/shell roots keep their pending observations.
 * @param {HTMLElement|Document} root
 */
export function disposeLazyImages(root = document) {
  if (!root) return;

  Array.from(_observedImages).forEach((img) => {
    const belongsToRoot = img === root
      || (typeof root.contains === 'function' && root.contains(img));
    if (belongsToRoot || img.isConnected === false) {
      stopObserving(img);
    }
  });
}
