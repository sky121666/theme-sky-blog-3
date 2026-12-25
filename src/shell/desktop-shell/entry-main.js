/**
 * macOS Desktop Theme - 主入口
 *
 * 构建产物：templates/assets/js/shell-core.js + templates/assets/css/shell-core.css
 *
 * Guard: ES modules loaded from different URLs (e.g. with/without cache-busting
 * query) are treated as separate modules by the browser. This flag ensures
 * Alpine, Pjax, stores, and observers are only initialised once.
 */

/* ===== CSS (idempotent — safe to import multiple times) ===== */
import './styles/desktop/surface.css';
import './styles/desktop/shell.css';
import './styles/icons/index.css';
import './styles/widgets/index.css';

/* ===== JS：Alpine.js ===== */
import Alpine from 'alpinejs';
import morph from '@alpinejs/morph';
import intersect from '@alpinejs/intersect';
import { registerComponents } from './runtime/desktop.js';
import { activateCurrentPageApp } from './runtime/shared/page-app.js';
import { initLazyImages } from './runtime/shared/lazy-media.js';
import { initPluginCompatibility } from './runtime/shared/plugin-compat.js';
import { initErrorDialog } from './runtime/shared/error-dialog.js';
import { createWidgetPreviewLifecycle } from './runtime/widgets/preview-runtime.js';
import { getCurrentThemeAssetIdentity, getLatestThemeAssetIdentity, isSameThemeAssetIdentity } from '../../shell-core/runtime/resource-registry.js';
import { signalStartupReady, markStartupRecoveryReload } from '../../shared/startup-signals.js';

const CURRENT_THEME_BUILD_IDENTITY = getCurrentThemeAssetIdentity();
const CURRENT_THEME_BUILD_VERSION = CURRENT_THEME_BUILD_IDENTITY.version;

let runtimeFreshnessCheckPromise = null;
let runtimeReloading = false;

function shouldPreserveHydratedWidget(el, nextHtml) {
  if (!nextHtml.includes('data-preserve-hydrated')) return false;
  const current = el.querySelector('[data-preserve-hydrated][data-widget-hydrated="true"]');
  if (!current || current.dataset.widgetLoading === 'true') return false;

  const template = document.createElement('template');
  template.innerHTML = nextHtml.trim();
  const next = template.content.querySelector('[data-preserve-hydrated]');
  if (!next) return false;

  const keys = String(next.dataset.preserveHydratedKeys || current.dataset.preserveHydratedKeys || '')
    .split(',')
    .map((key) => key.trim())
    .filter(Boolean);
  if (!keys.length) return false;

  return keys.every((key) => current.dataset[key] === next.dataset[key]);
}

async function verifyRuntimeFreshness(force = false) {
  if (runtimeReloading) return true;
  if (!CURRENT_THEME_BUILD_VERSION) return false;
  if (runtimeFreshnessCheckPromise && !force) return runtimeFreshnessCheckPromise;

  const promise = getLatestThemeAssetIdentity({ force })
    .then((latestIdentity) => {
      if (!latestIdentity.version || !latestIdentity.revision
        || isSameThemeAssetIdentity(CURRENT_THEME_BUILD_IDENTITY, latestIdentity)) {
        return false;
      }

      runtimeReloading = true;
      if (typeof window !== 'undefined') {
        window.__THEME_RUNTIME_STALE__ = latestIdentity;
        markStartupRecoveryReload();
        window.location.reload();
      }

      return true;
    })
    .catch(() => false)
    .finally(() => {
      if (!runtimeReloading && runtimeFreshnessCheckPromise === promise) {
        runtimeFreshnessCheckPromise = null;
      }
    });

  runtimeFreshnessCheckPromise = promise;
  return promise;
}

// import() may finish after the bootstrap deadline. Never initialize a page
// that has already entered its visible recovery state.
if (!window.__THEME_MAIN_LOADED__ && !window.__THEME_BOOTSTRAP_CANCELLED__) {
  window.__THEME_MAIN_LOADED__ = true;
  window.__THEME_ALPINE_STARTED__ = false;
  window.__THEME_BUILD_VERSION__ = CURRENT_THEME_BUILD_VERSION;

  window.__initLazyImages = initLazyImages;
  window.Alpine = Alpine;

  Alpine.plugin(morph);
  Alpine.plugin(intersect);

  // Custom directive for incremental widget updates
  Alpine.directive('widget-content', (el, { expression }, { evaluateLater, effect, cleanup }) => {
    const getHtml = evaluateLater(expression);
    const tagName = el.tagName.toLowerCase();
    const preview = el.hasAttribute('data-widget-preview') ? createWidgetPreviewLifecycle(el) : null;
    let renderedRoot, renderedHtml;
    if (preview) {
      const observer = new MutationObserver(() => preview.sync());
      observer.observe(el, { attributes: true, attributeFilter: ['data-widget-preview-visible'], childList: true });
      cleanup(() => { observer.disconnect(); preview.dispose(); });
    }
    effect(() => {
      getHtml((html) => {
        const nextHtml = typeof html === 'string' ? html : '';
        const renderMode = el.dataset.widgetRenderMode || 'morph';

        // Alpine applies visibility bindings and HTML in the same update.
        // Enhance after both settle, and release the old preview before its
        // HTML is replaced so in-flight consumers can cancel promptly.
        if (preview) queueMicrotask(() => preview.sync());

        if (renderMode === 'html') {
          // Image fallbacks and live controls change the DOM after rendering.
          // Keep those changes and keyboard focus while the renderer input is identical.
          if (renderedRoot && renderedRoot === el.firstElementChild && renderedHtml === nextHtml) return;
          if (el.innerHTML !== nextHtml) {
            preview?.clear();
            el.innerHTML = nextHtml;
          }
          renderedRoot = el.firstElementChild;
          renderedHtml = nextHtml;
          return;
        }

        renderedRoot = renderedHtml = undefined;
        if (typeof shouldPreserveHydratedWidget === 'function' && shouldPreserveHydratedWidget(el, nextHtml)) return;

        const loadingRoot = el.firstElementChild?.classList?.contains('desktop-widget-loading') === true;
        if (loadingRoot && !nextHtml.includes('desktop-widget-loading')) {
          preview?.clear();
          el.innerHTML = nextHtml;
          return;
        }

        if (el.innerHTML === nextHtml) return;

        preview?.clear();

        Alpine.morph(el, `<${tagName}>${nextHtml}</${tagName}>`, {
          updating: (_from, _to, childrenOnly) => {
            // Preserve the host's Alpine bindings; widget descendants must
            // receive fresh configuration, state and accessibility attributes.
            if (_from === el) childrenOnly();
          }
        });
      });
    });
  });

  registerComponents(Alpine);

  Alpine.start();
  window.__THEME_ALPINE_STARTED__ = true;
  initErrorDialog(document);
  initPluginCompatibility();
  activateCurrentPageApp(document, { reason: 'initial-load' });
  Alpine.nextTick(() => {
    if (!document.querySelector('.dock-container')) signalStartupReady('shell');
    if (document.body?.dataset.pageMode !== 'browser-home' && document.querySelector('[data-app-root]')) {
      signalStartupReady('app');
    }
  });

  // Detect when this tab is still running an older shell runtime after a deploy.
  void verifyRuntimeFreshness();
  window.addEventListener('pageshow', (event) => {
    void verifyRuntimeFreshness(event.persisted === true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void verifyRuntimeFreshness(true);
    }
  });
}
