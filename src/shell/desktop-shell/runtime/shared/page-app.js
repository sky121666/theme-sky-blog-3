import { disposeLazyImages, initLazyImages } from './lazy-media.js';
import { disposeLazyComments, initLazyComments } from './lazy-comment.js';
import { bindCollapsibleSubheader } from '../../../../design-system/primitives/index.ts';

function bindAppCollapsibleSubheaders(root, signal) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const headers = root.querySelectorAll('[data-collapsible-subheader]');
  for (const header of headers) {
    const scroller = header.closest?.('[data-window-scroll], .window-body')
      || document.querySelector?.('[data-window-scroll], .window-body');
    if (scroller) {
      bindCollapsibleSubheader(scroller, header, signal);
    }
  }
}

const PAGE_APP_REGISTRY_KEY = '__THEME_PAGE_APP_REGISTRY__';

function getPageAppRegistry() {
  if (!window[PAGE_APP_REGISTRY_KEY]) {
    window[PAGE_APP_REGISTRY_KEY] = {
      appRegistrars: [],
      pageInitializers: [],
      appLifecycles: {},
      activeApp: null
    };
  }

  return window[PAGE_APP_REGISTRY_KEY];
}

export function queuePageAppRegistrar(registrar) {
  if (typeof registrar !== 'function') return;
  if (window.Alpine && window.__THEME_ALPINE_STARTED__) {
    registrar(window.Alpine);
    return;
  }
  getPageAppRegistry().appRegistrars.push(registrar);
}

export function runPageAppRegistrars(Alpine) {
  if (!Alpine) return;
  const registry = getPageAppRegistry();
  const registrars = registry.appRegistrars.splice(0, registry.appRegistrars.length);
  runAllLifecycleSteps(registrars.map((registrar) => () => registrar(Alpine)), 'App registration failed');
}

function runAllLifecycleSteps(steps, message) {
  const errors = [];
  steps.forEach((step) => {
    try { step(); } catch (error) { errors.push(error); }
  });
  if (errors.length) throw new AggregateError(errors, message);
}

export function queuePageInitializer(initializer) {
  if (typeof initializer !== 'function') return;
  getPageAppRegistry().pageInitializers.push(initializer);
}

export function registerPageAppLifecycle(appId, lifecycle) {
  const normalized = typeof appId === 'string' ? appId.trim() : '';
  if (!normalized || !lifecycle || typeof lifecycle !== 'object') return;
  getPageAppRegistry().appLifecycles[normalized] = lifecycle;
}

function buildPageAppContext(appId, protocol, root = document, extra = {}) {
  const pathname = window.location.pathname || '/';
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  const body = document.body;
  const shellScene = body?.dataset.shellScene || '';
  const windowVariant = body?.dataset.windowVariant || '';
  const themeMode = document.documentElement.classList.contains('dark') ? 'dark' : 'light';

  return {
    appId,
    route: {
      pathname,
      search,
      hash,
      params: {}
    },
    shell: {
      isDesktop: shellScene === 'desktop' || !!document.querySelector('.desktop-surface'),
      shellScene,
      themeMode,
      windowVariant
    },
    services: extra.services || {},
    ssrProps: protocol?.props || null,
    state: protocol?.state || null,
    documentTitle: extra.documentTitle || document.title,
    reason: extra.reason || '',
    root: protocol?.root || root
  };
}

function normalizeDocumentState(documentState, context) {
  const state = documentState && typeof documentState === 'object' ? documentState : {};
  const title = typeof state.title === 'string' && state.title.trim()
    ? state.title.trim()
    : (context.documentTitle || document.title || '');
  const windowTitle = typeof state.windowTitle === 'string' && state.windowTitle.trim()
    ? state.windowTitle.trim()
    : title;

  return {
    title,
    windowTitle,
    windowSubtitle: typeof state.windowSubtitle === 'string' ? state.windowSubtitle : '',
    windowVariant: state.windowVariant || context.shell.windowVariant || ''
  };
}

function syncDocumentStateToShell(documentState) {
  if (!documentState) return;

  if (typeof documentState.title === 'string' && documentState.title) {
    document.title = documentState.title;
  }

  const titleEl = document.querySelector('[data-window-title]');
  if (titleEl && typeof documentState.windowTitle === 'string' && documentState.windowTitle) {
    titleEl.textContent = documentState.windowTitle;
  }

  const subtitleEl = document.querySelector('[data-window-subtitle]');
  if (subtitleEl && typeof documentState.windowSubtitle === 'string') {
    subtitleEl.textContent = documentState.windowSubtitle;
  }

  if (document.body && typeof documentState.windowVariant === 'string' && documentState.windowVariant) {
    document.body.dataset.windowVariant = documentState.windowVariant;
  }
}

export function runPageInitializers(root = document, extra = {}) {
  runAllLifecycleSteps([
    ...getPageAppRegistry().pageInitializers.map((initializer) => () => initializer(root)),
    () => initLazyImages(root),
    () => initLazyComments(root, extra)
  ], 'Page initialization failed');
}

export function deactivateCurrentPageApp() {
  const registry = getPageAppRegistry();
  const activeApp = registry.activeApp;
  if (!activeApp) return;
  // Release ownership before user cleanup. One broken disposer must not leave
  // the others running, nor cause the same instance to be disposed twice.
  registry.activeApp = null;
  try {
    runAllLifecycleSteps([
      () => activeApp.subheaderAbort?.abort?.(),
      () => { if (typeof activeApp.cleanup === 'function') activeApp.cleanup(); },
      () => activeApp.lifecycle?.dispose?.(activeApp.root, activeApp.context),
      () => disposeLazyImages(activeApp.root || document),
      () => disposeLazyComments(activeApp.root || document)
    ], `Page cleanup failed: ${activeApp.appId}`);
  } catch (error) {
    // Surface every failure, while allowing the next page/fallback to recover.
    console.error('[page-app]', error);
  }
}

export function activatePageApp(appId, root = document, extra = {}) {
  const normalized = typeof appId === 'string' ? appId.trim() : '';
  const registry = getPageAppRegistry();
  const lifecycle = normalized ? registry.appLifecycles[normalized] : null;

  if (registry.activeApp) {
    deactivateCurrentPageApp();
  }

  const subheaderAbort = typeof AbortController === 'function' ? new AbortController() : null;

  if (!normalized || !lifecycle) {
    registry.activeApp = {
      appId: normalized,
      root,
      cleanup: null,
      subheaderAbort,
      context: null,
      protocol: null
    };
    try {
      runPageInitializers(root, extra);
      bindAppCollapsibleSubheaders(root, subheaderAbort?.signal);
    } catch (error) {
      deactivateCurrentPageApp();
      throw error;
    }
    return registry.activeApp;
  }

  const protocol = typeof lifecycle.resolveProtocol === 'function'
    ? lifecycle.resolveProtocol(root)
    : { appId: normalized, root };
  const appRoot = protocol?.root || root;
  const context = buildPageAppContext(normalized, protocol, root, extra);
  registry.activeApp = {
    appId: normalized,
    root: appRoot,
    cleanup: null,
    subheaderAbort,
    lifecycle,
    context,
    protocol,
    documentState: null
  };
  try {
    registry.activeApp.cleanup = typeof lifecycle.hydrate === 'function'
      ? lifecycle.hydrate(appRoot, context) || null
      : null;
    registry.activeApp.documentState = normalizeDocumentState(
      typeof lifecycle.getDocumentState === 'function'
        ? lifecycle.getDocumentState(appRoot, context)
        : null,
      context
    );
    runPageInitializers(appRoot, extra);
    bindAppCollapsibleSubheaders(appRoot, subheaderAbort?.signal);
    syncDocumentStateToShell(registry.activeApp.documentState);
  } catch (error) {
    deactivateCurrentPageApp();
    throw error;
  }
  return registry.activeApp;
}

export function activateCurrentPageApp(root = document, extra = {}) {
  const appId = document.body?.dataset.appId || document.body?.dataset.pageApp || '';
  return activatePageApp(appId, root, extra);
}

/** @theme-navigation-contract v1 — optional, synchronous app-local view plan. */
export function prepareActivePageAppLocalNavigation(url, options = {}) {
  const registry = getPageAppRegistry();
  const active = registry.activeApp;
  const appId = document.body?.dataset.appId || document.body?.dataset.pageApp || '';
  if (!active || active.appId !== appId || !active.root?.isConnected) return null;
  const commit = active.lifecycle?.prepareLocalNavigation?.(active.root, { ...options, url });
  if (typeof commit !== 'function') return null;
  return {
    root: active.root,
    commit() {
      if (registry.activeApp !== active || !active.root.isConnected) return false;
      if (commit() === false) return false;
      active.context = buildPageAppContext(active.appId, active.protocol, active.root, {
        reason: 'local-navigation', documentTitle: document.title
      });
      // The view and history have committed. A failing metadata getter must not
      // turn that success into an attempted URL-only rollback.
      const fallback = {
        title: document.title,
        windowTitle: document.querySelector('[data-window-title]')?.textContent || document.title,
        windowVariant: document.body?.dataset.windowVariant || ''
      };
      active.documentState = normalizeDocumentState(fallback, active.context);
      try {
        active.documentState = normalizeDocumentState(
          active.lifecycle.getDocumentState?.(active.root, active.context), active.context
        );
      } catch (error) {
        console.warn('Local navigation metadata refresh failed:', error);
      }
      return true;
    }
  };
}
