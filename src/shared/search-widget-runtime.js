const SEARCH_STYLE_OBSERVER_TIMEOUT_MS = 2000;
const SEARCH_STYLE_RETRY_MS = 50;
let observation = null;
let cancelNavigation = null;
const keyboardRoots = new WeakSet();
const navigationForms = new WeakSet();
const SEARCH_OPEN_METHOD = /^handleOpenLink\(([$\w]+)\)\{let([$\w]+)=[$\w]+\(\[\1,\.\.\.this\.historyHits\],[`'"]id[`'"]\)\.slice\(0,50\);localStorage\.setItem\([$\w]+,JSON\.stringify\(\2\)\),this\.historyHits=\2,window\.location\.href=\1\.permalink\}$/;
function bindSearchNavigation(modal, form) {
  if (!form || navigationForms.has(form) || typeof modal.close !== 'function'
    || typeof form.handleOpenLink !== 'function' || !Array.isArray(form.historyHits)
    || !SEARCH_OPEN_METHOD.test(Function.prototype.toString.call(form.handleOpenLink).replace(/\s+/g, '')))
    return;
  navigationForms.add(form);
  const original = form.handleOpenLink;
  let pending = null;
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.composedPath()[0]?.matches?.('input')) {
      event.preventDefault();
    }
  }, { capture: true });
  form.handleOpenLink = function(hit) {
    if (pending)
      return;
    let url;
    try {
      url = new URL(hit.permalink, window.location.href);
    }
    catch {
      return original.call(this, hit);
    }
    const navigateFn = window.__SKY_NAVIGATE__;
    if (typeof navigateFn !== 'function' || !['http:', 'https:'].includes(url.protocol)
      || url.origin !== window.location.origin || url.username || url.password
      || (url.pathname === window.location.pathname && url.search === window.location.search && url.hash)) {
      return original.call(this, hit);
    }
    cancelNavigation?.();
    const cancel = () => {
      document.removeEventListener('sky:visit:start', onVisitStart);
      window.removeEventListener('pagehide', cancel);
      if (pending === cancel)
        pending = null;
      if (cancelNavigation === cancel)
        cancelNavigation = null;
    };
    const onVisitStart = ({ detail }) => {
      if (pending !== cancel || detail?.toUrl !== url.href || !modal.isConnected || !form.isConnected)
        return;
      document.removeEventListener('sky:visit:start', onVisitStart);
      const seen = new Set();
      const history = [hit, ...this.historyHits].filter(item => {
        if (seen.has(item.id))
          return false; seen.add(item.id); return true;
      }).slice(0, 50);
      this.historyHits = history;
      try {
        window.localStorage.setItem('halo:search-widgets:history:hits', JSON.stringify(history));
      }
      catch (error) {
        console.warn('[theme] Search history could not be saved', error);
      }
      modal.close();
    };
    pending = cancelNavigation = cancel;
    document.addEventListener('sky:visit:start', onVisitStart);
    window.addEventListener('pagehide', cancel);
    return (async () => {
      try {
        return await navigateFn(url.href, { sourceEl: form });
      }
      catch (error) {
        console.warn('[theme] Search navigation failed', error);
        return false;
      }
      finally {
        cancel();
      }
    })();
  };
}
function searchControls(root) {
  const controls = [];
  for (const node of root.children) {
    if (node.inert || node.hidden)
      continue;
    if (node.matches('button, input, select, textarea, a[href], [tabindex]')
      && !node.matches(':disabled') && node.tabIndex >= 0
      && node.getClientRects().length && getComputedStyle(node).visibility === 'visible') {
      controls.push(node);
    }
    controls.push(...searchControls(node.shadowRoot || node));
  }
  return controls;
}
function bindSearchKeyboard(root) {
  if (keyboardRoots.has(root))
    return;
  keyboardRoots.add(root);
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || event.defaultPrevented)
      return;
    const controls = searchControls(root);
    if (!controls.length)
      return;
    const first = controls[0];
    const last = controls.at(-1);
    const active = event.composedPath().find((node) => controls.includes(node));
    if (active && active !== (event.shiftKey ? first : last))
      return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  });
}
function appendStyle(root, id, css) {
  if (root.getElementById(id))
    return; const style = document.createElement('style'); style.id = id; style.textContent = css; root.appendChild(style);
}
function searchFormStyles(scope) {
  return `
    ${scope} > div:first-of-type,
    ${scope} > div:last-of-type {
      background: var(--mac-search-chrome) !important;
      border-color: var(--halo-search-widget-divider-color) !important;
      padding: 12px 14px !important;
    }
    ${scope} form {
      height: 50px !important;
      border-radius: 12px !important;
      background: var(--mac-search-input) !important;
      border: 1px solid var(--halo-search-widget-divider-color) !important;
      box-shadow: none !important;
      transition: border-color 120ms ease-out, box-shadow 120ms ease-out !important;
    }
    ${scope} form:focus-within {
      border-color: color-mix(in srgb, var(--halo-search-widget-primary-color) 70%, transparent) !important;
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--halo-search-widget-primary-color) 16%, transparent) !important;
    }
    ${scope} input {
      font-size: 16px !important;
      letter-spacing: -0.01em !important;
      caret-color: var(--halo-search-widget-primary-color);
    }
    ${scope} input::placeholder { color: var(--halo-search-widget-muted-color) !important; }
    ${scope} li[data-index] {
      border: 1px solid transparent !important;
      border-radius: 9px !important;
      background: transparent !important;
      box-shadow: none !important;
      transition: background-color 100ms ease-out, border-color 100ms ease-out !important;
    }
    @media (hover: hover) and (pointer: fine) {
      ${scope} li[data-index]:hover {
        background: var(--halo-search-widget-hit-bg-color) !important;
      }
    }
    ${scope} li[data-index][class*='!bg-primary'] {
      background: var(--halo-search-widget-primary-color) !important;
      color: var(--theme-accent-contrast, #fff) !important;
    }
    ${scope} li[data-index][class*='!bg-primary'] :is(h2, p, span, mark) {
      color: var(--theme-accent-contrast, #fff) !important;
    }
    ${scope} li[data-index]:focus-visible {
      outline: 2px solid var(--halo-search-widget-primary-color);
      outline-offset: -2px;
    }
    ${scope} kbd {
      min-width: 23px !important;
      min-height: 22px !important;
      padding: 2px 5px !important;
      border-radius: 5px !important;
      background: var(--mac-search-input) !important;
      border-color: var(--halo-search-widget-kbd-border-color) !important;
      box-shadow: 0 1px 0 var(--halo-search-widget-divider-color) !important;
      font-size: 11px !important;
    }
    @media (max-width: 600px) {
      ${scope} > div:last-of-type { gap: 10px; justify-content: center; }
      ${scope} > div:last-of-type > div { margin-inline: 0 !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      ${scope} form, ${scope} li[data-index] { transition: none !important; }
    }
  `;
}
function injectSearchModalStyles(modalEl) {
  const root = modalEl?.shadowRoot;
  if (!root)
    return false;
  bindSearchKeyboard(root);
  appendStyle(root, 'mac-search-style', `
    :host {
      --mac-search-chrome: rgba(248, 248, 250, 0.82);
      --mac-search-input: rgba(255, 255, 255, 0.68);
      color-scheme: light;
    }
    :host-context(.dark), :host-context([data-color-scheme='dark']) {
      --mac-search-chrome: rgba(34, 34, 36, 0.84);
      --mac-search-input: rgba(255, 255, 255, 0.055);
      color-scheme: dark;
    }
    .modal__wrapper {
      align-items: flex-start !important;
      justify-content: center !important;
      padding: clamp(54px, 12vh, 120px) 16px max(16px, env(safe-area-inset-bottom)) !important;
      box-sizing: border-box;
    }
    .modal__layer { background: transparent !important; backdrop-filter: none !important; }
    .modal__content {
      width: min(640px, calc(100vw - 32px)) !important;
      max-width: 640px !important;
      max-height: min(78dvh, 760px) !important;
      border-radius: 18px !important;
      border: 1px solid rgba(255, 255, 255, 0.48) !important;
      background: rgba(248, 248, 250, 0.88) !important;
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.1) !important;
      backdrop-filter: blur(28px) saturate(160%) !important;
      -webkit-backdrop-filter: blur(28px) saturate(160%) !important;
      transform-origin: center top;
      animation: mac-search-enter 160ms cubic-bezier(0.16, 1, 0.3, 1) both !important;
    }
    :host-context(.dark) .modal__content,
    :host-context([data-color-scheme='dark']) .modal__content {
      border-color: rgba(255, 255, 255, 0.13) !important;
      background: rgba(30, 30, 32, 0.9) !important;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.4), 0 4px 14px rgba(0, 0, 0, 0.18) !important;
    }
    @keyframes mac-search-enter {
      from { opacity: 0; transform: translateY(-4px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .modal__content { animation: none !important; }
    }
  `);
  const nestedForm = root.querySelector('search-form');
  if (nestedForm) {
    if (!nestedForm.shadowRoot)
      return false;
    bindSearchNavigation(modalEl, nestedForm);
    appendStyle(nestedForm.shadowRoot, 'mac-search-form-style', searchFormStyles(':host'));
    return true;
  }
  if (!root.querySelector('form'))
    return false;
  bindSearchNavigation(modalEl, modalEl);
  appendStyle(root, 'mac-search-form-style', searchFormStyles('.modal__content'));
  return true;
}
// A live collection follows replacements without querying the document on each retry.
const searchModals = document.getElementsByTagName('search-modal');
function scanSearchWidgetStyles() {
  let ready = searchModals.length > 0;
  for (const modal of searchModals) {
    if (!injectSearchModalStyles(modal))
      ready = false;
  }
  return ready;
}

export function openSearchWidget(options) {
  if (typeof window.SearchWidget?.open !== 'function')
    return false;
  cancelNavigation?.();
  startObservation(() => window.SearchWidget.open(options));
  return true;
}

export function observeSearchWidget() {
  if (!observation)
    startObservation();
}

function startObservation(open) {
  // A second open can reuse the document observer, but owns its own deadline
  // and post-open frame. Old callbacks must not settle the new attempt.
  const previous = observation;
  previous?.clearJobs();
  const current = { observer: previous?.observer, schedule, clearJobs };
  observation = current;
  let frame = null, retry = null;
  const deadline = window.setTimeout(stop, SEARCH_STYLE_OBSERVER_TIMEOUT_MS);
  window.addEventListener('pagehide', stop);

  function clearJobs() {
    window.removeEventListener('pagehide', stop);
    window.clearTimeout(deadline);
    if (frame !== null) window.cancelAnimationFrame(frame);
    if (retry !== null) window.clearTimeout(retry);
  }
  function stop() {
    if (observation !== current) return;
    observation = null;
    clearJobs();
    current.observer?.disconnect();
  }
  function schedule() {
    if (observation !== current || frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      check();
    });
  }
  function watch() {
    if (!current.observer) {
      const observer = new MutationObserver(() => {
        if (observation?.observer === observer) observation.schedule();
      });
      current.observer = observer;
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    // attachShadow() does not notify a document observer.
    if (retry === null) {
      retry = window.setTimeout(() => {
        retry = null;
        check();
      }, SEARCH_STYLE_RETRY_MS);
    }
  }
  function check() {
    if (observation !== current) return;
    try {
      if (scanSearchWidgetStyles()) stop();
      else watch();
    } catch (error) {
      stop();
      throw error;
    }
  }
  if (!open) return check();
  try {
    if (!scanSearchWidgetStyles()) watch();
    open();
    // Even a styled host can be replaced by the plugin's open microtask.
    schedule();
  } catch (error) {
    stop();
    throw error;
  }
}
