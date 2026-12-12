/* @halo-contract plugin=plugin-ncm surface=js-api,custom:swup-bridge contract=1.0.2 */
/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.5.2 */
import Swup, { type Visit } from 'swup';
import SwupHeadPlugin from '@swup/head-plugin';
import SwupA11yPlugin from '@swup/a11y-plugin';
import type { FetchPageRequestOptions, FetchPageResult, FormSubmitInput, LeaveGuard, NavigateOptions, NavigationAdapters, SkyVisitDetail, SkyVisitStartDetail, StructuredLeaveGuard, VisitScope, VisitTrigger } from './types.ts';
import { resolveCanonicalVisitUrl, shouldIgnoreVisit } from './policy.ts';
import { createLeaveGuardRegistry, createOfficialCommentDraftGuard, isCoveredNativeBeforeUnload, markNativeBeforeUnloadCovered } from './leave-guard.ts';
import { isAuthOrNonWindowDocument, readWindowProtocol, resolveVisitContainers, syncIncomingProtocolToDom } from './containers.ts';
import { createSwupWindowScrollPlugin, createWindowScrollStore, ensureHistoryScrollKey } from './window-scroll.ts';
import { installSwupPreloadExtension } from './preload.ts';
import { bindNavigationEngine, SKY_VISIT_ABORT_EVENT, SKY_VISIT_END_EVENT, SKY_VISIT_READY_EVENT, SKY_VISIT_START_EVENT } from './client.js';
import { applyPostSwapPhotosContinuity, cancelActivePhotosViewTransition, cleanupPhotosSharedTransition, preparePhotosSwapContext, runWithPhotosViewTransition, setDocumentNavigationBusyState, type PhotosSwapContext } from './transitions.ts';
import { createPluginLifecycleManager, readNcmCardAssets, shouldForceNativeNcmCardReload, type NcmCardAssets } from './plugin-lifecycle.ts';
import { isCommentPageOnlyNavigation } from '../../shared/comment-page-url.js';
export type { VisitScope, VisitTrigger, NavigateOptions, LeaveGuard, StructuredLeaveGuard, SkyVisitDetail, SkyVisitStartDetail, NavigationAdapters };
export { shouldIgnoreVisit, resolveCanonicalVisitUrl, isCoveredNativeBeforeUnload, markNativeBeforeUnloadCovered, SKY_VISIT_START_EVENT, SKY_VISIT_READY_EVENT, SKY_VISIT_END_EVENT, SKY_VISIT_ABORT_EVENT };

export function installNcmSwupBridge(swup: any, doc: Document | null | undefined = typeof document !== 'undefined' ? document : undefined): () => void {
  if (!swup || !doc || typeof doc.dispatchEvent !== 'function' || typeof doc.addEventListener !== 'function')
    return () => { };
  let active = true;
  const emitReady = () => {
    if (!active)
      return;
    doc.dispatchEvent(new CustomEvent('ncm:swup-ready', { detail: swup }));
  };
  const cleanup = () => {
    if (!active)
      return;
    active = false;
    doc.removeEventListener('ncm:request-swup', emitReady);
  };
  doc.addEventListener('ncm:request-swup', emitReady);
  swup.hooks?.once?.('disable', cleanup);
  emitReady();
  return cleanup;
}
export interface HeadlessControllerOptions {
  initialUrl: string;
  initialHtml: string;
  fetchPage: (url: string, options: FetchPageRequestOptions) => Promise<FetchPageResult>;
  onNativeAssign?: (url: string) => void;
  onAnyEvent?: (type: string, detail: unknown) => void;
  adapters?: NavigationAdapters;
}
function parseLightweightHtmlState(html: string) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const bodyTag = html.match(/<body\b([^>]*)>/i)?.[1] || '';
  const readAttr = (attr: string) => {
    const m = bodyTag.match(new RegExp(`${attr}\\s*=\\s*["']([^"']*)["']`, 'i'));
    return m ? m[1] : '';
  };
  const windowTitle = html.match(/data-window-title[^>]*>([\s\S]*?)<\//i)?.[1]?.trim() || '';
  const windowSubtitle = html.match(/data-window-subtitle[^>]*>([\s\S]*?)<\//i)?.[1]?.trim() || '';
  const appId = (readAttr('data-app-id') || readAttr('data-page-app')).trim();
  const pageMode = readAttr('data-page-mode').trim();
  const windowVariant = readAttr('data-window-variant').trim();
  return {
    pageMode, windowVariant, appId,
    errorPage: readAttr('data-error-page') === 'true', windowMetricsKey: readAttr('data-window-metrics-key').trim(), title: (titleMatch?.[1] || '').trim(), windowTitle: windowTitle || (titleMatch?.[1] || '').trim(), windowSubtitle,
    hasFrameRoot: /id=["']window-frame-root["']/i.test(html), hasContentRoot: (html.match(/\bdata-window-content-root\b/gi) || []).length === 1, hasMomentsFeed: /\bdata-moments-feed-content\b/i.test(html)
  };
}
export function createNavigationController(options: HeadlessControllerOptions) {
  const leaveGuards = createLeaveGuardRegistry();
  const lifecycle = createPluginLifecycleManager();
  const scrollStore = createWindowScrollStore();
  const globalWindow: Record<string, unknown> = {};
  let currentUrl = new URL(options.initialUrl).href;
  let currentHtml = options.initialHtml;
  let currentState = parseLightweightHtmlState(options.initialHtml);
  const historyEntries: Array<{
    url: string;
    html: string;
    scrollKey: string;
  }> = [{ url: currentUrl, html: currentHtml, scrollKey: 'entry-0' }];
  let historyIndex = 0;
  let activeVisitToken = 0;
  let activeFetchController: AbortController | null = null;
  const startListeners = new Set<(detail: SkyVisitStartDetail) => void>();
  const readyListeners = new Set<(detail: SkyVisitDetail) => void>();
  const endListeners = new Set<(detail: SkyVisitDetail) => void>();
  const emit = <T>(type: string, listeners: Set<(d: T) => void>, detail: T) => {
    options.onAnyEvent?.(type, detail); for (const cb of [...listeners]) {
      cb(detail);
    }
  };
  lifecycle.beginPageSession();
  const executeVisit = async (rawTargetUrl: string, opts: {
    trigger: VisitTrigger;
    historyMode: 'push' | 'replace' | 'popstate';
    skipGuards?: boolean;
    method?: string;
    body?: BodyInit | null;
    cachedHtml?: string;
  }): Promise<boolean> => {
    const fromUrlObj = new URL(currentUrl);
    const toUrlObj = new URL(rawTargetUrl, fromUrlObj);
    if (opts.method !== 'POST' && shouldIgnoreVisit(toUrlObj.href, { currentUrl })) {
      return false;
    }
    const token = ++activeVisitToken;
    if (!opts.skipGuards) {
      const allowed = await leaveGuards.evaluate({ fromUrl: fromUrlObj, toUrl: toUrlObj, trigger: opts.trigger });
      if (!allowed || token !== activeVisitToken)
        return false;
    }
    if (token !== activeVisitToken)
      return false;
    activeFetchController?.abort();
    const fetchController = new AbortController();
    activeFetchController = fetchController;
    scrollStore.save(historyEntries[historyIndex]?.scrollKey || '');
    let responseStatus = 200;
    let finalUrl = toUrlObj.href;
    let responseHtml = opts.cachedHtml || '';
    if (!responseHtml) {
      try {
        const result = await options.fetchPage(toUrlObj.href, {
          method: opts.method || 'GET', body: opts.body ?? null,
          signal: fetchController.signal
        });
        responseStatus = result.status;
        finalUrl = new URL(result.url || toUrlObj.href, toUrlObj).href;
        responseHtml = result.html;
      }
      catch {
        return false;
      }
    }
    if (token !== activeVisitToken || fetchController.signal.aborted) {
      return false;
    }
    if (responseStatus !== 200) {
      if ((opts.method || 'GET').toUpperCase() === 'GET' && responseStatus >= 400 && responseStatus < 500) {
        options.onNativeAssign?.(finalUrl);
      }
      return false;
    }
    const incomingState = parseLightweightHtmlState(responseHtml);
    if (isAuthOrNonWindowDocument(incomingState, finalUrl)) {
      options.onNativeAssign?.(finalUrl);
      return false;
    }
    const finalUrlObj = new URL(finalUrl);
    const resolution = resolveVisitContainers({ from: currentState, to: incomingState, fromUrl: fromUrlObj, toUrl: finalUrlObj });
    emit(SKY_VISIT_START_EVENT, startListeners, {
      fromUrl: fromUrlObj.href, toUrl: finalUrlObj.href, scope: resolution.scope, trigger: opts.trigger
    });
    if (incomingState.appId && options.adapters?.ensureAppAssetsLoaded) {
      await options.adapters.ensureAppAssetsLoaded(incomingState.appId, { signal: fetchController.signal });
      if (token !== activeVisitToken || fetchController.signal.aborted)
        return false;
    }
    const previousUrl = fromUrlObj.href;
    currentUrl = finalUrlObj.href;
    currentHtml = responseHtml;
    currentState = incomingState;
    if (opts.historyMode === 'push') {
      historyEntries.splice(historyIndex + 1);
      historyEntries.push({
        url: currentUrl, html: currentHtml,
        scrollKey: `entry-${Date.now()}-${historyEntries.length}`
      });
      historyIndex = historyEntries.length - 1;
    }
    else if (opts.historyMode === 'replace') {
      historyEntries[historyIndex] = { ...historyEntries[historyIndex], url: currentUrl, html: currentHtml };
    }
    const pageSignal = lifecycle.beginPageSession();
    const visitDetail: SkyVisitDetail = {
      fromUrl: previousUrl, toUrl: currentUrl, scope: resolution.scope, pageMode: currentState.pageMode, windowVariant: currentState.windowVariant,
      appId: currentState.appId, signal: pageSignal
    };
    emit(SKY_VISIT_READY_EVENT, readyListeners, visitDetail);
    emit(SKY_VISIT_END_EVENT, endListeners, visitDetail);
    return true;
  };
  return {
    getGlobalWindow: () => globalWindow,
    getLocationHref: () => currentUrl, getBodyDataset: () => ({ pageMode: currentState.pageMode, windowVariant: currentState.windowVariant, appId: currentState.appId }),
    registerLeaveGuard: (guard: LeaveGuard | StructuredLeaveGuard<any>) => leaveGuards.register(guard), onVisitStart: (cb: (d: SkyVisitStartDetail) => void) => { startListeners.add(cb); return () => startListeners.delete(cb); },
    onVisitReady: (cb: (d: SkyVisitDetail) => void) => { readyListeners.add(cb); return () => readyListeners.delete(cb); }, onVisitEnd: (cb: (d: SkyVisitDetail) => void) => { endListeners.add(cb); return () => endListeners.delete(cb); },
    navigate: (url: string, navOpts: NavigateOptions = {}) => executeVisit(url, { trigger: 'programmatic', historyMode: navOpts.history === 'replace' ? 'replace' : 'push', skipGuards: navOpts.skipGuards }),
    submitForm: (form: FormSubmitInput) => executeVisit(form.action, { trigger: 'form', historyMode: 'push', method: (form.method || 'POST').toUpperCase(), body: form.body ?? null }), simulatePopstateBack: async () => {
      if (historyIndex <= 0)
        return false;
      const targetEntry = historyEntries[historyIndex - 1];
      const ok = await executeVisit(targetEntry.url, { trigger: 'popstate', historyMode: 'popstate', cachedHtml: targetEntry.html });
      if (ok) {
        historyIndex -= 1;
      }
      return ok;
    }
  };
}
let activeSwup: Swup | null = null;
let runtimeAdapters: NavigationAdapters = {};
const browserLeaveGuards = createLeaveGuardRegistry();
const browserLifecycle = createPluginLifecycleManager();
const browserScrollStore = createWindowScrollStore();
let commentGuardInstalled = false;
let programmaticNavToken = 0;
let cancelPendingProgrammaticNav: (() => void) | null = null;
function dispatchSkyEvent<T>(name: string, detail: T): void {
  if (typeof document === 'undefined')
    return; document.dispatchEvent(new CustomEvent(name, { detail })); window.dispatchEvent(new CustomEvent(name, { detail }));
}
export function registerLeaveGuard(guard: LeaveGuard | StructuredLeaveGuard<any>): () => void { return browserLeaveGuards.register(guard); }
export function onVisitStart(cb: (detail: SkyVisitStartDetail) => void): () => void {
  if (typeof document === 'undefined')
    return () => { };
  const handler = (event: Event) => cb((event as CustomEvent<SkyVisitStartDetail>).detail);
  document.addEventListener(SKY_VISIT_START_EVENT, handler);
  return () => document.removeEventListener(SKY_VISIT_START_EVENT, handler);
}
export function onVisitReady(cb: (detail: SkyVisitDetail) => void): () => void {
  if (typeof document === 'undefined')
    return () => { };
  const handler = (event: Event) => cb((event as CustomEvent<SkyVisitDetail>).detail);
  document.addEventListener(SKY_VISIT_READY_EVENT, handler);
  return () => document.removeEventListener(SKY_VISIT_READY_EVENT, handler);
}
export function onVisitEnd(cb: (detail: SkyVisitDetail) => void): () => void {
  if (typeof document === 'undefined')
    return () => { };
  const handler = (event: Event) => cb((event as CustomEvent<SkyVisitDetail>).detail);
  document.addEventListener(SKY_VISIT_END_EVENT, handler);
  return () => document.removeEventListener(SKY_VISIT_END_EVENT, handler);
}
export function updateLocalHistory(urlLike: string, extraState?: Record<string, unknown>, mode: 'push' | 'replace' = 'push'): void {
  if (typeof window === 'undefined')
    return;
  const target = new URL(urlLike, window.location.href);
  const nextState = {
    ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
    url: `${target.pathname}${target.search}${target.hash}`,
    random: Math.random(), source: 'swup',
    __skyScrollKey: `sky-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    ...(extraState || {})
  };
  if (mode === 'replace') {
    window.history.replaceState(nextState, '', target.href);
  }
  else {
    window.history.pushState(nextState, '', target.href);
  }
}
export function getNavigationSwup(): Swup | null { return activeSwup; }
export function isNavigationReady(): boolean { return activeSwup !== null; }
export async function navigate(urlLike: string, options: NavigateOptions = {}): Promise<boolean> {
  if (typeof window === 'undefined')
    return false;
  const target = new URL(urlLike, window.location.href);
  if (shouldIgnoreVisit(target.href, { currentUrl: window.location.href, el: options.sourceEl })) {
    window.location.assign(target.href);
    return false;
  }
  const navToken = ++programmaticNavToken;
  cancelPendingProgrammaticNav?.();
  cancelPendingProgrammaticNav = null;
  if (!options.skipGuards) {
    const allowed = await browserLeaveGuards.evaluate({
      fromUrl: new URL(window.location.href),
      toUrl: target, trigger: 'programmatic'
    });
    if (!allowed || navToken !== programmaticNavToken)
      return false;
  }
  else if (navToken !== programmaticNavToken) {
    return false;
  }
  if (!activeSwup) {
    window.location.assign(target.href);
    return false;
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const targetKey = `${target.pathname}${target.search}`;
    const finish = (ok: boolean) => {
      if (settled)
        return;
      settled = true;
      if (cancelPendingProgrammaticNav === cancelSelf) {
        cancelPendingProgrammaticNav = null;
      }
      document.removeEventListener(SKY_VISIT_END_EVENT, onEnd);
      document.removeEventListener(SKY_VISIT_ABORT_EVENT, onAbort);
      resolve(ok);
    };
    const cancelSelf = () => finish(false);
    cancelPendingProgrammaticNav = cancelSelf;
    const onEnd = (event: Event) => {
      const detail = (event as CustomEvent<SkyVisitDetail>).detail;
      try {
        const endUrl = new URL(detail.toUrl, window.location.origin);
        if (`${endUrl.pathname}${endUrl.search}` === targetKey)
          finish(true);
      }
      catch {
        finish(window.location.pathname === target.pathname && window.location.search === target.search);
      }
    };
    const onAbort = (event: Event) => {
      const detail = (event as CustomEvent<{
        toUrl?: string;
      }>).detail;
      if (!detail?.toUrl) {
        finish(false);
        return;
      }
      try {
        const abortedUrl = new URL(detail.toUrl, window.location.origin);
        if (`${abortedUrl.pathname}${abortedUrl.search}` === targetKey)
          finish(false);
      }
      catch {
        finish(false);
      }
    };
    document.addEventListener(SKY_VISIT_END_EVENT, onEnd);
    document.addEventListener(SKY_VISIT_ABORT_EVENT, onAbort);
    try {
      activeSwup!.navigate(target.href, { history: options.history || 'push' });
    }
    catch {
      finish(false);
    }
  });
}
export async function submitFormVisit(form: HTMLFormElement, submitter?: HTMLElement | null, preCapturedFormData?: FormData | null): Promise<boolean> {
  if (typeof window === 'undefined' || !form)
    return false;
  const attr = (name: string) => submitter?.getAttribute?.(`form${name}`) ?? form.getAttribute(name);
  const method = String(attr('method') || form.method || 'GET').toUpperCase();
  const actionUrl = new URL(attr('action') || form.action || window.location.href, window.location.href);
  const rawFormData = preCapturedFormData || (submitter ? new FormData(form, submitter) : new FormData(form));
  if (method === 'GET') {
    const params = new URLSearchParams(rawFormData as any);
    actionUrl.search = params.toString();
    return navigate(actionUrl.href);
  }
  const allowed = await browserLeaveGuards.evaluate({ fromUrl: new URL(window.location.href), toUrl: actionUrl, trigger: 'form' });
  if (!allowed)
    return false;
  const enctype = String(attr('enctype') || form.enctype || 'application/x-www-form-urlencoded').toLowerCase();
  const body: BodyInit = enctype === 'multipart/form-data'
    ? rawFormData
    : new URLSearchParams(rawFormData as any);
  let response: Response;
  try {
    response = await window.fetch(actionUrl.href, { method, body, credentials: 'same-origin', headers: { Accept: 'text/html, application/xhtml+xml' } });
  }
  catch {
    return false;
  }
  if (response.status !== 200) {
    return false;
  }
  const finalUrl = new URL(response.url || actionUrl.href, window.location.href);
  const html = await response.text();
  const incomingDoc = new DOMParser().parseFromString(html, 'text/html');
  const incomingProto = readWindowProtocol(incomingDoc);
  if (isAuthOrNonWindowDocument(incomingProto, finalUrl.href)) {
    window.location.assign(finalUrl.href);
    return false;
  }
  const fromUrl = new URL(window.location.href);
  const currentProto = readWindowProtocol(document);
  const { scope, containers } = resolveVisitContainers({ from: currentProto, to: incomingProto, fromUrl, toUrl: finalUrl });
  dispatchSkyEvent<SkyVisitStartDetail>(SKY_VISIT_START_EVENT, { fromUrl: fromUrl.href, toUrl: finalUrl.href, scope, trigger: 'form', sourceEl: form });
  if (incomingProto.appId) {
    runtimeAdapters.stageAppCssForNavigation?.(incomingProto.appId);
    await runtimeAdapters.ensureAppAssetsLoaded?.(incomingProto.appId);
  }
  runtimeAdapters.deactivateCurrentPageApp?.();
  runtimeAdapters.onBeforeSwap?.({ incomingDoc, scope, toUrl: finalUrl.href });
  updateLocalHistory(finalUrl.href, undefined, 'push');
  for (const selector of containers) {
    const liveEl = document.querySelector(selector);
    const nextEl = incomingDoc.querySelector(selector);
    if (liveEl && nextEl) {
      (window as Window & {
        Alpine?: {
          destroyTree?: (el: Element) => void;
        };
      }).Alpine?.destroyTree?.(liveEl);
      liveEl.innerHTML = nextEl.innerHTML;
    }
  }
  const applied = syncIncomingProtocolToDom(document, incomingDoc, scope);
  const alpineAfterForm = (window as Window & {
    Alpine?: {
      initTree?: (el: Element) => void;
    };
  }).Alpine;
  if (alpineAfterForm?.initTree) {
    if (applied.syncedTitlebar)
      alpineAfterForm.initTree(applied.syncedTitlebar);
    for (const selector of containers) {
      const liveEl = document.querySelector(selector);
      if (liveEl)
        alpineAfterForm.initTree(liveEl);
    }
  }
  runtimeAdapters.syncAppCss?.(applied.appId);
  const signal = browserLifecycle.beginPageSession(incomingDoc, document);
  runtimeAdapters.activateCurrentPageApp?.(document, { reason: 'swup-form', signal });
  const detail: SkyVisitDetail = {
    fromUrl: fromUrl.href, toUrl: finalUrl.href, scope, pageMode: applied.pageMode, windowVariant: applied.windowVariant, appId: applied.appId, signal, incomingDocument: incomingDoc
  };
  runtimeAdapters.onAfterSwap?.(detail);
  dispatchSkyEvent(SKY_VISIT_READY_EVENT, detail);
  dispatchSkyEvent(SKY_VISIT_END_EVENT, detail);
  return true;
}

class WindowSwup extends Swup {
  disposePluginHooks?: () => void;

  override async destroy() {
    // Swup 4.10 skips disable hooks once the last visit is done.
    this.disposePluginHooks?.();
    await super.destroy();
  }
}

// Inert head data belongs to the parsed response, even on overlapping visits.
export const contactFormHeads = new WeakMap<Document, string[]>();
async function loadPluginHead() {
  // The optional helpers must not hold a visit open on a failed or stalled load.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      import('./plugin-bootstrap.ts'),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 3000); })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function initNavigation(adapters: NavigationAdapters = {}): Swup {
  runtimeAdapters = { ...runtimeAdapters, ...adapters };
  if (activeSwup)
    return activeSwup;
  if (!commentGuardInstalled && typeof window !== 'undefined' && typeof document !== 'undefined') {
    commentGuardInstalled = true;
    browserLeaveGuards.register(createOfficialCommentDraftGuard(window, document));
  }
  ensureHistoryScrollKey();
  if (document.head?.querySelector?.('[data-theme-seo-fallback], meta[name^="twitter:"], script[type="application/ld+json"]')) {
    void loadPluginHead().then(plugin => plugin?.normalizeSeoHead(document.head));
  }
  browserLifecycle.beginPageSession(document, document);
  const visitMeta = new WeakMap<any, {
    fromUrl: URL;
    scope: VisitScope;
    containers: string[];
    preservePhotosDetailTitlebar: boolean;
    photosContext: PhotosSwapContext | null;
    abortedToNative: boolean;
    ncmCardAssets: NcmCardAssets | null;
  }>();
  let currentHistoryIndex = Number(window.history.state?.__skyHistIdx ?? 0);
  let rollingBackPopstate = false;
  let lastAcceptedUrl = window.location.href;
  let knownHistoryLength = window.history.length;
  // Native hash changes can push or replace a record, both with null state.
  // The Navigation API distinguishes them even when a push truncates forward history.
  let entryAction: NavigationType | null | undefined;
  const trackEntry = (event: NavigationCurrentEntryChangeEvent) => {
    entryAction = event.navigationType;
  };
  const stampHistoryIndex = (pushed = false) => {
    knownHistoryLength = window.history.length;
    try {
      const state = window.history.state || {};
      if (typeof state.__skyHistIdx !== 'number') {
        const next = currentHistoryIndex + (pushed ? 1 : 0);
        window.history.replaceState({ ...state, __skyHistIdx: next }, '', window.location.href);
        currentHistoryIndex = next;
      }
      else {
        currentHistoryIndex = state.__skyHistIdx;
      }
    }
    catch { }
  };
  stampHistoryIndex();
  const acceptVisitHistory = (visit: Visit) => {
    // Swup has already pushed or replaced its record before content:replace.
    // A traversal or replacement keeps the destination's existing index.
    stampHistoryIndex(!visit.history.popstate && visit.history.action !== 'replace');
    lastAcceptedUrl = window.location.href;
  };
  const hostWin = window as Window & {
    __SKY_NAVIGATE__?: typeof navigate;
    __SKY_REGISTER_GUARD__?: typeof registerLeaveGuard;
    __browserCanGoBackWithinSite?: () => boolean;
    __browserBackOrHome?: (fallback?: string) => boolean | Promise<boolean>;
    __browserSyncUiHistoryState?: (opts?: {
      url?: string;
      title?: string;
      mode?: 'push' | 'replace';
      nativeEntry?: boolean;
      chrome?: {
        windowTitle?: string;
        windowSubtitle?: string;
      };
    }) => boolean;
  };
  hostWin.__SKY_NAVIGATE__ = navigate;
  hostWin.__SKY_REGISTER_GUARD__ = registerLeaveGuard;
  hostWin.__browserCanGoBackWithinSite = () => currentHistoryIndex > 0;
  hostWin.__browserBackOrHome = (fallback = '/') => {
    if (currentHistoryIndex > 0) {
      window.history.back();
      return true;
    }
    return navigate(fallback);
  };
  hostWin.__browserSyncUiHistoryState = ({ url, title = document.title, mode = 'push', nativeEntry = false, chrome = {} } = {}) => {
    try {
      const target = new URL(String(url || window.location.href), window.location.href);
      if (target.origin !== window.location.origin)
        return false;
      const nativePush = nativeEntry && window.history.state === null &&
        (entryAction == null ? window.history.length > knownHistoryLength : entryAction === 'push');
      const nextIdx = currentHistoryIndex + (mode === 'push' || nativePush ? 1 : 0);
      updateLocalHistory(target.href, { title, __browserNavChrome: chrome, __skyHistIdx: nextIdx }, mode === 'replace' ? 'replace' : 'push');
      currentHistoryIndex = nextIdx;
      knownHistoryLength = window.history.length;
      lastAcceptedUrl = window.location.href;
      return true;
    }
    catch {
      return false;
    }
  };
  const swup = new WindowSwup({
    containers: ['#window-frame-root'], linkSelector: 'a[href]', native: false,
    animationSelector: false, animateHistoryBrowsing: true, cache: true, timeout: 15000, requestHeaders: { Accept: 'text/html, application/xhtml+xml' }, ignoreVisit: (url, { el, event } = {}) => shouldIgnoreVisit(url, {
      currentUrl: window.location.href, el: el as any, event: event as any
    }), resolveUrl: (url) => resolveCanonicalVisitUrl(url, window.location.origin), plugins: [{
      name: 'SkyHeadSanitizerPlugin', isSwupPlugin: true as const, mount() {
        this.swup.hooks.before('content:replace', async (visit: any) => {
          if (visit?.meta?.ncmMusic === true)
            return;
          const incomingHead: HTMLHeadElement | null | undefined = visit?.to?.document?.head;
          if (!incomingHead)
            return;
          const plugin = await loadPluginHead();
          if (visit.done || swup.visit !== visit) return;
          const meta = visitMeta.get(visit);
          const cardAssets = readNcmCardAssets(visit.to.document);
          if (meta)
            meta.ncmCardAssets = cardAssets;
          if (shouldForceNativeNcmCardReload(visit.to.document, cardAssets) || plugin?.requiresPluginDocument(visit.to.document)) {
            if (meta)
              meta.abortedToNative = true;
            const nativeTarget = new URL(visit.to.url, window.location.origin);
            if (visit.to.hash)
              nativeTarget.hash = visit.to.hash;
            acceptVisitHistory(visit);
            visit.abort();
            // Swup has already moved history to the target. Reload also handles an existing hash.
            if (window.location.href === nativeTarget.href)
              window.location.reload();
            else
              window.location.replace(nativeTarget.href);
            return;
          }
          plugin?.normalizeSeoHead(incomingHead);
          incomingHead.querySelectorAll('#shell-core-style, [data-app-css], [data-app-script], [data-initial-app-script], [data-shell-core-preload], [data-docsme-layout-preference], link[rel="modulepreload"]').forEach((node) => node.remove());
          const forms: string[] = [];
          incomingHead.querySelectorAll('script').forEach((script) => {
            if (!script.hasAttribute('src') && /^\s*var\s+autoContactFrom\s*=/.test(script.textContent || ''))
              forms.push(script.textContent || '');
            if (script.id !== 'theme-seo-fallback-config' && script.getAttribute('type') !== 'application/ld+json') {
              script.remove();
            }
          });
          if (forms.length) contactFormHeads.set(visit.to.document, forms);
        });
      }, unmount() { }
    } as any,
    new SwupHeadPlugin({
      awaitAssets: true, persistAssets: true, timeout: 3000, persistTags: (tag) => tag.tagName === 'STYLE' || (tag.tagName === 'SCRIPT' && tag.id !== 'theme-seo-fallback-config' &&
        tag.getAttribute('type') !== 'application/ld+json') || tag.id === 'shell-core-style' || tag.matches('link[rel="stylesheet"], link[rel="preload"], link[rel="modulepreload"]') || tag.hasAttribute('data-app-css') ||
        tag.hasAttribute('data-app-script') || tag.hasAttribute('data-shell-core-preload') || tag.hasAttribute('data-theme-plugin-compat')
    }), new SwupA11yPlugin({ announcements: { visit: '已打开 {title}', url: '已进入 {url}' } }),
    createSwupWindowScrollPlugin(browserScrollStore)]
  });
  installSwupPreloadExtension(swup, { warmAppAssets: runtimeAdapters.warmAppAssets, inferAppId: runtimeAdapters.inferAppId });
  swup.hooks.replace('link:click', async (visit: any, args: any, defaultHandler: any) => {
    const { el, event } = args;
    event.preventDefault();
    const toUrl = new URL(el.href, window.location.href);
    if (toUrl.pathname === window.location.pathname && toUrl.search === window.location.search && !toUrl.hash && runtimeAdapters.restoreMinimizedWindowIfSameRoute?.()) {
      return;
    }
    const allowed = await browserLeaveGuards.evaluate({ fromUrl: new URL(window.location.href), toUrl, trigger: 'click' });
    if (!allowed)
      return;
    if (runtimeAdapters.tryLocalNavigation?.(toUrl.href, { historyMode: 'push' })) {
      lastAcceptedUrl = window.location.href;
      return;
    }
    defaultHandler?.(visit, args);
  });
  window.addEventListener('popstate', (event) => {
    if (rollingBackPopstate) {
      rollingBackPopstate = false;
      return;
    }
    const targetIdx = typeof event.state?.__skyHistIdx === 'number' ? event.state.__skyHistIdx : currentHistoryIndex;
    const delta = currentHistoryIndex - targetIdx;
    const commentPageHistory = isCommentPageOnlyNavigation(lastAcceptedUrl, window.location.href);
    const verdict = browserLeaveGuards.evaluateSyncIfPossible({
      fromUrl: new URL(lastAcceptedUrl), toUrl: new URL(window.location.href), trigger: 'popstate', commentPageHistory
    });
    const handleVerdict = (allowed: boolean) => {
      if (!allowed) {
        event.stopImmediatePropagation?.();
        (swup.visit as any)?.abort?.();
        if (delta !== 0) {
          rollingBackPopstate = true;
          window.history.go(delta);
        }
        else {
          window.history.pushState({ ...(event.state || {}), __skyHistIdx: currentHistoryIndex }, '', lastAcceptedUrl);
        }
        return;
      }
      currentHistoryIndex = targetIdx;
      lastAcceptedUrl = window.location.href;
    };
    if (verdict instanceof Promise) {
      event.stopImmediatePropagation?.();
      void verdict.then((ok) => {
        if (!ok) {
          handleVerdict(false);
        }
        else {
          currentHistoryIndex = targetIdx;
          lastAcceptedUrl = window.location.href;
          void swup.navigate(window.location.href, { history: 'replace' });
        }
      });
      return;
    }
    handleVerdict(verdict);
  }, { capture: true });
  swup.hooks.on('visit:start', (visit: any) => {
    const fromUrl = new URL(lastAcceptedUrl || window.location.href);
    const toUrl = new URL(visit.to.url, window.location.origin);
    void cancelActivePhotosViewTransition();
    visitMeta.set(visit, { fromUrl, scope: 'window', containers: ['#window-frame-root'], preservePhotosDetailTitlebar: false, photosContext: null, abortedToNative: false, ncmCardAssets: null });
    setDocumentNavigationBusyState(true, 'window');
    const hintedAppId = runtimeAdapters.inferAppId?.(toUrl.href, visit.trigger?.el || null) || '';
    if (hintedAppId) {
      runtimeAdapters.stageAppCssForNavigation?.(hintedAppId);
      void runtimeAdapters.warmAppAssets?.(hintedAppId);
    }
    dispatchSkyEvent<SkyVisitStartDetail>(SKY_VISIT_START_EVENT, {
      fromUrl: fromUrl.href, toUrl: toUrl.href, scope: 'window', trigger: visit.history.popstate ? 'popstate' : visit.trigger?.el ? 'click' : 'programmatic',
      sourceEl: visit.trigger?.el || null
    });
  });
  swup.hooks.before('content:replace', async (visit: any) => {
    if (visit?.meta?.ncmMusic === true)
      return;
    const incomingDoc: Document | undefined = visit.to.document;
    const meta = visitMeta.get(visit);
    const toUrl = new URL(visit.to.url, window.location.origin);
    if (!incomingDoc)
      return;
    const incomingProto = readWindowProtocol(incomingDoc);
    if (isAuthOrNonWindowDocument(incomingProto, toUrl.href) ||
      browserLifecycle.requiresNativeWechatFallback(incomingDoc)) {
      if (meta)
        meta.abortedToNative = true;
      visit.abort();
      window.location.assign(toUrl.href);
      return;
    }
    const currentProto = readWindowProtocol(document);
    const { scope, containers } = resolveVisitContainers({ from: currentProto, to: incomingProto, fromUrl: meta?.fromUrl || new URL(window.location.href), toUrl });
    visit.containers = containers;
    const preservePhotosDetailTitlebar = scope === 'content' && currentProto.appId === 'photos' && incomingProto.appId === 'photos' &&
      document.querySelector<HTMLElement>('[data-app-root="photos"]')?.dataset.photosView === 'detail' && incomingDoc.querySelector<HTMLElement>('[data-app-root="photos"]')?.dataset.photosView === 'detail';
    if (meta) {
      meta.scope = scope;
      meta.containers = containers;
      meta.preservePhotosDetailTitlebar = preservePhotosDetailTitlebar;
      meta.photosContext = preparePhotosSwapContext({
        scope, currentAppId: currentProto.appId, incomingAppId: incomingProto.appId,
        currentDoc: document, incomingDoc, triggerElement: visit.trigger?.el || null
      });
    }
    setDocumentNavigationBusyState(true, scope);
    if (incomingProto.appId) {
      runtimeAdapters.stageAppCssForNavigation?.(incomingProto.appId);
      await runtimeAdapters.ensureAppAssetsLoaded?.(incomingProto.appId);
    }
    if (visit.done)
      return;
    browserLifecycle.abortCurrentSession();
    runtimeAdapters.deactivateCurrentPageApp?.();
    runtimeAdapters.onBeforeSwap?.({ incomingDoc, scope, toUrl: toUrl.href });
    const alpine = (window as Window & {
      Alpine?: {
        destroyTree?: (el: Element) => void;
      };
    }).Alpine;
    if (alpine?.destroyTree) {
      for (const selector of containers) {
        const outgoing = document.querySelector(selector);
        if (outgoing)
          alpine.destroyTree(outgoing);
      }
    }
  });
  swup.hooks.replace('content:replace', async (visit: any, args: any, defaultHandler: any) => {
    if (visit?.meta?.ncmMusic === true) {
      defaultHandler?.(visit, args);
      acceptVisitHistory(visit);
      return;
    }
    const incomingDoc: Document | undefined = visit.to.document;
    const meta = visitMeta.get(visit);
    if (!incomingDoc || meta?.abortedToNative)
      return;
    const scope = meta?.scope || 'window';
    let applied: ReturnType<typeof syncIncomingProtocolToDom> | null = null;
    await runWithPhotosViewTransition(meta?.photosContext || null, () => {
      defaultHandler?.(visit, args);
      applied = syncIncomingProtocolToDom(document, incomingDoc, scope, {
        preservePhotosDetailTitlebar: Boolean(meta?.preservePhotosDetailTitlebar)
      });
      runtimeAdapters.syncAppCss?.(applied.appId);
      applyPostSwapPhotosContinuity(document, meta?.photosContext || null);
    });
    if (!applied) {
      applied = syncIncomingProtocolToDom(document, incomingDoc, scope, { preservePhotosDetailTitlebar: Boolean(meta?.preservePhotosDetailTitlebar) });
      runtimeAdapters.syncAppCss?.(applied.appId);
    }
    const alpine = (window as Window & {
      Alpine?: {
        initTree?: (el: Element) => void;
      };
    }).Alpine;
    if (alpine?.initTree) {
      if (applied.syncedTitlebar)
        alpine.initTree(applied.syncedTitlebar);
      for (const selector of meta?.containers || ['#window-frame-root']) {
        const liveEl = document.querySelector(selector);
        if (liveEl)
          alpine.initTree(liveEl);
      }
    }
    acceptVisitHistory(visit);
    ensureHistoryScrollKey();
    const signal = browserLifecycle.beginPageSession(incomingDoc, document, {
      ncmCardAssets: meta?.ncmCardAssets ?? null
    });
    runtimeAdapters.activateCurrentPageApp?.(document, {
      reason: scope === 'window' ? 'swup-window' : 'swup-content', signal
    });
    const detail: SkyVisitDetail = {
      fromUrl: meta?.fromUrl.href || '', toUrl: window.location.href, scope, pageMode: applied.pageMode,
      windowVariant: applied.windowVariant, appId: applied.appId, signal, incomingDocument: incomingDoc
    };
    runtimeAdapters.onAfterSwap?.(detail);
    dispatchSkyEvent(SKY_VISIT_READY_EVENT, detail);
  });
  swup.hooks.on('page:view', (visit: any) => {
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('swup:page:view', { detail: { visit } }));
    }
  });
  swup.hooks.on('visit:end', (visit: any) => {
    const meta = visitMeta.get(visit);
    setDocumentNavigationBusyState(false);
    if (meta && !meta.abortedToNative) {
      const proto = readWindowProtocol(document);
      dispatchSkyEvent<SkyVisitDetail>(SKY_VISIT_END_EVENT, {
        fromUrl: meta.fromUrl.href, toUrl: window.location.href, scope: meta.scope, pageMode: proto.pageMode, windowVariant: proto.windowVariant, appId: proto.appId,
        signal: browserLifecycle.getCurrentSignal()
      });
    }
  });
  swup.hooks.on('visit:abort', (visit: any) => {
    const meta = visitMeta.get(visit);
    if (meta?.photosContext?.descriptor) {
      cleanupPhotosSharedTransition(meta.photosContext.descriptor);
    }
    setDocumentNavigationBusyState(false);
    dispatchSkyEvent(SKY_VISIT_ABORT_EVENT, {
      fromUrl: meta?.fromUrl.href || window.location.href, toUrl: visit?.to?.url ? new URL(visit.to.url, window.location.origin).href : '',
      abortedToNative: Boolean(meta?.abortedToNative)
    });
  });
  swup.hooks.on('visit:fail', (visit: any) => {
    const meta = visitMeta.get(visit);
    if (meta?.photosContext?.descriptor) {
      cleanupPhotosSharedTransition(meta.photosContext.descriptor);
    }
    setDocumentNavigationBusyState(false);
    dispatchSkyEvent(SKY_VISIT_ABORT_EVENT, {
      fromUrl: meta?.fromUrl.href || window.location.href, toUrl: visit?.to?.url ? new URL(visit.to.url, window.location.origin).href : '',
      abortedToNative: false
    });
  });
  activeSwup = swup;
  const disposeNcmBridge = installNcmSwupBridge(swup, document);
  window.navigation?.addEventListener?.('currententrychange', trackEntry);
  swup.disposePluginHooks = () => {
    window.navigation?.removeEventListener?.('currententrychange', trackEntry);
    disposeNcmBridge();
  };
  bindNavigationEngine({
    isReady: () => activeSwup !== null, registerLeaveGuard: (guard) => browserLeaveGuards.register(guard),
    updateLocalHistory: (urlLike, extraState, mode) => updateLocalHistory(urlLike, extraState, mode), navigate: (urlLike, opts) => navigate(urlLike, opts),
    submitFormVisit: (form, submitter, preCaptured) => submitFormVisit(form, submitter, preCaptured)
  });
  return swup;
}
