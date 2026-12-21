import { isPlaceholderImageSrc } from '../../../../shared/rich-text-media.js';

const LIGHT_GALLERY_ROOT_SELECTOR = '#article-content';
const LIGHT_GALLERY_UID_ATTRIBUTE = 'lg-uid';
const LIGHT_GALLERY_ASSET_PATTERN = /\/plugins\/PluginLightGallery\/assets\/static\//i;
const LIGHT_GALLERY_SCRIPT_DEADLINE_MS = 15000;
const PLUGIN_COMPAT_GUARD = '__THEME_PLUGIN_COMPAT_INITIALIZED__';
const ONLINE_HISTORY_GUARD = '__THEME_ONLINE_HISTORY_BRIDGE_INITIALIZED__';
const ONLINE_PRIVATE_STATE_KEY = '__themeOnlinePrivatePage';
let refreshFrame = 0;
let cancelRefreshFrame = null;
let refreshGeneration = 0;
let lightGalleryAssetsReady = Promise.resolve();
const loadedPluginScripts = new Map();
const observedPluginScripts = new WeakMap();
let stagedOnlineHistoryState = null;
const CONTACT_FORM_AUTO_SELECTOR = 'body > halo-contact-form-auto-loader, body > halo-contact-form-auto-display';
const lightGalleryKeyboardBindings = new WeakMap();
const LIGHT_GALLERY_INTERACTIVE_SELECTOR = 'a[href], button, input, select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"], [role="combobox"], [role="textbox"], [role="slider"], [role="spinbutton"], [role="treeitem"]';
const contactFormAssets = new Map();
let activeVisitTarget = null;
let stagedContactForms = null;
let committedContactForms = null;
let contactFormGeneration = 0;
function contactFormAutoNodes() {
  return Array.from(document.querySelectorAll(CONTACT_FORM_AUTO_SELECTOR));
}
function clearAutomaticContactForms() { contactFormAutoNodes().forEach((node) => node.remove()); }
function stageContactFormsFromDocument(targetDoc, head = []) {
  if (!targetDoc)
    return;
  let forms = null;
  const inline = Array.from(targetDoc.querySelectorAll('script:not([src])'), script => script.textContent || '');
  for (const code of [...head, ...inline]) {
    const match = code.match(/^\s*var\s+autoContactFrom\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
    if (!match)
      continue;
    try {
      const value = JSON.parse(match[1]);
      if (Array.isArray(value))
        forms = value.filter((item) => item && typeof item === 'object');
    }
    catch (_error) { /* Invalid configuration must not execute. */ }
  }
  if (forms === null && !Array.isArray(window.autoContactFrom))
    return;
  forms ??= [];
  committedContactForms ??= Array.isArray(window.autoContactFrom) ? window.autoContactFrom : [];
  stagedContactForms = { forms, toUrl: activeVisitTarget, document: targetDoc };
  contactFormGeneration += 1;
  window.autoContactFrom = forms;
}
function ensureContactFormElement(file, tag) {
  if (window.customElements?.get(tag))
    return Promise.resolve();
  const loader = document.querySelector('script[src*="/PluginContactForm/assets/static/contact-form-loader.iife.js"]');
  if (!loader?.src || !window.customElements)
    return Promise.reject(new Error('ContactForm loader is unavailable'));
  const url = new URL(file, loader.src);
  url.search = new URL(loader.src).search;
  const src = url.href;
  if (contactFormAssets.has(src))
    return contactFormAssets.get(src);
  let script = Array.from(document.querySelectorAll('script[src]')).find((node) => {
    if (node.src !== src)
      return false;
    if (node.dataset.contactFormScriptState === 'error') {
      node.remove();
      return false;
    }
    return true;
  });
  const created = !script;
  script ||= document.createElement('script');
  const pending = new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled)
        return;
      settled = true;
      window.clearTimeout(timeout);
      script.removeEventListener('error', onError);
      if (error) {
        contactFormAssets.delete(src);
        if (created)
          script.remove();
        reject(error);
      }
      else
        resolve();
    };
    const onError = () => finish(new Error(`ContactForm asset failed: ${file}`));
    const timeout = window.setTimeout(() => finish(new Error(`ContactForm asset timed out: ${file}`)), 15000);
    script.addEventListener('error', onError, { once: true });
    window.customElements.whenDefined(tag).then(() => finish());
    if (created) {
      script.src = src;
      script.dataset.themePluginCompat = 'contact-form';
      document.head.appendChild(script);
    }
  });
  contactFormAssets.set(src, pending);
  return pending;
}
async function refreshAutomaticContactForms() {
  const generation = ++contactFormGeneration;
  const forms = window.autoContactFrom;
  if (!Array.isArray(forms))
    return;
  if (!forms.length) {
    clearAutomaticContactForms();
    return;
  }
  try {
    await ensureContactFormElement('contact-form.iife.js', 'halo-contact-form');
    await ensureContactFormElement('contact-form-display.iife.js', 'halo-contact-form-auto-display');
  }
  catch (error) {
    if (generation === contactFormGeneration)
      console.warn('ContactForm asset load failed:', error);
    return;
  }
  if (generation !== contactFormGeneration)
    return;
  let hasPopup = false;
  const positions = new Map();
  const desired = forms.flatMap((config) => {
    const display = config.displayFormConfig;
    if (display?.displayForm === 'page_popup') {
      if (hasPopup)
        return [];
      hasPopup = true;
      return [{ config, offset: 0 }];
    }
    if (display?.displayForm !== 'aside_button')
      return [];
    const position = ['left_bottom', 'left_center', 'right_bottom', 'right_center', 'center'].includes(display.displayPosition)
      ? display.displayPosition : 'right_center';
    const index = positions.get(position) || 0;
    positions.set(position, index + 1);
    return [{ config, offset: index * 56 }];
  });
  const existing = contactFormAutoNodes();
  if (existing.length === desired.length && existing.every((node, index) => node.localName === 'halo-contact-form-auto-display'
    && node.config === JSON.stringify(desired[index].config)
    && node.style.getPropertyValue('--halo-contact-form-stack-offset') === `${desired[index].offset}px`))
    return;
  clearAutomaticContactForms();
  desired.forEach(({ config, offset }) => {
    const node = document.createElement('halo-contact-form-auto-display');
    node.style.setProperty('--halo-contact-form-stack-offset', `${offset}px`);
    node.config = config;
    document.body.appendChild(node);
  });
}
function settleContactForms(event, rollback = false) {
  if (!stagedContactForms)
    return;
  // A superseded visit can finish after the next response has been staged.
  // Ready identifies the incoming document even after a redirect. Abort only has a URL.
  const { incomingDocument, toUrl } = event?.detail || {};
  if (incomingDocument
    ? incomingDocument !== stagedContactForms.document
    : toUrl && stagedContactForms.toUrl && toUrl !== stagedContactForms.toUrl)
    return;
  window.autoContactFrom = rollback ? committedContactForms : stagedContactForms.forms;
  if (!rollback) {
    committedContactForms = stagedContactForms.forms;
    clearAutomaticContactForms();
  }
  stagedContactForms = null;
  void refreshAutomaticContactForms();
}
function collectElements(root, selector) {
  const elements = [];
  if (root?.matches?.(selector)) {
    elements.push(root);
  }
  root?.querySelectorAll?.(selector)?.forEach((element) => {
    if (!elements.includes(element)) {
      elements.push(element);
    }
  });
  return elements;
}
function isLightGalleryKeyboardImage(image) {
  return !image.closest(LIGHT_GALLERY_INTERACTIVE_SELECTOR)
    && !image.closest('[inert], [hidden], [aria-hidden="true"], [data-app-root="photos"], [data-app-root="moments"]');
}
function installLightGalleryKeyboard(gallery, images) {
  if (lightGalleryKeyboardBindings.has(gallery))
    return;
  const state = { images: new Map(), trigger: null, restoreFrame: 0 };
  images.filter(isLightGalleryKeyboardImage).forEach((image) => {
    const original = { tabindex: image.getAttribute('tabindex'), marker: image.getAttribute('data-theme-lightgallery-keyboard') };
    if (image.tabIndex < 0)
      image.setAttribute('tabindex', '0');
    original.assignedTabindex = image.getAttribute('tabindex');
    image.setAttribute('data-theme-lightgallery-keyboard', '');
    state.images.set(image, original);
  });
  if (!state.images.size)
    return;
  const cancelRestore = () => {
    if (state.restoreFrame)
      window.cancelAnimationFrame(state.restoreFrame); state.restoreFrame = 0;
  };
  const onClick = (event) => {
    if (!state.images.has(event.target) || !isLightGalleryKeyboardImage(event.target))
      return;
    cancelRestore();
    state.trigger = event.target;
  };
  const onKeyDown = (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey
      || !['Enter', ' '].includes(event.key)
      || !state.images.has(event.target) || !isLightGalleryKeyboardImage(event.target))
      return;
    event.preventDefault();
    if (!event.repeat)
      event.target.click();
  };
  const onClose = () => {
    cancelRestore();
    const trigger = state.trigger;
    state.trigger = null;
    state.restoreFrame = window.requestAnimationFrame(() => {
      state.restoreFrame = 0;
      if (lightGalleryKeyboardBindings.get(gallery) !== state || !trigger?.isConnected)
        return;
      const active = document.activeElement;
      if (active === gallery || active === document.body || active?.closest('.lg-outer')) {
        trigger.focus({ preventScroll: true });
      }
    });
  };
  gallery.addEventListener('click', onClick, true);
  gallery.addEventListener('keydown', onKeyDown);
  gallery.addEventListener('onCloseAfter', onClose);
  state.dispose = () => {
    cancelRestore();
    gallery.removeEventListener('click', onClick, true);
    gallery.removeEventListener('keydown', onKeyDown);
    gallery.removeEventListener('onCloseAfter', onClose);
    state.images.forEach((original, image) => {
      if (image.getAttribute('tabindex') === original.assignedTabindex) {
        if (original.tabindex === null)
          image.removeAttribute('tabindex');
        else
          image.setAttribute('tabindex', original.tabindex);
      }
      if (image.getAttribute('data-theme-lightgallery-keyboard') === '') {
        if (original.marker === null)
          image.removeAttribute('data-theme-lightgallery-keyboard');
        else
          image.setAttribute('data-theme-lightgallery-keyboard', original.marker);
      }
    });
    lightGalleryKeyboardBindings.delete(gallery);
  };
  lightGalleryKeyboardBindings.set(gallery, state);
}
export function disposeLightGallery(root = document) {
  let disposed = 0;
  collectElements(root, LIGHT_GALLERY_ROOT_SELECTOR).forEach((gallery) => {
    lightGalleryKeyboardBindings.get(gallery)?.dispose();
    const uid = gallery.getAttribute(LIGHT_GALLERY_UID_ATTRIBUTE);
    const instance = uid ? window.lgData?.[uid] : null;
    if (typeof instance?.destroy === 'function') {
      instance.destroy(true);
      disposed += 1;
      return;
    }
    gallery.removeAttribute(LIGHT_GALLERY_UID_ATTRIBUTE);
  });
  return disposed;
}
function isUsableGallerySource(url) {
  return !isPlaceholderImageSrc(url);
}
export function mountLightGallery(root = document) {
  if (typeof window.lightGallery !== 'function')
    return 0;
  let mounted = 0;
  collectElements(root, LIGHT_GALLERY_ROOT_SELECTOR).forEach((gallery) => {
    if (gallery.closest?.('[data-app-root="photos"], [data-app-root="moments"]'))
      return;
    const images = Array.from(gallery.querySelectorAll('img'));
    if (!images.length)
      return;
    installLightGalleryKeyboard(gallery, images);
    const alreadyMounted = gallery.hasAttribute(LIGHT_GALLERY_UID_ATTRIBUTE);
    images.forEach((image) => {
      // LightGallery and deferred images both use data-src. Keep author URLs intact.
      if (isUsableGallerySource(image.dataset.src)) return;
      const source = [image.dataset.lgSrc, image.currentSrc, image.src, image.getAttribute('src')].find(isUsableGallerySource);
      if (!source) return;
      image.dataset.src = source;
      image.dataset.lgSrcManaged = 'true';
    });
    if (alreadyMounted)
      return;
    window.lightGallery(gallery, { selector: 'img' });
    mounted += 1;
  });
  return mounted;
}
function normalizeAssetUrl(value) {
  if (!value)
    return ''; try {
      return new URL(value, window.location.href).href;
    }
  catch (_error) {
    return '';
  }
}
function hasAsset(selector, assetUrl) {
  const expected = normalizeAssetUrl(assetUrl);
  if (!expected)
    return false;
  return Array.from(document.querySelectorAll(selector))
    .some((element) => normalizeAssetUrl(element.getAttribute('href') || element.getAttribute('src')) === expected);
}
function ensureStylesheet(href) {
  if (!href || hasAsset('link[rel~="stylesheet"][href]', href))
    return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.dataset.themePluginCompat = 'lightgallery';
  document.head.appendChild(link);
}
function observeExistingScript(script) {
  if (observedPluginScripts.has(script))
    return observedPluginScripts.get(script);
  const state = {
    status: script.dataset?.themePluginCompatState === 'ready'
      || script.readyState === 'loaded'
      || script.readyState === 'complete'
      || (document.readyState === 'complete'
        && script.async === false
        && typeof window.lightGallery === 'function') ? 'ready' : 'loading', waiters: new Set()
  };
  observedPluginScripts.set(script, state);
  if (state.status === 'ready')
    return state;
  const settle = (status) => {
    state.status = status;
    script.removeEventListener('load', onLoad);
    script.removeEventListener('error', onError);
    state.waiters.forEach((waiter) => waiter(status));
    state.waiters.clear();
  };
  const onLoad = () => settle('ready');
  const onError = () => settle('error');
  script.addEventListener('load', onLoad);
  script.addEventListener('error', onError);
  return state;
}
function ensureScript(src) {
  const normalized = normalizeAssetUrl(src);
  if (!normalized)
    return Promise.resolve();
  if (loadedPluginScripts.has(normalized))
    return loadedPluginScripts.get(normalized);
  let existingState;
  const existing = Array.from(document.querySelectorAll('script[src]')).find((script) => {
    if (normalizeAssetUrl(script.getAttribute('src')) !== normalized)
      return false;
    const state = observeExistingScript(script);
    if (state.status === 'error')
      return false;
    existingState = state;
    return true;
  });
  if (existing) {
    if (existingState.status === 'ready') {
      const ready = Promise.resolve();
      loadedPluginScripts.set(normalized, ready);
      return ready;
    }
    const ready = new Promise((resolve, reject) => {
      const finish = (status) => {
        window.clearTimeout(timeoutId);
        existingState.waiters.delete(finish);
        if (status === 'ready') {
          resolve();
        }
        else {
          if (loadedPluginScripts.get(normalized) === ready)
            loadedPluginScripts.delete(normalized);
          reject(new Error(`LightGallery asset failed: ${src}`));
        }
      };
      existingState.waiters.add(finish);
      const timeoutId = window.setTimeout(() => {
        window.clearTimeout(timeoutId);
        existingState.waiters.delete(finish);
        if (loadedPluginScripts.get(normalized) === ready)
          loadedPluginScripts.delete(normalized);
        reject(new Error(`LightGallery asset timed out: ${src}`));
      }, LIGHT_GALLERY_SCRIPT_DEADLINE_MS);
    });
    loadedPluginScripts.set(normalized, ready);
    return ready;
  }
  const script = document.createElement('script');
  script.src = src;
  script.dataset.themePluginCompat = 'lightgallery';
  script.dataset.themePluginCompatState = 'loading';
  let finish;
  const ready = new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId;
    const onLoad = () => finish();
    const onError = () => finish(new Error(`LightGallery asset failed: ${src}`));
    finish = (error) => {
      if (settled)
        return;
      settled = true;
      window.clearTimeout(timeoutId);
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (error) {
        script.dataset.themePluginCompatState = 'error';
        if (loadedPluginScripts.get(normalized) === ready)
          loadedPluginScripts.delete(normalized);
        script.remove();
        reject(error);
      }
      else {
        script.dataset.themePluginCompatState = 'ready';
        resolve();
      }
    };
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    timeoutId = window.setTimeout(() => finish(new Error(`LightGallery asset timed out: ${src}`)), LIGHT_GALLERY_SCRIPT_DEADLINE_MS);
  });
  loadedPluginScripts.set(normalized, ready);
  try {
    document.head.appendChild(script);
  }
  catch (error) {
    finish(error);
  }
  return ready;
}
function readLightGalleryAssets(targetDoc) {
  if (!targetDoc)
    return null;
  const styles = Array.from(targetDoc.querySelectorAll('link[rel~="stylesheet"][href]')).map((link) => link.getAttribute('href') || '')
    .filter((href) => LIGHT_GALLERY_ASSET_PATTERN.test(href));
  const scripts = Array.from(targetDoc.querySelectorAll('script[src]')).map((script) => script.getAttribute('src') || '').filter((src) => LIGHT_GALLERY_ASSET_PATTERN.test(src));
  return styles.length || scripts.length ? { styles, scripts } : null;
}
function prepareLightGalleryAssets(assets) {
  if (!assets)
    return; assets.styles.forEach(ensureStylesheet); return assets.scripts.reduce((pending, src) => pending.then(() => ensureScript(src)), Promise.resolve());
}
function readOnlineMonitorPrivatePageFromResponse(responseText, parsed) {
  if (!parsed && !responseText?.includes('__ONLINE_MONITOR_META__'))
    return null;
  let source = '';
  if (parsed || typeof DOMParser === 'function') {
    const targetDoc = parsed || new DOMParser().parseFromString(responseText, 'text/html');
    source = Array.from(targetDoc.querySelectorAll('script:not([src])')).map((script) => script.textContent || '')
      .find((scriptText) => /window\.__ONLINE_MONITOR_META__\s*=\s*Object\.assign/.test(scriptText)) || '';
  }
  else {
    source = Array.from(responseText.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi))
      .map((match) => match[1] || '').find((scriptText) => /window\.__ONLINE_MONITOR_META__\s*=\s*Object\.assign/.test(scriptText)) || '';
  }
  const privatePageMatch = source.match(/privatePage\s*:\s*(true|false)/i);
  if (!privatePageMatch)
    return null;
  return privatePageMatch[1].toLowerCase() === 'true';
}
export function syncOnlineMonitorMetaFromResponse(responseText, parsed) {
  const privatePage = readOnlineMonitorPrivatePageFromResponse(responseText, parsed);
  if (typeof privatePage !== 'boolean')
    return false;
  window.__ONLINE_MONITOR_META__ = Object.assign({}, window.__ONLINE_MONITOR_META__, { privatePage });
  return true;
}
export function stageOnlineMonitorHistoryState(responseText, targetUrl, parsed, explicit) {
  const privatePage = typeof explicit === 'boolean' ? explicit : readOnlineMonitorPrivatePageFromResponse(responseText, parsed);
  const target = targetUrl && normalizeHistoryUrl(targetUrl);
  if (!target || new URL(target).origin !== new URL(window.location.href).origin) return false;
  // Redirects can change the URL between visit:start and the owned swap.
  // A late response for any other destination must not replace a pending entry.
  if (activeVisitTarget && target !== normalizeHistoryUrl(activeVisitTarget) &&
      target !== normalizeHistoryUrl(window.location.href)) return false;
  if (typeof privatePage !== 'boolean') {
    stagedOnlineHistoryState = null;
    return false;
  }
  stagedOnlineHistoryState = { privatePage, targetUrl: target, document: parsed };
  return true;
}
export function discardStagedOnlineMonitorHistoryState() { stagedOnlineHistoryState = null; }
function withOnlineMonitorHistoryState(state, privatePage = window.__ONLINE_MONITOR_META__?.privatePage) {
  const baseState = state && typeof state === 'object' ? state : {};
  return {
    ...baseState,
    [ONLINE_PRIVATE_STATE_KEY]: Boolean(privatePage)
  };
}
function normalizeHistoryUrl(value) {
  try {
    const normalized = new URL(value || window.location.href, window.location.href);
    normalized.hash = '';
    return normalized.href;
  }
  catch (_error) {
    return '';
  }
}
function isStagedOnlineHistoryTarget(url) {
  if (!stagedOnlineHistoryState)
    return false;
  const normalizedTarget = normalizeHistoryUrl(url || window.location.href);
  return normalizedTarget === stagedOnlineHistoryState.targetUrl;
}
export function syncOnlineMonitorMetaFromHistoryState(state) {
  const privatePage = state?.[ONLINE_PRIVATE_STATE_KEY];
  if (typeof privatePage !== 'boolean')
    return false;
  window.__ONLINE_MONITOR_META__ = Object.assign({}, window.__ONLINE_MONITOR_META__, { privatePage });
  return true;
}
function installOnlineMonitorHistoryBridge() {
  if (window[ONLINE_HISTORY_GUARD] || !window.history)
    return;
  window[ONLINE_HISTORY_GUARD] = true;
  const rawPushState = window.history.pushState.bind(window.history);
  const rawReplaceState = window.history.replaceState.bind(window.history);
  function writeState(write, state, title, url) {
    const staged = isStagedOnlineHistoryTarget(url) ? stagedOnlineHistoryState : null;
    const result = write(withOnlineMonitorHistoryState(state, staged?.privatePage), title, url);
    if (staged) {
      window.__ONLINE_MONITOR_META__ = Object.assign({}, window.__ONLINE_MONITOR_META__, { privatePage: staged.privatePage });
      stagedOnlineHistoryState = null;
    }
    return result;
  }
  window.history.pushState = (state, title, url) => writeState(rawPushState, state, title, url);
  window.history.replaceState = (state, title, url) => writeState(rawReplaceState, state, title, url);
  window.addEventListener('popstate', (event) => {
    syncOnlineMonitorMetaFromHistoryState(event.state);
  }, { capture: true });
  window.history.replaceState(window.history.state, document.title, window.location.href);
}
export function preparePluginCompatibilityFromResponse(responseText, options = {}) {
  const targetDoc = options.document || (responseText && typeof DOMParser === 'function'
    ? new DOMParser().parseFromString(responseText, 'text/html') : null);
  stageContactFormsFromDocument(targetDoc, options.contactFormHead);
  if (options.stageOnlineHistory) {
    const staged = stageOnlineMonitorHistoryState(responseText, options.targetUrl, targetDoc, options.onlinePrivatePage);
    // Swup writes history before content:replace. Patch only the target entry,
    // retaining its index, scroll state and fragment.
    if (staged && isStagedOnlineHistoryTarget(window.location.href) && window[ONLINE_HISTORY_GUARD])
      window.history.replaceState(window.history.state, document.title, window.location.href);
  }
  else {
    if (typeof options.onlinePrivatePage === 'boolean')
      syncOnlineMonitorMetaFromHistoryState({ [ONLINE_PRIVATE_STATE_KEY]: options.onlinePrivatePage });
    else
      syncOnlineMonitorMetaFromResponse(responseText, targetDoc);
  }
  const assets = readLightGalleryAssets(targetDoc);
  lightGalleryAssetsReady = lightGalleryAssetsReady.catch(() => { }).then(() => prepareLightGalleryAssets(assets));
  lightGalleryAssetsReady.catch((error) => {
    console.warn('LightGallery asset load failed:', error);
  });
  return lightGalleryAssetsReady;
}
function cancelScheduledLightGalleryRefresh() {
  refreshGeneration += 1; if (!refreshFrame)
    return; cancelRefreshFrame?.(refreshFrame); refreshFrame = 0; cancelRefreshFrame = null;
}
export function disposePluginUiBeforeNavigationCommit() { cancelScheduledLightGalleryRefresh(); return disposeLightGallery(document); }
function scheduleLightGalleryRefresh(root = document) {
  if (refreshFrame)
    return;
  const useAnimationFrame = typeof window.requestAnimationFrame === 'function';
  const schedule = useAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : (callback) => window.setTimeout(callback, 0);
  cancelRefreshFrame = useAnimationFrame
    ? window.cancelAnimationFrame?.bind(window)
    : window.clearTimeout?.bind(window);
  const generation = refreshGeneration;
  refreshFrame = schedule(async () => {
    refreshFrame = 0;
    cancelRefreshFrame = null;
    try {
      await lightGalleryAssetsReady;
    }
    catch (_error) {
      return;
    }
    if (generation !== refreshGeneration)
      return;
    mountLightGallery(root?.isConnected === false ? document : root);
  });
}
export function initPluginCompatibility() {
  if (window[PLUGIN_COMPAT_GUARD])
    return;
  window[PLUGIN_COMPAT_GUARD] = true;
  void import('../../../../shared/comment-edit-readiness.js')
    .then(({ installCommentEditReadiness }) => installCommentEditReadiness(window)).catch((error) => console.warn('[theme] Comment edit protection unavailable:', error));
  installOnlineMonitorHistoryBridge();
  const refreshAfterNavigation = (event) => {
    if (event?.detail?.scope === 'local' || event?.detail?.mode === 'local')
      return;
    if (event.type === 'sky:visit:ready') {
      if (stagedOnlineHistoryState && event.detail?.incomingDocument === stagedOnlineHistoryState.document)
        discardStagedOnlineMonitorHistoryState();
      settleContactForms(event);
    }
    scheduleLightGalleryRefresh(event?.detail?.root || document);
  };
  const recoverAfterSettledNavigation = (event) => {
    if (event.detail?.incomingDocument
      ? event.detail.incomingDocument === stagedOnlineHistoryState?.document
      : !event.detail?.toUrl || isStagedOnlineHistoryTarget(event.detail.toUrl))
      discardStagedOnlineMonitorHistoryState();
    if (event?.detail?.abortedToNative)
      return;
    settleContactForms(event, true);
    syncOnlineMonitorMetaFromHistoryState(window.history?.state);
    scheduleLightGalleryRefresh(document);
  };
  document.addEventListener('sky:visit:start', (event) => {
    discardStagedOnlineMonitorHistoryState();
    activeVisitTarget = event?.detail?.toUrl ?? null;
  });
  document.addEventListener('sky:visit:abort', recoverAfterSettledNavigation);
  document.addEventListener('sky:visit:ready', refreshAfterNavigation);
  window.addEventListener('pageshow', refreshAfterNavigation);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => scheduleLightGalleryRefresh(document), { once: true });
  }
  else {
    scheduleLightGalleryRefresh(document);
  }
}
