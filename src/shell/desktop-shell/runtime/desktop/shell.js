import { contactFormHeads, initNavigation, onlinePrivatePages } from '../../../../core/navigation/index.ts';
import { ensureAppAssetsLoaded, markAppAssetsLoaded, stageAppCssForNavigation, syncAppCss, warmAppAssets } from '../../../../shell-core/runtime/app-loader.js';
import { inferPageAppFromUrl } from '../../../../shell-core/runtime/route-manifest.js';
import { activateCurrentPageApp, deactivateCurrentPageApp, prepareActivePageAppLocalNavigation } from '../shared/page-app.js';
import { disposePluginUiBeforeNavigationCommit, preparePluginCompatibilityFromResponse } from '../shared/plugin-compat.js';
import { syncHomeDesktopWidgetProtocolFromDocument } from '../widgets/protocol.js';
import { openSearchWidget } from './search.js';
import { registerThemeSettings } from '../../../lazy-panels/theme-settings-shell.ts';
import { registerWindowManager } from './window-manager.js';
import { registerWindowComponents } from './window.js';
import { captureLaunchOrigin, moveLauncherFocus, presentWindowVisit } from './window-visit.js';
import { initRefractionPool } from '../../../../design-system/materials/refraction-pool.ts';
import { presetWallpaperUrl, restoreCachedGlassInk, sampleWallpaperOptics, syncAdaptiveGlassSurfaces } from '../../../../design-system/materials/wallpaper-optics.ts';
import { globalOverlayStack } from '../../../../core/overlay/index.ts';
const BASE_FLOATING_SCROLLBAR_SELECTORS = [
  '[data-window-scroll]',
  '#article-content pre',
  '.desktop-widgets-grid-shell:not([data-early-desktop-grid-shell])',
  '.desktop-widget-center-grid'
];
function getFloatingScrollbarSelector() {
  const registered = typeof window !== 'undefined' && Array.isArray(window.__THEME_FLOATING_SCROLLBAR_SELECTORS__)
    ? window.__THEME_FLOATING_SCROLLBAR_SELECTORS__
    : [];
  const selectors = [];
  for (const selector of [...BASE_FLOATING_SCROLLBAR_SELECTORS, ...registered]) {
    if (typeof selector === 'string' && selector.trim() && !selectors.includes(selector.trim())) {
      selectors.push(selector.trim());
    }
  }
  return selectors.join(', ');
}
function isHeaderSearchEnabled() {
  const menubar = document.querySelector('.menubar');
  return menubar?.dataset?.searchEnabled !== 'false';
}
function isWindowsPlatform() { const platform = navigator.userAgentData?.platform || navigator.platform || ''; return /win/i.test(platform); }
function resolveScrollContainer(target) {
  const selector = getFloatingScrollbarSelector();
  return selector && target instanceof Element ? target.closest(selector) : null;
}
// The pointer and thumb must use the same travel distance on both axes.
function syncOverlayScrollbar(container, create = false, remeasure = false) {
  let overlay = container.querySelector(':scope > .window-scrollbar-overlay');
  if (!overlay && create) {
    overlay = document.createElement('div');
    overlay.className = 'window-scrollbar-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    const thumb = document.createElement('div');
    thumb.className = 'window-scrollbar-thumb';
    overlay.appendChild(thumb);
    container.appendChild(overlay);
  }
  const thumb = overlay?.querySelector('.window-scrollbar-thumb');
  if (!thumb) return;
  const horizontal = container.dataset.scrollbarAxis === 'x';
  // On content/viewport changes the previous translation can keep overflow alive
  // in WebKit. Clear it before the first layout read, never on ordinary scroll.
  if (remeasure && overlay.style?.translate) overlay.style.translate = '';
  const { clientWidth, clientHeight, scrollWidth, scrollHeight } = container;
  const viewport = horizontal ? clientWidth : clientHeight;
  const size = horizontal ? scrollWidth : scrollHeight;
  const maxScrollOffset = size - viewport;
  const hidden = viewport <= 0 || maxScrollOffset <= 0;
  const track = Math.max(horizontal ? overlay.clientWidth : overlay.clientHeight, viewport - 4);
  const length = hidden ? 0 : Math.max(36, Math.min(Math.round(track * 0.46), Math.round(track * viewport / size)));
  const maxThumbTravel = Math.max(track - length, 0);
  // The absolute track scrolls with the content. Leave transform to the hover transition.
  const x = Math.max(0, Math.min(container.scrollLeft, scrollWidth - clientWidth));
  const y = Math.max(0, Math.min(container.scrollTop, scrollHeight - clientHeight));
  const offset = horizontal ? x : y;
  const position = hidden ? 0 : Math.round(offset * maxThumbTravel / maxScrollOffset);
  if (overlay.dataset.hidden !== String(hidden)) overlay.dataset.hidden = String(hidden);
  const translate = y ? `${x}px ${y}px` : x ? `${x}px` : '';
  if (overlay.style && overlay.style.translate !== translate) overlay.style.translate = translate;
  const setThumb = (property, value) => {
    if (thumb.style.getPropertyValue?.(property) !== value) thumb.style.setProperty(property, value);
  };
  setThumb(horizontal ? '--window-scrollbar-thumb-left' : '--window-scrollbar-thumb-top', `${position}px`);
  setThumb(horizontal ? '--window-scrollbar-thumb-width' : '--window-scrollbar-thumb-height', `${length}px`);
  if (!hidden) return { axis: horizontal ? 'x' : 'y', maxScrollOffset, maxThumbTravel };
}
export function initFloatingScrollbars() {
  if (window.__THEME_FLOATING_SCROLLBARS__)
    return;
  window.__THEME_FLOATING_SCROLLBARS__ = true;
  const isWindows = isWindowsPlatform();
  document.documentElement.classList.toggle('platform-windows', isWindows);
  const activeTimers = new WeakMap();
  const initializedContainers = new Set();
  let dragState = null;
  function stopDrag(event) {
    const drag = dragState;
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
    dragState = null;
    if (drag.frame != null) window.cancelAnimationFrame?.(drag.frame);
    document.body.style.userSelect = drag.userSelect;
    document.body.style.cursor = drag.cursor;
    try { drag.thumb.releasePointerCapture?.(drag.pointerId); } catch { /* Already released. */ }
  }
  function applyDrag(drag) {
    if (drag !== dragState) return;
    const { container, thumb, client } = drag;
    if (!container.isConnected || thumb.isConnected === false) return stopDrag();
    if (client === drag.applied) return;
    drag.applied = client;
    const delta = client - drag.startClient;
    container[drag.offset] = drag.startScrollOffset + (delta / drag.maxThumbTravel) * drag.maxScrollOffset;
    syncOverlayScrollbar(container);
    markScrollActive(container);
  }
  const clearActiveTimer = (scrollContainer) => {
    const timer = activeTimers.get(scrollContainer);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      activeTimers.delete(scrollContainer);
    }
    delete scrollContainer.dataset.scrollbarActive;
  };
  const releaseContainer = (scrollContainer) => {
    clearActiveTimer(scrollContainer);
    initializedContainers.delete(scrollContainer);
    if (dragState?.container === scrollContainer) {
      stopDrag();
    }
  };
  const pruneDisconnectedContainers = () => {
    initializedContainers.forEach((scrollContainer) => {
      if (!scrollContainer.isConnected) {
        releaseContainer(scrollContainer);
      }
    });
    if (dragState && (!dragState.container.isConnected || dragState.thumb.isConnected === false)) stopDrag();
  };
  // Watch only direct children along registered paths. Rebuild once per
  // removal batch so a moved host follows its new ancestors.
  let parents = new WeakSet();
  const removals = new MutationObserver(records => {
    for (const record of records) for (const node of record.removedNodes) {
      if (!parents.has(node) && !initializedContainers.has(node) && node !== dragState?.thumb) continue;
      removals.disconnect();
      parents = new WeakSet();
      pruneDisconnectedContainers();
      initializedContainers.forEach(watchParents);
      if (dragState) watchParents(dragState.thumb);
      return;
    }
  });
  function watchParents(node) {
    for (let parent = node.parentElement; parent && !parents.has(parent); parent = parent.parentElement) {
      parents.add(parent);
      removals.observe(parent, { childList: true });
    }
  }
  const markScrollActive = (scrollContainer) => {
    if (!(scrollContainer instanceof HTMLElement) || !scrollContainer.isConnected)
      return;
    const previousTimer = activeTimers.get(scrollContainer);
    if (previousTimer === undefined) scrollContainer.dataset.scrollbarActive = 'true';
    else window.clearTimeout(previousTimer);
    const timer = window.setTimeout(() => { delete scrollContainer.dataset.scrollbarActive; activeTimers.delete(scrollContainer); }, 520);
    activeTimers.set(scrollContainer, timer);
  };
  const registerContainer = (host, remeasure = false) => {
    if (!(host instanceof HTMLElement) || !host.isConnected) return null;
    if (!host.classList.contains('floating-scrollbar-host')) host.classList.add('floating-scrollbar-host');
    const axis = host.matches('#article-content pre') ? 'x' : 'y';
    if (host.dataset.scrollbarAxis !== axis) host.dataset.scrollbarAxis = axis;
    if (!initializedContainers.has(host)) {
      initializedContainers.add(host);
      watchParents(host);
    }
    if (isWindows) syncOverlayScrollbar(host, true, remeasure);
    return host;
  };
  const registerAllContainers = () => {
    const selector = getFloatingScrollbarSelector();
    if (!selector) return;
    document.querySelectorAll(selector).forEach(host => registerContainer(host, true));
  };
  const refreshFloatingScrollbars = () => { stopDrag(); pruneDisconnectedContainers(); registerAllContainers(); };
  window.__THEME_RESCAN_FLOATING_SCROLLBARS__ = registerAllContainers;
  window.__THEME_FLOATING_SCROLLBAR_DEBUG__ = {
    snapshot() {
      const containers = Array.from(initializedContainers);
      const connected = containers.filter((scrollContainer) => scrollContainer.isConnected).length;
      return {
        initialized: containers.length, connected,
        disconnected: containers.length - connected
      };
    }
  };
  registerAllContainers();
  document.addEventListener('scroll', (event) => {
    const host = resolveScrollContainer(event.target);
    if (!host) return;
    if (isWindows || !initializedContainers.has(host)) registerContainer(host);
    markScrollActive(host);
  }, { capture: true, passive: true });
  const enter = (event) => {
    const host = resolveScrollContainer(event.target);
    if (!host) return;
    // Traversing rows inside a pane doesn't change its scrollbar geometry.
    const internal = event.relatedTarget instanceof Element && host.contains(event.relatedTarget);
    if (initializedContainers.has(host) && (!isWindows || internal)) return;
    registerContainer(host);
  };
  document.addEventListener('pointerover', enter, { capture: true, passive: true });
  document.addEventListener('focusin', enter, { capture: true, passive: true });
  document.addEventListener('load', event => registerContainer(resolveScrollContainer(event.target), true), true);
  document.addEventListener('sky:visit:ready', refreshFloatingScrollbars);
  document.addEventListener('pointerdown', (event) => {
    const thumb = event.target instanceof Element
      ? event.target.closest('.window-scrollbar-thumb')
      : null;
    const scrollContainer = thumb?.closest('.floating-scrollbar-host');
    if (!(scrollContainer instanceof HTMLElement))
      return;
    if (dragState || event.isPrimary === false || (event.button != null && event.button !== 0)) return;
    const metrics = syncOverlayScrollbar(scrollContainer);
    if (!metrics || metrics.maxThumbTravel <= 0)
      return;
    const coordinate = metrics.axis === 'x' ? 'clientX' : 'clientY';
    const offset = metrics.axis === 'x' ? 'scrollLeft' : 'scrollTop';
    const startClient = event[coordinate];
    if (!Number.isFinite(startClient)) return;
    dragState = {
      userSelect: document.body.style.userSelect, cursor: document.body.style.cursor,
      container: scrollContainer, thumb, pointerId: event.pointerId, coordinate, offset,
      startClient, client: startClient, applied: startClient, startScrollOffset: scrollContainer[offset],
      maxScrollOffset: metrics.maxScrollOffset, maxThumbTravel: metrics.maxThumbTravel
    };
    watchParents(thumb);
    try { thumb.setPointerCapture?.(event.pointerId); } catch { /* Window listeners still handle the drag. */ }
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
    markScrollActive(scrollContainer);
    event.preventDefault();
  }, { capture: true });
  window.addEventListener('pointermove', (event) => {
    const drag = dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.container.isConnected || drag.thumb.isConnected === false) return stopDrag();
    event.preventDefault();
    const client = event[drag.coordinate];
    if (!Number.isFinite(client) || client === drag.client) return;
    drag.client = client;
    if (!window.requestAnimationFrame) applyDrag(drag);
    else if (drag.frame == null) drag.frame = window.requestAnimationFrame(() => {
      drag.frame = null;
      applyDrag(drag);
    });
  }, { capture: true });
  window.addEventListener('pointerup', (event) => {
    const drag = dragState;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const client = event[drag.coordinate];
    if (Number.isFinite(client)) drag.client = client;
    applyDrag(drag);
    stopDrag();
  }, { capture: true });
  window.addEventListener('pointercancel', stopDrag, { capture: true });
  window.addEventListener('lostpointercapture', stopDrag, true);
  window.addEventListener('blur', stopDrag);
  window.addEventListener('pagehide', stopDrag);
  document.addEventListener('sky:visit:start', stopDrag);
  window.addEventListener('resize', () => {
    stopDrag();
    pruneDisconnectedContainers();
    initializedContainers.forEach((scrollContainer) => {
      syncOverlayScrollbar(scrollContainer, false, true);
    });
  }, { passive: true });
}
export function registerShellComponents(Alpine) {
  registerWindowManager(Alpine);
  registerThemeSettings(Alpine);
  initFloatingScrollbars();
  if (document.documentElement?.dataset && document.documentElement.dataset.glassRefraction === undefined) {
    document.documentElement.dataset.glassRefraction = document.body?.dataset?.glassRefraction === 'false' ? 'false' : 'true';
  }
  const refractionPool = initRefractionPool();
  window.__SKY_REFRACTION_POOL__ = refractionPool;
  restoreCachedGlassInk(document);
  // Settings writes and rolls back the same inline styles as SSR. Ignore Swup
  // classes and drag cursors, and read only the final background of each batch.
  let wallpaper, dark;
  const syncWallpaper = () => {
    const root = document.documentElement;
    const { style, className } = document.body;
    const nextDark = root.classList.contains('dark') || root.dataset.theme === 'dark';
    const preset = className.match(/(?:^|\s)(wallpaper-(?!flow\b)[\w-]+)/)?.[1];
    const next = style.backgroundImage || style.backgroundColor || preset || '';
    if (wallpaper !== next) {
      wallpaper = next;
      const builtIn = !!preset && !style.backgroundImage;
      const url = builtIn
        ? presetWallpaperUrl(getComputedStyle(document.body).backgroundImage, location.origin)
        : style.backgroundImage.match(/^url\(["']?(.+?)["']?\)$/i)?.[1] || '';
      void sampleWallpaperOptics(url, builtIn);
    } else if (dark !== nextDark) {
      syncAdaptiveGlassSurfaces(document);
    }
    dark = nextDark;
  };
  syncWallpaper();
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver(syncWallpaper);
    observer.observe(document.documentElement, { attributeFilter: ['class', 'data-theme'] });
    observer.observe(document.body, { attributeFilter: ['class', 'style'] });
  }
  let opticsResizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(opticsResizeTimer);
    opticsResizeTimer = window.setTimeout(() => {
      syncAdaptiveGlassSurfaces(document);
      refractionPool.refresh();
    }, 120);
  }, { passive: true });
  document.addEventListener('sky:visit:ready', () => {
    refractionPool.refresh();
    syncAdaptiveGlassSurfaces(document);
  });
  registerWindowComponents(Alpine);
  const initialAppId = String(document.body?.dataset.appId || document.body?.dataset.pageApp || '').trim();
  if (initialAppId) {
    markAppAssetsLoaded(initialAppId);
  }
  if (document.body?.dataset.errorPage !== 'true') {
    let desktopLauncher = null;
    initNavigation({
      captureLaunchOrigin,
      ensureAppAssetsLoaded: (appId, opts) => ensureAppAssetsLoaded(appId, opts), stageAppCssForNavigation, syncAppCss,
      warmAppAssets: (appId, opts) => warmAppAssets(appId, opts), inferAppId: (url) => inferPageAppFromUrl(url) || '', deactivateCurrentPageApp, activateCurrentPageApp: (root, opts) => activateCurrentPageApp(root, opts),
      restoreMinimizedWindowIfSameRoute: () => {
        const windowManager = Alpine.store('windowManager'); if (!windowManager?.minimized)
          return false; void windowManager.restore(); return true;
      }, tryLocalNavigation: (url, opts) => Boolean(prepareActivePageAppLocalNavigation(url, { sourceUrl: window.location.href, historyMode: opts?.historyMode || 'push' })?.commit()), onBeforeSwap: ({ incomingDoc, toUrl }) => {
        window.dispatchEvent(new CustomEvent('theme-menubar-close'));
        disposePluginUiBeforeNavigationCommit();
        void preparePluginCompatibilityFromResponse('', {
          document: incomingDoc, contactFormHead: contactFormHeads.get(incomingDoc),
          onlinePrivatePage: onlinePrivatePages.get(incomingDoc), stageOnlineHistory: true, targetUrl: toUrl
        });
        syncHomeDesktopWidgetProtocolFromDocument(incomingDoc, window);
      }, onAfterSwap: (detail, motion) => {
        const windowManager = Alpine.store('windowManager');
        if (window.location.pathname === '/') {
          window.preventAutoOpen = false;
          windowManager?.showDesktop();
          const launcher = desktopLauncher;
          desktopLauncher = null;
          if (launcher?.isConnected && !launcher.closest('[inert]')) {
            launcher.focus({ preventScroll: true });
            return document.activeElement === launcher;
          }
          return false;
        }
        if (window.preventAutoOpen || !windowManager) {
          window.preventAutoOpen = false;
          return false;
        }
        if (motion?.origin) {
          desktopLauncher = motion.source.closest('a.desktop-icon, a.dock-icon, .desktop-widget-card a[href]');
        } else if (motion?.source && new URL(detail.fromUrl, window.location.href).pathname === '/') {
          // A menu item is hidden once selected. Return to its visible trigger instead.
          const group = motion.source.closest('.menubar-menu-group');
          desktopLauncher = motion.source.closest('.menubar-mobile-dropdown')
            ? document.querySelector('.menubar-mobile-trigger')
            : group?.querySelector('.menubar-item--desktop') ?? null;
        }
        windowManager.revealAfterNavigation(document.title);
        return presentWindowVisit(windowManager, detail, motion, refractionPool);
      }
    });
  }
  window.addEventListener('keydown', (event) => {
    if (event.key.startsWith('Arrow') && !globalOverlayStack.size()) moveLauncherFocus(event);
    if (event.key === 'Escape' && globalOverlayStack.size() > 0) {
      if (globalOverlayStack.handleEscape()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (event.altKey && event.shiftKey && event.code === 'KeyM' && document.body?.dataset?.debug === 'true') {
      event.preventDefault();
      void import('../../../../core/motion/dev-tuning-panel.ts').then((m) => m.mountDevMotionTuningPanel());
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      if (!isHeaderSearchEnabled())
        return;
      const menubar = document.querySelector('.menubar');
      const menu = menubar ? Alpine.$data(menubar) : null;
      const opened = typeof menu?.openSearch === 'function' ? menu.openSearch() : openSearchWidget();
      if (opened) {
        event.preventDefault();
      }
    }
  });
}
