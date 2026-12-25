// @ts-check
const PAGE_APP_REGISTRY_KEY = '__THEME_PAGE_APP_REGISTRY__';

function getRegistry() {
  const win = /** @type {Record<string, any>} */ (window);
  if (!win[PAGE_APP_REGISTRY_KEY]) {
    win[PAGE_APP_REGISTRY_KEY] = {
      appRegistrars: [],
      pageInitializers: [],
      appLifecycles: {},
      activeApp: null
    };
  }

  return win[PAGE_APP_REGISTRY_KEY];
}

/**
 * @param {(alpine: any) => void} registrar
 */
export function queuePageAppRegistrar(registrar) {
  if (typeof registrar !== 'function') return;
  const win = /** @type {Record<string, any>} */ (window);
  if (win.Alpine && win.__THEME_ALPINE_STARTED__) {
    registrar(win.Alpine);
    return;
  }
  getRegistry().appRegistrars.push(registrar);
}

/**
 * @param {string} appId
 * @param {Record<string, any>} lifecycle
 */
export function registerPageAppLifecycle(appId, lifecycle) {
  const normalized = typeof appId === 'string' ? appId.trim() : '';
  if (!normalized || !lifecycle || typeof lifecycle !== 'object') return;
  getRegistry().appLifecycles[normalized] = lifecycle;
}

/**
 * @param {(...args: any[]) => any} initializer
 */
export function queuePageInitializer(initializer) {
  if (typeof initializer !== 'function') return;
  getRegistry().pageInitializers.push(initializer);
}
