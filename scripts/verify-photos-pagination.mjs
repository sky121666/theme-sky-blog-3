import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readPhotosTemplateSource } from './lib/photos-template-source.mjs';
import { registerPhotosExplorer } from '../src/apps/photos/runtime/explorer.js';

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function classList(initial = []) {
  const values = new Set(initial);
  return {
    add: (...names) => names.forEach((name) => values.add(name)),
    remove: (...names) => names.forEach((name) => values.delete(name)),
    contains: (name) => values.has(name)
  };
}

function button() {
  const listeners = new Set();
  return {
    addEventListener(_name, listener) { listeners.add(listener); },
    removeEventListener(_name, listener) { listeners.delete(listener); },
    click() { listeners.forEach((listener) => listener()); },
    listenerCount: () => listeners.size
  };
}

function createFixture(nextUrl = 'http://theme.test/photos/page/2') {
  const next = {
    href: nextUrl,
    removed: false,
    remove() { this.removed = true; }
  };
  const spinner = { classList: classList(['hidden']) };
  const noMore = { classList: classList(['hidden']) };
  const error = { classList: classList(['hidden']) };
  const errorText = { textContent: '' };
  const retry = button();
  const sentinel = {};
  const nodes = new Map([
    ['#next-page-url', next],
    ['#photos-loading-spinner', spinner],
    ['#photos-no-more', noMore],
    ['#photos-load-error', error],
    ['[data-photos-load-error-text]', errorText],
    ['[data-photos-retry]', retry],
    ['.photos-scroll-sentinel', sentinel]
  ]);
  const root = {
    isConnected: true,
    querySelector: (selector) => nodes.get(selector) || null
  };
  return { root, next, spinner, noMore, error, errorText, retry, sentinel };
}

let explorerFactory;
registerPhotosExplorer({
  data(name, factory) {
    assert.equal(name, 'photosExplorer');
    explorerFactory = factory;
  }
});
assert.equal(typeof explorerFactory, 'function', 'Photos explorer should register an Alpine factory');

const previousWindow = globalThis.window;
const previousDocument = globalThis.document;
const previousFetch = globalThis.fetch;
const previousDomParser = globalThis.DOMParser;
const previousIntersectionObserver = globalThis.IntersectionObserver;

const observers = [];
const windowListeners = new Map();
globalThis.window = {
  location: {
    origin: 'http://theme.test',
    href: 'http://theme.test/photos',
    pathname: '/photos',
    search: ''
  },
  addEventListener(type, listener) {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set());
    windowListeners.get(type).add(listener);
  },
  removeEventListener(type, listener) {
    windowListeners.get(type)?.delete(listener);
  },
};
globalThis.document = { body: { dataset: {}, style: {} } };
globalThis.IntersectionObserver = class {
  constructor(callback) {
    this.callback = callback;
    this.observed = new Set();
    this.unobserved = new Set();
    this.disconnected = false;
    observers.push(this);
  }
  observe(node) { this.observed.add(node); }
  unobserve(node) { this.unobserved.add(node); this.observed.delete(node); }
  disconnect() { this.disconnected = true; this.observed.clear(); }
};

function createExplorer(fixture) {
  const explorer = explorerFactory();
  explorer.$el = fixture.root;
  explorer._showLoadingSkeletons = () => {};
  explorer._clearLoadingSkeletons = () => {};
  explorer._appendNewCards = () => {};
  explorer._initInfiniteScroll();
  return explorer;
}

function installParsedPage({ cards = [{}], nextUrl = '' } = {}) {
  globalThis.DOMParser = class {
    parseFromString() {
      const responseRoot = {
        querySelectorAll: (selector) => selector === '.photo-card' ? cards : [],
        querySelector: (selector) => selector === '#next-page-url' && nextUrl
          ? { href: nextUrl }
          : null
      };
      return {
        querySelector: (selector) => selector === '[data-app-root="photos"]' ? responseRoot : null
      };
    }
  };
}

try {
  const lifecycleFixture = createFixture();
  const lifecycleExplorer = explorerFactory();
  lifecycleExplorer.$el = lifecycleFixture.root;
  lifecycleExplorer.restorePreferences = () => {};
  lifecycleExplorer._isCompactSurface = () => false;
  lifecycleExplorer.syncEffectiveColCount = () => {};
  lifecycleExplorer.isDetailView = () => false;
  lifecycleExplorer._clearLoadingSkeletons = () => {};
  let deferredInit = null;
  let lateInstallCount = 0;
  lifecycleExplorer.$nextTick = (callback) => {
    deferredInit = callback;
  };
  lifecycleExplorer._installSurfaceControls = () => { lateInstallCount += 1; };
  lifecycleExplorer._captureInitialCards = () => { lateInstallCount += 1; };
  lifecycleExplorer.renderLayout = () => { lateInstallCount += 1; };
  lifecycleExplorer.syncChromeControls = () => { lateInstallCount += 1; };
  lifecycleExplorer._installResizeHandler = () => { lateInstallCount += 1; };
  lifecycleExplorer._initInfiniteScroll = () => { lateInstallCount += 1; };
  lifecycleExplorer.init();
  assert.equal(typeof deferredInit, 'function', 'init should schedule its DOM installation work');
  lifecycleExplorer.destroy();
  lifecycleFixture.root.isConnected = false;
  deferredInit();
  assert.equal(lateInstallCount, 0, 'a nextTick callback completed after destroy must not reinstall observers or listeners');

  const reinitFixture = createFixture();
  const reinitExplorer = createExplorer(reinitFixture);
  const firstObserver = observers.at(-1);
  assert.equal(reinitFixture.retry.listenerCount(), 1, 'initial pagination should bind one retry listener');
  const initialQuerySelector = reinitFixture.root.querySelector;
  reinitFixture.root.querySelector = (selector) => (
    selector === '#next-page-url' ? null : initialQuerySelector(selector)
  );
  reinitExplorer._initInfiniteScroll();
  assert.equal(firstObserver.disconnected, true, 'reinitialization should disconnect the previous pagination observer');
  assert.equal(reinitFixture.retry.listenerCount(), 0, 'reinitialization should remove the previous retry listener before an early return');
  assert.equal(reinitExplorer._paginationLoadMore, null, 'an early-return reinitialization must not retain the old load callback');

  for (const [status, body, type] of [
    [204, '', 'text/html'], [206, '<html><body>partial', 'text/html'],
    [200, '<html><body>first row only', 'text/html'],
    [200, '<html><body></body></html>', 'text/plain']
  ]) {
    const partialFixture = createFixture();
    const partialExplorer = createExplorer(partialFixture);
    let appended = 0;
    partialExplorer._appendNewCards = () => { appended++; };
    globalThis.fetch = async () => ({ ok: true, status, headers: new Headers({ 'Content-Type': type }), text: async () => body });
    installParsedPage({ cards: [{ id: 'partial' }] });
    await partialExplorer._paginationLoadMore();
    assert.equal(appended, 0, `HTTP ${status} must not append a partial photo page`);
    assert.equal(partialFixture.next.removed, false, 'partial data must preserve the retry URL');
    assert.equal(partialFixture.error.classList.contains('hidden'), false);
    assert.equal(partialFixture.noMore.classList.contains('hidden'), true);
    partialExplorer.destroy();
  }

  const retryFixture = createFixture();
  const retryExplorer = createExplorer(retryFixture);
  let appended = 0;
  retryExplorer._appendNewCards = (cards) => { appended += cards.length; };
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    if (fetchCount === 1) return { ok: false, status: 503 };
    return { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }), text: async () => '<!doctype html><html><head></head><body></body></html>' };
  };
  installParsedPage({ cards: [{ id: 'page-2-card' }] });

  await retryExplorer._paginationLoadMore();
  assert.equal(retryFixture.error.classList.contains('hidden'), false, 'HTTP failure should expose a retryable error');
  assert.equal(retryFixture.noMore.classList.contains('hidden'), true, 'HTTP failure must not be treated as end of data');
  assert.equal(retryFixture.next.removed, false, 'failed pagination should retain the next-page URL');
  assert.ok(observers.at(-1).unobserved.has(retryFixture.sentinel), 'failure should pause automatic retries');
  assert.equal(retryFixture.retry.listenerCount(), 1, 'the visible retry action should be bound once');

  await retryExplorer._paginationLoadMore();
  assert.equal(appended, 1, 'a manual retry should append the recovered page once');
  assert.equal(retryFixture.next.removed, true, 'the final successful page should remove the next URL');
  assert.equal(retryFixture.noMore.classList.contains('hidden'), false, 'the final successful page should show the end marker');

  const redirectedFixture = createFixture();
  const redirectedExplorer = createExplorer(redirectedFixture);
  globalThis.fetch = async () => ({
    ok: true,
    redirected: true,
    status: 200, headers: new Headers({ 'Content-Type': 'text/html' }),
    text: async () => '<!doctype html><html><head></head><body></body></html>'
  });
  await redirectedExplorer._paginationLoadMore();
  assert.equal(redirectedFixture.error.classList.contains('hidden'), false, 'a redirected page response must remain retryable');
  assert.equal(redirectedFixture.noMore.classList.contains('hidden'), true, 'a redirected page response must not be treated as end of data');
  assert.equal(redirectedFixture.next.removed, false, 'a redirected page response must retain the next-page URL');

  const malformedFixture = createFixture();
  const malformedExplorer = createExplorer(malformedFixture);
  globalThis.fetch = async () => ({
    ok: true,
    redirected: false,
    status: 200, headers: new Headers({ 'Content-Type': 'text/html' }),
    text: async () => '<!doctype html><html><head></head><body></body></html>'
  });
  globalThis.DOMParser = class {
    parseFromString() {
      return { querySelector: () => null };
    }
  };
  await malformedExplorer._paginationLoadMore();
  assert.equal(malformedFixture.error.classList.contains('hidden'), false, 'a response without the Photos app root must remain retryable');
  assert.equal(malformedFixture.noMore.classList.contains('hidden'), true, 'a malformed page response must not be treated as end of data');
  assert.equal(malformedFixture.next.removed, false, 'a malformed page response must retain the next-page URL');

  const repeatedFixture = createFixture();
  const repeatedExplorer = createExplorer(repeatedFixture);
  let repeatedAppend = 0;
  repeatedExplorer._appendNewCards = () => { repeatedAppend += 1; };
  globalThis.fetch = async () => ({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }), text: async () => '<!doctype html><html><head></head><body></body></html>' });
  installParsedPage({ cards: [{ id: 'duplicate' }], nextUrl: repeatedFixture.next.href });
  await repeatedExplorer._paginationLoadMore();
  assert.equal(repeatedAppend, 0, 'a repeated next-page URL must not append duplicate content');
  assert.equal(repeatedFixture.error.classList.contains('hidden'), false, 'a repeated next-page URL should remain retryable');

  const staleFixture = createFixture();
  const staleExplorer = createExplorer(staleFixture);
  const staleResponse = deferred();
  let staleAppend = 0;
  staleExplorer._appendNewCards = () => { staleAppend += 1; };
  globalThis.fetch = () => staleResponse.promise;
  installParsedPage({ cards: [{ id: 'stale' }] });
  const staleJob = staleExplorer._paginationLoadMore();
  const activeController = staleExplorer._paginationController;
  staleExplorer.destroy();
  staleFixture.root.isConnected = false;
  staleResponse.resolve({ ok: true, status: 200, headers: new Headers({ 'Content-Type': 'text/html' }), text: async () => '<!doctype html><html><head></head><body></body></html>' });
  await staleJob;
  assert.equal(activeController.signal.aborted, true, 'destroy should abort the active Photos page request');
  assert.equal(staleAppend, 0, 'a response completed after destroy must not append cards');
  assert.equal(staleExplorer._paginationLoadMore, null, 'destroy should release the pagination callback');

  for (const action of ['setLayoutMode', 'increaseCols', 'decreaseCols']) {
    const queuedFixture = createFixture();
    const queuedExplorer = explorerFactory();
    queuedExplorer.$el = queuedFixture.root;
    const callbacks = [];
    let layoutWrites = 0;
    queuedExplorer.$nextTick = (callback) => callbacks.push(callback);
    queuedExplorer.isAlbumsView = () => false;
    queuedExplorer._maxGridColCount = () => 6;
    queuedExplorer._minColCount = () => 2;
    queuedExplorer.persistPreferences = () => {};
    queuedExplorer.invalidateMasonryLayout = () => {};
    queuedExplorer._clearLoadingSkeletons = () => {};
    queuedExplorer.renderLayout = () => { layoutWrites += 1; };
    queuedExplorer.syncChromeControls = () => { layoutWrites += 1; };
    queuedExplorer[action]('aspect');
    assert.equal(callbacks.length, 1, `${action} should schedule its active layout update`);
    queuedExplorer.destroy();
    callbacks.forEach((callback) => callback());
    assert.equal(layoutWrites, 0, `${action} must not update layout or chrome after destruction`);
  }

  const generationExplorer = explorerFactory();
  generationExplorer.$el = createFixture().root;
  const generations = [];
  let installedControls = 0;
  generationExplorer.$nextTick = (callback) => generations.push(callback);
  generationExplorer.restorePreferences = () => {};
  generationExplorer._isCompactSurface = () => false;
  generationExplorer.syncEffectiveColCount = () => {};
  generationExplorer._installSurfaceControls = () => { installedControls += 1; };
  generationExplorer.isDetailView = () => false;
  generationExplorer._captureInitialCards = () => {};
  generationExplorer.renderLayout = () => {};
  generationExplorer.syncChromeControls = () => {};
  generationExplorer._installResizeHandler = () => {};
  generationExplorer._initInfiniteScroll = () => {};
  generationExplorer._clearLoadingSkeletons = () => {};
  generationExplorer.init();
  generationExplorer.destroy();
  generationExplorer.init();
  generations.forEach((callback) => callback());
  assert.equal(installedControls, 1, 'reinitialization must not revive the previous queued init');
  generationExplorer.$el.isConnected = false;
  generationExplorer._queueLayoutUpdate(() => { installedControls += 1; });
  generations.at(-1)();
  assert.equal(installedControls, 1, 'detached roots must not receive queued layout updates');

  const detailStage = {
    clientWidth: 400,
    clientHeight: 300,
  };
  const detailImage = {
    offsetWidth: 700,
    offsetHeight: 200,
  };
  const detailRoot = {
    dataset: { photosView: 'detail' },
    querySelector(selector) {
      if (selector === '.photos-detail-stage') return detailStage;
      if (selector === '.photos-detail-image') return detailImage;
      return null;
    },
  };
  const detailExplorer = explorerFactory();
  detailExplorer.$el = detailRoot;
  detailExplorer.panX = 999;
  detailExplorer.panY = -999;
  detailExplorer.updatePhotoPanAvailability();
  assert.equal(detailExplorer.photoCanPan, true, 'an overflowing detail image should enable panning');
  assert.equal(detailExplorer.panX, 150, 'horizontal pan should clamp to the rendered overflow');
  assert.equal(detailExplorer.panY, 0, 'a non-overflowing axis should remain centered');

  detailImage.offsetWidth = 300;
  detailImage.offsetHeight = 200;
  detailExplorer.panX = 42;
  detailExplorer.panY = -42;
  detailExplorer.updatePhotoPanAvailability();
  assert.equal(detailExplorer.photoCanPan, false, 'a contained detail image should not be draggable');
  assert.equal(detailExplorer.panX, 0, 'contained images should reset horizontal pan');
  assert.equal(detailExplorer.panY, 0, 'contained images should reset vertical pan');

  let preventedPanStart = 0;
  detailExplorer.beginPhotoPan({
    type: 'pointerdown',
    button: 0,
    pointerId: 1,
    clientX: 10,
    clientY: 10,
    preventDefault() { preventedPanStart += 1; },
    stopPropagation() {},
  });
  assert.equal(preventedPanStart, 0, 'a contained image should not consume pointer input for dragging');
  assert.equal(detailExplorer.photoPanning, false, 'a contained image should not enter panning state');

  detailImage.offsetWidth = 700;
  detailImage.offsetHeight = 400;
  const capturedPointers = new Set();
  const releasedPointers = [];
  const captureTarget = {
    setPointerCapture(pointerId) { capturedPointers.add(pointerId); },
    hasPointerCapture(pointerId) { return capturedPointers.has(pointerId); },
    releasePointerCapture(pointerId) {
      releasedPointers.push(pointerId);
      capturedPointers.delete(pointerId);
    },
  };
  document.body.style.userSelect = 'text';
  detailExplorer.beginPhotoPan({
    type: 'pointerdown',
    button: 0,
    pointerId: 7,
    clientX: 20,
    clientY: 20,
    currentTarget: captureTarget,
    preventDefault() {},
    stopPropagation() {},
  });
  assert.equal(detailExplorer.photoPanning, true, 'an overflowing detail image should enter panning state');
  assert.ok(detailExplorer._panSession, 'active panning should retain its session until completion');
  assert.equal(document.body.style.userSelect, 'none', 'active panning should suppress body text selection');
  assert.equal(windowListeners.get('pointermove')?.size, 1, 'active panning should install one pointer move listener');
  assert.deepEqual([...capturedPointers], [7], 'active panning should capture its pointer');

  detailExplorer.destroy();
  assert.equal(detailExplorer.photoPanning, false, 'destroy should exit active panning state');
  assert.equal(detailExplorer._panSession, null, 'destroy should clear the active pan session');
  assert.equal(document.body.style.userSelect, 'text', 'destroy should restore the previous body text-selection style');
  assert.deepEqual(releasedPointers, [7], 'destroy should release the captured pointer');
  assert.equal(windowListeners.get('pointermove')?.size, 0, 'destroy should remove the pointer move listener');
  assert.equal(windowListeners.get('pointerup')?.size, 0, 'destroy should remove the pointer end listener');
  assert.equal(windowListeners.get('pointercancel')?.size, 0, 'destroy should remove the pointer cancel listener');

  const frames = new Map();
  let nextFrame = 0;
  window.requestAnimationFrame = (callback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  const runPanFrame = () => {
    assert.equal(frames.size, 1, 'a burst should queue exactly one pan frame');
    const [[id, callback]] = frames;
    frames.delete(id);
    callback();
  };
  const captureListeners = new Map();
  captureTarget.addEventListener = (type, listener) => captureListeners.set(type, listener);
  captureTarget.removeEventListener = (type, listener) => {
    if (captureListeners.get(type) === listener) captureListeners.delete(type);
  };
  // Alpine can expose a reactive proxy when reading back a newly assigned session.
  const pan = new Proxy(explorerFactory(), {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      return key === '_panSession' && value ? new Proxy(value, {}) : value;
    },
  });
  pan.$el = detailRoot;
  let measurements = 0;
  const bounds = pan._photoPanBounds;
  pan._photoPanBounds = () => { measurements += 1; return bounds.call(pan); };
  const panEvent = (type, clientX, clientY, pointerId = 9) => ({
    type, clientX, clientY, pointerId: type.includes('pointer') ? pointerId : undefined,
    currentTarget: captureTarget, preventDefault() {}, stopPropagation() {},
  });
  const emitPan = (...args) => {
    const event = panEvent(...args);
    if (event.type === 'lostpointercapture') captureListeners.get(event.type)?.(event);
    else windowListeners.get(event.type)?.forEach((listener) => listener(event));
  };
  const startPan = (type = 'pointerdown') => {
    pan.panX = pan.panY = 0;
    pan.beginPhotoPan(panEvent(type, 10, 10));
    measurements = 0;
  };
  const assertPanReleased = () => {
    assert.equal(frames.size, 0);
    assert.equal(pan.photoPanning, false);
    assert.equal(document.body.style.userSelect, 'text');
    assert.equal(captureListeners.size, 0);
    assert.equal(capturedPointers.size, 0);
    for (const type of ['blur', 'pagehide', 'mousemove', 'mouseup', 'pointermove', 'pointerup', 'pointercancel']) {
      assert.equal(windowListeners.get(type)?.size || 0, 0, type + ' should be removed');
    }
  };
  startPan();
  for (let x = 11; x <= 80; x++) emitPan('pointermove', x, 30);
  emitPan('pointermove', NaN, 88);
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) emitPan(type, 99, 99, 8);
  assert.equal(measurements, 0, 'moves should not measure before the frame');
  runPanFrame();
  assert.deepEqual([pan.panX, pan.panY, measurements], [70, 20, 1]);
  emitPan('pointermove', 80, 30);
  assert.equal(frames.size, 0, 'a repeated point needs no frame');
  emitPan('pointermove', 83, 30);
  emitPan('pointermove', 80, 30);
  runPanFrame();
  assert.equal(measurements, 1, 'returning to the applied point should skip measurement');
  emitPan('pointermove', 90, 40);
  emitPan('pointerup', 100, 35);
  assert.deepEqual([pan.panX, pan.panY, measurements], [90, 25, 2], 'release supersedes queued movement');
  assertPanReleased();

  startPan('mousedown');
  emitPan('mousemove', 500, -90);
  runPanFrame();
  emitPan('mouseup', 500, -90);
  assert.deepEqual([pan.panX, pan.panY, measurements], [150, -50, 1], 'mouse release at the last point should reuse clamped results');
  assertPanReleased();
  startPan();
  emitPan('pointermove', 27, 38);
  emitPan('pointerup', 99, Infinity);
  assert.deepEqual([pan.panX, pan.panY, measurements], [17, 28, 1], 'invalid release should flush the last valid pair');
  assertPanReleased();

  for (const type of ['pointercancel', 'lostpointercapture', 'blur', 'pagehide', 'destroy']) {
    startPan();
    emitPan('pointermove', 42, 42);
    const [staleFrame] = frames.values();
    const [staleMove] = windowListeners.get('pointermove');
    const [staleEnd] = windowListeners.get('pointerup');
    if (type === 'destroy') pan.destroy();
    else emitPan(type, 77, 77);
    assertPanReleased();
    assert.deepEqual([pan.panX, pan.panY, measurements], [0, 0, 0], type + ' should discard pending movement');
    if (type === 'destroy') break;
    startPan();
    emitPan('pointermove', 20, 15);
    staleMove(panEvent('pointermove', 88, 88));
    staleFrame();
    staleEnd(panEvent('pointerup', 99, 99));
    assert.equal(measurements, 0, 'stale callbacks must leave a reused pointer alone');
    runPanFrame();
    emitPan('pointercancel', 77, 77);
    assert.deepEqual([pan.panX, pan.panY, measurements], [10, 5, 1]);
    assertPanReleased();
  }

  const photoTemplate = readPhotosTemplateSource('templates/photo.html');
  assert.doesNotMatch(photoTemplate, /@wheel\.stop\.prevent="handlePhotoWheel/, 'detail wheel handling should have only one runtime owner');
  assert.doesNotMatch(photoTemplate, /@pointerdown="beginPhotoPan/, 'detail pointer handling should have only one runtime owner');
  assert.doesNotMatch(photoTemplate, /@mousedown="beginPhotoPan/, 'detail mouse fallback should have only one runtime owner');
  assert.doesNotMatch(photoTemplate, /@dblclick="resetPhotoZoom/, 'detail reset handling should have only one runtime owner');
} finally {
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
  if (previousFetch === undefined) delete globalThis.fetch;
  else globalThis.fetch = previousFetch;
  if (previousDomParser === undefined) delete globalThis.DOMParser;
  else globalThis.DOMParser = previousDomParser;
  if (previousIntersectionObserver === undefined) delete globalThis.IntersectionObserver;
  else globalThis.IntersectionObserver = previousIntersectionObserver;
}

console.log('verify-photos-pagination passed');
