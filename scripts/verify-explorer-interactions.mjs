import assert from 'node:assert/strict';
import { renderBatch } from '../src/apps/explorer/shared/render-batch.js';
import {
  registerCategoriesExplorer,
  registerCategoryPostsExplorer,
} from '../src/apps/explorer/categories/runtime.js';
import {
  registerTagsExplorer,
  registerTagPostsExplorer,
} from '../src/apps/explorer/tags/runtime.js';
import { registerAuthorPostsExplorer } from '../src/apps/explorer/author/runtime.js';

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function createContainer() {
  let chunks = [];
  const parentElement = {
    querySelector: () => null,
    insertBefore() {},
  };
  return {
    style: {},
    parentElement,
    get innerHTML() {
      return chunks.join('');
    },
    set innerHTML(value) {
      chunks = value ? [String(value)] : [];
    },
    appendChild(fragment) {
      chunks.push(String(fragment?.html || ''));
    },
    replaceChildren(...nodes) {
      this.restoredNodes = nodes;
      chunks = nodes.map((node) => String(node?.html || ''));
    },
    insertAdjacentHTML(_position, html) {
      chunks.push(String(html));
    },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

function captureFactory(register, expectedName) {
  let factory = null;
  register({
    data(name, candidate) {
      assert.equal(name, expectedName);
      factory = candidate;
    },
  });
  assert.equal(typeof factory, 'function', `${expectedName} should register an Alpine factory`);
  return factory;
}

function createPreviewOptions(parentName) {
  return ['first', 'second'].map((key) => {
    const attributes = new Map();
    return {
      dataset: {
        postKey: key,
        postTitle: `${key}-title`,
        postDate: '2026.07.20',
        postComments: key === 'first' ? '1' : '2',
        postExcerpt: `${key}-excerpt`,
        postParentName: parentName,
        postAuthor: '作者',
      },
      href: `http://theme.test/archives/${key}`,
      setAttribute(name, value) {
        attributes.set(name, String(value));
      },
      getAttribute(name) {
        return attributes.get(name) ?? null;
      },
    };
  });
}

function verifyPostPreview(register, expectedName, scopeLabel, selector, parentName) {
  const factory = captureFactory(register, expectedName);
  const options = createPreviewOptions(parentName);
  const preview = factory();
  preview.$root = {
    querySelector(candidateSelector) {
      return candidateSelector === selector ? options[0] : null;
    },
  };
  preview.init();
  assert.equal(preview.activePostKey, 'first', `${scopeLabel}初始化应预览第一篇内容`);
  assert.equal(preview.activePostParentName, parentName, `${scopeLabel}初始化应同步内容所属范围`);
  preview.selectPost(options[1]);
  assert.equal(preview.activePostKey, 'second', `${scopeLabel}应同步最新预览内容`);
  assert.equal(preview.activePostTitle, 'second-title', `${scopeLabel}应同步内容标题`);
  assert.equal(preview.activePostHref, 'http://theme.test/archives/second', `${scopeLabel}应同步内容真实地址`);
}

const previousDocument = globalThis.document;
const previousWindow = globalThis.window;
const previousRequestAnimationFrame = globalThis.requestAnimationFrame;
const previousCancelAnimationFrame = globalThis.cancelAnimationFrame;

let nextFrameId = 1;
const frames = new Map();
const historyState = { uid: 'pjax-uid', scrollPos: [12, 34], __browserNavIndex: 4 };
const sessionEntries = new Map();
let replacedState = null;
let replacedUrl = '';

globalThis.requestAnimationFrame = (callback) => {
  const id = nextFrameId;
  nextFrameId += 1;
  frames.set(id, callback);
  return id;
};
globalThis.cancelAnimationFrame = (id) => frames.delete(id);

function flushFrame() {
  const entry = frames.entries().next().value;
  if (!entry) return false;
  const [id, callback] = entry;
  frames.delete(id);
  callback();
  return true;
}

function flushFrames() {
  let guard = 0;
  while (flushFrame()) {
    guard += 1;
    assert.ok(guard < 100, 'render queue should settle');
  }
}

globalThis.document = {
  body: { dataset: { pageApp: 'explorer-author' } },
  documentElement: {},
  createElement: () => ({}),
  createRange: () => ({
    selectNodeContents() {},
    createContextualFragment: (html) => ({ html }),
  }),
};
globalThis.window = {
  location: {
    href: 'http://theme.test/authors/sky?source=moments&momentPage=2',
    search: '?source=moments&momentPage=2',
  },
  history: {
    state: historyState,
    replaceState(state, _title, url) {
      replacedState = state;
      replacedUrl = String(url || '');
      this.state = state;
      if (replacedUrl) {
        const nextLocation = new URL(replacedUrl);
        window.location.href = nextLocation.toString();
        window.location.search = nextLocation.search;
      }
    },
  },
  sessionStorage: {
    getItem: (key) => sessionEntries.get(key) ?? null,
    setItem: (key, value) => sessionEntries.set(key, String(value)),
  },
  pjax: null,
  addEventListener() {},
  removeEventListener() {},
  getComputedStyle: () => ({ display: 'block' }),
};

try {
  const batchContainer = createContainer();
  const staleBatch = renderBatch(
    batchContainer,
    Array.from({ length: 10 }, (_, index) => `<i>old-${index}</i>`),
    { batchSize: 8 },
  );
  flushFrame();
  assert.match(batchContainer.innerHTML, /old-7/, 'the first batch should render before cancellation');
  staleBatch.cancel();
  renderBatch(batchContainer, ['<b>new-only</b>'], { batchSize: 1 });
  flushFrames();
  assert.equal(batchContainer.innerHTML, '<b>new-only</b>', 'a cancelled batch must not append stale frames');
  assert.equal(staleBatch.cancelled, true, 'renderBatch should expose cancellation state');

  verifyPostPreview(registerCategoriesExplorer, 'categoriesExplorer', '分类根页', '[data-category-post-option]', '分类');
  verifyPostPreview(registerCategoryPostsExplorer, 'categoryPostsExplorer', '分类详情', '[data-category-post-option]', '分类');
  verifyPostPreview(registerTagsExplorer, 'tagsExplorer', '标签根页', '[data-tag-post-option]', '全部文章');
  verifyPostPreview(registerTagPostsExplorer, 'tagPostsExplorer', '标签详情', '[data-tag-post-option]', '标签');

  const authorFactory = captureFactory(registerAuthorPostsExplorer, 'authorPostsExplorer');
  const historyAuthor = authorFactory();
  historyAuthor.activeSource = 'posts';
  historyAuthor.writeUrlState();
  assert.deepEqual(replacedState, {
    ...historyState,
    url: 'http://theme.test/authors/sky',
  }, 'author URL updates must preserve existing PJAX fields and synchronize state.url');
  assert.deepEqual(historyState, {
    uid: 'pjax-uid',
    scrollPos: [12, 34],
    __browserNavIndex: 4,
  }, 'author URL updates must not mutate the previous history state object');
  assert.equal(replacedUrl, 'http://theme.test/authors/sky', 'author URL updates should replace the visible URL');

  const cacheAuthor = authorFactory();
  cacheAuthor.authorName = 'sky';
  sessionEntries.set('author-moments-sky-page-1', JSON.stringify({
    timestamp: Date.now(),
    data: [{ key: 'legacy-moment', title: 'legacy-moment' }],
  }));
  const rejectedLegacy = await cacheAuthor.fetchMomentPage(1);
  assert.notEqual(rejectedLegacy?.[0]?.key, 'legacy-moment', 'author cache entries without pageSize must be rejected');
  sessionEntries.set('author-moments-sky-page-1', JSON.stringify({
    timestamp: Date.now(),
    pageSize: 10,
    data: [{ key: 'cached-moment', title: 'cached-moment' }],
  }));
  const cachedMoments = await cacheAuthor.fetchMomentPage(1);
  assert.equal(cachedMoments[0]?.key, 'cached-moment', 'author should return a valid cached Moments page');
  assert.equal(cacheAuthor.momentFetchController, null, 'author cache hit should release its AbortController reference');
  sessionEntries.delete('author-moments-sky-page-1');

  const alreadyRenderedAuthor = authorFactory();
  alreadyRenderedAuthor.activeSource = 'moments';
  alreadyRenderedAuthor.momentTotalPages = 3;
  alreadyRenderedAuthor.momentPage = 2;
  alreadyRenderedAuthor.renderedMomentPage = 2;
  alreadyRenderedAuthor.renderMomentPagination = () => {};
  const staleController = new AbortController();
  alreadyRenderedAuthor.momentFetchController = staleController;
  await alreadyRenderedAuthor.goToMomentPage(2, { updateUrl: false });
  assert.equal(staleController.signal.aborted, true, 'returning to an already rendered author page must abort the in-flight request');

  window.location.href = 'http://theme.test/authors/sky?source=moments&momentPage=2';
  window.location.search = '?source=moments&momentPage=2';
  window.history.state = { ...historyState, url: window.location.href };
  const roundTripAuthor = authorFactory();
  let staleMomentOptionQueries = 0;
  roundTripAuthor.$root = {
    querySelector(selector) {
      if (selector === '[data-author-post-option]') {
        return { dataset: { postKey: 'post-1', postTitle: 'post-1' } };
      }
      if (selector === '[data-author-moment-option]') {
        staleMomentOptionQueries += 1;
        return {
          dataset: {
            momentKey: 'moment-page-2',
            momentTitle: 'moment-page-2',
          },
        };
      }
      return null;
    },
  };
  roundTripAuthor.activeSource = 'moments';
  roundTripAuthor.momentsEnabled = true;
  roundTripAuthor.momentTotalPages = 3;
  roundTripAuthor.momentPage = 2;
  roundTripAuthor.renderedMomentPage = 2;
  roundTripAuthor.activeMomentKey = 'moment-page-2';
  roundTripAuthor.activeMomentTitle = 'moment-page-2';
  roundTripAuthor.renderMomentPagination = () => {};
  roundTripAuthor.scrollListToTop = () => {};
  roundTripAuthor.scrollPreviewToTop = () => {};
  const roundTripFetches = [];
  let renderedMomentDomPage = 2;
  roundTripAuthor.fetchMomentPage = async (page) => {
    roundTripFetches.push(page);
    return [{ key: `moment-page-${page}`, title: `moment-page-${page}`, page }];
  };
  roundTripAuthor.renderMomentPage = (items) => {
    renderedMomentDomPage = items[0]?.page;
  };

  await roundTripAuthor.switchSource('posts');
  assert.equal(roundTripAuthor.momentPage, 2, 'switching away should keep the hidden Moments page marker aligned with its DOM');
  assert.equal(roundTripAuthor.renderedMomentPage, 2, 'switching away should not relabel the rendered Moments DOM');
  assert.equal(replacedUrl, 'http://theme.test/authors/sky', 'switching to posts should remove Moments query state');

  await roundTripAuthor.switchSource('moments');
  assert.deepEqual(roundTripFetches, [1], 'returning to Moments should load the reset page before selection');
  assert.equal(roundTripAuthor.momentPage, 1, 'returning to Moments should reset the page marker to page 1');
  assert.equal(roundTripAuthor.renderedMomentPage, 1, 'returning to Moments should render page 1 before exposing its state');
  assert.equal(renderedMomentDomPage, 1, 'returning to Moments should replace the stale page 2 DOM');
  assert.equal(roundTripAuthor.activeMomentKey, 'moment-page-1', 'returning to Moments should select an item from the rendered page');
  assert.equal(staleMomentOptionQueries, 0, 'returning after a page reload must not reselect from the stale pre-render DOM');
  assert.equal(replacedUrl, 'http://theme.test/authors/sky?source=moments', 'returning to Moments should write the matching page 1 URL');

  const racingAuthor = authorFactory();
  racingAuthor.activeSource = 'moments';
  racingAuthor.momentTotalPages = 3;
  racingAuthor.renderedMomentPage = 1;
  racingAuthor.renderMomentPagination = () => {};
  racingAuthor.scrollListToTop = () => {};
  racingAuthor.scrollPreviewToTop = () => {};
  const pageTwo = deferred();
  const pageThree = deferred();
  const renderedPages = [];
  racingAuthor.fetchMomentPage = (page) => (page === 2 ? pageTwo.promise : pageThree.promise);
  racingAuthor.renderMomentPage = (items) => renderedPages.push(items[0]?.page);

  const pageTwoJob = racingAuthor.goToMomentPage(2, { updateUrl: false });
  const pageThreeJob = racingAuthor.goToMomentPage(3, { updateUrl: false });
  pageThree.resolve([{ key: 'page-3', title: 'page-3', page: 3 }]);
  await pageThreeJob;
  pageTwo.resolve([{ key: 'page-2', title: 'page-2', page: 2 }]);
  await pageTwoJob;

  assert.deepEqual(renderedPages, [3], 'a late author page response must not overwrite the latest target page');
  assert.equal(racingAuthor.momentPage, 3, 'the latest author page should remain selected');
  assert.equal(racingAuthor.renderedMomentPage, 3, 'the rendered author page marker should match the latest response');
  const original = { fetch: globalThis.fetch, setTimeout, clearTimeout };
  const timers = new Map();
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const payload = (name, total = 11) => ({ items: [{ metadata: { name } }], total });
  const makeAuthor = () => Object.assign(authorFactory(), {
    authorName: 'deadline', activeSource: 'moments', momentTotalPages: 3,
    activeMomentKey: 'first', previewVisible: false, renderMomentPagination() {}, scrollListToTop() {},
    renderMomentPage(items) { this.renderedKey = items[0]?.key; },
  });
  const cacheKey = 'author-moments-deadline-page-2';
  try {
    globalThis.setTimeout = (fn, delay) => {
      timers.set(fn, delay);
      return fn;
    };
    globalThis.clearTimeout = (fn) => timers.delete(fn);
    for (const stage of ['fetch', 'json']) {
      sessionEntries.clear();
      const author = makeAuthor();
      const pending = deferred();
      let calls = 0;
      let reads = 0;
      globalThis.fetch = async () => {
        if (++calls > 1) return { ok: true, json: async () => payload('retry') };
        if (stage === 'fetch') return pending.promise;
        return { ok: true, json() { reads++; return pending.promise; } };
      };
      let settled = false;
      const job = author.goToMomentPage(2).then(() => { settled = true; });
      const [expire] = timers.keys();
      await tick();
      assert.deepEqual([...timers.values()], [10000]);
      assert.ok(timers.has(expire), 'body must share the original deadline');
      expire();
      await tick();
      assert.ok(settled, stage + ' ignoring abort must still settle');
      await job;
      assert.equal(author.momentLoadError, '瞬间加载超时，请检查网络后重试。');
      assert.equal(author.momentFetchController, null);
      assert.equal(author.momentPage, 1);
      assert.equal(author.activeMomentKey, 'first');
      assert.equal(calls, 1);
      assert.equal(timers.size, 0);
      await author.retryMomentPage();
      assert.equal(calls, 2);
      const saved = sessionEntries.get(cacheKey);
      const state = replacedState;
      pending.resolve(stage === 'fetch'
        ? { ok: true, json() { reads++; return payload('late', 99); } }
        : payload('late', 99));
      await tick();
      assert.equal(reads, stage === 'fetch' ? 0 : 1);
      assert.equal(author.momentLoadError, '');
      assert.equal(author.activeMomentKey, 'retry');
      assert.equal(author.renderedKey, 'retry');
      assert.equal(author.momentTotal, 11);
      assert.equal(replacedState, state);
      assert.equal(sessionEntries.get(cacheKey), saved);
      const restored = makeAuthor();
      restored.momentTotalPages = 0;
      await restored.goToMomentPage(2);
      assert.equal(restored.renderedKey, 'retry');
      assert.equal(restored.momentTotal, 11);
      assert.equal(restored.momentTotalPages, 2);
      assert.equal(calls, 2);
    }

    const valid = JSON.parse(sessionEntries.get(cacheKey));
    let misses = 0;
    globalThis.fetch = async () => {
      misses++;
      return { ok: true, json: async () => payload('fresh') };
    };
    for (const patch of [
      { timestamp: Date.now() - 300000 }, { timestamp: Date.now() + 60000 },
      { data: {} }, { data: [null] }, { total: -1 }, { totalPages: 9 }, { pageSize: 20 },
    ]) {
      sessionEntries.set(cacheKey, JSON.stringify({ ...valid, ...patch }));
      assert.equal((await makeAuthor().fetchMomentPage(2))[0]?.key, 'fresh');
    }
    assert.equal(misses, 7);
    const resized = makeAuthor();
    resized.momentPageSize = 5;
    await resized.fetchMomentPage(2);
    assert.equal(misses, 8);
    assert.equal(resized.momentTotalPages, 3);

    const storage = window.sessionStorage;
    try {
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        get() { throw new DOMException('storage blocked', 'SecurityError'); },
      });
      const privateAuthor = makeAuthor();
      await privateAuthor.goToMomentPage(2);
      assert.equal(privateAuthor.renderedKey, 'fresh');
      assert.equal(privateAuthor.momentLoadError, '');
      assert.equal(misses, 9);
    } finally {
      Object.defineProperty(window, 'sessionStorage', { configurable: true, writable: true, value: storage });
    }

    sessionEntries.clear();
    const replacing = makeAuthor();
    const oldBody = deferred();
    const latest = deferred();
    globalThis.fetch = async () => ({ ok: true, json: () => oldBody.promise });
    const oldJob = replacing.goToMomentPage(2);
    await tick();
    globalThis.fetch = () => latest.promise;
    const newJob = replacing.goToMomentPage(3);
    const current = replacing.momentFetchController;
    await tick();
    assert.equal(timers.size, 1);
    await oldJob;
    oldBody.resolve(payload('obsolete', 91));
    await tick();
    assert.equal(replacing.momentFetchController, current);
    assert.equal(replacing.momentTotal, 0);
    assert.equal(replacing.activeMomentKey, 'first');
    assert.equal(sessionEntries.size, 0);
    latest.resolve({ ok: true, json: () => payload('latest', 21) });
    await newJob;
    assert.equal(replacing.activeMomentKey, 'latest');
    assert.equal(replacing.momentTotal, 21);
    assert.equal(timers.size, 0);

    sessionEntries.clear();
    // A newly visible pane must use the same page as the list. In particular,
    // resize cannot abort a pending page turn or start a second fetch.
    const resizing = authorFactory();
    const pane = { offsetWidth: 500 };
    const response = deferred();
    let requests = 0;
    Object.assign(resizing, {
      authorName: 'resize', activeSource: 'moments', momentTotalPages: 3,
      previewVisible: false, activeMomentKey: 'initial', momentListEl: createContainer(),
      momentPreviewEl: createContainer(),
      $root: { querySelector: (selector) => selector === '.author-preview-pane' ? pane : null },
    });
    globalThis.fetch = () => { requests++; return response.promise; };
    const turning = resizing.goToMomentPage(2, { updateUrl: false });
    await tick();
    resizing.checkPreviewVisible();
    await tick();
    response.resolve({ ok: true, json: () => payload('wide-page', 21) });
    await turning;
    await tick();
    flushFrames();
    assert.equal(requests, 1, 'widening during pagination must share the list request');
    assert.equal(resizing.renderedMomentPage, 2);
    assert.match(resizing.momentListEl.innerHTML, /wide-page/);
    assert.match(resizing.momentPreviewEl.innerHTML, /wide-page/);
    pane.offsetWidth = 0;
    resizing.checkPreviewVisible();
    globalThis.fetch = async () => { requests++; return { ok: true, json: () => payload('narrow-page', 21) }; };
    await resizing.goToMomentPage(3, { updateUrl: false });
    flushFrames();
    assert.match(resizing.momentListEl.innerHTML, /narrow-page/);
    assert.doesNotMatch(resizing.momentPreviewEl.innerHTML, /narrow-page/);
    sessionEntries.clear();
    pane.offsetWidth = 500;
    resizing.checkPreviewVisible();
    await tick();
    flushFrames();
    assert.equal(requests, 2, 'restoring an already rendered page must work without storage or refetch');
    assert.match(resizing.momentPreviewEl.innerHTML, /narrow-page/);
    assert.doesNotMatch(resizing.momentPreviewEl.innerHTML, /wide-page/);
    resizing.destroy();

    // Maximizing the theme window changes its container, not the browser viewport.
    const containerAuthor = authorFactory();
    pane.offsetWidth = 0;
    containerAuthor.$root = {
      dataset: {}, querySelectorAll: () => [],
      querySelector: (selector) => selector === '.author-preview-pane' ? pane : null,
    };
    const previousObserver = window.ResizeObserver;
    let notify;
    let disconnected = 0;
    window.ResizeObserver = class {
      constructor(callback) { notify = () => callback([{ target: pane, contentRect: { width: pane.offsetWidth } }]); }
      observe(target) { assert.equal(target, pane); }
      disconnect() { disconnected++; }
    };
    try {
      await containerAuthor.init();
      assert.equal(containerAuthor.previewVisible, false);
      assert.equal(typeof notify, 'function', 'follow the pane when only the theme window resizes');
      pane.offsetWidth = 449;
      notify();
      assert.equal(containerAuthor.previewVisible, true);
      pane.offsetWidth = 0;
      notify();
      assert.equal(containerAuthor.previewVisible, false);
      containerAuthor.destroy();
      assert.equal(disconnected, 1);
      pane.offsetWidth = 449;
      notify();
      assert.equal(containerAuthor.previewVisible, false, 'late observer entries must not reactivate a destroyed pane');
    } finally {
      if (previousObserver === undefined) delete window.ResizeObserver;
      else window.ResizeObserver = previousObserver;
    }

    const leaving = makeAuthor();
    const late = deferred();
    globalThis.fetch = () => late.promise;
    const state = replacedState;
    leaving.renderedMomentPage = 2;
    leaving.activeSource = 'posts';
    const switching = leaving.switchSource('moments');
    await tick();
    leaving.destroy();
    await tick();
    assert.equal(timers.size, 0);
    await switching;
    let read = false;
    late.resolve({ ok: true, json() { read = true; return payload('late'); } });
    await tick();
    assert.equal(read, false);
    assert.equal(replacedState, state);
    assert.equal(leaving.momentLoadError, '');
    assert.equal(sessionEntries.size, 0);
  } finally {
    Object.assign(globalThis, original);
  }

} finally {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
  if (previousRequestAnimationFrame === undefined) delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame = previousRequestAnimationFrame;
  if (previousCancelAnimationFrame === undefined) delete globalThis.cancelAnimationFrame;
  else globalThis.cancelAnimationFrame = previousCancelAnimationFrame;
}

console.log('verify-explorer-interactions passed');
