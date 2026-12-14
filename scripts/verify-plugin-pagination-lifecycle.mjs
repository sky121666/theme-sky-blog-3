import assert from 'node:assert/strict';
import { registerBangumisExplorer } from '../src/apps/bangumis/runtime.js';
import { registerEquipmentsExplorer } from '../src/apps/equipments/runtime.js';

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function captureFactory(register, expectedName) {
  let factory = null;
  register({
    data(name, componentFactory) {
      assert.equal(name, expectedName);
      factory = componentFactory;
    }
  });
  assert.equal(typeof factory, 'function');
  return factory;
}

const fixtures = [
  {
    id: 'bangumis',
    factory: captureFactory(registerBangumisExplorer, 'bangumisExplorer'),
    cardSelector: '.bangumis-list > [data-bangumi-card]',
    loadMoreSelector: '[data-bangumis-loadmore]',
    sentinelSelector: '[data-bangumis-scroll-sentinel]',
    scrollerSelector: '.bangumis-main-scroll'
  },
  {
    id: 'equipments',
    factory: captureFactory(registerEquipmentsExplorer, 'equipmentsExplorer'),
    cardSelector: '[data-equipment-card]',
    loadMoreSelector: '[data-equipments-loadmore]',
    sentinelSelector: '[data-equipments-scroll-sentinel]',
    scrollerSelector: '.equipments-stage-scroller'
  }
];

function verifyBangumisWork(fixture) {
  let scans = 0;
  let titles = 0;
  let measurements = 0;
  let loads = 0;
  const card = (title) => ({
    classList: { add() {} },
    dataset: {
      get bangumiTitle() { titles++; return title; },
      bangumiType: ' TV ', bangumiArea: ' 日本 ', bangumiDescription: ' Demo '
    }
  });
  const cards = Array.from({ length: 100 }, (_, i) => card(i % 2 ? ' Sky ' : 'Moon'));
  const frames = new Map();
  const observers = [];
  let frameId = 0;
  window.requestAnimationFrame = (callback) => { frames.set(++frameId, callback); return frameId; };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  globalThis.IntersectionObserver = window.IntersectionObserver = class {
    constructor(callback, options) {
      assert.equal(options.rootMargin, '360px 0px');
      this.fire = () => callback([{ isIntersecting: true }]);
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  const makeScroller = () => ({
    listeners: new Set(),
    addEventListener(type, listener) { if (type === 'scroll') this.listeners.add(listener); },
    removeEventListener(type, listener) { if (type === 'scroll') this.listeners.delete(listener); },
    scroll() { this.listeners.forEach((listener) => listener()); },
    get scrollHeight() { measurements++; return 520; },
    scrollTop: 0, clientHeight: 100
  });
  let scroller = makeScroller();
  const model = fixture.factory();
  model.$root = {
    dataset: {},
    querySelectorAll(selector) {
      if (selector !== '[data-bangumi-card]') return [];
      scans++;
      return cards.slice();
    },
    querySelector(selector) {
      if (selector === fixture.scrollerSelector) return scroller;
      if (selector === fixture.sentinelSelector) return {};
      if (selector === fixture.loadMoreSelector) return { dataset: { nextUrl: '/bangumis?page=2' } };
      if (selector === '.bangumis-list') return { appendChild: (item) => cards.push(item) };
      return null;
    }
  };
  model.$nextTick = (callback) => callback();
  model.loadNext = () => { loads++; };
  model.searchQuery = 'absent';
  assert.equal(model.visibleCount(), 0);
  model.searchQuery = '';
  assert.equal(model.visibleCount(), 100);
  titles = 0;
  scans = 0;
  model.init();
  assert.equal(measurements, 1);
  assert.equal(loads, 0, '420px must remain outside the fallback threshold');
  for (const [query, expected] of [[' SKY tv ', 50], ['日本 demo', 100], ['moon', 50]]) {
    model.searchQuery = query;
    assert.equal(model.visibleCount(), expected);
    assert.equal(cards.filter((item) => model.shouldShowItem(item)).length, expected);
    assert.equal(model.visibleCount(), expected);
  }
  measurements = 0;
  scroller.scrollTop = 1;
  for (let i = 0; i < 60; i++) scroller.scroll();
  const flush = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback());
  };
  flush();
  console.log('bangumis: 100 cards, 3 searches, 60 scrolls', { scans, titles, measurements, loads });
  assert.deepEqual({ scans, titles, measurements, loads }, { scans: 1, titles: 100, measurements: 1, loads: 1 });
  model.appendCards([card('Moon'), card('Sky')]);
  assert.equal(model.visibleCount(), 51);
  assert.equal(model.loadedCount, 102);
  model.searchQuery = '';
  model.appendCards([card('Moon')]);
  assert.equal(model.visibleCount(), 103);
  assert.equal(scans, 1);
  for (const state of ['loading', 'loadError', 'hasMore']) {
    model[state] = state !== 'hasMore';
    scroller.scroll();
    flush();
    model.checkScrollFallback();
    observers[0].fire();
    model[state] = state === 'hasMore';
  }
  assert.deepEqual([measurements, loads], [1, 1]);
  const old = scroller;
  old.scroll();
  const stale = [...frames.values()][0];
  scroller = makeScroller();
  model.installInfiniteLoader();
  assert.equal(old.listeners.size, 0);
  assert.equal(frames.size, 0);
  assert.ok(observers[0].disconnected);
  scroller.scroll();
  stale();
  observers[0].fire();
  assert.deepEqual([measurements, loads, frames.size], [2, 1, 1]);
  const disposed = [...frames.values()][0];
  model.destroy();
  assert.equal(frames.size, 0);
  assert.equal(scroller.listeners.size, 0);
  cards[0].dataset = { bangumiTitle: 'Changed' };
  model.init();
  model.searchQuery = 'changed';
  assert.equal(model.visibleCount(), 1);
  disposed();
  observers[1].fire();
  assert.deepEqual([measurements, loads], [3, 1]);
  observers[2].fire();
  assert.equal(loads, 2);
  scroller.scroll();
  model.updatePaginationFrom({ querySelector: () => null });
  assert.equal(frames.size, 0);
  assert.equal(scroller.listeners.size, 0);
  assert.ok(observers[2].disconnected);
  delete window.IntersectionObserver;
  model.init();
  scroller.scroll();
  model.loading = true;
  flush();
  assert.equal(measurements, 4, 'loading must suppress a previously queued measurement');
  model.loading = false;
  scroller.scroll();
  flush();
  assert.equal(measurements, 5, 'fallback works without an observer');
  model.destroy();
  const ticks = [];
  let focused = 0;
  const root = model.$root;
  const input = { focus: () => { focused++; } };
  const lookup = root.querySelector.bind(root);
  root.querySelector = key => key === '.bangumis-search' ? input : lookup(key);
  model.$nextTick = callback => ticks.push(callback);
  model.init();
  model.clearSearch();
  model.destroy();
  model.init();
  ticks.splice(0).forEach(callback => callback());
  assert.equal(focused, 0, 'an old clear-search tick cannot focus a remounted app');
  model.clearSearch();
  ticks.splice(0).forEach(callback => callback());
  assert.equal(focused, 1);
  model.destroy();
}

const originalObserver = globalThis.IntersectionObserver;
const originalFetch = globalThis.fetch;
const originalDomParser = globalThis.DOMParser;
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');

try {
  for (const fixture of fixtures) {
    const request = deferred();
    let requestSignal = null;
    let appendCount = 0;
    let paginationUpdateCount = 0;
    const root = { querySelector: () => null };
    const model = fixture.factory();
    model.$root = root;
    model.nextUrl = `/${fixture.id}?page=2`;
    model.hasMore = true;
    model.appendCards = () => { appendCount += 1; };
    model.updatePaginationFrom = () => { paginationUpdateCount += 1; };
    model.$nextTick = (callback) => callback();

    globalThis.fetch = (_url, options = {}) => {
      requestSignal = options.signal;
      return request.promise;
    };
    globalThis.DOMParser = class {
      parseFromString() {
        if (fixture.id === 'bangumis') {
          const cards = [{ dataset: {} }];
          const loadMore = { querySelector: (selector) => selector === fixture.sentinelSelector ? {} : null };
          const scroller = {
            querySelector(selector) {
              if (selector === '.bangumis-list') return { querySelectorAll: () => cards };
              if (selector === fixture.loadMoreSelector) return loadMore;
              return null;
            }
          };
          const app = {
            querySelector(selector) {
              if (selector === fixture.scrollerSelector) return scroller;
              if (selector === '[data-app-props="bangumis"]') return {};
              return null;
            }
          };
          return {
            body: {
              dataset: {
                errorPage: 'false',
                pageMode: 'browser-bangumis',
                appId: 'bangumis',
                windowVariant: 'bangumis'
              },
              querySelector: (selector) => selector === '[data-app-root="bangumis"]' ? app : null
            }
          };
        }
        const cards = [{ dataset: {} }];
        const trigger = { querySelector: (selector) => selector === fixture.sentinelSelector ? {} : null };
        const scroller = {
          querySelector: (selector) => selector === fixture.loadMoreSelector ? trigger : null,
          querySelectorAll: () => cards
        };
        const app = {
          querySelector(selector) {
            if (selector === fixture.scrollerSelector) return scroller;
            if (selector === '[data-app-props="equipments"]') return {};
            return null;
          }
        };
        return { body: {
          dataset: { errorPage: 'false', pageMode: 'browser-equipments', appId: 'equipments', windowVariant: 'equipments' },
          querySelector: (selector) => selector === '[data-app-root="equipments"]' ? app : null
        } };
      }
    };

    const pending = model.loadNext();
    await Promise.resolve();
    assert.equal(model.loading, true, `${fixture.id} should enter loading state`);
    model.destroy();
    assert.equal(requestSignal?.aborted, true, `${fixture.id} destroy should abort its pagination request`);
    assert.equal(model.loading, false, `${fixture.id} destroy should release loading state`);

    request.resolve({
      ok: true,
      status: 200,
      async text() { return '<html></html>'; }
    });
    await pending;
    assert.equal(appendCount, 0, `${fixture.id} late response must not append into a disposed root`);
    assert.equal(paginationUpdateCount, 0, `${fixture.id} late response must not update pagination state`);

    const retryModel = fixture.factory();
    retryModel.$root = root;
    retryModel.nextUrl = `/${fixture.id}?page=3`;
    retryModel.hasMore = true;
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await retryModel.loadNext();
    assert.equal(retryModel.loadError, true, `${fixture.id} HTTP errors should stay retryable`);
    assert.equal(retryModel.hasMore, true, `${fixture.id} HTTP errors must not masquerade as end-of-list`);
    assert.equal(retryModel.loading, false, `${fixture.id} HTTP errors should release loading state`);

    let listenerAdds = 0;
    let lifecycleFetches = 0;
    const queuedInitTicks = [];
    const trigger = { dataset: { nextUrl: `/${fixture.id}?page=2` } };
    const sentinel = {};
    const scroller = {
      scrollHeight: 100,
      scrollTop: 0,
      clientHeight: 100,
      addEventListener() { listenerAdds += 1; },
      removeEventListener() {}
    };
    const lifecycleRoot = {
      dataset: { bangumisCurrentType: '1' },
      querySelectorAll: () => [],
      querySelector(selector) {
        if (selector === fixture.loadMoreSelector) return trigger;
        if (selector === fixture.sentinelSelector) return sentinel;
        if (selector === fixture.scrollerSelector) return scroller;
        return null;
      }
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { href: 'https://pagination.test/' } }
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { body: { dataset: {} } }
    });
    if (fixture.id === 'bangumis') verifyBangumisWork(fixture);
    globalThis.fetch = async () => {
      lifecycleFetches += 1;
      return {
        ok: true,
        status: 200,
        url: `https://pagination.test/${fixture.id}?page=2`,
        async text() { return '<html><body></body></html>'; }
      };
    };

    const deferredInitModel = fixture.factory();
    deferredInitModel.$root = lifecycleRoot;
    deferredInitModel.$nextTick = (callback) => queuedInitTicks.push(callback);
    deferredInitModel.init();
    assert.equal(queuedInitTicks.length, 1, `${fixture.id} init should defer loader installation`);
    deferredInitModel.destroy();
    queuedInitTicks.splice(0).forEach((callback) => callback());
    assert.equal(listenerAdds, 0, `${fixture.id} disposed init must not install a scroll listener`);
    assert.equal(lifecycleFetches, 0, `${fixture.id} disposed init must not trigger pagination fetches`);

    const queuedLoadTicks = [];
    for (const status of [204, 206]) {
      let appended = 0;
      let advanced = 0;
      const partial = fixture.factory();
      partial.$root = lifecycleRoot;
      partial.$nextTick = () => {};
      partial.nextUrl = `/${fixture.id}?page=2`;
      partial.hasMore = true;
      partial.appendCards = () => { appended++; };
      partial.updatePaginationFrom = () => { advanced++; };
      globalThis.fetch = async () => ({
        ok: true, status, url: `https://pagination.test/${fixture.id}?page=2`,
        text: async () => '<html><body></body></html>'
      });
      await partial.loadNext();
      assert.equal(appended, 0, `${fixture.id} HTTP ${status} must not append an incomplete response`);
      assert.equal(advanced, 0, 'an incomplete response must not advance the cursor');
      assert.equal(partial.loadError, true);
      assert.equal(partial.hasMore, true);
      assert.equal(partial.loading, false);
    }
    globalThis.fetch = async () => {
      lifecycleFetches++;
      return { ok: true, status: 200, url: `https://pagination.test/${fixture.id}?page=2`,
        text: async () => '<html><body></body></html>' };
    };
    const deferredLoadModel = fixture.factory();
    deferredLoadModel.$root = lifecycleRoot;
    deferredLoadModel.$nextTick = (callback) => queuedLoadTicks.push(callback);
    deferredLoadModel.nextUrl = `/${fixture.id}?page=2`;
    deferredLoadModel.hasMore = true;
    deferredLoadModel.appendCards = () => {};
    deferredLoadModel.updatePaginationFrom = () => {};
    await deferredLoadModel.loadNext();
    assert.equal(lifecycleFetches, 1, `${fixture.id} active pagination should fetch once`);
    assert.equal(queuedLoadTicks.length, 1, `${fixture.id} pagination should defer its follow-up scroll check`);
    deferredLoadModel.destroy();
    queuedLoadTicks.splice(0).forEach((callback) => callback());
    deferredLoadModel.installInfiniteLoader();
    deferredLoadModel.installScrollFallback(scroller);
    deferredLoadModel.checkScrollFallback();
    await deferredLoadModel.loadNext();
    assert.equal(listenerAdds, 0, `${fixture.id} disposed loader entry points must not install listeners`);
    assert.equal(lifecycleFetches, 1, `${fixture.id} disposed loader entry points must not fetch again`);
    if (fixture.id === 'bangumis') {
      const ticks = [];
      const retry = fixture.factory();
      retry.$root = lifecycleRoot;
      retry.$nextTick = (callback) => ticks.push(callback);
      retry.readPaginationState();
      retry.loadError = true;
      retry.installInfiniteLoader();
      assert.equal(lifecycleFetches, 1, 'a failed page must wait for explicit retry');
      retry.appendCards = () => {};
      retry.updatePaginationFrom = () => {};
      await retry.loadNext();
      assert.equal(retry.loadError, false);
      assert.equal(lifecycleFetches, 2);
      let followUps = 0;
      retry.loadNext = () => { followUps++; };
      ticks.forEach((callback) => callback());
      assert.equal(followUps, 1, 'an appended page must recheck the threshold');
      retry.destroy();
    }
  }
} finally {
  if (originalObserver === undefined) delete globalThis.IntersectionObserver;
  else globalThis.IntersectionObserver = originalObserver;
  globalThis.fetch = originalFetch;
  if (originalDomParser === undefined) delete globalThis.DOMParser;
  else globalThis.DOMParser = originalDomParser;
  if (originalWindowDescriptor) Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
  else delete globalThis.window;
  if (originalDocumentDescriptor) Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
  else delete globalThis.document;
}

console.log('plugin pagination lifecycle contracts passed');
