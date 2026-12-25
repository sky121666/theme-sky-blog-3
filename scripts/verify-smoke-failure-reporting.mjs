import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import {
  captureFailure as captureFailureImpl,
  smokeFailureResult
} from './lib/smoke-playwright/config.mjs';
import {
  assertExternalMediaAttribution,
  attributeDetachedImageAborts,
  attributeLoadedMediaAborts,
  musicAutoplayAbortReason as musicAutoplayAbortReasonImpl
} from './lib/smoke-playwright/media-attribution.mjs';
import { createRuntimeErrorCollector as createRuntimeErrorCollectorImpl } from './lib/smoke-playwright/runtime-collector.mjs';
import {
  discoverHref as discoverHrefImpl,
  navigate as navigateImpl,
  validateRoute as validateRouteImpl
} from './lib/smoke-playwright/route-checks.mjs';
import {
  validateLinksInteractions as validateLinksInteractionsImpl,
  validateSearchInteraction as validateSearchInteractionImpl,
  waitForLinksHistoryNavigation
} from './lib/smoke-playwright/interactions.mjs';
import { recordCaseFailure as recordCaseFailureImpl } from './smoke-playwright.mjs';

// Execute the real smoke collector/catch/report functions without main(),
// Playwright, network or filesystem writes. No mirrored reporting implementation.
const source = fs.readFileSync(new URL('./smoke-playwright.mjs', import.meta.url), 'utf8');
const interactionsSource = fs.readFileSync(new URL('./lib/smoke-playwright/interactions.mjs', import.meta.url), 'utf8');
const section = (start, end, text = source) => {
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `smoke source boundary missing: ${start}`);
  return text.slice(a, b);
};
const captureHelper = (page, name) => captureFailureImpl(page, name, '/tmp/smoke-fixture', { mkdir: async () => {} });
const functions = {
  validateRoute: validateRouteImpl.toString(),
  validateLinksInteractions: validateLinksInteractionsImpl.toString(),
  validateSearchInteraction: validateSearchInteractionImpl.toString()
};
const feedPagingBlock = section('    // Fixture pagination must follow the rendered cards after refresh.', '    const sourceFilterButton =', interactionsSource);
function harness(functionName, overrides = {}) {
  const page = new EventEmitter();
  page.route = async (pattern, handler) => {
    assert.equal(pattern, '**/*');
    page.ssrOnlyRoute = handler;
  };
  page.unroute = async (pattern, handler) => {
    assert.equal(pattern, '**/*');
    assert.equal(handler, page.ssrOnlyRoute);
    delete page.ssrOnlyRoute;
  };
  const routeResults = [], failures = [], discoveryErrors = [], expectedRuntimeErrors = [];
  const cdp = new EventEmitter();
  cdp.send = async (method) => (method === 'Page.getFrameTree'
    ? { frameTree: { frame: { id: 'main-frame', loaderId: 'loader-current', url: 'https://example.test/' } } }
    : {});
  if (overrides.document) {
    globalThis.document = overrides.document;
  }
  const baseUrl = overrides.baseUrl ?? 'https://example.test';
  const ctx = {
    page,
    cdp,
    routeResults,
    failures,
    discoveryErrors,
    expectedRuntimeErrors,
    skipped: overrides.skipped ?? [],
    baseUrl,
    requirePluginRoutes: overrides.requirePluginRoutes ?? false,
    appLoadedFlagName: overrides.appLoadedFlagName ?? (() => null),
    knownStaleContentUrls: overrides.knownStaleContentUrls ?? new Set(),
    toAbsoluteUrl: overrides.toAbsoluteUrl ?? ((target) => new URL(target, baseUrl).href),
    captureFailureFn: overrides.captureFailure ?? (async () => 'output/fixture-failure.png'),
    ...(overrides.navigate ? { navigateFn: overrides.navigate } : {}),
    ...(overrides.validateRoute ? { validateRouteFn: overrides.validateRoute } : {}),
    ...overrides
  };
  const api = {
    createRuntimeErrorCollector: (route = null, opts = {}) => createRuntimeErrorCollectorImpl(ctx, route, opts),
    waitForLinksHistoryNavigation,
    smokeFailureResult,
    recordCaseFailure: (name, target, error) => recordCaseFailureImpl(ctx, name, target, error),
    assertExternalMediaAttribution,
    attributeDetachedImageAborts,
    attributeLoadedMediaAborts,
    musicAutoplayAbortReason: (params) => musicAutoplayAbortReasonImpl({ baseUrl: ctx.baseUrl, ...params }),
    navigate: (route) => navigateImpl(ctx, route),
    validateRoute: (route) => validateRouteImpl(ctx, route),
    validateLinksInteractions: () => validateLinksInteractionsImpl(ctx),
    validateSearchInteraction: () => validateSearchInteractionImpl(ctx),
    discoverHref: (pagePath, selectors, matcher) => discoverHrefImpl(ctx, pagePath, selectors, matcher)
  };
  return { page, cdp, routeResults, failures, discoveryErrors, expectedRuntimeErrors, api };
}
const request = (url, errorText = '', headers = {}) => ({ method: () => 'GET', resourceType: () => 'script',
  url: () => url, headers: () => headers, failure: () => ({ errorText }) });
function emitEvidence(page) {
  page.emit('pageerror', new Error('before-timeout page error'));
  page.emit('console', { type: () => 'error', text: () => 'before-timeout console error', location: () => ({ url: 'https://example.test/runtime.js' }) });
  const http = request('https://example.test/plugin.js');
  page.emit('request', http);
  page.emit('response', { request: () => http, status: () => 500, url: http.url });
  page.emit('requestfinished', http);
  const broken = request('https://example.test/broken.js', 'net::ERR_CONNECTION_RESET');
  page.emit('request', broken); page.emit('requestfailed', broken);
  const aborted = request('https://example.test/aborted.js', 'net::ERR_ABORTED');
  page.emit('request', aborted); page.emit('requestfailed', aborted);
  const pending = request('https://user:password@example.test/pending.js?token=private#fragment');
  page.emit('request', pending);
  const bodyPending = request('https://example.test/body-pending.js');
  page.emit('request', bodyPending);
  page.emit('response', { request: () => bodyPending, status: () => 200, url: bodyPending.url });
  return { pending, bodyPending };
}
const checks = [];
{
  let cardCount = 3;
  let refreshing = true;
  let clicks = 0;
  const button = { disabled: false };
  const feedApiRequests = [new URL('https://example.test/linkfeeds?beforeId=feed-2')];
  const page = {
    locator: () => ({ count: async () => cardCount, click: async () => {
      clicks += 1;
      cardCount = 3;
      feedApiRequests.push(new URL('https://example.test/linkfeeds?beforePublishedAt=2026-07-21&beforeId=feed-2'));
    } }),
    waitForFunction: async (predicate) => {
      if (refreshing) {
        assert.equal(predicate(), false, 'the previous three cards are still visible while refresh is pending');
        refreshing = false;
        cardCount = 2;
      }
      if (!predicate()) throw new Error('fixture cards never reached three');
    }
  };
  const runPagingBlock = vm.runInNewContext(`(async () => { ${feedPagingBlock} })`, {
    page,
    feedApiRequests,
    beforeRefresh: feedApiRequests.length,
    document: {
      querySelectorAll: () => ({ length: cardCount }),
      querySelector: (selector) => selector === '[data-feed-list]'
        ? { getAttribute: (name) => name === 'aria-busy' ? String(refreshing) : null }
        : button
    },
    getComputedStyle: () => ({ display: 'block' })
  });
  await runPagingBlock();
  assert.equal(clicks, 1, 'a historical cursor request cannot replace the missing third card');
  assert.equal(cardCount, 3);
  checks.push('Links fixture pagination follows current rendered cards after refresh');
}
{
  await assert.rejects(captureHelper({ screenshot: async () => { throw new Error('screenshot failed'); } }, 'failed-case'), /screenshot failed/);
  assert.equal(await captureHelper({ screenshot: async () => {} }, 'successful-case'), '/tmp/smoke-fixture/successful-case.png');
  checks.push('the real screenshot helper returns a path only after capture succeeds');
}
for (const name of ['navigate', 'validateLinksInteractions', 'validateSearchInteraction']) {
  const error = new Error(`${name}: navigation timeout`);
  let h;
  const fail = async () => { emitEvidence(h.page); throw error; };
  h = harness(name, name === 'validateLinksInteractions' ? { validateRoute: fail }
    : name === 'validateSearchInteraction' ? { navigate: fail } : {});
  h.page.goto = fail;
  await assert.rejects(h.api[name]({ target: '/links?view=board', waitUntil: 'domcontentloaded' }), (actual) => actual === error);
  assert.equal(h.page.eventNames().length, 0, 'failure finally must detach every collector listener');
  await h.api.recordCaseFailure(name, '/links', error);
  const [result] = h.routeResults;
  assert.equal(result.status, 'failed'); assert.equal(result.runtimeSnapshotAvailable, true);
  assert.equal(result.httpStatus, null, 'no observed document response must remain unknown');
  assert.equal(result.error.message, error.message); assert.equal(h.failures.length, 1);
  assert.deepEqual(Array.from(result.pageErrors), ['before-timeout page error']);
  assert.deepEqual(Array.from(result.consoleErrors), ['before-timeout console error']);
  assert.equal(result.requestFailures.length, 2, 'unexplained aborts must remain failures');
  assert.equal(result.requestFailures[0].errorText, 'net::ERR_CONNECTION_RESET');
  assert.equal(result.requestFailures[1].errorText, 'net::ERR_ABORTED');
  assert.equal(result.responseErrors[0].status, 500);
  assert.equal(result.expectedErrors.length, 0, 'unexplained aborts must not enter expected errors');
  assert.equal(result.pendingRequests.length, 2, 'completed/failed requests are not pending');
  const pending = result.pendingRequests.find(({ url }) => url.endsWith('/pending.js'));
  assert.equal(pending.url, 'https://example.test/pending.js', 'new diagnostic URL must omit credentials/query/fragment');
  assert.equal(pending.responseState, 'unknown'); assert.equal(pending.responseStatus, null);
  assert.equal(pending.bodyCompletion, 'unknown');
  const bodyPending = result.pendingRequests.find(({ url }) => url.endsWith('/body-pending.js'));
  assert.equal(bodyPending.responseState, 'observed'); assert.equal(bodyPending.responseStatus, 200);
  assert.equal(bodyPending.bodyCompletion, 'unknown', 'headers do not prove body completion');
  h.page.emit('console', { type: () => 'error', text: () => 'later case', location: () => ({}) });
  assert.equal(result.consoleErrors.length, 1, 'later activity cannot mutate the failure snapshot');
  checks.push(`${name}: original exception and pre-failure runtime/network evidence survive cleanup and reporting`);
}
{
  const h = harness('');
  const oldRequest = request('https://example.test/previous-page.js', 'net::ERR_ABORTED');
  h.page.emit('request', oldRequest);
  const collector = h.api.createRuntimeErrorCollector();
  h.page.emit('requestfailed', oldRequest);
  h.page.emit('response', { request: () => oldRequest, status: () => 500, url: oldRequest.url });
  collector.assertEmpty('next route');
  assert.equal(collector.snapshot().requestFailures.length, 0);
  assert.equal(collector.snapshot().responseErrors.length, 0);
  collector.stop();
  checks.push('a previous route request cannot be attributed to the next route collector');
}
{
  const h = harness('');
  const collector = h.api.createRuntimeErrorCollector();
  const aborted = request('https://example.test/app.js', 'net::ERR_ABORTED');
  h.page.emit('request', aborted); h.page.emit('requestfailed', aborted);
  assert.throws(() => collector.assertEmpty('fixture'), /ERR_ABORTED/);
  assert.equal(collector.snapshot().expectedErrors.length, 0);
  collector.stop();
  checks.push('an unexplained aborted app request fails the runtime gate');
}
{
  const h = harness('discoverHref');
  const documentRequest = { method: () => 'GET', resourceType: () => 'document',
    url: () => 'https://user:password@example.test/photos?token=private' };
  const pendingRequest = { method: () => 'GET', resourceType: () => 'script',
    url: () => 'https://user:password@example.test/plugin.js?token=private' };
  h.page.goto = async (_url, options) => {
    assert.equal(options.timeout, 20_000, 'discovery timeout must stay strict');
    const routed = [];
    for (const type of ['document', 'script']) {
      await h.page.ssrOnlyRoute({
        request: () => ({ resourceType: () => type }),
        fallback: () => routed.push([type, 'context']),
        continue: () => routed.push([type, 'bypass']),
        abort: () => routed.push([type, 'abort'])
      });
    }
    assert.deepEqual(routed, [['document', 'context'], ['script', 'abort']],
      'only the SSR document should reach the context preview-theme handler');
    h.page.emit('request', documentRequest);
    h.page.emit('response', { request: () => documentRequest, status: () => 200,
      url: () => documentRequest.url() });
    h.page.emit('request', pendingRequest);
    throw new Error('page.goto: Timeout 20000ms exceeded');
  };
  const timeoutResult = await h.api.discoverHref('/photos', ['a[href]'], () => false);
  assert.equal(timeoutResult.href, null);
  assert.equal(timeoutResult.outcome, 'discovery-failed');
  assert.equal(h.failures.length, 1, 'a timeout must remain a failing discovery');
  assert.equal(h.discoveryErrors.length, 1);
  const [discovery] = h.discoveryErrors;
  assert.equal(discovery.phase, 'navigation');
  assert.equal(discovery.documentResponse.status, 200, 'response headers alone do not prove DCL');
  assert.equal(discovery.documentResponse.url, 'https://example.test/photos');
  assert.equal(discovery.documentResponse.bodyCompletion, 'unknown');
  assert.equal(discovery.networkSnapshot.pendingRequests.length, 2);
  assert.equal(discovery.networkSnapshot.pendingRequests[0].responseState, 'observed');
  assert.equal(discovery.networkSnapshot.pendingRequests[0].bodyCompletion, 'unknown');
  assert.equal(discovery.networkSnapshot.pendingRequests[1].url, 'https://example.test/plugin.js');
  assert.equal(h.page.eventNames().length, 0, 'discovery listeners must be detached');
  assert.equal(h.page.ssrOnlyRoute, undefined, 'sample discovery route must be removed after a failure');
  checks.push('sample-discovery timeout remains fatal and preserves sanitized network evidence');
}
{
  const h = harness('');
  const expectedUrl = 'https://example.test/links?group=expected';
  const steps = [];
  let acceptResponse, finishBody, finishSwap;
  const page = {
    on() {},
    off() {},
    waitForTimeout() { return new Promise(() => {}); },
    waitForResponse(predicate) {
      steps.push('listen');
      assert.equal(predicate({ url: () => 'https://example.test/posts',
        request: () => ({ method: () => 'GET', resourceType: () => 'xhr' }) }), false);
      assert.equal(predicate({ url: () => expectedUrl,
        request: () => ({ method: () => 'GET', resourceType: () => 'image' }) }), false);
      assert.equal(predicate({ url: () => 'https://example.test/links',
        request: () => ({ method: () => 'GET', resourceType: () => 'xhr' }) }), true);
      return new Promise((resolve) => { acceptResponse = resolve; });
    },
    waitForFunction(_predicate, url) {
      steps.push('swap');
      assert.equal(url, expectedUrl);
      return new Promise((resolve) => { finishSwap = resolve; });
    }
  };
  let settled = false;
  const navigation = h.api.waitForLinksHistoryNavigation(page, async () => {
    steps.push('navigate');
  }, expectedUrl).then(() => { settled = true; });
  assert.deepEqual(steps, ['listen', 'navigate'], 'response listener must precede history traversal');
  acceptResponse({ ok: () => true, finished: () => new Promise((resolve) => { finishBody = resolve; }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false, 'headers alone do not prove PJAX completion');
  finishBody(null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(steps, ['listen', 'navigate', 'swap']);
  assert.equal(settled, false, 'the swapped UI must settle before the next history action');
  finishSwap();
  await navigation;
  assert.equal(settled, true);
  checks.push('Links history traversal waits for its matching XHR body and PJAX swap');
}
{
  const knownStaleContentUrls = new Set(['https://example.test/old-upload.jpeg']);
  const h = harness('', { knownStaleContentUrls });
  const collector = h.api.createRuntimeErrorCollector();
  const stale = request('https://example.test/old-upload.jpeg', 'net::ERR_ABORTED');
  h.page.emit('request', stale); h.page.emit('requestfailed', stale);
  collector.assertEmpty('fixture');
  assert.equal(collector.snapshot().expectedErrors[0].reason, 'registered-stale-content-url');
  collector.stop();
  checks.push('a specifically registered stale content URL remains visible and exempt');
}
for (const phase of ['settle', 'evaluate']) {
  const error = new Error(`HTTP 200 followed by ${phase} failure`);
  const h = harness('navigate');
  h.page.goto = async () => ({ status: () => 200 });
  h.page.waitForFunction = async () => {};
  h.page.locator = () => ({ waitFor: async () => {} });
  h.page.waitForTimeout = async () => { if (phase === 'settle') throw error; };
  h.page.evaluate = async () => { throw error; };
  await assert.rejects(h.api.navigate({ target: '/observed-200', waitUntil: 'domcontentloaded' }), (actual) => actual === error);
  await h.api.recordCaseFailure(`200-${phase}`, '/observed-200', error);
  assert.equal(h.routeResults[0].httpStatus, 200);
  assert.equal(h.routeResults[0].responseErrors.length, 0, 'HTTP 200 is evidence, not an HTTP error');
  assert.equal(h.page.eventNames().length, 0);
  checks.push(`navigate preserves an observed HTTP 200 when ${phase} fails`);
}
{
  let h;
  const navigate = async () => {
    const collector = h.api.createRuntimeErrorCollector();
    const snapshot = collector.snapshot();
    collector.stop();
    return { status: 500, ...snapshot };
  };
  h = harness(['validateRoute', 'validateLinksInteractions'], { navigate });
  let caught;
  try { await h.api.validateLinksInteractions(); } catch (error) { caught = error; }
  assert.match(caught.message, /^HTTP 500$/);
  await h.api.recordCaseFailure('links-nested-500', '/links', caught);
  assert.equal(h.routeResults[0].httpStatus, 500, 'outer Links snapshot must retain inner validateRoute status');
  assert.equal(h.routeResults[0].error.message, 'HTTP 500');
  assert.equal(h.page.eventNames().length, 0);
  checks.push('nested Links/validateRoute failure retains HTTP 500 and the original exception');
}
{
  const error = new Error('inner navigate observed 200 then failed');
  const h = harness(['navigate', 'validateSearchInteraction']);
  h.page.goto = async () => ({ status: () => 200 });
  h.page.waitForFunction = async () => {};
  h.page.locator = () => ({ waitFor: async () => {} });
  h.page.waitForTimeout = async () => { throw error; };
  h.page.evaluate = async () => { throw error; };
  await assert.rejects(h.api.validateSearchInteraction(), (actual) => actual === error);
  await h.api.recordCaseFailure('search-nested-200', '/', error);
  assert.equal(h.routeResults[0].httpStatus, 200, 'outer null status must not overwrite observed inner status');
  assert.equal(h.page.eventNames().length, 0);
  checks.push('nested Search catch cannot replace the inner observed document status with null');
}
{
  const h = harness('validateSearchInteraction', { navigate: async () => ({ status: 500 }) });
  let caught;
  try { await h.api.validateSearchInteraction(); } catch (error) { caught = error; }
  assert.match(caught.message, /^HTTP 500$/);
  await h.api.recordCaseFailure('search-observed-500', '/', caught);
  assert.equal(h.routeResults[0].httpStatus, 500);
  assert.equal(h.page.eventNames().length, 0);
  checks.push('Search own HTTP assertion preserves the navigation status');
}
{
  const error = new Error('screenshot must not mask the timeout');
  const h = harness('', { captureFailure: async () => { throw new Error('screenshot unavailable'); } });
  await h.api.recordCaseFailure('unobserved-api-case', '/api-fixture', error);
  const [result] = h.routeResults;
  assert.equal(result.status, 'failed'); assert.equal(result.error.message, error.message);
  assert.equal(result.runtimeSnapshotAvailable, false);
  for (const key of ['pageErrors', 'consoleErrors', 'requestFailures', 'responseErrors', 'pendingRequests']) {
    assert.equal(result[key], null, `${key}: absence of collection is not an empty successful observation`);
  }
  assert.match(result.networkObservation, /unknown/);
  assert.equal(result.screenshotError, 'screenshot unavailable'); assert.equal(h.failures.length, 1);
  checks.push('missing snapshot stays unknown; screenshot failure cannot lose the original failed case');
}
{
  let h;
  const navigate = async () => {
    const collector = h.api.createRuntimeErrorCollector();
    emitEvidence(h.page); const snapshot = collector.snapshot(); collector.stop();
    return { ...snapshot, status: 500 };
  };
  h = harness('validateRoute', { navigate });
  let caught;
  try { await h.api.validateRoute({ target: '/failed' }); } catch (error) { caught = error; }
  assert.match(caught.message, /HTTP 500/);
  await h.api.recordCaseFailure('failed-route', '/failed', caught);
  assert.equal(h.routeResults[0].httpStatus, 500);
  assert.equal(h.routeResults[0].responseErrors[0].status, 500);
  checks.push('post-navigation route assertion failures preserve the completed navigation snapshot and HTTP status');
}
{
  const icon = 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png';
  const h = harness('');
  const collector = h.api.createRuntimeErrorCollector();
  const image = { method: () => 'GET', resourceType: () => 'image', url: () => icon, failure: () => ({ errorText: 'net::ERR_ABORTED' }) };
  h.page.emit('request', image);
  h.page.emit('response', { request: () => image, status: () => 404, url: () => icon });
  h.page.emit('console', { type: () => 'error', text: () => 'Failed to load resource: the server responded with a status of 404 ()', location: () => ({ url: icon }) });
  collector.assertEmpty('fixture');
  const snapshot = collector.snapshot();
  assert.equal(snapshot.responseErrors.length, 0);
  assert.equal(snapshot.consoleErrors.length, 0);
  assert.deepEqual(Array.from(snapshot.expectedErrors, (entry) => entry.reason), ['plugin-links-feed-author-logo', 'plugin-links-feed-author-logo']);
  assert.equal(collector.snapshot().requestFailures.length, 0);
  collector.stop();
  checks.push('third-party feed avatar 404 is exempt only for its exact URL, status and resource type');
}
{
  const icon = 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png';
  const h = harness('');
  const collector = h.api.createRuntimeErrorCollector();
  const image = { method: () => 'GET', resourceType: () => 'image', url: () => icon, failure: () => ({ errorText: 'net::ERR_ABORTED' }) };
  h.page.emit('request', image);
  h.page.emit('response', { request: () => image, status: () => 500, url: () => icon });
  assert.throws(() => collector.assertEmpty('fixture'), /HTTP 500/);
  assert.equal(collector.snapshot().expectedErrors.length, 0, 'a different status on the registered URL must stay a failure');
  collector.stop();
  checks.push('the same third-party URL with a non-registered status remains a failure');
}
{
  const icon = 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png';
  const h = harness('');
  const allowed = await h.api.assertExternalMediaAttribution({ evaluate: async (_fn, { targets }) => targets.map((url) => ({ url, cardCount: 1, linksRootCount: 0, matchingImages: 1, insideCard: 1, insideLinks: 0, fallbackMarkers: 3 })) }, {
    expectedErrors: [{ reason: 'plugin-links-feed-author-logo', value: { url: icon } }]
  });
  assert.equal(allowed[0].insideCard, 1);
  await assert.rejects(h.api.assertExternalMediaAttribution({ evaluate: async (_fn, { targets }) => targets.map((url) => ({ url, cardCount: 1, linksRootCount: 0, matchingImages: 0, insideCard: 0, insideLinks: 0, fallbackMarkers: 0 })) }, {
    expectedErrors: [{ reason: 'plugin-links-feed-author-logo', value: { url: icon } }]
  }), /缺少页面归属/);
  checks.push('expected third-party image failures require DOM attribution to the feed widget');
}
{
  const icon = 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png';
  const pageUrl = 'https://example.test/links';
  const cardSelector = 'article.desktop-widget-card.widget--plugin-links-feed';
  const orbScene = (overrides = {}, h = harness('')) => {
    const options = {
      status: 404, errorText: 'net::ERR_BLOCKED_BY_ORB', type: 'Image',
      frameId: 'main-frame', loaderId: 'loader-current', redirect: false,
      playwrightFailures: 1, domDegraded: 1, domFailed: 1, extraInfo: true,
      registeredUrl: icon, extraEvidence: false, documentURL: pageUrl,
      noFailure: false, lateDuplicate: false, ...overrides
    };
    let selector = '';
    let linksSelector = '';
    h.page.evaluate = async (fn, arg) => {
      selector = arg.cardSelector;
      linksSelector = arg.linksSelector;
      if (options.realEvaluateDocument) {
        const prev = globalThis.document;
        globalThis.document = options.realEvaluateDocument;
        try { return fn(arg); } finally { globalThis.document = prev; }
      }
      return arg.targets.map((url) => ({
        url, degraded: options.domDegraded, failed: options.domFailed
      }));
    };
    h.page.url = () => pageUrl;
    const collector = h.api.createRuntimeErrorCollector();
    h.cdp.emit('Network.requestWillBeSent', {
      requestId: 'doc-1', type: 'Document', frameId: 'main-frame', loaderId: 'loader-current',
      request: { url: pageUrl, method: 'GET', documentURL: 'https://example.test/' }
    });
    const failures = [];
    for (let index = 0; index < options.playwrightFailures; index += 1) {
      const image = { method: () => 'GET', resourceType: () => 'image',
        url: () => options.registeredUrl, failure: () => ({ errorText: 'net::ERR_BLOCKED_BY_ORB' }) };
      failures.push(image);
      h.page.emit('request', image);
    }
    h.cdp.emit('Network.requestWillBeSent', {
      requestId: 'req-1', type: options.type, frameId: options.frameId, loaderId: options.loaderId,
      documentURL: options.documentURL,
      request: { url: options.registeredUrl, method: 'GET', documentURL: pageUrl }
    });
    if (options.redirect) {
      h.cdp.emit('Network.requestWillBeSent', {
        requestId: 'req-1', type: options.type, frameId: options.frameId, loaderId: options.loaderId,
        redirectResponse: { status: 302 },
        request: { url: 'https://cdn.example.net/redirected.png', method: 'GET', documentURL: pageUrl }
      });
    }
    if (options.extraEvidence) {
      h.cdp.emit('Network.requestWillBeSent', {
        requestId: 'req-2', type: 'Image', frameId: options.frameId, loaderId: options.loaderId,
        request: { url: options.registeredUrl, method: 'GET', documentURL: pageUrl }
      });
      h.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-2', statusCode: 404 });
      h.cdp.emit('Network.loadingFailed', { requestId: 'req-2', errorText: 'net::ERR_BLOCKED_BY_ORB' });
    }
    if (options.extraInfo) {
      h.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-1', statusCode: options.status });
    }
    if (!options.noFailure) {
      h.cdp.emit('Network.loadingFailed', { requestId: 'req-1', errorText: options.errorText });
    }
    if (options.lateDuplicate) {
      h.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-1', statusCode: 503 });
    }
    for (const image of failures) h.page.emit('requestfailed', image);
    return { h, collector, getSelector: () => selector, getLinksSelector: () => linksSelector };
  };

  const positive = orbScene();
  const accepted = await positive.collector.attributeExternalImageOrbFailures();
  assert.equal(accepted.length, 1, 'one real 404 ORB block with a degraded card is attributable');
  assert.equal((await positive.collector.attributeExternalImageOrbFailures()).length, 0,
    'consumed CDP evidence cannot be reused for another attribution');
  assert.equal(positive.getSelector(), cardSelector, 'DOM evidence must target the desktop feed card');
  assert.equal(positive.getLinksSelector(), '[data-app-root="links"]', 'DOM evidence must also cover links app hidden avatars');
  positive.collector.assertEmpty('fixture');
  const linksAppOrb = orbScene({
    realEvaluateDocument: {
      querySelectorAll(query) {
        assert.ok(query.includes('[data-app-root="links"] img[hidden]'), query);
        return [{ currentSrc: icon, src: icon, getAttribute: () => icon, naturalWidth: 0 }];
      }
    }
  });
  const linksAccepted = await linksAppOrb.collector.attributeExternalImageOrbFailures();
  assert.equal(linksAccepted.length, 1, 'links app degraded hidden avatar with CDP 404 ORB is attributable');
  linksAppOrb.collector.assertEmpty('links-app-orb');
  linksAppOrb.collector.stop();
  checks.push('links app hidden degraded avatar with CDP 404 ORB is attributed alongside desktop feed card');
  const snapshot = positive.collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 0);
  assert.equal(snapshot.expectedErrors[0].reason, 'plugin-links-feed-author-logo');
  assert.equal(snapshot.expectedErrors[0].value.errorText, 'net::ERR_BLOCKED_BY_ORB',
    'the original Playwright failure is retained');
  assert.equal(snapshot.expectedErrors[0].evidence.status, 404);
  assert.equal(snapshot.expectedErrors[0].evidence.documentURL, pageUrl,
    'the CDP top-level documentURL is recorded');
  assert.equal(snapshot.expectedErrors[0].evidence.requestId, 'req-1');
  assert.equal(snapshot.expectedErrors[0].evidence.loaderId, 'loader-current');
  assert.equal(snapshot.expectedErrors[0].evidence.dom.degraded, 1);
  assert.equal('headers' in snapshot.expectedErrors[0].evidence, false, 'no request headers are recorded');
  assert.equal('cookies' in snapshot.expectedErrors[0].evidence, false, 'no cookies are recorded');
  assert.equal(positive.h.expectedRuntimeErrors.length, 1);
  const replay = { method: () => 'GET', resourceType: () => 'image', url: () => icon,
    failure: () => ({ errorText: 'net::ERR_BLOCKED_BY_ORB' }) };
  positive.h.page.emit('request', replay);
  positive.h.page.emit('requestfailed', replay);
  assert.equal((await positive.collector.attributeExternalImageOrbFailures()).length, 0);
  assert.throws(() => positive.collector.assertEmpty('replay'), /ERR_BLOCKED_BY_ORB/,
    'a new request needs its own CDP evidence, even at the same URL');
  positive.collector.stop();
  assert.equal(positive.h.cdp.eventNames().length, 0, 'the collector must detach its CDP listeners');
  checks.push('registered ORB image failure is attributed only with CDP 404 evidence and a degraded card');

  const sensitive = orbScene({ documentURL: 'https://user:secret@example.test/links?token=private#frag' });
  const [sensitiveEvidence] = await sensitive.collector.attributeExternalImageOrbFailures();
  assert.equal(sensitiveEvidence.documentURL, pageUrl,
    'the report documentURL drops credentials, query and fragment');
  sensitive.collector.stop();

  const negative = async (label, overrides, expectedFailures = 1) => {
    const scene = orbScene(overrides);
    assert.equal((await scene.collector.attributeExternalImageOrbFailures()).length, 0, label);
    assert.throws(() => scene.collector.assertEmpty('fixture'), /ERR_BLOCKED_BY_ORB/, label);
    const state = scene.collector.snapshot();
    assert.equal(state.requestFailures.length, expectedFailures, label);
    assert.equal(state.expectedErrors.length, 0, label);
    assert.equal(scene.h.expectedRuntimeErrors.length, 0, label);
    scene.collector.stop();
    assert.equal(scene.h.cdp.eventNames().length, 0, label);
  };
  await negative('a 500 on the registered URL is not the registered 404', { status: 500 });
  await negative('a missing ExtraInfo status cannot prove the 404', { extraInfo: false });
  await negative('a different failure text is not ORB', { errorText: 'net::ERR_FAILED' });
  await negative('a cancelled request stays a failure', { errorText: 'net::ERR_ABORTED' });
  await negative('a redirected request stays a failure', { redirect: true });
  await negative('a subframe image stays a failure', { frameId: 'frame-child' });
  await negative('a previous document loader stays a failure', { loaderId: 'loader-previous' });
  await negative('a missing degraded card stays a failure', { domDegraded: 0, domFailed: 0 });
  await negative('a non-degraded image element stays a failure', { domDegraded: 1, domFailed: 0 });
  await negative('two Playwright failures against one evidence record stay failures',
    { playwrightFailures: 2 }, 2);
  await negative('one Playwright failure against extra evidence records stays a failure',
    { extraEvidence: true });
  await negative('a missing loadingFailed keeps the ORB block a failure',
    { noFailure: true, status: 500 });
  await negative('a missing status without loadingFailed keeps the failure',
    { noFailure: true, extraInfo: false });
  await negative('a late second status invalidates the single 404',
    { lateDuplicate: true });
  await negative('even a matching HTTP status needs the terminal CDP event', { noFailure: true });

  for (const change of ['different loader', 'document replaced', 'late status']) {
    const { h, collector } = orbScene();
    const evaluate = h.page.evaluate;
    if (change === 'different loader') {
      h.cdp.send = async () => ({ frameTree: { frame: { id: 'main-frame', loaderId: 'other' } } });
    } else {
      h.page.evaluate = async (...args) => {
        if (change === 'late status') {
          h.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-1', statusCode: 503 });
        } else {
          h.cdp.emit('Network.requestWillBeSent', { requestId: 'next', frameId: 'main-frame',
            type: 'Document', loaderId: 'next-loader', request: { method: 'GET', url: pageUrl } });
        }
        return evaluate(...args);
      };
    }
    assert.equal((await collector.attributeExternalImageOrbFailures()).length, 0, change);
    assert.throws(() => collector.assertEmpty('changed'), /ERR_BLOCKED_BY_ORB/, change);
    collector.stop();
  }
  checks.push('the active document and single 404 remain valid through asynchronous DOM checks');

  const noFrameTree = orbScene();
  noFrameTree.h.cdp.send = async () => ({});
  assert.equal((await noFrameTree.collector.attributeExternalImageOrbFailures()).length, 0);
  assert.throws(() => noFrameTree.collector.assertEmpty('fixture'), /ERR_BLOCKED_BY_ORB/);
  noFrameTree.collector.stop();

  const unregistered = harness('');
  unregistered.page.evaluate = async () => { throw new Error('unregistered URLs must not query the DOM'); };
  const unregisteredCollector = unregistered.api.createRuntimeErrorCollector();
  const other = { method: () => 'GET', resourceType: () => 'image',
    url: () => 'https://example.test/other.png', failure: () => ({ errorText: 'net::ERR_BLOCKED_BY_ORB' }) };
  unregistered.page.emit('request', other);
  unregistered.cdp.emit('Network.requestWillBeSent', {
    requestId: 'doc-2', type: 'Document', frameId: 'main-frame', loaderId: 'loader-x',
    request: { url: pageUrl, method: 'GET', documentURL: '' }
  });
  unregistered.cdp.emit('Network.requestWillBeSent', {
    requestId: 'req-9', type: 'Image', frameId: 'main-frame', loaderId: 'loader-x',
    request: { url: 'https://example.test/other.png', method: 'GET', documentURL: pageUrl }
  });
  unregistered.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-9', statusCode: 404 });
  unregistered.cdp.emit('Network.loadingFailed', { requestId: 'req-9', errorText: 'net::ERR_BLOCKED_BY_ORB' });
  unregistered.page.emit('requestfailed', other);
  assert.equal((await unregisteredCollector.attributeExternalImageOrbFailures()).length, 0,
    'the ORB rescue must stay limited to the registered URL');
  assert.throws(() => unregisteredCollector.assertEmpty('fixture'), /ERR_BLOCKED_BY_ORB/);
  unregisteredCollector.stop();
  checks.push('ORB evidence cannot excuse other URLs, statuses, redirects, frames, documents or DOM');

  for (const name of ['validateLinksInteractions', 'validateSearchInteraction']) {
    for (const status of [404, 503]) {
      const onLoad = async () => {
        // The real interaction collector is already observing the page.
        orbScene({ status }, h).collector.stop();
        return { status: 200 };
      };
      const h = harness(name, { validateRoute: onLoad, navigate: onLoad, skipped: [] });
      h.page.locator = () => ({ first: () => ({ count: async () => 0 }) });
      if (status === 404) {
        await h.api[name]();
        assert.equal(h.expectedRuntimeErrors.length, 1, name);
        assert.equal(h.expectedRuntimeErrors[0].evidence.status, 404);
      } else {
        await assert.rejects(h.api[name](), /ERR_BLOCKED_BY_ORB/, name);
        assert.equal(h.expectedRuntimeErrors.length, 0);
      }
      assert.equal(h.cdp.eventNames().length, 0, name);
    }
    const interaction = functions[name];
    for (const gate of interaction.matchAll(/runtimeErrors\.assertEmpty\(/g)) {
      assert.match(interaction.slice(0, gate.index), /await runtimeErrors\.attributeExternalImageOrbFailures\(\);\s*$/);
    }
    assert.match(interaction, /runtimeErrors\.assertEmpty\(/);
  }
  assert.match(functions.validateRoute, /await runtimeErrors\.attributeExternalImageOrbFailures\(\);\s*routeSnapshot = runtimeErrors\.snapshot\(\);/);
  checks.push('search and links interaction gates cannot bypass registered-URL evidence checks');
}
{
  const h = harness('');
  const abort = {
    method: 'GET', resourceType: 'image', url: 'https://example.test/hero.webp',
    errorText: 'net::ERR_ABORTED', phase: 'after-domcontentloaded', responseState: 'unknown', frameUrl: ''
  };
  const snapshot = { requestFailures: [abort], expectedErrors: [] };
  const accepted = await h.api.attributeDetachedImageAborts({
    evaluate: async () => [{ url: abort.url, references: 0, broken: 0, backgrounds: 0 }]
  }, snapshot);
  assert.equal(snapshot.requestFailures.length, 0, 'a detached image request is not a load failure');
  assert.equal(snapshot.expectedErrors[0].reason, 'image-abort-detached-element');
  assert.equal(accepted.length, 1);

  const stillReferenced = { requestFailures: [abort], expectedErrors: [] };
  await h.api.attributeDetachedImageAborts({
    evaluate: async () => [{ url: abort.url, references: 1, broken: 1, backgrounds: 0 }]
  }, stillReferenced);
  assert.equal(stillReferenced.requestFailures.length, 1, 'a live broken image must stay a failure');
  assert.equal(stillReferenced.expectedErrors.length, 0);

  const nonAbort = { requestFailures: [{ ...abort, errorText: 'net::ERR_CONNECTION_RESET' }], expectedErrors: [] };
  await h.api.attributeDetachedImageAborts({
    evaluate: async () => [{ url: abort.url, references: 0, broken: 0, backgrounds: 0 }]
  }, nonAbort);
  assert.equal(nonAbort.requestFailures.length, 1, 'only ERR_ABORTED image requests can be attributed');
  checks.push('detached image aborts are exempt only when no live element references the URL');
}
{
  const mediaUrl = 'https://example.test/upload/demo.mp4';
  const pageUrl = 'https://example.test/archives/demo';
  const mainFrame = { url: () => pageUrl };
  const beginDocument = (page) => {
    page.mainFrame = () => mainFrame;
    const item = { method: () => 'GET', resourceType: () => 'document', url: () => pageUrl,
      frame: () => mainFrame, isNavigationRequest: () => true };
    page.emit('request', item);
    page.emit('response', { request: () => item, status: () => 200, url: () => pageUrl });
    page.emit('framenavigated', mainFrame);
    page.emit('requestfinished', item);
  };
  const emitMedia = (page, { range = 'bytes=0-', status = 206, errorText = 'net::ERR_ABORTED', frame = mainFrame } = {}) => {
    const item = { method: () => 'GET', resourceType: () => 'media', url: () => mediaUrl,
      headers: () => ({ range }), frame: () => frame,
      failure: () => ({ errorText }) };
    page.emit('request', item);
    if (status != null) page.emit('response', { request: () => item, status: () => status, url: () => mediaUrl,
      headers: () => ({ 'content-range': `bytes ${range.slice(6, -1)}-524287/524288`, 'content-type': 'video/mp4' }) });
    page.emit(errorText ? 'requestfailed' : 'requestfinished', item);
    return item;
  };
  const loadedMediaPage = (loaded = 1, element = {}) => ({
    url: () => pageUrl,
    evaluate: async (_fn, targets) => targets.map((url) => {
      const matches = (element.currentSrc || mediaUrl) === url ? 1 : 0;
      return {
        url, references: matches, loaded: matches ? loaded : 0,
        elements: matches
          ? [{ tag: 'video', currentSrc: element.currentSrc || mediaUrl, readyState: 4, networkState: 1,
            duration: 16.68, error: null, ...element }]
          : []
      };
    })
  });
  const h = harness('');
  const collector = h.api.createRuntimeErrorCollector();
  beginDocument(h.page);
  emitMedia(h.page);
  h.page.emit('framenavigated', mainFrame); // same-document history update
  emitMedia(h.page, { range: 'bytes=131072-' });
  emitMedia(h.page); // a later zero-offset re-fetch is a duplicate, not a load cancel
  const snapshot = collector.snapshot();
  const accepted = await h.api.attributeLoadedMediaAborts(loadedMediaPage(), snapshot);
  assert.equal(accepted.length, 2, 'initial load and continuation ranges belong to the loaded element');
  assert.deepEqual(Array.from(accepted, (entry) => entry.rangeStart), [0, 131072]);
  assert.equal(snapshot.requestFailures.length, 1, 'a later zero-offset re-fetch must stay a failure');
  assert.match(snapshot.requestFailures[0].url, /demo\.mp4$/);
  assert.deepEqual(Array.from(snapshot.expectedErrors, (entry) => entry.reason),
    ['media-abort-loaded-element', 'media-abort-loaded-element']);
  assert.equal(snapshot.expectedErrors[0].value.errorText, 'net::ERR_ABORTED', 'the original failure text is retained');
  assert.equal(snapshot.expectedErrors[0].evidence.loaded, 1);
  collector.stop();
  checks.push('a loaded media element attributes its own range cancellations and keeps a duplicate re-fetch visible');

  const later = harness('');
  const laterCollector = later.api.createRuntimeErrorCollector();
  beginDocument(later.page);
  emitMedia(later.page, { errorText: '' });
  emitMedia(later.page);
  emitMedia(later.page, { frame: { url: () => pageUrl } });
  const duplicateSnapshot = laterCollector.snapshot();
  assert.equal((await later.api.attributeLoadedMediaAborts(loadedMediaPage(), duplicateSnapshot)).length, 0);
  assert.equal(duplicateSnapshot.requestFailures.length, 2, 'a retry after completion and a matching iframe both remain visible');
  laterCollector.stop();

  const failure = {
    method: 'GET', resourceType: 'media', url: mediaUrl, errorText: 'net::ERR_ABORTED',
    phase: 'before-domcontentloaded', responseState: 'observed', responseStatus: 206,
    rangeHeader: 'bytes=0-', contentRange: 'bytes 0-524287/524288', contentType: 'video/mp4', frameUrl: pageUrl,
    mediaDocument: 2, mediaRangeReplay: false
  };
  const negative = async (page, override, message) => {
    const target = { requestFailures: [{ ...failure, ...override }], expectedErrors: [], mediaDocument: 2 };
    await h.api.attributeLoadedMediaAborts(page, target);
    assert.equal(target.requestFailures.length, 1, message);
    assert.equal(target.expectedErrors.length, 0, message);
  };
  await negative(loadedMediaPage(0), {}, 'an element without loaded data keeps the abort visible');
  await negative(loadedMediaPage(0, { error: 4 }), {}, 'a failed element keeps the abort visible');
  await negative(loadedMediaPage(1, { currentSrc: 'https://example.test/upload/other.mp4' }), {},
    'a different currentSrc keeps the abort visible');
  await negative(loadedMediaPage(), { responseStatus: null, responseState: 'unknown' }, 'no successful response keeps the abort visible');
  await negative(loadedMediaPage(), { responseStatus: 200 }, 'an ordinary response without partial content keeps the abort visible');
  await negative(loadedMediaPage(), { responseStatus: 500 }, 'a failed HTTP response keeps the abort visible');
  await negative(loadedMediaPage(), { rangeHeader: '' }, 'the request must include a range');
  await negative(loadedMediaPage(), { contentRange: 'bytes 14-524287/524288' }, 'the response must start at the requested offset');
  await negative(loadedMediaPage(), { contentType: 'text/html' }, 'the response must be media');
  await negative(loadedMediaPage(), { errorText: 'net::ERR_CONNECTION_RESET' }, 'only ERR_ABORTED can be attributed');
  await negative(loadedMediaPage(), { frameUrl: 'https://example.test/archives/previous' }, 'a previous document keeps the abort visible');
  await negative(loadedMediaPage(), { mediaDocument: 1 }, 'a previous load of the same URL keeps the abort visible');
  await negative(loadedMediaPage(), { url: 'https://cdn.example.net/upload/demo.mp4' }, 'a cross-origin media request keeps the abort visible');
  checks.push('media abort attribution rejects unloaded, failed, duplicate, old-document and cross-origin requests');
}
{
  const h = harness('');
  const main = { url: () => 'https://example.test/links' };
  h.page.mainFrame = () => main;
  const music = () => ({
    url: () => 'https://example.test/music?preview=private#state',
    parentFrame: () => main, isDetached: () => false
  });
  const owner = music();
  const collector = h.api.createRuntimeErrorCollector();
  function begin(frame, url = 'https://api.amll.dev/v1/lyrics/get?ref=private') {
    const req = {
      ...request(url, 'net::ERR_ABORTED'), resourceType: () => 'fetch', frame: () => frame
    };
    h.page.emit('request', req);
    return req;
  }
  function respond(req, status) {
    h.page.emit('response', { request: () => req, status: () => status, url: req.url });
    h.page.emit('requestfinished', req);
  }
  respond(begin(owner), 404);
  const samePage = begin(owner, 'https://example.test/music/v1/search/qq?keyword=private');
  h.page.emit('framenavigated', main); // a history change, no document request
  h.page.emit('requestfailed', samePage);
  const old = begin(owner);
  const doc = { ...request(main.url()), resourceType: () => 'document', frame: () => main, isNavigationRequest: () => true };
  h.page.emit('request', doc);
  respond(doc, 200);
  h.page.emit('framenavigated', main);
  owner.isDetached = () => true;
  h.page.emit('requestfailed', old);
  respond(begin(music(), 'https://example.test/music/v1/lyrics/sample?view=private'), 502);
  respond(begin(main, 'https://api.amll.dev/v1/lyrics/get'), 404);
  respond(begin({ ...music(), url: () => 'https://other.test/music' }, 'https://api.amll.dev/v1/lyrics/get'), 404);
  const s = collector.snapshot();
  assert.equal(s.responseErrors.length, 4);
  assert.equal(s.requestFailures.length, 2);
  assert.equal(s.expectedErrors.length, 0);
  assert.deepEqual(Array.from(s.responseErrors, x => x.playerFrame?.id), [1, 2, undefined, undefined]);
  assert.equal(s.responseErrors[0].frameUrl, 'https://example.test/music');
  assert.equal(s.responseErrors[1].status, 502);
  assert.equal(s.requestFailures[0].playerFrame.navigationStarted, false);
  assert.equal(s.requestFailures[0].playerFrame.detached, false);
  assert.equal(s.requestFailures[1].playerFrame.id, 1);
  assert.equal(s.requestFailures[1].playerFrame.navigationStarted, true);
  assert.equal(s.requestFailures[1].playerFrame.detached, true);
  assert.doesNotMatch(JSON.stringify(s), /private/);
  assert.throws(() => collector.assertEmpty('playback'), /ERR_ABORTED.*HTTP 404.*HTTP 502/);
  collector.stop();
  checks.push('player frame evidence separates document replacement from same-page aborts without exempting any errors');
}
{
  const musicRequest = (url, { resourceType = 'fetch', frameUrl = 'https://example.test/music', errorText = '' } = {}) => ({
    method: () => 'GET', resourceType: () => resourceType, url: () => url,
    frame: () => ({ url: () => frameUrl }), failure: () => ({ errorText })
  });
  const h = harness('');
  const collector = h.api.createRuntimeErrorCollector();
  const play = musicRequest('https://example.test/music/v1/play/track1?quality=exhigh', { errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', play); h.page.emit('requestfailed', play);
  let snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 0);
  assert.equal(snapshot.expectedErrors[0].reason, 'plugin-music-autoplay-abort');
  assert.equal(snapshot.expectedErrors[0].value.phase, 'before-domcontentloaded');
  assert.equal(snapshot.expectedErrors[0].value.frameUrl, 'https://example.test/music');

  const replayPath = 'https://example.test/music/v1/play/track2';
  const first = musicRequest(replayPath);
  h.page.emit('request', first); h.page.emit('requestfinished', first);
  const replay = musicRequest(replayPath, { errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', replay); h.page.emit('requestfailed', replay);
  snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 1, 'an aborted replay must stay an explicit failure');
  assert.match(snapshot.requestFailures[0].url, /track2/);

  const observed = musicRequest('https://example.test/music/v1/play/track3', { errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', observed);
  h.page.emit('response', { request: () => observed, status: () => 200, url: observed.url });
  h.page.emit('requestfailed', observed);
  assert.equal(collector.snapshot().requestFailures.length, 2, 'an abort after a response is not an autoplay cancellation');

  const outside = musicRequest('https://example.test/music/v1/play/track4', { frameUrl: 'https://example.test/archives', errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', outside); h.page.emit('requestfailed', outside);
  assert.equal(collector.snapshot().requestFailures.length, 3, 'non-plugin frames must not inherit the music exemption');

  const media = musicRequest('https://m701.music.126.net/a/b/track.mp3?token=one', { resourceType: 'media', errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', media); h.page.emit('requestfailed', media);
  snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 3);
  assert.equal(snapshot.expectedErrors.at(-1).reason, 'plugin-music-autoplay-abort');

  // A CDN media response is often cut when the player switches tracks; the
  // plugin frame plus no completed request for that track explains it.
  const mediaSwitched = musicRequest('https://m702.music.126.net/a/b/other-track.mp3?token=two', { resourceType: 'media', errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', mediaSwitched);
  h.page.emit('response', { request: () => mediaSwitched, status: () => 206, url: mediaSwitched.url });
  h.page.emit('requestfailed', mediaSwitched);
  snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 3, 'a switched media stream stays attributable');
  assert.equal(snapshot.expectedErrors.at(-1).reason, 'plugin-music-autoplay-abort');

  const lyrics = musicRequest('https://example.test/music/v1/lyrics/track9', { errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', lyrics); h.page.emit('requestfailed', lyrics);
  snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 3, 'plugin lyric fetches are cancelled with the player');
  assert.equal(snapshot.expectedErrors.at(-1).reason, 'plugin-music-autoplay-abort');

  const search = musicRequest('https://example.test/music/v1/search/qq', { errorText: 'net::ERR_ABORTED' });
  const mainFrame = { url: () => 'https://example.test/links' };
  h.page.mainFrame = () => mainFrame;
  const musicFrame = { url: () => 'https://example.test/music', parentFrame: () => mainFrame, isDetached: () => false };
  const navSearch = { ...search, frame: () => musicFrame };
  h.page.emit('request', navSearch);
  h.page.emit('requestfinished', navSearch);
  const navSearchRepeat = { ...search, frame: () => musicFrame };
  h.page.emit('request', navSearchRepeat);
  const navDoc = { ...request('https://example.test/links?view=board'), resourceType: () => 'document', frame: () => mainFrame, isNavigationRequest: () => true };
  h.page.emit('request', navDoc);
  h.page.emit('requestfailed', navSearchRepeat);
  snapshot = collector.snapshot();
  assert.equal(snapshot.requestFailures.length, 3, 'navigation-aborted plugin search fetches are attributable even across documents');
  assert.equal(snapshot.expectedErrors.at(-1).reason, 'plugin-music-autoplay-abort');

  const mediaReplayPath = 'https://m703.music.126.net/a/b/replay.mp3';
  const mediaFirst = musicRequest(mediaReplayPath, { resourceType: 'media' });
  h.page.emit('request', mediaFirst); h.page.emit('requestfinished', mediaFirst);
  const mediaReplay = musicRequest('https://m704.music.126.net/a/b/replay.mp3?credential=refreshed', { resourceType: 'media', errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', mediaReplay); h.page.emit('requestfailed', mediaReplay);
  assert.equal(collector.snapshot().requestFailures.length, 4, 'an aborted media replay must stay an explicit failure');

  const retry = musicRequest('https://example.test/music/v1/play/track1?quality=standard', { errorText: 'net::ERR_ABORTED' });
  h.page.emit('request', retry); h.page.emit('requestfailed', retry);
  assert.equal(collector.snapshot().requestFailures.length, 5, 'a retry must stay explicit after an initial aborted play request');
  collector.stop();
  checks.push('music aborts are attributed to the plugin frame; replays and play requests past response stay explicit');
}
{
  const timers = new Map();
  const h = harness(null, {
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  });
  const main = { url: () => 'https://example.test/links' };
  h.page.mainFrame = () => main;
  const images = h.api.createRuntimeErrorCollector();
  const image = (frame = main) => ({
    ...request('https://avatars.test/icon.png', 'net::ERR_ABORTED'),
    frame: () => frame, resourceType: () => 'image'
  });
  const counts = () => ['requestfinished', 'requestfailed'].map(name => h.page.listenerCount(name));
  const before = counts();
  h.page.emit('request', image({ url: () => 'https://example.test/music' }));
  h.page.emit('request', request('https://example.test/other.js'));
  await images.waitForMainFrameImages();
  assert.equal(timers.size, 0);
  assert.deepEqual(counts(), before);

  const first = image(), second = image();
  h.page.emit('request', first);
  h.page.emit('request', second);
  let done = false;
  const wait = images.waitForMainFrameImages().then(() => { done = true; });
  h.page.emit('requestfinished', first);
  await Promise.resolve();
  assert.equal(done, false, 'one matching URL cannot settle two different requests');
  assert.deepEqual([...timers.values()], [5500]);
  h.page.emit('requestfailed', second);
  await wait;
  assert.equal(images.snapshot().requestFailures.length, 1);
  assert.throws(() => images.assertEmpty('links'), /ERR_ABORTED/);
  assert.deepEqual(counts(), before);
  assert.equal(timers.size, 0);
  h.page.emit('request', image());
  const stalled = images.waitForMainFrameImages();
  for (const expire of timers.keys()) expire();
  await assert.rejects(stalled, /图片请求超时/);
  assert.deepEqual(counts(), before);
  assert.equal(timers.size, 0);
  images.stop();
  assert.match(functions.validateLinksInteractions, /await runtimeErrors\.waitForMainFrameImages\(\);\s*await runtimeErrors\.attributeExternalImageOrbFailures\(\);\s*await page\.goto\(/);
  assert.match(functions.validateLinksInteractions, /await runtimeErrors\.waitForMainFrameImages\(\);\s*await runtimeErrors\.attributeExternalImageOrbFailures\(\);\s*await page\.reload\(/);
  checks.push('deliberate Links document replacements wait for pending main-frame images and retain failures');
}
{
  const boardCommentsBlock = section('    const boardCommentsTimeout = 5_500;', '    const boardButton', interactionsSource);
  // A virtual page: each locator reads the DOM snapshot at the current
  // virtual time and waitFor polls forward until the state holds or the
  // bounded timeout expires, like Playwright but without real sleeps.
  const boardComments = (timeline) => {
    const waits = [];
    let clock = 0;
    const frame = () => timeline.reduce((found, entry) => (entry.at <= clock ? entry : found), timeline[0]);
    const present = (key) => frame().present.includes(key);
    const selectorKey = new Map([
      ['#view-board #links-comments', 'container'],
      ['#view-board comment-widget', 'widget'],
      ['comment-widget', 'widget'],
      ['comment-list', 'list'],
      ['comment-list loading-block', 'loading'],
      ['loading-block', 'loading'],
      ['comment-editor', 'editor'],
      ['comment-editor [contenteditable]', 'editable'],
      ['[contenteditable]', 'editable']
    ]);
    const locator = (selector) => {
      const key = selectorKey.get(selector);
      assert.ok(key, `unexpected board comment selector: ${selector}`);
      return {
        first: () => locator(selector),
        locator: (child) => locator(child),
        count: async () => (present(key) ? 1 : 0),
        waitFor: async ({ state: waitState, timeout }) => {
          waits.push({ key, state: waitState, timeout });
          const reached = () => {
            if (waitState === 'attached' || waitState === 'visible') return present(key);
            if (waitState === 'hidden' || waitState === 'detached') return !present(key);
            throw new Error(`unexpected board comment wait state: ${waitState}`);
          };
          const deadline = clock + timeout;
          while (!reached()) {
            if (clock >= deadline) {
              throw new Error(`locator.waitFor: Timeout ${timeout}ms exceeded for ${key} to be ${waitState}`);
            }
            clock = Math.min(clock + 50, deadline);
          }
        }
      };
    };
    const page = { locator };
    return {
      waits,
      phase: () => frame().phase,
      run: vm.runInNewContext(`${boardCommentsBlock}\nwaitForMountedBoardComments`, { page })
    };
  };

  const disabled = boardComments([{ at: 0, phase: 'disabled', present: [] }]);
  await disabled.run();
  assert.deepEqual(disabled.waits, [], 'a board without a comment component must not wait');

  const ready = boardComments([{ at: 0, phase: 'ready',
    present: ['container', 'widget', 'list', 'editor', 'editable'] }]);
  await ready.run();
  assert.deepEqual(ready.waits, [
    { key: 'widget', state: 'attached', timeout: 5500 },
    { key: 'list', state: 'attached', timeout: 5500 },
    { key: 'loading', state: 'hidden', timeout: 5500 },
    { key: 'editable', state: 'visible', timeout: 5500 }
  ], 'the mounted widget, list host and optional editor are awaited with explicit bounded timeouts');

  // The real board keeps <comment-editor-skeleton> only until the widget
  // initializes; the list and editor host mount later, the list leaves
  // loading, and the editor finally swaps its skeleton for [contenteditable].
  // A readiness check that inspects the absent loading block first would
  // resolve during the initial skeleton.
  const lateMount = boardComments([
    { at: 0, phase: 'skeleton', present: ['container', 'widget'] },
    { at: 250, phase: 'mounted', present: ['container', 'widget', 'list', 'loading', 'editor'] },
    { at: 400, phase: 'list-settled', present: ['container', 'widget', 'list', 'editor'] },
    { at: 550, phase: 'ready', present: ['container', 'widget', 'list', 'editor', 'editable'] }
  ]);
  await lateMount.run();
  assert.deepEqual(lateMount.waits.map(({ key, state }) => `${key}:${state}`),
    ['widget:attached', 'list:attached', 'loading:hidden', 'editable:visible'],
    'the initial editor skeleton is not mistaken for a mounted list or a ready editor');
  assert.equal(lateMount.phase(), 'ready',
    'readiness must advance through the late list mount and editor hydration');

  const readOnly = boardComments([
    { at: 0, phase: 'skeleton', present: ['container', 'widget'] },
    { at: 200, phase: 'ready', present: ['container', 'widget', 'list'] }
  ]);
  await readOnly.run();
  assert.deepEqual(readOnly.waits.map(({ key }) => key), ['widget', 'list', 'loading'],
    'a non-commentable board must not wait for an editor that is not rendered');
  assert.equal(readOnly.phase(), 'ready');

  const empty = boardComments([
    { at: 0, phase: 'skeleton', present: ['container', 'widget'] },
    { at: 200, phase: 'ready', present: ['container', 'widget', 'list', 'editor', 'editable'] }
  ]);
  await empty.run();
  assert.deepEqual(empty.waits.map(({ key, state }) => `${key}:${state}`),
    ['widget:attached', 'list:attached', 'loading:hidden', 'editable:visible'],
    'an empty list still waits for the editor and treats an absent loading block as settled');

  const neverListed = boardComments([{ at: 0, phase: 'skeleton', present: ['container', 'widget'] }]);
  await assert.rejects(neverListed.run(), /Timeout 5500ms exceeded/,
    'a widget stuck on its initial skeleton must fail instead of reporting ready');
  assert.deepEqual(neverListed.waits.map(({ key }) => key), ['widget', 'list'],
    'the readiness wait must require the real list, not an absent loading block');
  assert.equal(neverListed.phase(), 'skeleton');

  const loadingForever = boardComments([{ at: 0, phase: 'loading',
    present: ['container', 'widget', 'list', 'loading'] }]);
  await assert.rejects(loadingForever.run(), /Timeout 5500ms exceeded/,
    'a comment list that never leaves loading must remain an explicit failure');

  const editorStuck = boardComments([{ at: 0, phase: 'editor-skeleton',
    present: ['container', 'widget', 'list', 'editor'] }]);
  await assert.rejects(editorStuck.run(), /Timeout 5500ms exceeded/,
    'an editor host with no visible editable area must remain an explicit failure');

  const unmounted = boardComments([{ at: 0, phase: 'missing', present: ['container'] }]);
  await assert.rejects(unmounted.run(), /Timeout 5500ms exceeded/);
  assert.deepEqual(unmounted.waits.map(({ key }) => key), ['widget'],
    'a widget that never mounts fails instead of being skipped');
  checks.push('board reload waits for the real list mount and optional editor hydration, with bounded timeouts');
}
{
  // /steam can re-request the registered author logo while the first 404+ORB is
  // still being degraded, so the card looks healthy when attribution runs.
  // Only that exact overlap may wait, and only the unchanged collector decides.
  const icon = 'https://liyinwaihe.com/wp-content/uploads/2025/11/cropped-lywh-32x32.png';
  const pageUrl = 'https://example.test/steam';
  const route = { target: '/steam', expectedAppId: 'steam',
    expectedPageMode: 'browser-steam', expectedWindowVariant: 'desktop' };
  const orbRoute = ({ redraw = 'pending', degrade = true } = {}) => {
    const waits = [];
    const cardImages = [];
    const document = { querySelectorAll: () => cardImages };
    let h;
    const navigate = async () => {
      h.cdp.emit('Network.requestWillBeSent', { requestId: 'doc-1', type: 'Document',
        frameId: 'main-frame', loaderId: 'loader-current',
        documentURL: pageUrl, request: { url: pageUrl, method: 'GET', documentURL: pageUrl } });
      const blocked = { method: () => 'GET', resourceType: () => 'image', url: () => icon,
        failure: () => ({ errorText: 'net::ERR_BLOCKED_BY_ORB' }) };
      h.page.emit('request', blocked);
      h.cdp.emit('Network.requestWillBeSent', { requestId: 'req-1', type: 'Image',
        frameId: 'main-frame', loaderId: 'loader-current', documentURL: pageUrl,
        request: { url: icon, method: 'GET', documentURL: pageUrl } });
      h.cdp.emit('Network.responseReceivedExtraInfo', { requestId: 'req-1', statusCode: 404 });
      h.cdp.emit('Network.loadingFailed', { requestId: 'req-1', errorText: 'net::ERR_BLOCKED_BY_ORB' });
      h.page.emit('requestfailed', blocked);
      if (redraw === 'pending') {
        h.page.emit('request', { method: () => 'GET', resourceType: () => 'image', url: () => icon });
        h.cdp.emit('Network.requestWillBeSent', { requestId: 'req-2', type: 'Image',
          frameId: 'main-frame', loaderId: 'loader-current', documentURL: pageUrl,
          request: { url: icon, method: 'GET', documentURL: pageUrl } });
      }
      if (redraw === 'unrelated') {
        h.page.emit('request', { method: () => 'GET', resourceType: () => 'image',
          url: () => 'https://cdn.example.net/other-logo.png' });
        h.page.emit('request', { method: () => 'GET', resourceType: () => 'script',
          url: () => 'https://example.test/theme.js' });
      }
      if (degrade) cardImages.push({ currentSrc: icon, src: icon, getAttribute: () => icon,
        naturalWidth: 0, matches: (selector) => selector === '.is-broken[hidden]' });
      return { status: 200, waitUntil: 'commit', usedFallback: false, domContentLoaded: true,
        documentReadyState: 'complete',
        shellState: { appId: 'steam', pageMode: 'browser-steam', windowVariant: 'desktop', mainLoaded: true } };
    };
    h = harness('validateRoute', { navigate, document });
    h.cdp.send = async (method) => (method === 'Page.getFrameTree'
      ? { frameTree: { frame: { id: 'main-frame', loaderId: 'loader-current' } } } : {});
    h.page.locator = () => ({ count: async () => 1 });
    h.page.evaluate = async (fn, arg) => (String(fn).includes('fallbackMarkers')
      ? arg.targets.map((url) => ({ url, cardCount: 1, linksRootCount: 0, matchingImages: 1,
        insideCard: 1, insideLinks: 0, fallbackMarkers: 1 }))
      : arg.targets.map((url) => ({ url, degraded: degrade ? 1 : 0, failed: degrade ? 1 : 0 })));
    h.page.waitForFunction = async (predicate, arg, options) => {
      const boundPredicate = (...args) => {
        const prev = globalThis.document;
        globalThis.document = document;
        try { return predicate(...args); } finally { globalThis.document = prev; }
      };
      waits.push({ predicate: boundPredicate, arg, options });
    };
    return { h, waits, cardImages };
  };

  const redrawn = orbRoute();
  const accepted = await redrawn.h.api.validateRoute(route);
  assert.equal(redrawn.waits.length, 1, 'one bounded wait for the redrawn card image, not a fixed sleep');
  assert.deepEqual(JSON.parse(JSON.stringify(redrawn.waits[0].arg)), { urls: [icon],
    cardSelector: 'article.desktop-widget-card.widget--plugin-links-feed' });
  assert.deepEqual(JSON.parse(JSON.stringify(redrawn.waits[0].options)), { timeout: 2000, polling: 'raf' },
    'the wait is short and never depends on whole-page network idle');
  const waitPredicate = redrawn.waits[0].predicate;
  assert.equal(waitPredicate({ urls: [icon], cardSelector: 'card' }), true);
  assert.equal(accepted.requestFailures.length, 0, 'the collector, not the wait, still attributes the block');
  assert.equal(accepted.expectedErrors[0].reason, 'plugin-links-feed-author-logo');
  assert.equal(accepted.expectedErrors[0].evidence.requestId, 'req-1',
    'the pending redraw cannot claim the original 404 evidence');
  assert.equal(accepted.pageErrors.length, 0);

  const settled = orbRoute({ redraw: 'unrelated' });
  settled.h.page.waitForFunction = async () => { throw new Error('an unrelated page must not wait'); };
  const noOverlap = await settled.h.api.validateRoute(route);
  assert.equal(noOverlap.expectedErrors[0].reason, 'plugin-links-feed-author-logo',
    'without the same-URL overlap no browser wait is added and attribution is unchanged');

  const late = orbRoute({ degrade: false });
  let lateWaits = 0;
  late.cardImages.push({ currentSrc: icon, src: icon, getAttribute: () => icon,
    naturalWidth: 32, matches: () => false });
  late.h.page.waitForFunction = async (predicate, arg) => {
    lateWaits += 1;
    assert.equal(predicate(arg), false, 'a healthy card image must keep the wait open');
    throw Object.assign(new Error('page.waitForFunction: Timeout 2000ms exceeded'), { name: 'TimeoutError' });
  };
  await assert.rejects(late.h.api.validateRoute(route), /net::ERR_BLOCKED_BY_ORB/,
    'a bounded wait timing out must not swallow the original ORB failure');
  assert.equal(lateWaits, 1, 'the bounded wait was attempted once before the unchanged gate');

  const interrupted = orbRoute();
  const interruptedError = new Error('page.waitForFunction: Target page has been closed');
  interrupted.h.page.waitForFunction = async () => { throw interruptedError; };
  await assert.rejects(interrupted.h.api.validateRoute(route), (error) => error === interruptedError,
    'even a confirmed avatar failure cannot mask a browser error during the wait');

  redrawn.cardImages.length = 0;
  assert.equal(waitPredicate({ urls: [icon], cardSelector: 'card' }), true,
    'a card image removed by the redraw settles the wait');
  redrawn.cardImages.push({ currentSrc: icon, src: icon, getAttribute: () => icon,
    naturalWidth: 0, matches: () => false });
  assert.equal(waitPredicate({ urls: [icon], cardSelector: 'card' }), false,
    'an image whose fallback class has not landed yet is never declared settled');
  checks.push('a redrawn registered ORB card image gets one bounded wait; attribution and failures stay unchanged');
}
assert.equal((source.match(/await recordCaseFailure\(/g) || []).length, 5, 'every route/interaction catch must append a failed case');
assert.match(section('if (failures.length) {', "console.log(`Playwright smoke 通过"), /process\.exitCode = 1/);
checks.push('all five failure report sites retain the existing nonzero exit gate');
console.log(`smoke failure reporting passed: ${checks.length} cases`);
checks.forEach((check) => console.log(`- ${check}`));
