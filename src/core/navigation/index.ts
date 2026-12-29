/* @halo-contract plugin=plugin-ncm surface=js-api,custom:swup-bridge contract=1.0.10 */
/* @halo-contract plugin=PluginCommentWidget surface=permalink contract=3.6.0 */
import Swup, { Location as SwupLocation, type Visit } from 'swup';
import SwupHeadPlugin from '@swup/head-plugin';
import { createSwupA11yPlugin } from './a11y.ts';
import type { FetchPageRequestOptions, FetchPageResult, FormSubmitInput, LeaveGuard, NavigateOptions, NavigationAdapters, SkyVisitDetail, SkyVisitStartDetail, StructuredLeaveGuard, VisitScope, VisitTrigger } from './types.ts';
import { resolveCanonicalVisitUrl, shouldIgnoreVisit } from './policy.ts';
import { createLeaveGuardRegistry, createOfficialCommentDraftGuard, isCoveredNativeBeforeUnload, markNativeBeforeUnloadCovered } from './leave-guard.ts';
import { isAuthOrNonWindowDocument, readWindowProtocol, resolveVisitContainers, syncIncomingProtocolToDom } from './containers.ts';
import { createSwupWindowScrollPlugin, createWindowScrollStore, ensureHistoryScrollKey } from './window-scroll.ts';
import { allowsSpeculativePreload, installSwupPreloadExtension, isPrivateCacheControl, isShopPath } from './preload.ts';
import { prefersReducedMotion } from '../motion/springs.ts';
import { bindNavigationEngine, SKY_VISIT_ABORT_EVENT, SKY_VISIT_END_EVENT, SKY_VISIT_READY_EVENT, SKY_VISIT_START_EVENT } from './client.js';
import { applyPostSwapPhotosContinuity, cancelActivePhotosViewTransition, cleanupPhotosSharedTransition, preparePhotosSwapContext, runWithPhotosViewTransition, setDocumentNavigationBusyState, type PhotosSwapContext } from './transitions.ts';
import { prepareDocumentRichTextMedia } from '../../shared/rich-text-media.js';
import { cleanupTransientPluginHosts, createPluginLifecycleManager, readNcmCardAssets, type NcmCardAssets } from './plugin-lifecycle.ts';
import type { HaloTrackerConfig } from './halo-tracker.ts';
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
type HistoryHost = Window & {
  __browserSyncUiHistoryState?: (opts?: {
    url?: string;
    title?: string;
    mode?: 'push' | 'replace';
    nativeEntry?: boolean;
    chrome?: { windowTitle?: string; windowSubtitle?: string };
  }) => boolean;
};
let activeSwup: Swup | null = null;
let runtimeAdapters: NavigationAdapters = {};
const browserLeaveGuards = createLeaveGuardRegistry();
const browserLifecycle = createPluginLifecycleManager();
const browserScrollStore = createWindowScrollStore();
let commentGuardInstalled = false;
let navigationIntent = 0;
let pendingNavigation: { token: number; resolve: (ok: boolean) => void } | null = null;
let visitFeedback: AbortController | null = null;
// Swup queues requests made during an entering visit. Its next visit:start
// can come several frames later, or a newer link can replace the queued one.
function supersedePresentation() {
  pendingNavigation?.resolve(false);
  pendingNavigation = null;
  visitFeedback?.abort();
  setDocumentNavigationBusyState(false);
  void cancelActivePhotosViewTransition();
}
function settleNavigation(token: unknown, ok: boolean) {
  if (!pendingNavigation || pendingNavigation.token !== token) return;
  pendingNavigation.resolve(ok);
  pendingNavigation = null;
}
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
  const navToken = ++navigationIntent;
  if (!options.skipGuards) {
    const allowed = await browserLeaveGuards.evaluate({
      fromUrl: new URL(window.location.href),
      toUrl: target, trigger: 'programmatic'
    });
    if (!allowed || navToken !== navigationIntent)
      return false;
  }
  if (!activeSwup) {
    window.location.assign(target.href);
    return false;
  }
  // A replacement can have the same URL as its predecessor. Settle the exact
  // Swup visit, even when an earlier abort arrives after this call.
  supersedePresentation();
  return new Promise<boolean>((resolve) => {
    pendingNavigation = { token: navToken, resolve };
    try {
      activeSwup!.navigate(target.href, {
        history: options.history || 'push', meta: { sourceEl: options.sourceEl, skyNavToken: navToken }
      });
    }
    catch {
      settleNavigation(navToken, false);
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
  // A submitted POST may still finish on the server. Only its original page may use the response.
  const intent = ++navigationIntent;
  const owner = browserLifecycle.getCurrentSignal();
  const stale = () => intent !== navigationIntent || owner.aborted || !form.isConnected;
  const allowed = await browserLeaveGuards.evaluate({ fromUrl: new URL(window.location.href), toUrl: actionUrl, trigger: 'form' });
  if (!allowed || stale())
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
  if (response.status !== 200 || stale()) {
    return false;
  }
  const finalUrl = new URL(response.url || actionUrl.href, window.location.href);
  const html = await response.text();
  if (stale()) return false;
  const incomingDoc = new DOMParser().parseFromString(html, 'text/html');
  const incomingProto = readWindowProtocol(incomingDoc);
  if (isAuthOrNonWindowDocument(incomingProto, finalUrl.href)) {
    window.location.assign(finalUrl.href);
    return false;
  }
  const fromUrl = new URL(window.location.href);
  const currentProto = readWindowProtocol(document);
  const { scope, containers } = resolveVisitContainers({ from: currentProto, to: incomingProto, fromUrl, toUrl: finalUrl });
  if (incomingProto.appId) {
    runtimeAdapters.stageAppCssForNavigation?.(incomingProto.appId);
    await runtimeAdapters.ensureAppAssetsLoaded?.(incomingProto.appId);
  }
  const hasFormTracker = Boolean(incomingDoc.querySelector('script[src*="/halo-tracker.js"]'));
  const [seoHeadModule, formTrackerModule] = await Promise.all([
    incomingDoc.head && document.head ? import('./seo-head.ts').catch(() => null) : Promise.resolve(null),
    hasFormTracker ? import('./halo-tracker.ts').catch(() => null) : Promise.resolve(null),
  ]);
  const formTrackerConfig = formTrackerModule?.readHaloTrackerConfig(incomingDoc) ?? null;
  if (stale()) return false;
  dispatchSkyEvent<SkyVisitStartDetail>(SKY_VISIT_START_EVENT, { fromUrl: fromUrl.href, toUrl: finalUrl.href, scope, trigger: 'form', sourceEl: form });
  const sync = (window as HistoryHost).__browserSyncUiHistoryState;
  if (sync) {
    if (!sync({ url: finalUrl.href, title: incomingDoc.title })) return false;
  } else updateLocalHistory(finalUrl.href);
  // Swup otherwise still considers Back to the form a visit to the current page.
  if (activeSwup) activeSwup.location = SwupLocation.fromUrl(finalUrl);
  runtimeAdapters.deactivateCurrentPageApp?.();
  cleanupTransientPluginHosts(document);
  runtimeAdapters.onBeforeSwap?.({ incomingDoc, scope, toUrl: finalUrl.href });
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
  seoHeadModule?.syncDocumentSeoHead(incomingDoc.head, document.head);
  if (formTrackerConfig && formTrackerModule) {
    formTrackerModule.sendHaloTrackerCounter(formTrackerConfig, {
      url: `${finalUrl.pathname}${finalUrl.search}`,
      referrer: `${fromUrl.pathname}${fromUrl.search}`,
      win: window,
    });
  }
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
// Resume the browser's original traversal after an async guard. navigate(..., replace)
// creates a new visit without the traversal direction, scroll target or native transition flag.
class WindowSwup extends Swup {
  disposeHistory?: () => void;
  disposeNcmBridge?: () => void;

  override async destroy() {
    // Swup 4.10 skips disable hooks once the last visit is done.
    this.disposeHistory?.();
    this.disposeNcmBridge?.();
    await super.destroy();
  }

  resumePopState(event: PopStateEvent) {
    this.handlePopState(event);
  }
  discardQueuedVisit() {
    // Swup 4 drains its single queued visit only after a successful visit:end.
    // A vetoed native fallback must not replay it after an unrelated success.
    if (!this.onVisitEnd) return;
    this.onVisitEnd = undefined;
    supersedePresentation();
  }
}

// Read the still-visible row after loading assets. The user may have scrolled
// or changed the list while the response was in flight.
function capturePostTitle(source: Element | null, toUrl: URL) {
  if (!source?.isConnected || document.hidden || prefersReducedMotion()) return null;
  const row = source.closest<HTMLAnchorElement>('a[data-post-key][href]');
  const key = row?.dataset.postKey;
  if (!row || !key || row.href !== toUrl.href) return null;
  const title = row.querySelector<HTMLElement>('.archive-entry-title--file, .category-post-row-title, .tag-post-row-title');
  const pane = row.closest('.archive-pane-scroll--posts, .category-posts-scroll, .tag-posts-scroll');
  const text = title?.textContent?.trim();
  if (!title || !text || !pane || title.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return null;
  const rect = title.getBoundingClientRect();
  const clip = pane.getBoundingClientRect();
  if (!rect.width || !rect.height || rect.top < Math.max(0, clip.top) || rect.bottom > Math.min(window.innerHeight, clip.bottom) ||
      rect.left < Math.max(0, clip.left) || rect.right > Math.min(window.innerWidth, clip.right)) return null;
  return { key, text, rect };
}

// Inert head data belongs to the parsed response, even on overlapping visits.
export const onlinePrivatePages = new WeakMap<Document, boolean>();
export const contactFormHeads = new WeakMap<Document, string[]>();
const haloTrackerConfigs = new WeakMap<Document, HaloTrackerConfig | null>();
const TRACKER_SELECTOR = 'script[src*="/halo-tracker.js"]';
let haloTrackerModule: typeof import('./halo-tracker.ts') | null = null;
function loadHaloTracker() {
  if (haloTrackerModule) return Promise.resolve(haloTrackerModule);
  return import('./halo-tracker.ts').then((m) => { haloTrackerModule = m; return m; }).catch(() => null);
}
function disarmTrackerHistory(win: any) {
  if (!win?.haloTracker || !win.history) return;
  for (const m of ['pushState', 'replaceState']) {
    if (Object.prototype.hasOwnProperty.call(win.history, m)) {
      try { delete win.history[m]; } catch { /* ignore */ }
    }
  }
}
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
  if ((window as any).haloTracker) {
    disarmTrackerHistory(window);
  } else {
    const trackerScript = document.querySelector<HTMLScriptElement>(TRACKER_SELECTOR);
    if (trackerScript) {
      const origAuto = (trackerScript.getAttribute('data-auto-track') || '').trim().toLowerCase();
      trackerScript.setAttribute('data-auto-track', 'false');
      if (origAuto !== 'false') {
        void loadHaloTracker().then((m) => {
          const cfg = m?.readHaloTrackerConfig(document);
          if (cfg) {
            cfg.autoTrack = true;
            m!.sendHaloTrackerCounter(cfg, {
              url: `${window.location.pathname}${window.location.search}`,
              referrer: document.referrer || '',
              win: window,
            });
          }
        });
      }
    }
  }
  if (!commentGuardInstalled && typeof window !== 'undefined' && typeof document !== 'undefined') {
    commentGuardInstalled = true;
    browserLeaveGuards.register(createOfficialCommentDraftGuard(window, document));
  }
  ensureHistoryScrollKey();
  if (document.head?.querySelector?.('[data-theme-seo-fallback], meta[name^="twitter:"], script[type="application/ld+json"]')) {
    void loadPluginHead().then(plugin => plugin?.normalizeSeoHead(document.head));
  }
  browserLifecycle.beginPageSession(document, document);
  let activeVisit: {
    visit: Visit;
    fromUrl: URL;
    committedUrl?: string;
    origin: DOMRectReadOnly | null;
    source: Element | null;
    scope: VisitScope;
    photosContext: PhotosSwapContext | null;
    ncmCardAssets: NcmCardAssets | null;
  } | null = null;
  function abortVisit(visit: Visit, abortedToNative = false) {
    const meta = activeVisit;
    if (meta?.visit !== visit) return;
    activeVisit = null;
    swup.discardQueuedVisit();
    visitFeedback?.abort();
    if (meta.photosContext?.descriptor) {
      void cancelActivePhotosViewTransition();
      cleanupPhotosSharedTransition(meta.photosContext.descriptor);
    }
    setDocumentNavigationBusyState(false);
    settleNavigation(visit.meta.skyNavToken, false);
    dispatchSkyEvent(SKY_VISIT_ABORT_EVENT, {
      fromUrl: meta.fromUrl.href, toUrl: new URL(visit.to.url, window.location.origin).href,
      abortedToNative
    });
  }
  // Visit.abort() marks the visit done. Swup then skips its remaining hooks,
  // including visit:abort, even if the browser later vetoes the native handoff.
  function abortToNative(visit: Visit & { abort(): void }) {
    visit.abort();
    abortVisit(visit, true);
  }
  let currentHistoryIndex = Number(window.history.state?.__skyHistIdx ?? 0);
  let rollingBackPopstate = false;
  let pendingPop: PopStateEvent | null = null;
  let lastAcceptedUrl = window.location.href;
  let knownHistoryLength = window.history.length;
  // A native hash push can truncate forward history without increasing length.
  let entryAction: NavigationType | null | undefined;
  const trackEntry = (event: NavigationCurrentEntryChangeEvent) => {
    entryAction = event.navigationType;
  };
  const acceptVisitHistory = (visit?: Visit) => {
    // Swup has already moved history. Keep a stamped destination on replace or traversal.
    const stored = window.history.state?.__skyHistIdx;
    const pushed = visit && !visit.history.popstate && visit.history.action !== 'replace';
    currentHistoryIndex = typeof stored === 'number' ? stored : currentHistoryIndex + (pushed ? 1 : 0);
    // WebKit limits history writes across rapid visits. Commit both fields together.
    ensureHistoryScrollKey(window, currentHistoryIndex);
    knownHistoryLength = window.history.length;
    lastAcceptedUrl = window.location.href;
  };
  acceptVisitHistory();
  const hostWin = window as HistoryHost & {
    __SKY_NAVIGATE__?: typeof navigate;
    __SKY_REGISTER_GUARD__?: typeof registerLeaveGuard;
    __browserCanGoBackWithinSite?: () => boolean;
    __browserBackOrHome?: (fallback?: string) => boolean | Promise<boolean>;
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
  const syncNativeHash = (event: HashChangeEvent) => {
    if (event.newURL === window.location.href && window.history.state === null)
      hostWin.__browserSyncUiHistoryState?.({ mode: 'replace', nativeEntry: true });
  };
  window.addEventListener('hashchange', syncNativeHash);
  // Window is itself the event target. Register before Swup even on engines
  // that invoke these listeners in registration order regardless of capture.
  window.addEventListener('popstate', guardHistoryVisit, { capture: true });
  const swup = new WindowSwup({
    containers: ['#window-frame-root'], linkSelector: 'a[href]', native: false,
    animationSelector: false, animateHistoryBrowsing: true, cache: true, timeout: 15000, requestHeaders: { Accept: 'text/html, application/xhtml+xml' }, ignoreVisit: (url, { el, event } = {}) => shouldIgnoreVisit(url, {
      currentUrl: window.location.href, el: el as any, event: event as any
    }), resolveUrl: (url) => resolveCanonicalVisitUrl(url, window.location.origin), plugins: [{
      name: 'SkyHeadSanitizerPlugin', isSwupPlugin: true as const, mount() {
        this.swup.hooks.before('content:replace', async (visit: any) => {
          if (visit?.meta?.ncmMusic === true || !activeVisit || activeVisit.visit !== visit)
            return;
          const incomingHead: HTMLHeadElement | null | undefined = visit?.to?.document?.head;
          if (!incomingHead)
            return;
          const plugin = await loadPluginHead();
          if (visit.done || activeVisit?.visit !== visit) return;
          const cardAssets = readNcmCardAssets(visit.to.document);
          activeVisit.ncmCardAssets = cardAssets;
          if (plugin?.requiresPluginDocument(visit.to.document)) {
            const nativeTarget = new URL(visit.to.url, window.location.origin);
            if (visit.to.hash)
              nativeTarget.hash = visit.to.hash;
            acceptVisitHistory(visit);
            abortToNative(visit);
            // Swup has already moved history to the target. Reload also handles an existing hash.
            if (window.location.href === nativeTarget.href)
              window.location.reload();
            else
              window.location.replace(nativeTarget.href);
            return;
          }
          plugin?.normalizeSeoHead(incomingHead);
          if (visit.to.document.querySelector(TRACKER_SELECTOR)) {
            const trackerMod = await loadHaloTracker();
            haloTrackerConfigs.set(visit.to.document, trackerMod?.readHaloTrackerConfig(visit.to.document) ?? null);
          } else {
            haloTrackerConfigs.set(visit.to.document, null);
          }
          incomingHead.querySelectorAll('#shell-core-style, [data-app-css], [data-app-script], [data-initial-app-script], [data-shell-core-preload], [data-docsme-layout-preference], link[rel="modulepreload"]').forEach((node) => node.remove());
          const forms: string[] = [];
          incomingHead.querySelectorAll('script').forEach((script) => {
            if (!script.hasAttribute('src')) {
              const match = script.textContent?.match(/^\s*window\.__ONLINE_MONITOR_META__\s*=\s*Object\.assign\([^;]*?\bprivatePage\s*:\s*(true|false)\b/);
              if (match) onlinePrivatePages.set(visit.to.document, match[1] === 'true');
            }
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
    }), createSwupA11yPlugin({ announcements: { visit: '已打开 {title}', url: '已进入 {url}' } }),
    createSwupWindowScrollPlugin(browserScrollStore)]
  });
  swup.hooks.replace('fetch:request', async (visit, args, request) => {
    const response = await request!(visit, args);
    // Swup uses a separate in-memory HTML cache for both speculative and normal visits.
    if (!response.ok || isShopPath(args.url) || isPrivateCacheControl(response.headers.get('Cache-Control')))
      visit.cache.write = false;
    return response;
  });
  installSwupPreloadExtension(swup, { warmAppAssets: runtimeAdapters.warmAppAssets, inferAppId: runtimeAdapters.inferAppId });
  swup.hooks.before('history:popstate', supersedePresentation);
  let clicksEnabled = true;
  swup.hooks.replace('link:click', (visit, args, defaultHandler) => {
    const { el, event } = args;
    const intent = ++navigationIntent;
    event.preventDefault();
    const toUrl = new URL(el.href, window.location.href);
    if (toUrl.pathname === window.location.pathname && toUrl.search === window.location.search && !toUrl.hash && runtimeAdapters.restoreMinimizedWindowIfSameRoute?.()) {
      return;
    }
    const follow = (allowed: boolean) => {
      if (!allowed || intent !== navigationIntent || !clicksEnabled || activeSwup !== swup) return;
      if (runtimeAdapters.tryLocalNavigation?.(toUrl.href, { historyMode: 'push' })) {
        lastAcceptedUrl = window.location.href;
        return;
      }
      if (visit.from.url !== visit.to.url) supersedePresentation();
      defaultHandler?.(visit, args);
    };
    let verdict: boolean | Promise<boolean>;
    try {
      verdict = browserLeaveGuards.evaluateSyncIfPossible({ fromUrl: new URL(window.location.href), toUrl, trigger: 'click' });
    } catch {
      return;
    }
    // Swup calls this hook synchronously. Only guard failures veto the click.
    if (verdict instanceof Promise) void verdict.then(follow, () => false);
    else follow(verdict);
  });
  function guardHistoryVisit(event: PopStateEvent) {
    navigationIntent++;
    pendingPop = null;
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
      pendingPop = event;
      const target = window.location.href;
      void verdict.catch(() => false).then((ok) => {
        if (pendingPop !== event) return;
        pendingPop = null;
        if (target !== window.location.href) return;
        handleVerdict(ok);
        if (ok) swup.resumePopState(event);
      });
      return;
    }
    handleVerdict(verdict);
  }
  swup.hooks.on('visit:start', (visit: any) => {
    disarmTrackerHistory(window);
    pendingPop = null;
    if (activeVisit) abortVisit(activeVisit.visit);
    // A completed visit can still be animating. Cancel its feedback immediately,
    // leaving the displayed app's page session alive until the replacement.
    visitFeedback?.abort();
    visitFeedback = new AbortController();
    // popstate has already advanced location and lastAcceptedUrl to the target.
    const fromUrl = visit.history.popstate && visit.from?.url
      ? new URL(visit.from.url + (visit.from.hash || ''), window.location.origin)
      : new URL(lastAcceptedUrl || window.location.href);
    const toUrl = new URL(visit.to.url, window.location.origin);
    const sourceEl = visit.trigger?.el || visit.meta?.sourceEl || null;
    const origin = runtimeAdapters.captureLaunchOrigin?.(sourceEl) ?? null;
    void cancelActivePhotosViewTransition();
    activeVisit = { visit, fromUrl, origin, source: sourceEl, scope: 'window', photosContext: null, ncmCardAssets: null };
    setDocumentNavigationBusyState(true, 'window');
    const hintedAppId = visit?.meta?.ncmMusic === true ? '' : runtimeAdapters.inferAppId?.(toUrl.href, sourceEl) || '';
    if (hintedAppId) {
      runtimeAdapters.stageAppCssForNavigation?.(hintedAppId);
      if (allowsSpeculativePreload())
        void runtimeAdapters.warmAppAssets?.(hintedAppId, { signal: visitFeedback.signal }).catch(() => {
          // Hints are optional. The required asset load below still has to succeed.
        });
    }
    dispatchSkyEvent<SkyVisitStartDetail>(SKY_VISIT_START_EVENT, {
      fromUrl: fromUrl.href, toUrl: toUrl.href, scope: 'window', trigger: visit.history.popstate ? 'popstate' : visit.trigger?.el ? 'click' : 'programmatic',
      sourceEl
    });
  });
  // Swup logs exceptions from before hooks and continues. Keep the required
  // assets and teardown in the replacing handler so failures reach visit:fail.
  swup.hooks.replace('content:replace', async (visit: any, args: any, defaultHandler: any) => {
    const meta = activeVisit;
    if (!meta || meta.visit !== visit) return;
    if (visit?.meta?.ncmMusic === true) {
      defaultHandler?.(visit, args);
      acceptVisitHistory(visit);
      meta.committedUrl = lastAcceptedUrl;
      return;
    }
    const incomingDoc: Document | undefined = visit.to.document;
    const toUrl = new URL(visit.to.url, window.location.origin);
    if (!incomingDoc)
      throw new Error('Swup visit is missing its incoming document');
    const incomingProto = readWindowProtocol(incomingDoc);
    if (isAuthOrNonWindowDocument(incomingProto, toUrl.href) ||
      browserLifecycle.requiresNativeWechatFallback(incomingDoc)) {
      abortToNative(visit);
      window.location.assign(toUrl.href);
      return;
    }
    const currentProto = readWindowProtocol(document);
    const { scope, containers } = resolveVisitContainers({ from: currentProto, to: incomingProto, fromUrl: meta.fromUrl, toUrl });
    visit.containers = containers;
    const preservePhotosDetailTitlebar = scope === 'content' && currentProto.appId === 'photos' && incomingProto.appId === 'photos' &&
      document.querySelector<HTMLElement>('[data-app-root="photos"]')?.dataset.photosView === 'detail' && incomingDoc.querySelector<HTMLElement>('[data-app-root="photos"]')?.dataset.photosView === 'detail';
    meta.scope = scope;
    if (!visitFeedback?.signal.aborted) setDocumentNavigationBusyState(true, scope);
    if (incomingProto.appId) {
      runtimeAdapters.stageAppCssForNavigation?.(incomingProto.appId);
      await runtimeAdapters.ensureAppAssetsLoaded?.(incomingProto.appId);
    }
    if (visit.done || meta !== activeVisit) return;
    meta.photosContext = preparePhotosSwapContext({
      scope, currentAppId: currentProto.appId, incomingAppId: incomingProto.appId,
      currentDoc: document, incomingDoc, triggerElement: visit.trigger?.el || null
    });
    if (visitFeedback?.signal.aborted && meta.photosContext) meta.photosContext.descriptor = null;
    const postTitle = scope === 'content' && currentProto.appId.startsWith('explorer-') && incomingProto.appId === 'reader' &&
      visit.animation.animate && !visitFeedback?.signal.aborted && !visit.history.popstate && !visit.to.hash && !meta.origin
      ? capturePostTitle(meta.source, toUrl) : null;
    const alpine = (window as Window & {
      Alpine?: {
        destroyTree?: (el: Element) => void;
        initTree?: (el: Element) => void;
      };
    }).Alpine;
    let applied!: ReturnType<typeof syncIncomingProtocolToDom>;
    await runWithPhotosViewTransition(meta.photosContext, () => {
      if (visit.done || meta !== activeVisit) return;
      // Alpine teardown removes the grid's bound layout. Preserve the outgoing
      // page until the browser has captured it and this visit owns the swap.
      setDocumentNavigationBusyState(false);
      browserLifecycle.abortCurrentSession();
      runtimeAdapters.deactivateCurrentPageApp?.();
      prepareDocumentRichTextMedia(incomingDoc);
      cleanupTransientPluginHosts(document);
      runtimeAdapters.onBeforeSwap?.({ incomingDoc, scope, toUrl: toUrl.href });
      if (alpine?.destroyTree) {
        for (const selector of containers) {
          const outgoing = document.querySelector(selector);
          if (outgoing)
            alpine.destroyTree(outgoing);
        }
      }
      defaultHandler?.(visit, args);
      applied = syncIncomingProtocolToDom(document, incomingDoc, scope, { preservePhotosDetailTitlebar });
      runtimeAdapters.syncAppCss?.(applied.appId);
      applyPostSwapPhotosContinuity(document, meta.photosContext);
    });
    if (visit.done || meta !== activeVisit) return;
    if (alpine?.initTree) {
      if (applied.syncedTitlebar)
        alpine.initTree(applied.syncedTitlebar);
      for (const selector of containers) {
        const liveEl = document.querySelector(selector);
        if (liveEl)
          alpine.initTree(liveEl);
      }
    }
    acceptVisitHistory(visit);
    const signal = browserLifecycle.beginPageSession(incomingDoc, document, {
      ncmCardAssets: meta.ncmCardAssets
    });
    runtimeAdapters.activateCurrentPageApp?.(document, {
      reason: scope === 'window' ? 'swup-window' : 'swup-content', signal
    });
    const detail: SkyVisitDetail = {
      fromUrl: meta.fromUrl.href, toUrl: window.location.href, scope, pageMode: applied.pageMode,
      windowVariant: applied.windowVariant, appId: applied.appId, signal, incomingDocument: incomingDoc
    };
    // A queued popstate can move location before Swup finishes this visit.
    meta.committedUrl = detail.toUrl;
    const nextTrackerConfig = haloTrackerConfigs.get(incomingDoc);
    if (nextTrackerConfig && haloTrackerModule) {
      const committedUrlObj = new URL(detail.toUrl, window.location.origin);
      haloTrackerModule.sendHaloTrackerCounter(nextTrackerConfig, {
        url: `${committedUrlObj.pathname}${committedUrlObj.search}`,
        referrer: `${meta.fromUrl.pathname}${meta.fromUrl.search}`,
        win: window,
      });
    }
    const focusHandled = runtimeAdapters.onAfterSwap?.(detail, {
      signal: visitFeedback?.signal,
      origin: meta.origin,
      source: meta.source, postTitle,
      backwards: visit.history.direction === 'backwards',
      animate: visit.animation.animate && !meta.photosContext?.descriptor && !applied.errorPage
    });
    if (focusHandled && visit.a11y) visit.a11y.focus = false;
    dispatchSkyEvent(SKY_VISIT_READY_EVENT, detail);
  });
  swup.hooks.on('visit:end', (visit) => {
    const meta = activeVisit;
    if (meta?.visit !== visit) return;
    activeVisit = null;
    setDocumentNavigationBusyState(false);
    settleNavigation(visit.meta.skyNavToken, true);
    const proto = readWindowProtocol(document);
    dispatchSkyEvent<SkyVisitDetail>(SKY_VISIT_END_EVENT, {
      fromUrl: meta.fromUrl.href, toUrl: meta.committedUrl ?? window.location.href, scope: meta.scope, pageMode: proto.pageMode, windowVariant: proto.windowVariant, appId: proto.appId,
      signal: browserLifecycle.getCurrentSignal()
    });
  });
  swup.hooks.on('visit:abort', visit => abortVisit(visit));
  swup.hooks.before('visit:fail', visit => abortVisit(visit));
  swup.hooks.on('disable', () => {
    clicksEnabled = false;
    if (activeVisit) abortVisit(activeVisit.visit);
    supersedePresentation();
  });
  activeSwup = swup;
  swup.disposeNcmBridge = installNcmSwupBridge(swup, document);
  window.navigation?.addEventListener?.('currententrychange', trackEntry);
  swup.disposeHistory = () => {
    clicksEnabled = false;
    pendingPop = null;
    window.removeEventListener('popstate', guardHistoryVisit, true);
    window.removeEventListener('hashchange', syncNativeHash);
    window.navigation?.removeEventListener?.('currententrychange', trackEntry);
  };
  bindNavigationEngine({
    isReady: () => activeSwup !== null, registerLeaveGuard: (guard) => browserLeaveGuards.register(guard),
    updateLocalHistory: (urlLike, extraState, mode) => updateLocalHistory(urlLike, extraState, mode), navigate: (urlLike, opts) => navigate(urlLike, opts),
    submitFormVisit: (form, submitter, preCaptured) => submitFormVisit(form, submitter, preCaptured)
  });
  return swup;
}
