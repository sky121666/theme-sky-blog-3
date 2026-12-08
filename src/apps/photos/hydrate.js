import { registerPhotosExplorer } from './runtime/explorer.js';
import { resolvePhotosAppProtocol } from './protocol.js';
import { invokeAlpineDestroyHooks } from '../../shared/alpine-destroy.js';
import { queuePageAppRegistrar, registerPageAppLifecycle } from '../../shared/page-app-bridge.js';

queuePageAppRegistrar((Alpine) => { registerPhotosExplorer(Alpine); });

const SAFE_URL_RE = /^(?:https?:\/\/|\/(?!\/))/i;
const PLACEHOLDER_RE = /(?:^|\/)transparent\.svg(?:[?#]|$)/i;
const ADJACENT_PRELOAD_RADIUS = 5;
const TOP_OVERLAY_SELECTOR = [
  '.menubar-dropdown',
  '.menubar-mobile-dropdown',
  '.menubar-ncm-popover',
  '#notification-center-panel',
  '.desktop-context-menu',
  '.desktop-widget-center',
  '[data-douban-quicklook].is-open',
  '[role="dialog"]:not([hidden]):not([aria-hidden="true"]):not([inert])'
].join(', ');

const lifecycleStates = new WeakMap();

function hasOpenTopLayerOverlay(doc) {
  const candidates = doc?.querySelectorAll?.(TOP_OVERLAY_SELECTOR) || [];
  for (const el of candidates) {
    if (!el || el.hidden || el.getAttribute?.('aria-hidden') === 'true') continue;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) continue;
    const rect = el.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}

export function syncPhotosModeButtons(modeButtons, toggleBtn, activeMode) {
  const isCoverFlow = activeMode === 'coverflow';
  if (toggleBtn) {
    toggleBtn.classList?.toggle?.('is-active', isCoverFlow);
    toggleBtn.setAttribute?.('aria-pressed', isCoverFlow ? 'true' : 'false');
  }
  for (const btn of modeButtons || []) {
    const mode = btn?.dataset?.photosModeBtn || btn?.getAttribute?.('data-photos-mode-btn') || '';
    const matched = !isCoverFlow && Boolean(activeMode) && mode === activeMode;
    btn?.classList?.toggle?.('is-active', matched);
    btn?.setAttribute?.('aria-pressed', matched ? 'true' : 'false');
  }
}

function isSafePhotoUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length > 0 && SAFE_URL_RE.test(trimmed);
}

function resolvePhotoSrc(img) {
  if (!img) return '';
  const candidates = [
    img.dataset?.src,
    img.getAttribute?.('data-src'),
    img.currentSrc,
    img.getAttribute?.('src')
  ];
  for (const candidate of candidates) {
    const value = String(candidate || '').trim();
    if (!value || PLACEHOLDER_RE.test(value)) continue;
    if (isSafePhotoUrl(value)) return value;
  }
  return '';
}

export function collectCoverFlowItems(root) {
  const rawCards = Array.from(root?.querySelectorAll?.('.photos-grid .photo-card:not([data-skeleton="1"])') || []);
  const indexed = rawCards.map((card, domIndex) => {
    const rawOrder = card?.dataset?.photoOrder;
    const parsedOrder = rawOrder !== undefined && rawOrder !== '' ? Number(rawOrder) : Number.NaN;
    return { card, domIndex, order: Number.isFinite(parsedOrder) ? parsedOrder : null };
  });
  indexed.sort((a, b) => {
    if (a.order !== null && b.order !== null && a.order !== b.order) return a.order - b.order;
    if (a.order !== null && b.order === null) return -1;
    if (a.order === null && b.order !== null) return 1;
    return a.domIndex - b.domIndex;
  });
  const items = [];
  for (const { card } of indexed) {
    const rawHref = card.getAttribute?.('href') || '';
    const href = isSafePhotoUrl(rawHref) ? rawHref.trim() : '';
    const img = card.querySelector?.('img');
    const src = resolvePhotoSrc(img);
    const title = String(
      card.getAttribute?.('aria-label')
      || card.getAttribute?.('title')
      || card.querySelector?.('.photo-card-overlay-text')?.textContent
      || img?.getAttribute?.('alt')
      || '未命名照片'
    ).trim() || '未命名照片';
    const name = String(card.dataset?.photoName || '').trim();
    if (!src && !href) continue;
    items.push({ href, src, title, name });
  }
  return items;
}

function makeIcon(className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  return span;
}

function hydrateAdjacentImages(images, activeIndex) {
  for (let i = 0; i < images.length; i += 1) {
    if (Math.abs(i - activeIndex) > ADJACENT_PRELOAD_RADIUS) continue;
    const img = images[i];
    if (!img || img.dataset.cfLoaded === 'true') continue;
    const pending = img.dataset.cfSrc || '';
    if (!pending) continue;
    img.src = pending;
    img.dataset.cfLoaded = 'true';
    if (img.complete) {
      if (img.naturalWidth > 0) {
        img.classList.add('is-loaded');
        const fb = img.parentElement?.querySelector?.('.photos-cf-fallback');
        if (fb) fb.hidden = true;
      } else {
        img.classList.add('is-broken');
        const fb = img.parentElement?.querySelector?.('.photos-cf-fallback');
        if (fb) fb.hidden = false;
      }
    }
  }
}

function buildCoverFlowDom(stage, items, onExit) {
  stage.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'photos-cf-empty';
    const copy = document.createElement('p');
    copy.textContent = '当前视图还没有可浏览的照片。';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'photos-cf-btn';
    backBtn.style.marginTop = '12px';
    backBtn.textContent = '返回网格视图';
    backBtn.addEventListener('click', () => onExit({ restoreFocus: true }));
    empty.append(copy, backBtn);
    stage.append(empty);
    return null;
  }

  const viewport = document.createElement('div');
  viewport.className = 'photos-cf-viewport';

  const slides = [];
  const images = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const slide = item.href ? document.createElement('a') : document.createElement('div');
    slide.setAttribute('data-coverflow-item', '');
    slide.setAttribute('data-coverflow-index', String(i));
    slide.setAttribute('aria-label', item.title);
    slide.setAttribute('title', item.title);
    if (item.href) slide.setAttribute('href', item.href);

    const fallback = document.createElement('span');
    fallback.className = 'photos-cf-fallback';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.append(makeIcon('icon-[lucide--image-off] w-[28px] h-[28px]'));
    fallback.hidden = Boolean(item.src);
    slide.append(fallback);

    if (item.src) {
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.dataset.cfSrc = item.src;
      img.draggable = false;
      img.addEventListener('load', () => {
        img.classList.add('is-loaded');
        img.classList.remove('is-broken');
        fallback.hidden = true;
      }, { once: true });
      img.addEventListener('error', () => {
        img.classList.add('is-broken');
        img.classList.remove('is-loaded');
        fallback.hidden = false;
      }, { once: true });
      slide.append(img);
      images.push(img);
    } else {
      images.push(null);
    }

    viewport.append(slide);
    slides.push(slide);
  }

  const footer = document.createElement('div');
  footer.className = 'photos-cf-footer';

  const meta = document.createElement('div');
  meta.className = 'photos-cf-meta';
  const titleEl = document.createElement('span');
  titleEl.className = 'photos-cf-title';
  titleEl.textContent = items[0].title;
  const counterEl = document.createElement('span');
  counterEl.className = 'photos-cf-counter';
  counterEl.textContent = `1 / ${items.length}`;
  meta.append(titleEl, counterEl);

  const controls = document.createElement('div');
  controls.className = 'photos-cf-controls';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'photos-cf-btn';
  prevBtn.setAttribute('aria-label', '上一张');
  prevBtn.append(makeIcon('icon-[lucide--chevron-left] w-[15px] h-[15px]'));

  const scrubber = document.createElement('input');
  scrubber.type = 'range';
  scrubber.className = 'photos-cf-scrubber';
  scrubber.min = '0';
  scrubber.max = String(Math.max(0, items.length - 1));
  scrubber.value = '0';
  scrubber.disabled = items.length <= 1;
  scrubber.setAttribute('aria-label', '快速浏览照片');

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'photos-cf-btn';
  nextBtn.setAttribute('aria-label', '下一张');
  nextBtn.append(makeIcon('icon-[lucide--chevron-right] w-[15px] h-[15px]'));

  const detailLink = document.createElement('a');
  detailLink.className = 'photos-cf-btn';
  detailLink.setAttribute('aria-label', '查看照片详情');
  detailLink.append(
    makeIcon('icon-[lucide--maximize-2] w-[13px] h-[13px]'),
    Object.assign(document.createElement('span'), { className: 'photos-cf-btn-label', textContent: '详情' })
  );
  if (items[0].href) {
    detailLink.setAttribute('href', items[0].href);
  } else {
    detailLink.hidden = true;
  }

  const exitBtn = document.createElement('button');
  exitBtn.type = 'button';
  exitBtn.className = 'photos-cf-btn';
  exitBtn.setAttribute('data-photos-coverflow-exit', '');
  exitBtn.setAttribute('aria-label', '退出 Cover Flow');
  exitBtn.append(
    makeIcon('icon-[lucide--x] w-[13px] h-[13px]'),
    Object.assign(document.createElement('span'), { className: 'photos-cf-btn-label', textContent: '退出' })
  );
  exitBtn.addEventListener('click', () => onExit({ restoreFocus: true }));

  controls.append(prevBtn, scrubber, nextBtn, detailLink, exitBtn);
  footer.append(meta, controls);
  stage.append(viewport, footer);

  return { slides, images, titleEl, counterEl, prevBtn, nextBtn, scrubber, detailLink };
}

function attachOptInCoverFlow(root, state) {
  const win = root?.closest?.('.photos-window')
    || (typeof document !== 'undefined' ? document.querySelector('.photos-window') : null);
  const toggleBtn = win?.querySelector?.('[data-photos-coverflow-toggle]');
  const densityGroup = win?.querySelector?.('[data-photos-density-group]');
  const gridView = root?.querySelector?.('.photos-grid-view');
  const gridScroll = gridView?.querySelector?.('.photos-grid-scroll');
  const stage = gridView?.querySelector?.('[data-photos-cf-container]');

  if (!toggleBtn) return;

  const setDensitySuspended = (suspended) => {
    if (!densityGroup) return;
    if (suspended) {
      densityGroup.setAttribute('data-coverflow-suspended', 'true');
      densityGroup.querySelectorAll('button').forEach((btn) => btn.setAttribute('tabindex', '-1'));
    } else {
      densityGroup.removeAttribute('data-coverflow-suspended');
      densityGroup.querySelectorAll('button').forEach((btn) => btn.removeAttribute('tabindex'));
    }
  };

  if (!gridView || !gridScroll || !stage) {
    toggleBtn.hidden = true;
    toggleBtn.classList.remove('is-active');
    toggleBtn.setAttribute('aria-pressed', 'false');
    setDensitySuspended(false);
    return;
  }

  toggleBtn.hidden = false;
  toggleBtn.classList.remove('is-active');
  toggleBtn.setAttribute('aria-pressed', 'false');
  setDensitySuspended(false);

  const modeButtons = Array.from(win.querySelectorAll('[data-photos-mode-btn]'));
  let isOpen = false;
  let openSeq = 0;
  let savedActiveMode = '';
  let loadedCoverFlowMod = null;
  let activeHandle = null;
  let activeItems = [];
  let renderAc = null;

  const resolveCurrentGridMode = () => {
    const activeBtn = modeButtons.find(
      (btn) => btn.classList.contains('is-active') || btn.getAttribute('aria-pressed') === 'true'
    );
    if (activeBtn?.dataset?.photosModeBtn) return activeBtn.dataset.photosModeBtn;
    const grid = gridView.querySelector('.photos-grid');
    if (grid?.classList?.contains('photos-grid--masonry')) return 'aspect';
    return 'square';
  };

  const close = ({ restoreFocus = false, nextMode = '' } = {}) => {
    openSeq += 1;
    renderAc?.abort();
    renderAc = null;
    state.stageAc?.abort();
    state.stageAc = null;
    activeHandle = null;
    activeItems = [];
    const targetMode = nextMode || savedActiveMode || resolveCurrentGridMode();
    if (isOpen || !stage.hidden) {
      stage.removeAttribute('data-coverflow-stage');
      stage.hidden = true;
      stage.replaceChildren();
      gridScroll.hidden = false;
      setDensitySuspended(false);
      syncPhotosModeButtons(modeButtons, toggleBtn, targetMode);
    }
    savedActiveMode = '';
    isOpen = false;
    if (restoreFocus && toggleBtn.isConnected) {
      toggleBtn.focus({ preventScroll: true });
    }
  };

  state.close = close;

  const renderStageItems = (mod, items, { initialIndex = 0, focusStage = false } = {}) => {
    renderAc?.abort();
    const localAc = new AbortController();
    renderAc = localAc;
    activeItems = items;
    activeHandle = null;

    const ui = buildCoverFlowDom(stage, items, close);
    if (!ui) {
      stage.removeAttribute('data-coverflow-stage');
      return;
    }

    stage.setAttribute('data-coverflow-stage', '');
    const syncUi = (index) => {
      const current = items[index];
      if (!current) return;
      ui.titleEl.textContent = current.title;
      ui.counterEl.textContent = `${index + 1} / ${items.length}`;
      ui.prevBtn.disabled = index <= 0;
      ui.nextBtn.disabled = index >= items.length - 1;
      ui.scrubber.value = String(index);
      if (current.href) {
        ui.detailLink.hidden = false;
        ui.detailLink.setAttribute('href', current.href);
      } else {
        ui.detailLink.hidden = true;
        ui.detailLink.removeAttribute('href');
      }
      for (let i = 0; i < ui.slides.length; i += 1) {
        ui.slides[i].toggleAttribute('data-no-swup', i !== index);
      }
      hydrateAdjacentImages(ui.images, index);
    };

    const handle = mod.mountCoverFlowStage(stage, {
      signal: localAc.signal,
      initialIndex,
      wheelCooldownMs: 120,
      onChange: syncUi
    });
    activeHandle = handle;

    ui.slides.forEach((slide, index) => {
      slide.addEventListener('click', (event) => {
        if (index !== handle.getActiveIndex()) {
          event.preventDefault();
          event.stopPropagation();
          handle.setActiveIndex(index);
        }
      }, { signal: localAc.signal });
    });

    ui.prevBtn.addEventListener('click', () => handle.setActiveIndex(handle.getActiveIndex() - 1), { signal: localAc.signal });
    ui.nextBtn.addEventListener('click', () => handle.setActiveIndex(handle.getActiveIndex() + 1), { signal: localAc.signal });
    ui.scrubber.addEventListener('input', () => handle.setActiveIndex(Number(ui.scrubber.value)), { signal: localAc.signal });

    if (focusStage) {
      stage.focus({ preventScroll: true });
    }
  };

  const open = async () => {
    if (isOpen) {
      close({ restoreFocus: true });
      return;
    }
    const seq = ++openSeq;
    const ac = new AbortController();
    state.stageAc?.abort();
    state.stageAc = ac;
    isOpen = true;

    savedActiveMode = resolveCurrentGridMode();
    syncPhotosModeButtons(modeButtons, toggleBtn, 'coverflow');
    setDensitySuspended(true);

    gridScroll.hidden = true;
    stage.hidden = false;

    win.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen || event.defaultPrevented) return;
      if (hasOpenTopLayerOverlay(document)) return;
      event.preventDefault();
      close({ restoreFocus: true });
    }, { signal: ac.signal });

    try {
      const [mod] = await Promise.all([
        import('../../core/showcase/coverflow.ts'),
        typeof document !== 'undefined' ? import('../../core/showcase/coverflow.css') : null
      ]);
      if (ac.signal.aborted || state.lifecycleAc.signal.aborted || seq !== openSeq) return;
      loadedCoverFlowMod = mod;

      const items = collectCoverFlowItems(root);
      renderStageItems(mod, items, { initialIndex: 0, focusStage: true });
    } catch {
      if (!ac.signal.aborted && seq === openSeq) {
        close({ restoreFocus: false });
      }
    }
  };

  toggleBtn.addEventListener('click', () => { void open(); }, { signal: state.lifecycleAc.signal });

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      if (isOpen) {
        const clickedMode = btn.dataset?.photosModeBtn || savedActiveMode || 'square';
        close({ restoreFocus: false, nextMode: clickedMode });
      }
    }, { signal: state.lifecycleAc.signal });
  }

  root.addEventListener('photos:cards-updated', () => {
    if (!isOpen || !loadedCoverFlowMod) return;
    const prevIdx = activeHandle?.getActiveIndex?.() ?? 0;
    const prevItem = activeItems[prevIdx] || null;
    const prevKey = prevItem ? (prevItem.name || prevItem.href || '') : '';
    const nextItems = collectCoverFlowItems(root);
    const preservedIdx = prevKey
      ? nextItems.findIndex((item) => (item.name || item.href || '') === prevKey)
      : -1;
    const initialIndex = preservedIdx >= 0 ? preservedIdx : Math.min(prevIdx, Math.max(0, nextItems.length - 1));
    const hadFocusInside = Boolean(typeof document !== 'undefined' && stage.contains(document.activeElement));
    renderStageItems(loadedCoverFlowMod, nextItems, { initialIndex, focusStage: hadFocusInside });
  }, { signal: state.lifecycleAc.signal });
}

function cleanupRoot(root) {
  const prev = lifecycleStates.get(root);
  if (!prev) return;
  prev.close?.({ restoreFocus: false });
  prev.stageAc?.abort();
  prev.lifecycleAc?.abort();
  lifecycleStates.delete(root);
}

registerPageAppLifecycle('photos', {
  resolveProtocol: resolvePhotosAppProtocol,
  hydrate(root) {
    cleanupRoot(root);
    const state = { lifecycleAc: new AbortController(), stageAc: null, close: null };
    lifecycleStates.set(root, state);

    const staticStage = root?.querySelector?.('[data-coverflow-stage]');
    if (staticStage) {
      const ac = new AbortController();
      state.stageAc = ac;
      void Promise.all([
        import('../../core/showcase/coverflow.ts'),
        typeof document !== 'undefined' ? import('../../core/showcase/coverflow.css') : null
      ]).then(([mod]) => {
        if (!ac.signal.aborted) {
          mod.mountCoverFlowStage(staticStage, { signal: ac.signal });
        }
      });
    } else {
      attachOptInCoverFlow(root, state);
    }

    return null;
  },
  dispose(root) {
    cleanupRoot(root);
    invokeAlpineDestroyHooks(root, '[x-data="photosExplorer"]');
  },
  getDocumentState(root, context) {
    const shell = root?.matches?.('.photos-shell')
      ? root
      : root?.querySelector('.photos-shell');
    const photosTitle = shell?.dataset.photosChromeTitle || '';
    const photosSubtitle = shell?.dataset.photosChromeSubtitle || '';
    const photosSiteTitle = shell?.dataset.photosSiteTitle || '';
    const resolvedTitle = photosTitle
      ? (photosSiteTitle ? `${photosTitle} - ${photosSiteTitle}` : photosTitle)
      : (context.documentTitle || document.title);
    return {
      title: resolvedTitle,
      windowTitle: photosTitle || resolvedTitle,
      windowSubtitle: photosSubtitle,
      windowVariant: 'photos'
    };
  }
});
