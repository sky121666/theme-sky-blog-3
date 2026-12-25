import { knownStaleContentUrls as defaultStaleUrls } from '../known-stale-content-urls.mjs';
import {
  optionalSkipReason as defaultOptionalSkipReason,
  smokeDiagnosticUrl as defaultSmokeDiagnosticUrl,
  toAbsoluteUrl as defaultToAbsoluteUrl
} from './config.mjs';
import {
  DESKTOP_LINKS_FEED_CARD,
  LINKS_APP_ROOT,
  ORB_BLOCKED_IMAGE_ERROR,
  expectedExternalImageFailure,
  externalImageOrbRegistration,
  isExternalUploadResourceError,
  isIgnoredRequestFailure,
  isMusicPluginFrame,
  mainFrameMediaRangeHeader,
  mediaRangeStart,
  musicAutoplayAbortReason,
  musicRequestKey,
  requestFrameUrl,
  requestUsesMainFrame
} from './media-attribution.mjs';

export function createRuntimeErrorCollector(ctx, route = null, { recordExpectedGlobally = true } = {}) {
  const {
    page,
    cdp = null,
    baseUrl,
    expectedRuntimeErrors = [],
    knownStaleContentUrls = defaultStaleUrls,
    toAbsoluteUrl = (target) => defaultToAbsoluteUrl(target, baseUrl),
    smokeDiagnosticUrl = (value) => defaultSmokeDiagnosticUrl(value, baseUrl),
    optionalSkipReason = defaultOptionalSkipReason,
    setTimeout: setTimeoutFn = globalThis.setTimeout,
    clearTimeout: clearTimeoutFn = globalThis.clearTimeout
  } = ctx;

  // Offline collectors run without a CDP session; the ORB rescue is then
  // unavailable and must not change any other observation.
  const browserCdp = cdp ?? null;
  const pageErrors = [];
  const consoleErrors = [];
  const requestFailures = [];
  const responseErrors = [];
  const expectedErrors = [];
  const pendingRequests = new Map();
  const pluginResources = new Map();
  const observedMusicRequests = new Set();
  const playerFrames = new WeakMap();
  const playerRequests = new WeakMap();
  let nextFrameId = 0;
  let mainNavigations = 0;

  // Record the initiating frame while it is attached. A main-document
  // request is a timing observation, not proof that it caused an abort.
  const observePlayer = (request, frameUrl) => {
    if (request.resourceType() === 'document' && request.isNavigationRequest?.() && requestUsesMainFrame(request, page)) {
      mainNavigations++;
    }
    if (!['fetch', 'xhr'].includes(request.resourceType()) || !isMusicPluginFrame(frameUrl, baseUrl)) return;
    const frame = request.frame();
    const parent = frame.parentFrame?.();
    if (!parent || parent !== page.mainFrame()) return;
    if (!playerFrames.has(frame)) playerFrames.set(frame, ++nextFrameId);
    playerRequests.set(request, { frame, id: playerFrames.get(frame), mainNavigations });
  };

  const addPlayerEvidence = (request, pending, failure) => {
    const start = playerRequests.get(request);
    if (!start) return;
    failure.url = smokeDiagnosticUrl(failure.url);
    failure.frameUrl = pending.frameUrl;
    failure.playerFrame = {
      id: start.id,
      navigationStarted: mainNavigations !== start.mainNavigations,
      detached: start.frame.isDetached()
    };
  };

  const observedMediaRanges = new Set();
  // Only the current collector may use CDP evidence. Entries are created for
  // registered image URLs and dropped as soon as they cannot prove one exact
  // non-redirected ORB block of the current document.
  const orbCandidates = new Map();
  const observedDocumentLoaders = new Map();
  let mediaDocument = 0;
  let pendingMediaDocument = false;
  let documentPhase = 'before-domcontentloaded';

  const isPluginResource = (url) => {
    try { return new URL(url, baseUrl).pathname.startsWith('/plugins/'); }
    catch { return false; }
  };

  const expect = (kind, value, reason) => {
    const entry = { kind, value, reason };
    expectedErrors.push(entry);
    if (recordExpectedGlobally) expectedRuntimeErrors.push(entry);
  };

  const expectedHttp = (url, status, method = 'GET', resourceType = '') => {
    if (knownStaleContentUrls.has(url)) return 'registered-stale-content-url';
    const externalImage = expectedExternalImageFailure(url, status, resourceType);
    if (externalImage) return externalImage.id;
    if (route && resourceType === 'document' && url === toAbsoluteUrl(route.target)
      && optionalSkipReason(route, status)) return 'optional-route-unavailable';
    const parsed = new URL(url, baseUrl);
    // Anonymous contexts intentionally probe the current-user endpoint; see
    // window-manager.js fetchCurrentUser and links/runtime.js current user.
    if (method === 'GET' && [401, 403].includes(status) && parsed.origin === new URL(baseUrl).origin
      && parsed.pathname === '/apis/uc.api.halo.run/v1alpha1/users/-' && !parsed.search) return 'anonymous-current-user-probe';
    return '';
  };

  const handlePageError = (error) => {
    pageErrors.push(String(error?.message || error));
  };

  const handleConsole = (message) => {
    if (message.type() !== 'error') return;
    const value = { text: message.text(), url: message.location()?.url || '' };
    if (isExternalUploadResourceError(message, knownStaleContentUrls)) return expect('consoleErrors', value, 'registered-stale-content-url');
    const status = /^Failed to load resource:.*\b(4\d\d|5\d\d)\b/.exec(value.text)?.[1];
    const reason = status && expectedHttp(value.url, Number(status), 'GET', 'console');
    if (reason) return expect('consoleErrors', value, reason);
    consoleErrors.push(message.text());
  };

  const handleRequest = (request) => {
    const frameUrl = requestFrameUrl(request);
    observePlayer(request, frameUrl);
    const musicKey = request.method() === 'GET' && isMusicPluginFrame(frameUrl, baseUrl)
      ? musicRequestKey(request.url(), request.resourceType(), baseUrl) : '';
    const musicReplay = Boolean(musicKey && observedMusicRequests.has(musicKey));
    if (musicKey) observedMusicRequests.add(musicKey);
    const rangeHeader = mainFrameMediaRangeHeader(request, page);
    const rangeStart = mediaRangeStart(rangeHeader);
    const mediaRangeKey = rangeStart === null ? '' : `${request.url()}\n${rangeStart}`;
    const mediaRangeReplay = Boolean(mediaRangeKey && observedMediaRanges.has(mediaRangeKey));
    if (mediaRangeKey) observedMediaRanges.add(mediaRangeKey);
    pendingRequests.set(request, {
      method: request.method(), resourceType: request.resourceType(),
      url: smokeDiagnosticUrl(request.url()), startedAt: new Date().toISOString(),
      startedPhase: documentPhase, frameUrl: frameUrl ? smokeDiagnosticUrl(frameUrl) : '',
      ...(mediaRangeKey ? { rangeHeader, mediaDocument, mediaRangeReplay } : {}),
      responseStatus: null, responseState: 'unknown', responseReceivedAt: null,
      bodyCompletion: 'unknown', musicKey, musicReplay
    });
    if (isPluginResource(request.url())) {
      pluginResources.set(request, {
        method: request.method(), resourceType: request.resourceType(),
        url: smokeDiagnosticUrl(request.url()), state: 'pending',
        status: null, errorText: null
      });
    }
  };

  const handleRequestFinished = (request) => {
    pendingRequests.delete(request);
    const resource = pluginResources.get(request);
    if (resource) resource.state = 'finished';
  };

  const handleRequestFailed = (request) => {
    // Navigation can abort a request that started on the previous page.
    // Attribute only requests observed by this route's collector.
    if (!pendingRequests.has(request)) return;
    const pending = pendingRequests.get(request);
    pendingRequests.delete(request);
    const resource = pluginResources.get(request);
    if (resource) {
      resource.state = 'failed';
      resource.errorText = String(request.failure()?.errorText || 'unknown request failure');
    }
    const failure = {
      method: request.method(),
      resourceType: request.resourceType(),
      url: request.url(),
      errorText: String(request.failure()?.errorText || 'unknown request failure'),
      phase: pending.startedPhase,
      responseState: pending.responseState,
      responseStatus: pending.responseStatus,
      rangeHeader: pending.rangeHeader,
      contentRange: pending.contentRange,
      contentType: pending.contentType,
      mediaDocument: pending.mediaDocument,
      mediaRangeReplay: pending.mediaRangeReplay,
      frameUrl: pending.frameUrl
    };
    if (isIgnoredRequestFailure(request, knownStaleContentUrls)) return expect('requestFailures', failure, 'registered-stale-content-url');
    addPlayerEvidence(request, pending, failure);
    const musicReason = pending.musicKey && musicAutoplayAbortReason({
      url: request.url(), resourceType: request.resourceType(), errorText: failure.errorText,
      frameUrl: pending.frameUrl, hadResponse: pending.responseStatus !== null, replay: pending.musicReplay,
      navigationStarted: Boolean(failure.playerFrame?.navigationStarted),
      baseUrl
    });
    if (musicReason) return expect('requestFailures', failure, musicReason);
    requestFailures.push(failure);
  };

  const handleResponse = (response) => {
    const request = response.request();
    if (request.resourceType() === 'document' && request.isNavigationRequest?.()
      && response.status() === 200 && requestUsesMainFrame(request, page)) pendingMediaDocument = true;
    const pending = pendingRequests.get(request);
    if (!pending) return;
    pending.responseStatus = response.status();
    pending.responseState = 'observed';
    pending.responseReceivedAt = new Date().toISOString();
    if (pending.mediaDocument) {
      const headers = response.headers?.() || {};
      pending.contentRange = headers['content-range'];
      pending.contentType = headers['content-type'];
    }
    const resource = pluginResources.get(response.request());
    if (resource) {
      resource.state = 'response';
      resource.status = response.status();
    }
    if (response.status() < 400) return;
    const failure = {
      method: response.request().method(),
      resourceType: response.request().resourceType(),
      status: response.status(),
      url: response.url()
    };
    const reason = expectedHttp(failure.url, failure.status, failure.method, failure.resourceType);
    addPlayerEvidence(request, pending, failure);
    if (reason) return expect('responseErrors', failure, reason);
    responseErrors.push(failure);
  };

  const handleCdpRequestWillBeSent = (event) => {
    const requestId = String(event?.requestId || '');
    if (!requestId) return;
    const url = String(event?.request?.url || '');
    const registered = Boolean(externalImageOrbRegistration(url));
    if (event?.type === 'Document' && event?.frameId && event?.loaderId) {
      observedDocumentLoaders.set(event.frameId, event.loaderId);
    }
    const known = orbCandidates.get(requestId);
    if (!registered) {
      // A redirect hop may leave the registered URL. Keep the request id
      // unusable instead of silently forgetting that it redirected.
      if (known) known.redirects += 1;
      return;
    }
    // CDP carries documentURL at the top level of requestWillBeSent; older
    // fixtures nested it under request. Sanitize either shape so credentials,
    // query strings and fragments never reach the report.
    const rawDocumentURL = String(event?.documentURL || event?.request?.documentURL || '');
    orbCandidates.set(requestId, {
      requestId,
      url,
      method: String(event?.request?.method || ''),
      type: String(event?.type || ''),
      frameId: String(event?.frameId || ''),
      loaderId: String(event?.loaderId || ''),
      documentURL: rawDocumentURL ? smokeDiagnosticUrl(rawDocumentURL) : '',
      redirects: known || event.redirectResponse ? 1 : 0,
      extraInfoStatuses: [],
      errorText: ''
    });
  };

  const handleCdpResponseReceivedExtraInfo = (event) => {
    const known = orbCandidates.get(String(event?.requestId || ''));
    if (!known) return;
    known.extraInfoStatuses.push(Number(event?.statusCode));
  };

  const handleCdpLoadingFinished = (event) => {
    const requestId = String(event?.requestId || '');
    orbCandidates.delete(requestId);
  };

  const handleCdpLoadingFailed = (event) => {
    const requestId = String(event?.requestId || '');
    const known = orbCandidates.get(requestId);
    if (!known) return;
    // Keep the evidence until attribution. ExtraInfo can arrive after
    // loadingFailed, and a later extra status must invalidate the candidate
    // instead of being ignored once a matching ORB block was seen.
    known.errorText = String(event?.errorText || '');
  };

  const handleDomContentLoaded = () => { documentPhase = 'after-domcontentloaded'; };
  const handleLoad = () => { documentPhase = 'after-load'; };
  const handleFrameNavigated = (frame) => {
    // pushState and replaceState also emit framenavigated without a new document response.
    if (!pendingMediaDocument || frame !== page.mainFrame?.()) return;
    pendingMediaDocument = false;
    mediaDocument += 1;
    observedMediaRanges.clear();
  };

  page.on('pageerror', handlePageError);
  page.on('console', handleConsole);
  page.on('request', handleRequest);
  page.on('requestfinished', handleRequestFinished);
  page.on('requestfailed', handleRequestFailed);
  page.on('response', handleResponse);
  page.on('framenavigated', handleFrameNavigated);
  page.on('domcontentloaded', handleDomContentLoaded);
  page.on('load', handleLoad);
  if (browserCdp?.on) {
    browserCdp.on('Network.requestWillBeSent', handleCdpRequestWillBeSent);
    browserCdp.on('Network.responseReceivedExtraInfo', handleCdpResponseReceivedExtraInfo);
    browserCdp.on('Network.loadingFinished', handleCdpLoadingFinished);
    browserCdp.on('Network.loadingFailed', handleCdpLoadingFailed);
  }

  return {
    snapshot() {
      const observedPlugins = Array.from(pluginResources.values(), (resource) => ({ ...resource }));
      return {
        snapshotAt: new Date().toISOString(),
        pageErrors: [...pageErrors],
        consoleErrors: [...consoleErrors],
        requestFailures: requestFailures.map((failure) => ({ ...failure })),
        responseErrors: responseErrors.map((failure) => ({ ...failure })),
        expectedErrors: expectedErrors.map((failure) => ({ ...failure })),
        mediaDocument,
        pendingRequests: Array.from(pendingRequests.values(), (request) => ({ ...request })),
        pluginResources: {
          pending: observedPlugins.filter((resource) => ['pending', 'response'].includes(resource.state)),
          failed: observedPlugins.filter((resource) => resource.state === 'failed' || resource.status >= 400),
          completed: observedPlugins.filter((resource) => resource.state === 'finished'
            && typeof resource.status === 'number' && resource.status < 400)
        }
      };
    },
    // A deliberate document replacement would cancel these images. Wait only
    // for requests already in flight. The collector still records every error.
    async waitForMainFrameImages() {
      const images = new Set();
      for (const [request, entry] of pendingRequests) {
        if (entry.method === 'GET' && entry.resourceType === 'image' && requestUsesMainFrame(request, page)) {
          images.add(request);
        }
      }
      if (!images.size) return;
      let timer, settle;
      try {
        await new Promise((resolve, reject) => {
          settle = request => {
            if (images.delete(request) && !images.size) resolve();
          };
          page.on('requestfinished', settle);
          page.on('requestfailed', settle);
          timer = setTimeoutFn(() => reject(new Error(`友链换页前图片请求超时，剩余 ${images.size} 项`)), 5_500);
        });
      } finally {
        clearTimeoutFn(timer);
        page.off('requestfinished', settle);
        page.off('requestfailed', settle);
      }
    },
    // Playwright reports an ORB-blocked image only as a failed request. Move
    // it to the registered expectation only when the same CDP session proves
    // the real 404, one non-redirected main-frame GET on the current document
    // loader, the exact ORB error, and the same URL actually degraded inside
    // the desktop links-feed card. Any mismatch leaves it a fatal failure.
    async attributeExternalImageOrbFailures() {
      const failures = requestFailures.filter((failure) => failure.method === 'GET'
        && failure.resourceType === 'image'
        && failure.errorText === ORB_BLOCKED_IMAGE_ERROR
        && externalImageOrbRegistration(failure.url));
      if (!failures.length || !orbCandidates.size) return [];
      let frame;
      try {
        const tree = await browserCdp?.send?.('Page.getFrameTree');
        frame = tree?.frameTree?.frame;
      } catch {
        return [];
      }
      if (!frame?.id || !frame.loaderId) return [];
      const isConfirmed = (candidate) => (
        observedDocumentLoaders.get(frame.id) === frame.loaderId
        && candidate.frameId === frame.id && candidate.loaderId === frame.loaderId
        && orbCandidates.get(candidate.requestId) === candidate
        && candidate.redirects === 0
        && candidate.method === 'GET'
        && candidate.type === 'Image'
        && candidate.errorText === ORB_BLOCKED_IMAGE_ERROR
        && candidate.extraInfoStatuses.length === 1
        && candidate.extraInfoStatuses[0] === 404
      );
      const candidates = [...orbCandidates.values()].filter(isConfirmed);
      if (candidates.length !== failures.length) return [];
      const candidatesByUrl = new Map();
      for (const candidate of candidates) {
        const list = candidatesByUrl.get(candidate.url) || [];
        list.push(candidate);
        candidatesByUrl.set(candidate.url, list);
      }
      const pairs = [];
      for (const failure of failures) {
        const candidate = candidatesByUrl.get(failure.url)?.shift();
        if (!candidate) return [];
        pairs.push({ failure, candidate });
      }
      const urls = [...candidatesByUrl.keys()];
      let domReport;
      try {
        domReport = await page.evaluate(({ targets, cardSelector, linksSelector }) => {
          const images = [...document.querySelectorAll(`${cardSelector} img.wg-friends-bg.is-broken[hidden], ${linksSelector} img[hidden]`)];
          return targets.map((url) => {
            const matches = images.filter((image) => image.currentSrc === url
              || image.src === url || image.getAttribute('src') === url);
            return {
              url,
              degraded: matches.length,
              failed: matches.filter((image) => image.naturalWidth === 0).length
            };
          });
        }, { targets: urls, cardSelector: DESKTOP_LINKS_FEED_CARD, linksSelector: LINKS_APP_ROOT });
      } catch {
        return [];
      }
      // Navigation or late response metadata can invalidate an earlier match
      // while Playwright is inspecting the fallback in the document.
      if (!candidates.every(isConfirmed)) return [];
      const domByUrl = new Map((Array.isArray(domReport) ? domReport : []).map((entry) => [entry.url, entry]));
      if (!urls.every((url) => {
        const entry = domByUrl.get(url);
        return Boolean(entry) && entry.degraded > 0 && entry.failed === entry.degraded;
      })) return [];
      const consumed = new Set();
      const accepted = [];
      for (const { failure, candidate } of pairs) {
        const entry = externalImageOrbRegistration(failure.url);
        const dom = domByUrl.get(failure.url);
        consumed.add(failure);
        // Consume the matching CDP evidence so a later attribution cannot
        // reuse the same 404 block for a different Playwright failure.
        orbCandidates.delete(candidate.requestId);
        const evidence = {
          source: 'cdp-network',
          requestId: candidate.requestId,
          status: candidate.extraInfoStatuses[0],
          errorText: candidate.errorText,
          method: candidate.method,
          resourceType: 'image',
          documentURL: candidate.documentURL,
          frameId: candidate.frameId,
          loaderId: candidate.loaderId,
          redirects: candidate.redirects,
          dom: {
            selector: 'img.wg-friends-bg.is-broken[hidden]',
            cardSelector: DESKTOP_LINKS_FEED_CARD,
            degraded: dom.degraded,
            failed: dom.failed
          }
        };
        accepted.push(evidence);
        const expected = { kind: 'requestFailures', value: failure, reason: entry.id, evidence };
        expectedErrors.push(expected);
        if (recordExpectedGlobally) expectedRuntimeErrors.push(expected);
      }
      if (consumed.size) {
        const remaining = requestFailures.filter((failure) => !consumed.has(failure));
        requestFailures.length = 0;
        requestFailures.push(...remaining);
      }
      return accepted;
    },
    assertEmpty(scope) {
      if (!pageErrors.length && !consoleErrors.length && !requestFailures.length && !responseErrors.length) return;
      const detail = [
        ...pageErrors.map((message) => `pageerror: ${message}`),
        ...consoleErrors.map((message) => `console.error: ${message}`),
        ...requestFailures.map((failure) => (
          `requestfailed: ${failure.method} ${failure.resourceType} ${failure.url} (${failure.errorText})`
        )),
        ...responseErrors.map((failure) => (
          `response: ${failure.method} ${failure.resourceType} ${failure.url} (HTTP ${failure.status})`
        ))
      ].join(' | ');
      throw new Error(`${scope}存在运行时错误: ${detail}`);
    },
    stop() {
      page.off('pageerror', handlePageError);
      page.off('console', handleConsole);
      page.off('request', handleRequest);
      page.off('requestfinished', handleRequestFinished);
      page.off('requestfailed', handleRequestFailed);
      page.off('response', handleResponse);
      page.off('framenavigated', handleFrameNavigated);
      page.off('domcontentloaded', handleDomContentLoaded);
      page.off('load', handleLoad);
      if (browserCdp?.off) {
        browserCdp.off('Network.requestWillBeSent', handleCdpRequestWillBeSent);
        browserCdp.off('Network.responseReceivedExtraInfo', handleCdpResponseReceivedExtraInfo);
        browserCdp.off('Network.loadingFinished', handleCdpLoadingFinished);
        browserCdp.off('Network.loadingFailed', handleCdpLoadingFailed);
      }
    }
  };
}
