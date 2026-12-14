/**
 * 文章大纲导航
 */

import { extractTextPreview } from '../../../shared/utils.js';

let postOutlineCleanup = null;

export function cleanupPostOutline() {
  if (typeof postOutlineCleanup === 'function') {
    postOutlineCleanup();
    postOutlineCleanup = null;
  }
}

function slugifyHeading(text, index) {
  const normalized = String(text || '').trim().toLowerCase();
  const ascii = normalized
    .replace(/&/g, ' and ')
    .replace(/[^\w\u4e00-\u9fa5\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return ascii || `section-${index + 1}`;
}

export function initPostOutline(root = document) {
  cleanupPostOutline();

  const frame = root.querySelector('.post-reader-frame');
  const article = root.querySelector('#article-content');
  const outline = root.querySelector('[data-post-outline]');
  const list = root.querySelector('[data-post-outline-list]');
  const mobileTrigger = document.querySelector('[data-post-outline-trigger]');
  const mobileSheet = document.querySelector('[data-post-outline-mobile-sheet]');
  const mobileBackdrop = document.querySelector('[data-post-outline-mobile-backdrop]');
  const mobileList = document.querySelector('[data-post-outline-mobile-list]');
  const mobileHandle = document.querySelector('[data-post-outline-mobile-handle]');

  if (!frame || !article || !outline || !list) {
    if (mobileTrigger) mobileTrigger.hidden = true;
    return;
  }

  const mobileManaged = !!(mobileTrigger && mobileSheet && mobileBackdrop && mobileList && mobileHandle);
  const windowSurface = frame.closest('.macos-window');
  const isolatedSiblings = new Map();
  let sheetOpenFrame = 0;
  let narrowObserver = null;

  const focusReaderTarget = (target) => {
    if (!target?.isConnected) return;
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
      target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
    }
    target.focus({ preventScroll: true });
  };

  const headings = Array.from(article.querySelectorAll('h2, h3, h4'))
    .filter((heading) => extractTextPreview(heading.textContent || ''));

  list.innerHTML = '';
  if (mobileManaged) {
    mobileList.innerHTML = '';
  }

  let mobileDrag = null;
  let draggedPointer = null;

  function resetMobileDrag() {
    const drag = mobileDrag;
    mobileDrag = null;
    if (drag) {
      drag.controller.abort();
      if (drag.frame) window.cancelAnimationFrame(drag.frame);
      try {
        mobileHandle.releasePointerCapture?.(drag.id);
      } catch {
        // The browser may already have released this pointer.
      }
    }
    mobileSheet.removeAttribute('data-dragging');
    mobileSheet.style.removeProperty('transform');
    mobileBackdrop.style.removeProperty('opacity');
  }

  const closeMobileOutline = ({ restoreFocus = true } = {}) => {
    if (!mobileManaged) return;
    const wasOpen = !mobileSheet.hidden;
    const ownedFocus = mobileSheet.contains(document.activeElement);
    if (sheetOpenFrame) window.cancelAnimationFrame(sheetOpenFrame);
    sheetOpenFrame = 0;
    isolatedSiblings.forEach((inert, node) => { node.inert = inert; });
    isolatedSiblings.clear();
    resetMobileDrag();
    mobileSheet.hidden = true;
    mobileBackdrop.hidden = true;
    mobileSheet.removeAttribute('data-open');
    mobileBackdrop.removeAttribute('data-open');
    mobileTrigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('post-outline-mobile-open');
    if (wasOpen && restoreFocus && ownedFocus) {
      if (mobileTrigger.getClientRects().length) mobileTrigger.focus({ preventScroll: true });
      else focusReaderTarget(frame);
    }
  };

  const openMobileOutline = () => {
    if (!mobileManaged) return;
    if (windowSurface && windowSurface.dataset.windowNarrow !== 'true') return;
    if (!mobileSheet.hidden) return;
    window.dispatchEvent(new CustomEvent('reader:outline-open'));
    mobileSheet.hidden = false;
    mobileBackdrop.hidden = false;
    mobileTrigger.setAttribute('aria-expanded', 'true');
    // Only isolate this window while its compact directory sheet is open.
    Array.from(mobileSheet.parentElement?.children || []).forEach((node) => {
      if (node === mobileSheet || node === mobileBackdrop) return;
      isolatedSiblings.set(node, node.inert);
      node.inert = true;
    });
    mobileHandle.focus({ preventScroll: true });
    sheetOpenFrame = window.requestAnimationFrame(() => {
      sheetOpenFrame = 0;
      mobileSheet.style.removeProperty('transform');
      mobileBackdrop.style.removeProperty('opacity');
      mobileSheet.setAttribute('data-open', '');
      mobileBackdrop.setAttribute('data-open', '');
    });
    document.body.classList.add('post-outline-mobile-open');
  };

  if (mobileManaged) mobileTrigger.setAttribute('aria-expanded', 'false');

  if (!headings.length) {
    outline.hidden = true;
    if (mobileManaged) {
      mobileTrigger.hidden = true;
      closeMobileOutline();
    }
    return;
  }

  const existingIdOwners = new Map();
  document.querySelectorAll('[id]').forEach((element) => {
    if (!element.id) return;
    const existing = existingIdOwners.get(element.id);
    if (existing) existing.count += 1;
    else existingIdOwners.set(element.id, { owner: element, count: 1 });
  });
  const buttonsById = new Map();
  const lists = mobileManaged ? [list, mobileList] : [list];
  headings.forEach((heading, index) => {
    const baseId = heading.id || slugifyHeading(heading.textContent, index);
    let headingId = baseId;
    const originalOwners = existingIdOwners.get(baseId);
    const keepExplicitId = Boolean(heading.id)
      && (!originalOwners || originalOwners.count === 1 && originalOwners.owner === heading);

    let suffix = index + 1;
    while (buttonsById.has(headingId)
      || (existingIdOwners.has(headingId) && !(headingId === baseId && keepExplicitId))) {
      headingId = `${baseId}-${suffix++}`;
    }

    if (heading.id !== headingId) heading.id = headingId;

    const buttonClass = `post-outline-link post-outline-link--${heading.tagName.toLowerCase()}`;
    const buttonText = extractTextPreview(heading.textContent || '');

    buttonsById.set(headingId, lists.map((host) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = buttonClass;
      button.dataset.targetId = headingId;
      button.textContent = buttonText;
      host.appendChild(button);
      return button;
    }));
  });

  outline.hidden = false;
  if (mobileManaged) {
    mobileTrigger.hidden = false;
  }

  let activeButtons = [];
  const setActive = (id) => {
    const next = buttonsById.get(id);
    if (!next || next === activeButtons) return;
    for (const button of activeButtons) button.classList.remove('is-active');
    for (const button of next) button.classList.add('is-active');
    activeButtons = next;
  };
  let cancelHashScrollRestore = () => {};

  const handleClick = (event) => {
    const button = event.target.closest('.post-outline-link');
    if (!button) return;

    const target = article.querySelector(`#${CSS.escape(button.dataset.targetId || '')}`);
    if (!target) return;

    cancelHashScrollRestore();
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    setActive(button.dataset.targetId || '');
    history.replaceState(history.state, '', `#${button.dataset.targetId}`);
    const wasMobileOpen = mobileManaged && !mobileSheet.hidden;
    closeMobileOutline({ restoreFocus: false });
    if (wasMobileOpen) focusReaderTarget(target);
  };

  const mobileCloseThreshold = 64;
  const mobileDragSlop = 5;

  const applyMobileDrag = (offset) => {
    const safeOffset = Math.max(0, offset);
    const ratio = Math.max(0, 1 - Math.min(safeOffset / 220, 0.72));
    mobileSheet.style.transform = `translateY(${safeOffset}px)`;
    mobileBackdrop.style.opacity = ratio.toFixed(3);
  };

  const handleMobileHandleClick = (event) => {
    // A captured drag can generate a click even when released outside the handle.
    if (event.detail && draggedPointer !== null
      && (event.pointerId == null || event.pointerId === draggedPointer)) {
      draggedPointer = null;
      return;
    }
    closeMobileOutline();
  };

  const handleMobileDragStart = (event) => {
    if (mobileSheet.hidden || mobileDrag || !event.isPrimary || event.button !== 0
      || !Number.isFinite(event.clientY) || !Number.isFinite(event.pointerId)) return;

    draggedPointer = null;
    const drag = { id: event.pointerId, offset: 0, frame: 0, controller: new AbortController() };
    mobileDrag = drag;
    const options = { signal: drag.controller.signal };
    const updateOffset = (pointer) => {
      const offset = pointer.clientY - event.clientY;
      if (!Number.isFinite(offset)) return false;
      drag.offset = offset;
      if (Math.abs(offset) >= mobileDragSlop) draggedPointer = drag.id;
      return true;
    };
    const cancel = (pointer) => {
      if (pointer.pointerId === drag.id) resetMobileDrag();
    };
    window.addEventListener('pointermove', (pointer) => {
      if (pointer.pointerId !== drag.id || !updateOffset(pointer) || drag.frame) return;
      drag.frame = window.requestAnimationFrame(() => {
        drag.frame = 0;
        if (mobileDrag !== drag) return;
        applyMobileDrag(drag.offset);
      });
    }, options);
    window.addEventListener('pointerup', (pointer) => {
      if (pointer.pointerId !== drag.id) return;
      updateOffset(pointer);
      if (drag.offset >= mobileCloseThreshold) closeMobileOutline();
      else resetMobileDrag();
    }, options);
    window.addEventListener('pointercancel', cancel, options);
    mobileHandle.addEventListener('lostpointercapture', cancel, options);
    window.addEventListener('blur', resetMobileDrag, options);
    window.addEventListener('pagehide', resetMobileDrag, options);
    mobileSheet.setAttribute('data-dragging', '');
    try {
      mobileHandle.setPointerCapture?.(drag.id);
    } catch {
      // Window listeners still track the gesture without capture.
    }
  };

  const handleSheetKeydown = (event) => {
    if (!mobileManaged || mobileSheet.hidden || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMobileOutline();
    } else if (event.key === 'Tab') {
      const controls = mobileSheet.querySelectorAll('button, a[href], input, select, textarea, [tabindex]');
      // Only the edge in the direction of travel can wrap focus.
      const edge = (fromStart) => {
        for (let i = 0; i < controls.length; i++) {
          const node = controls[fromStart ? i : controls.length - 1 - i];
          if (!node.disabled && node.tabIndex >= 0 && node.getClientRects().length) return node;
        }
        return mobileSheet;
      };
      if (!mobileSheet.contains(document.activeElement) || document.activeElement === edge(event.shiftKey)) {
        event.preventDefault();
        edge(!event.shiftKey).focus();
      }
    }
  };
  let observer = null;
  // Register cleanup before attaching anything so partial initialization can unwind.
  postOutlineCleanup = () => {
    cancelHashScrollRestore();
    list.removeEventListener('click', handleClick);
    if (mobileManaged) {
      mobileList.removeEventListener('click', handleClick);
      mobileTrigger.removeEventListener('click', openMobileOutline);
      mobileBackdrop.removeEventListener('click', closeMobileOutline);
      mobileHandle.removeEventListener('click', handleMobileHandleClick);
      mobileHandle.removeEventListener('pointerdown', handleMobileDragStart);
      mobileSheet.removeEventListener('keydown', handleSheetKeydown);
      closeMobileOutline({ restoreFocus: false });
    }
    narrowObserver?.disconnect();
    if (observer) observer.disconnect();
    buttonsById.clear();
  };

  try {
    list.addEventListener('click', handleClick);
    if (mobileManaged) {
      mobileList.addEventListener('click', handleClick);
      mobileTrigger.addEventListener('click', openMobileOutline);
      mobileBackdrop.addEventListener('click', closeMobileOutline);
      mobileHandle.addEventListener('click', handleMobileHandleClick);
      mobileHandle.addEventListener('pointerdown', handleMobileDragStart);
      mobileSheet.addEventListener('keydown', handleSheetKeydown);
    }
    if (mobileManaged && windowSurface && typeof MutationObserver === 'function') {
      narrowObserver = new MutationObserver(() => {
        if (windowSurface.dataset.windowNarrow !== 'true') closeMobileOutline();
      });
      narrowObserver.observe(windowSurface, { attributes: true, attributeFilter: ['data-window-narrow'] });
    }

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver((entries) => {
        let first;
        for (const entry of entries) {
          if (entry.isIntersecting && (!first || entry.boundingClientRect.top < first.boundingClientRect.top)) {
            first = entry;
          }
        }
        if (first) setActive(first.target.id);
      }, {
        rootMargin: '-20% 0px -65% 0px',
        threshold: [0, 1]
      });

      headings.forEach((heading) => observer.observe(heading));
    }

    const rawHash = String(window.location.hash || '').replace(/^#/, '');
    let hash = buttonsById.has(rawHash) ? rawHash : '';
    if (!hash && rawHash.includes('%')) {
      const normalizeEscapes = (value) => value.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase());
      const normalizedHash = normalizeEscapes(rawHash);
      hash = headings.find((heading) => heading.id.includes('%')
        && normalizeEscapes(heading.id) === normalizedHash)?.id || '';
    }
    if (!hash && rawHash) {
      try {
        const decodedHash = decodeURIComponent(rawHash);
        if (buttonsById.has(decodedHash)) hash = decodedHash;
      } catch (_error) {
        // An invalid URL escape has no matching heading; keep the first heading active.
      }
    }
    setActive(hash || headings[0].id);

    const hashTarget = hash ? headings.find((heading) => heading.id === hash) : null;
    const scroller = hashTarget?.closest?.('[data-window-scroll]');
    if (hashTarget && scroller && scroller.scrollTop <= 1) {
      const initialHash = window.location.hash;
      let frame = 0;
      let attempts = 0;
      let canceled = false;
      const cancel = () => {
        if (canceled) return;
        canceled = true;
        if (frame) window.cancelAnimationFrame(frame);
        window.removeEventListener('wheel', cancel, { capture: true });
        window.removeEventListener('touchstart', cancel, { capture: true });
        window.removeEventListener('keydown', cancelOnScrollKey, { capture: true });
      };
      const cancelOnScrollKey = (event) => {
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) cancel();
      };
      const restore = () => {
        frame = 0;
        if (canceled) return;
        if (window.location.hash !== initialHash || hashTarget.isConnected === false
          || scroller.isConnected === false || scroller.scrollTop > 1) {
          cancel();
          return;
        }
        const rect = hashTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && scroller.clientHeight > 0) {
          hashTarget.scrollIntoView({ behavior: 'auto', block: 'start' });
          cancel();
          return;
        }
        if (++attempts >= 60) cancel();
        else frame = window.requestAnimationFrame(restore);
      };
      cancelHashScrollRestore = cancel;
      window.addEventListener('wheel', cancel, { capture: true, passive: true });
      window.addEventListener('touchstart', cancel, { capture: true, passive: true });
      window.addEventListener('keydown', cancelOnScrollKey, { capture: true });
      frame = window.requestAnimationFrame(restore);
    }
  } catch (error) {
    cleanupPostOutline();
    throw error;
  }
}
