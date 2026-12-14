import test from 'node:test';
import assert from 'node:assert/strict';
import { registerArchiveExplorer } from '../src/apps/explorer/archives/runtime.js';
import { registerCategoryPostsExplorer } from '../src/apps/explorer/categories/runtime.js';
import { registerTagPostsExplorer } from '../src/apps/explorer/tags/runtime.js';
import { registerAuthorPostsExplorer } from '../src/apps/explorer/author/runtime.js';
function createMiniDom(initialUrl = 'https://sky.example.test/', initialHtml = '') {
  const listeners = new Map();
  const historyStack = [{ url: initialUrl, state: { __skyScrollKey: 'initial' } }];
  let historyIndex = 0;
  let assignedUrl = null;
  function makeEventTarget(targetObj) {
    const map = new Map();
    targetObj.addEventListener = (type, fn, opts) => {
      if (!map.has(type))
        map.set(type, new Set());
      const entry = { fn, once: Boolean(opts?.once) };
      map.get(type).add(entry);
      if (opts?.signal) {
        opts.signal.addEventListener('abort', () => map.get(type)?.delete(entry), { once: true });
      }
    };
    targetObj.removeEventListener = (type, fn) => {
      const set = map.get(type);
      if (!set)
        return;
      for (const item of set) {
        if (item.fn === fn)
          set.delete(item);
      }
    };
    targetObj.dispatchEvent = (event) => {
      const set = map.get(event.type);
      if (!set)
        return true;
      for (const item of [...set]) {
        if (item.once)
          set.delete(item);
        item.fn.call(targetObj, event);
      }
      return !event.defaultPrevented;
    };
    return map;
  }
  return { get assignedUrl() { return assignedUrl; }, setAssignedUrl(u) { assignedUrl = u; }, historyStack, get historyIndex() { return historyIndex; }, setHistoryIndex(idx) { historyIndex = idx; }, listeners, makeEventTarget };
}
function buildWindowHtml({ title = 'Sky Blog', pageMode = 'window', windowVariant = 'browser', appId = 'reader', windowTitle = title, windowSubtitle = '', innerContent = '<article data-app-root="reader">Hello</article>' } = {}) {
  if (pageMode === 'auth') {
    return `<!doctype html><html><head><title>${title}</title></head><body data-page-mode="auth" data-app-id="auth"><main class="auth-gateway-card">Login</main></body></html>`;
  }
  if (windowVariant === 'none' || pageMode === 'browser-home') {
    return `<!doctype html><html><head><title>${title}</title></head><body data-page-mode="browser-home" data-window-variant="none" data-app-id=""><div id="window-frame-root"></div></body></html>`;
  }
  return `<!doctype html><html><head><title>${title}</title></head>
    <body data-page-mode="${pageMode}" data-window-variant="${windowVariant}" data-page-app="${appId}" data-app-id="${appId}">
      <div id="window-frame-root">
        <div class="macos-window" data-window-surface data-window-variant="${windowVariant}">
          <header><span data-window-title>${windowTitle}</span><span data-window-subtitle>${windowSubtitle}</span></header>
          <div class="window-body" data-window-scroll data-window-content-root>
            <div data-window-content-variant="${windowVariant}">${innerContent}</div>
          </div>
        </div>
      </div>
    </body></html>`;
}
test('policy natively intercepts same-origin links without .pjax-link and ignores auth, console, external, download, and desktop-editing links', async () => {
  const policy = await import('../src/core/navigation/policy.ts');
  const base = 'https://sky.example.test/archives';
  assert.equal(policy.shouldIgnoreVisit('/posts/hello', { currentUrl: base }), false);
  assert.equal(policy.shouldIgnoreVisit('https://other.example.com/a', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/login?redirect=/docs', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/console/dashboard', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/uc/profile', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/apis/api.console.halo.run/v1alpha1/posts', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/archives#top', { currentUrl: base }), true);
  assert.equal(policy.shouldIgnoreVisit('/photos', {
    currentUrl: base,
    el: { hasAttribute: (attr) => attr === 'data-no-swup', closest: () => null, getAttribute: () => null }
  }), true);
  assert.equal(policy.shouldIgnoreVisit('/photos', { currentUrl: base, isDesktopEditing: true }), true);
});
test('resolves dynamic containers across desktop->window, same-variant window, and moments-feed tag switches', async () => {
  const containers = await import('../src/core/navigation/containers.ts');
  const desktopState = { pageMode: 'browser-home', windowVariant: 'none', appId: '', hasContentRoot: false, hasMomentsFeed: false };
  const readerState = { pageMode: 'window', windowVariant: 'browser', appId: 'reader', hasContentRoot: true, hasMomentsFeed: false };
  const archivesState = { pageMode: 'window', windowVariant: 'browser', appId: 'explorer-archives', hasContentRoot: true, hasMomentsFeed: false };
  const docsState = { pageMode: 'window', windowVariant: 'docsme', appId: 'docsme', hasContentRoot: true, hasMomentsFeed: false };
  const momentsState = { pageMode: 'window', windowVariant: 'moments', appId: 'moments', hasContentRoot: true, hasMomentsFeed: true };
  assert.deepEqual(containers.resolveVisitContainers({
    from: desktopState, to: readerState,
    fromUrl: new URL('https://sky.example.test/'),
    toUrl: new URL('https://sky.example.test/posts/1')
  }), { scope: 'window', containers: ['#window-frame-root'] });
  assert.deepEqual(containers.resolveVisitContainers({
    from: readerState, to: archivesState,
    fromUrl: new URL('https://sky.example.test/posts/1'),
    toUrl: new URL('https://sky.example.test/archives')
  }), { scope: 'content', containers: ['[data-window-content-root]'] });
  assert.deepEqual(containers.resolveVisitContainers({
    from: archivesState, to: docsState,
    fromUrl: new URL('https://sky.example.test/archives'),
    toUrl: new URL('https://sky.example.test/docs/guide')
  }), { scope: 'window', containers: ['#window-frame-root'] });
  assert.deepEqual(containers.resolveVisitContainers({
    from: momentsState, to: momentsState,
    fromUrl: new URL('https://sky.example.test/moments?tag=life'),
    toUrl: new URL('https://sky.example.test/moments?tag=code')
  }), { scope: 'moments-feed', containers: ['[data-moments-feed-content]'] });
});
test('commits URL before sky:visit:ready, never defines window.pjax or dispatches pjax:*, and aborts in-flight visit on rapid consecutive clicks', async () => {
  const navMod = await import('../src/core/navigation/index.ts');
  const pjaxEvents = [];
  const readyRecords = [];
  const abortedSignals = [];
  const controller = navMod.createNavigationController({
    initialUrl: 'https://sky.example.test/',
    initialHtml: buildWindowHtml({ pageMode: 'browser-home', windowVariant: 'none', appId: '' }), onAnyEvent: (type) => {
      if (type.includes('pjax'))
        pjaxEvents.push(type);
    }, fetchPage: async (url, { signal }) => {
      const pathname = new URL(url).pathname;
      if (pathname === '/archives') {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 120);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          }, { once: true });
        });
        return {
          status: 200,
          url: 'https://sky.example.test/archives',
          html: buildWindowHtml({ title: '归档', windowVariant: 'browser', appId: 'explorer-archives', innerContent: '<div data-app-root="explorer-archives">Archives</div>' })
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
      return {
        status: 200,
        url: 'https://sky.example.test/docs',
        html: buildWindowHtml({ title: '文档', windowVariant: 'docsme', appId: 'docsme', innerContent: '<div data-app-root="docsme"><div class="docsme-main">Docs</div></div>' })
      };
    }
  });
  assert.equal(controller.getGlobalWindow().pjax, undefined);
  controller.onVisitReady((detail) => {
    readyRecords.push({ locationHref: controller.getLocationHref(), toUrl: detail.toUrl, appId: detail.appId, scope: detail.scope });
    detail.signal.addEventListener('abort', () => abortedSignals.push(detail.toUrl), { once: true });
  });
  const firstPromise = controller.navigate('/archives');
  const secondPromise = controller.navigate('/docs');
  const [firstOk, secondOk] = await Promise.all([firstPromise, secondPromise]);
  assert.equal(firstOk, false, 'preempted slow visit must resolve false immediately without blocking');
  assert.equal(secondOk, true, 'latest visit must succeed');
  assert.equal(readyRecords.length, 1, 'only the winning visit may mount');
  assert.equal(readyRecords[0].locationHref, 'https://sky.example.test/docs', 'URL must be committed before onVisitReady');
  assert.equal(readyRecords[0].appId, 'docsme');
  assert.equal(controller.getGlobalWindow().pjax, undefined);
  assert.deepEqual(pjaxEvents, [], 'zero pjax:* events may ever be dispatched');
});
test('vetoes programmatic, link, and popstate navigation when a registered leave guard returns false', async () => {
  const navMod = await import('../src/core/navigation/index.ts');
  const controller = navMod.createNavigationController({
    initialUrl: 'https://sky.example.test/posts/1',
    initialHtml: buildWindowHtml({ title: 'Post 1', appId: 'reader' }), fetchPage: async (url) => ({ status: 200, url, html: buildWindowHtml({ title: 'Post 2', appId: 'reader' }) })
  });
  await controller.navigate('/posts/2');
  assert.equal(controller.getLocationHref(), 'https://sky.example.test/posts/2');
  let allowLeave = false;
  const unregister = controller.registerLeaveGuard(() => allowLeave);
  const blockedForward = await controller.navigate('/posts/3');
  assert.equal(blockedForward, false);
  assert.equal(controller.getLocationHref(), 'https://sky.example.test/posts/2');
  const popstateAllowed = await controller.simulatePopstateBack();
  assert.equal(popstateAllowed, false, 'popstate back must be vetoed and rolled back when leave guard returns false');
  assert.equal(controller.getLocationHref(), 'https://sky.example.test/posts/2');
  allowLeave = true;
  unregister();
  const allowedBack = await controller.simulatePopstateBack();
  assert.equal(allowedBack, true);
  assert.equal(controller.getLocationHref(), 'https://sky.example.test/posts/1');
});
test('aborts Swup swap and hands off to native location.assign on auth redirect or missing #window-frame-root', async () => {
  const navMod = await import('../src/core/navigation/index.ts');
  let nativeAssigned = '';
  const controller = navMod.createNavigationController({
    initialUrl: 'https://sky.example.test/docs',
    initialHtml: buildWindowHtml({ title: 'Docs', windowVariant: 'docsme', appId: 'docsme' }), onNativeAssign: (url) => { nativeAssigned = url; }, fetchPage: async () => ({
      status: 200,
      url: 'https://sky.example.test/login?redirect=/docs/private',
      html: buildWindowHtml({ title: '登录', pageMode: 'auth', appId: 'auth' })
    })
  });
  const swapped = await controller.navigate('/docs/private');
  assert.equal(swapped, false);
  assert.equal(nativeAssigned, 'https://sky.example.test/login?redirect=/docs/private');
  assert.equal(controller.getBodyDataset().appId, 'docsme', 'active window DOM must remain untouched before native auth redirect');
});
test('submits POST forms once with original method and body and never replays as GET on HTTP 422/500', async () => {
  const navMod = await import('../src/core/navigation/index.ts');
  const requests = [];
  let nextStatus = 200;
  const controller = navMod.createNavigationController({
    initialUrl: 'https://sky.example.test/shop/orders',
    initialHtml: buildWindowHtml({ title: 'Orders', windowVariant: 'shop', appId: 'shop' }), fetchPage: async (url, options) => {
      requests.push({ url, method: options.method || 'GET', body: options.body });
      return {
        status: nextStatus,
        url: 'https://sky.example.test/shop/orders?updated=1',
        html: buildWindowHtml({ title: 'Orders Updated', windowVariant: 'shop', appId: 'shop' })
      };
    }
  });
  nextStatus = 422;
  const failedOk = await controller.submitForm({
    action: 'https://sky.example.test/shop/orders/cancel',
    method: 'POST', body: new URLSearchParams({ orderId: '42' })
  });
  assert.equal(failedOk, false);
  assert.equal(requests.length, 1, 'failed POST must not replay as GET');
  assert.equal(requests[0].method, 'POST');
  nextStatus = 200;
  const successOk = await controller.submitForm({
    action: 'https://sky.example.test/shop/orders/cancel',
    method: 'POST', body: new URLSearchParams({ orderId: '42' })
  });
  assert.equal(successOk, true);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].method, 'POST');
  assert.equal(controller.getLocationHref(), 'https://sky.example.test/shop/orders?updated=1');
});
test('snapshots and restores independent multi-container scroll positions across history back/forward', async () => {
  const scrollMod = await import('../src/core/navigation/window-scroll.ts');
  const store = scrollMod.createWindowScrollStore();
  const containersPageA = new Map([
    ['.window-body', { scrollTop: 420, scrollLeft: 0 }],
    ['.docsme-tree', { scrollTop: 185, scrollLeft: 0 }],
    ['.docsme-main', { scrollTop: 763, scrollLeft: 22 }]
  ]);
  store.save('key-a', (selector) => containersPageA.get(selector) || null);
  const restored = new Map(Array.from(containersPageA.keys(), key => [key, { scrollTop: 0, scrollLeft: 0 }]));
  const didRestore = store.restore('key-a', (selector) => restored.get(selector) || null);
  assert.equal(didRestore, true);
  assert.equal(restored.get('.window-body')?.scrollTop, 420);
  assert.equal(restored.get('.docsme-tree')?.scrollTop, 185);
  assert.deepEqual(restored.get('.docsme-main'), { scrollTop: 763, scrollLeft: 22 });
  store.resetToTop(selector => restored.get(selector));
  assert.deepEqual(restored.get('.docsme-main'), { scrollTop: 0, scrollLeft: 0 });
  assert.equal(restored.get('.docsme-tree').scrollTop, 185, 'resetting the document must not reset the tree');
});

test('browser snapshots only inspect panes in the outgoing application', async t => {
  const { createWindowScrollStore } = await import('../src/core/navigation/window-scroll.ts');
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => previous ? Object.defineProperty(globalThis, 'document', previous) : delete globalThis.document);
  const dataset = { appId: 'explorer-categories' };
  const queries = [];
  const posts = { scrollTop: 328, scrollLeft: 0 };
  globalThis.document = { body: { dataset }, querySelector(selector) {
    queries.push(selector);
    return selector === '.category-posts-scroll' ? posts : null;
  } };
  const store = createWindowScrollStore();
  store.save('categories');
  assert.ok(queries.includes('.category-preview-scroll'));
  assert.ok(!queries.includes('.docsme-tree'));
  queries.length = 0;
  dataset.appId = 'reader';
  store.save('article');
  assert.deepEqual(queries, ['.window-body', '[data-window-scroll]']);
  posts.scrollTop = 0;
  dataset.appId = 'explorer-categories';
  assert.ok(store.restore('categories'));
  assert.equal(posts.scrollTop, 328);
});

// Exercise the installed Swup navigation pipeline with an offline DOM and history.
function installNavigationDom(t) {
  const location = new URL('https://sky.example.test/archives');
  const history = {
    state: { source: 'swup', index: 1, url: '/archives', __skyScrollKey: 'archives', __skyHistIdx: 0 },
    replaceState(state, _, url) { this.state = state; location.href = new URL(url, location).href; },
    pushState(...args) { this.replaceState(...args); }
  };
  const position = () => ({ scrollTop: 0, scrollLeft: 0 });
  let body, months, posts, preview;
  function swap() {
    body = position();
    months = location.pathname === '/archives' ? position() : null;
    posts = months ? position() : null;
    preview = months ? position() : null;
  }
  swap();
  const document = Object.assign(new EventTarget(), {
    baseURI: location.href,
    querySelector(selector) {
      if (selector === '.window-body' || selector === '[data-window-scroll]') return body;
      if (selector === '.archive-pane-scroll' || selector === '[data-archive-month-list]') return months;
      if (selector === '.archive-pane-scroll--posts') return posts;
      if (selector === '.archive-pane-scroll--preview') return preview;
      return null;
    },
    getElementById(id) { return id === 'section' ? { scrollIntoView() { body.scrollTop = 810; } } : null; }
  });
  const window = Object.assign(new EventTarget(), { location, history });
  for (const [key, value] of Object.entries({ window, document, DOMParser: class { parseFromString() { return {}; } } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
    globalThis[key] = value;
  }
  return {
    swap, history,
    get body() { return body; }, get months() { return months; },
    get posts() { return posts; }, get preview() { return preview; }
  };
}
async function createScrollNavigation(t) {
  const { default: Swup } = await import('swup');
  const { createSwupWindowScrollPlugin, createWindowScrollStore, ensureHistoryScrollKey } = await import('../src/core/navigation/window-scroll.ts');
  const dom = installNavigationDom(t);
  class OfflineSwup extends Swup { enable() {} }
  const swup = new OfflineSwup({ animationSelector: false, animateHistoryBrowsing: true });
  swup.classes = { clear() {}, add() {}, remove() {} };
  swup.hooks.replace('page:load', visit => ({ url: visit.to.url, html: '' }));
  swup.hooks.replace('content:replace', visit => { dom.swap(visit); ensureHistoryScrollKey(); });
  swup.hooks.replace('visit:fail', (_, { error }) => { if (error) throw error; });
  const store = createWindowScrollStore();
  swup.use(createSwupWindowScrollPlugin(store));
  // handlePopState starts navigation without returning its promise.
  let pending;
  const navigate = swup.performNavigation.bind(swup);
  swup.performNavigation = visit => pending = navigate(visit, { animate: false });
  return Object.assign(dom, {
    swup, store,
    push: (url, el) => swup.performNavigation(swup.createVisit({ to: url, hash: '', el })),
    pop(state) {
      dom.history.replaceState(state, '', state.url);
      pending = null;
      swup.handlePopState({ state });
      assert.ok(pending, 'expected Swup to handle popstate');
      return pending;
    }
  });
}

test('the installed preload plugin shares an in-flight page across fragments and retries failed hints', async t => {
  const { installSwupPreloadExtension } = await import('../src/core/navigation/preload.ts');
  const { swup } = await createScrollNavigation(t);
  swup.hooks.off('page:load');
  const handlers = {};
  let mount;
  window.requestIdleCallback = fn => { mount = fn; return 1; };
  document.addEventListener = (name, fn) => { handlers[name] = fn; };
  class Anchor {
    constructor(path) { this.href = new URL(path, document.baseURI).href; }
    isConnected = true;
    matches(selector) { return selector === ':focus-visible'; }
    closest(selector) { return selector === 'a[href]' ? this : null; }
    getAttribute(name) { return name === 'href' ? this.href : null; }
  }
  for (const name of ['HTMLAnchorElement', 'SVGAElement']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name]);
    globalThis[name] = Anchor;
  }
  const requests = [];
  swup.fetchPage = url => {
    const gate = Promise.withResolvers();
    requests.push({ url, ...gate });
    return gate.promise;
  };
  installSwupPreloadExtension(swup, { warmAppAssets: async () => {}, inferAppId: () => 'reader' });
  mount();
  await import('@swup/preload-plugin');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof swup.preload, 'function');
  const focus = (path, timeStamp) => handlers.focusin({ target: new Anchor(path), timeStamp });
  const direct = [];
  const load = to => swup.hooks.call('page:load', swup.createVisit({ to }), { options: {} }, () => {
    direct.push(to);
    return { url: to, html: 'direct' };
  });
  const path = '/posts/a?lang=zh';
  focus(path + '#intro', 100);
  focus(path + '#notes', 200);
  const reused = load(path);
  const other = await load('/posts/a?lang=en');
  assert.equal(other.html, 'direct');
  assert.deepEqual(requests.map(item => item.url), [path]);
  assert.deepEqual(direct, ['/posts/a?lang=en']);
  requests[0].resolve({ url: path, html: 'from preload' });
  assert.equal((await reused).html, 'from preload');
  focus('/posts/b', 300);
  const retry = load('/posts/b');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests.length, 2);
  assert.equal(direct.length, 1, 'await the hint before falling back');
  requests[1].reject(new Error('preload failed'));
  assert.equal((await retry).html, 'direct');
  assert.deepEqual(direct, ['/posts/a?lang=en', '/posts/b']);
});

test('browser visits own their feedback through same-URL replacement, failure and native handoff', { timeout: 5000 }, async t => {
  const { default: Swup } = await import('swup');
  const { initNavigation, navigate, registerLeaveGuard } = await import('../src/core/navigation/index.ts');
  installNavigationDom(t);
  const busy = {};
  const assigned = [];
  const protocol = appId => ({
    body: { dataset: { appId, pageMode: 'window', windowVariant: 'browser' } },
    querySelector: selector => selector === '#window-frame-root' ? {} : null,
    querySelectorAll: selector => selector === '[data-window-content-root]' ? [{}] : []
  });
  Object.assign(document, protocol('explorer-archives'), {
    documentElement: { dataset: busy },
    getElementById: id => id === 'swup-announcer' ? {} : null
  });
  Object.assign(window, { innerWidth: 1280, innerHeight: 800, requestIdleCallback: () => 1 });
  window.location.assign = href => assigned.push(href);
  DOMParser.prototype.parseFromString = appId => protocol(appId);
  // Keep Swup's real navigate/performNavigation/renderPage and hook ordering,
  // substituting just the browser bindings, HTML responses and paint.
  t.mock.method(Swup.prototype, 'enable', function () {
    this.use(this.options.plugins.find(plugin => plugin.name === 'SkyWindowScrollPlugin'));
  });
  const failures = [], swaps = [], aborts = [], loads = [], hints = [];
  const slowAssets = Promise.withResolvers();
  document.addEventListener('sky:visit:abort', event => aborts.push(event.detail));
  const swup = initNavigation({
    inferAppId: () => 'reader',
    warmAppAssets: async (_, { signal }) => { hints.push(signal); },
    ensureAppAssetsLoaded: async appId => {
      if (appId === 'broken') throw new Error('missing reader assets');
      if (appId === 'slow') await slowAssets.promise;
    },
    onAfterSwap: (detail, motion) => { swaps.push({ detail, motion }); }
  });
  assert.equal(initNavigation(), swup);
  swup.animatePageIn = async () => {};
  swup.replaceContent = () => {
    assert.equal(busy.swupBusy, undefined, 'clear feedback before displaying the next page');
    return true;
  };
  swup.hooks.replace('visit:fail', (_, { error }) => { failures.push(error.message); });
  swup.hooks.replace('page:load', visit => {
    const gate = Promise.withResolvers();
    loads.push(appId => gate.resolve({ url: visit.to.url, html: appId }));
    return gate.promise;
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const path = '/posts/same';
  const rect = { left: 180, right: 280, top: 320, bottom: 338, width: 100, height: 18 };
  const pane = { getBoundingClientRect: () => ({ left: 100, right: 400, top: 60, bottom: 480 }) };
  const sourceEl = {
    href: new URL(path, document.baseURI).href, isConnected: true, dataset: { postKey: 'same' },
    closest: selector => selector.startsWith('a[data-post-key]') ? sourceEl : selector.includes('.archive-pane-scroll--posts') ? pane : null,
    querySelector: selector => selector.includes('.archive-entry-title--file')
      ? { textContent: '文章', getBoundingClientRect: () => ({ ...rect }) } : null
  };
  const first = navigate(path, { sourceEl });
  await tick();
  assert.equal(busy.swupBusy, 'true');
  const second = navigate(path, { sourceEl });
  await tick();
  assert.equal(await first, false);
  assert.equal(aborts.length, 1);
  assert.deepEqual(hints.map(hint => hint.aborted), [true, false]);
  assert.equal(busy.swupBusy, 'true');
  loads[0]('reader');
  await tick();
  assert.equal(swaps.length, 0);
  assert.equal(busy.swupBusy, 'true', 'a late response cannot dismiss the next visit');
  rect.top -= 70;
  rect.bottom -= 70;
  loads[1]('reader');
  await tick();
  assert.equal(await second, true);
  assert.equal(swaps.length, 1);
  assert.deepEqual(swaps[0].motion.postTitle, { key: 'same', text: '文章', rect });
  assert.equal(swaps[0].motion.signal.aborted, false);

  const warnings = t.mock.method(console, 'warn');
  const followed = [];
  function click(to, follow = visit => { followed.push(visit.to.url); }) {
    const event = new Event('click', { cancelable: true });
    const result = swup.hooks.callSync('link:click', swup.createVisit({ to, hash: '' }),
      { el: { href: to }, event }, follow);
    assert.equal(event.defaultPrevented, true);
    assert.equal(result, undefined);
    assert.equal(warnings.mock.calls.some(({ arguments: [message] }) =>
      String(message).includes("will not await Promises in handler for synchronous hook 'link:click'")), false);
  }
  let decide = () => true;
  const unregister = registerLeaveGuard(({ trigger }) => trigger === 'click' ? decide() : true);
  click('/sync');
  assert.deepEqual(followed, ['/sync']);
  assert.throws(() => click('/error', () => { throw new Error('navigation failed'); }), /navigation failed/);
  for (const veto of [
    () => false, async () => false,
    () => { throw new Error('guard'); }, async () => { throw new Error('guard'); }
  ]) {
    decide = veto;
    click('/blocked');
    await tick();
  }
  decide = async () => true;
  click('/async');
  assert.deepEqual(followed, ['/sync']);
  await tick();
  assert.deepEqual(followed, ['/sync', '/async']);
  click('/older');
  decide = () => false;
  click('/newer');
  await tick();
  assert.deepEqual(followed, ['/sync', '/async'], 'even a vetoed click supersedes the prior intent');
  decide = async () => true;
  click('/before-back');
  window.dispatchEvent(new Event('popstate'));
  await tick();
  assert.deepEqual(followed, ['/sync', '/async'], 'a traversal supersedes the prior click');

  const guard = Promise.withResolvers();
  decide = () => guard.promise;
  click('/old');
  const broken = navigate('/broken');
  await tick();
  guard.resolve(true);
  await tick();
  assert.deepEqual(followed, ['/sync', '/async']);
  unregister();
  assert.equal(swaps[0].motion.signal.aborted, true, 'cancel presentation at the start of the next request');
  assert.equal(swaps[0].detail.signal.aborted, false, 'keep the current app usable until the swap');
  loads[2]('broken');
  await tick();
  assert.equal(await broken, false);
  assert.deepEqual(failures, ['missing reader assets']);
  assert.equal(swaps.length, 1);
  assert.equal(busy.swupBusy, undefined);

  const handoff = navigate('/redirect');
  await tick();
  loads[3]('auth');
  await tick();
  assert.equal(await handoff, false);
  assert.deepEqual(assigned, ['https://sky.example.test/redirect']);
  assert.deepEqual(aborts.map(event => event.abortedToNative), [false, false, true]);
  assert.equal(busy.swupBusy, undefined);
  assert.equal(swaps.length, 1);

  // Once Swup is entering a page, another navigation queues instead of firing
  // visit:abort. A third intent may overwrite that queue before visit:start.
  document.body.dataset.appId = 'explorer-archives';
  const entering = Promise.withResolvers();
  swup.animatePageIn = () => entering.promise;
  const clipped = navigate(path, { sourceEl });
  await tick();
  rect.top = 50;
  rect.bottom = 68;
  loads[4]('reader');
  await tick();
  assert.equal(swaps[1].motion.postTitle, null, 'the source scrolled out of its pane before replacement');
  const queued = navigate('/queued');
  await tick();
  assert.equal(await clipped, false);
  assert.equal(swaps[1].motion.signal.aborted, true);
  assert.equal(swaps[1].detail.signal.aborted, false);
  click('/latest', visit => { void swup.performNavigation(visit); });
  assert.equal(await queued, false);
  assert.equal(loads.length, 5);
  entering.resolve();
  await tick();
  assert.equal(busy.swupBusy, 'true');
  assert.equal(window.location.pathname, '/latest');
  loads[5]('reader');
  await tick();
  assert.equal(busy.swupBusy, undefined);
  assert.equal(swaps.length, 3);
  assert.equal(swaps[2].motion.signal.aborted, false);

  const slow = navigate('/slow');
  await tick();
  loads[6]('slow');
  await tick();
  assert.equal(busy.swupBusy, 'true');
  const waiting = navigate('/waiting');
  await tick();
  assert.equal(await slow, false);
  assert.equal(busy.swupBusy, undefined, 'a queued replacement immediately retires the old wait indication');
  slowAssets.reject(new Error('slow asset failure'));
  await tick();
  assert.equal(await Promise.race([waiting, tick().then(() => 'unsettled')]), false, 'a failed swap must settle its queued visit');
  assert.equal(busy.swupBusy, undefined);
  const recovery = navigate('/recovery');
  await tick();
  const commit = t.mock.method(window.history, 'replaceState');
  loads[7]('reader');
  await tick();
  assert.equal(await recovery, true);
  assert.equal(commit.mock.callCount(), 1, 'commit the index and scroll key in a single history write');
  assert.equal(window.history.state.__skyHistIdx, swaps.length);
  assert.match(window.history.state.__skyScrollKey, /^sky-/);
  assert.equal(window.location.pathname, '/recovery', 'the failed queue cannot run after a later success');
  assert.equal(loads.length, 8);

  const pending = Promise.withResolvers();
  const removeGuard = registerLeaveGuard(() => pending.promise);
  click('/after-destroy');
  swup.clickDelegate = { destroy() {} };
  await swup.destroy();
  pending.resolve(true);
  await tick();
  removeGuard();
  assert.deepEqual(followed, ['/sync', '/async']);
});

test('history metadata preserves existing scroll keys and plugin state without redundant writes', async t => {
  const { ensureHistoryScrollKey } = await import('../src/core/navigation/window-scroll.ts');
  const { history } = installNavigationDom(t);
  const write = t.mock.method(history, 'replaceState');
  const initial = { ...history.state, __themeOnlinePrivatePage: true };
  history.state = initial;
  assert.equal(ensureHistoryScrollKey(window, 7), 'archives');
  assert.deepEqual(history.state, { ...initial, __skyHistIdx: 7 });
  assert.equal(ensureHistoryScrollKey(window, 7), 'archives');
  assert.equal(ensureHistoryScrollKey(window), 'archives');
  assert.equal(write.mock.callCount(), 1);
  history.state = { ...initial, __skyScrollKey: null };
  const key = ensureHistoryScrollKey(window);
  assert.match(key, /^sky-/);
  assert.deepEqual(history.state, { ...initial, __skyScrollKey: key });
  assert.equal(write.mock.callCount(), 2);
});

test('Swup restores the reader and independent archive panes on successive back/forward visits', async t => {
  const nav = await createScrollNavigation(t);
  const archives = nav.history.state;
  nav.months.scrollTop = 74;
  nav.posts.scrollTop = 420;
  nav.preview.scrollTop = 88;
  await nav.push('/posts/one');
  const reader = nav.history.state;
  nav.body.scrollTop = 628;
  nav.body.scrollLeft = 12;
  await nav.pop(archives);
  assert.equal(nav.body.scrollTop, 0, 'the reader must not overwrite the archive entry');
  assert.equal(nav.months.scrollTop, 74);
  assert.equal(nav.posts.scrollTop, 420);
  assert.equal(nav.preview.scrollTop, 88);
  nav.posts.scrollTop = 530;
  await nav.pop(reader);
  assert.deepEqual(nav.body, { scrollTop: 628, scrollLeft: 12 });
  nav.body.scrollTop = 990;
  await nav.pop(archives);
  assert.equal(nav.posts.scrollTop, 530);
  await nav.pop(reader);
  assert.equal(nav.body.scrollTop, 990);
});

const explorers = {
  archives: registerArchiveExplorer, categories: registerCategoryPostsExplorer,
  tags: registerTagPostsExplorer, author: registerAuthorPostsExplorer
};
async function explorerNavigation(t, app = 'archives') {
  const nav = await createScrollNavigation(t);
  let createState;
  explorers[app]({ data(_name, create) { createState = create; } });
  const { installSwupPreloadExtension } = await import('../src/core/navigation/preload.ts');
  const hints = [], focused = [];
  window.requestIdleCallback = () => 1;
  window.requestAnimationFrame = callback => setImmediate(callback);
  installSwupPreloadExtension(nav.swup, { inferAppId: () => 'reader', warmAppAssets: async id => hints.push(id) });
  nav.swup.preload = url => hints.push(url);
  document.body = { dataset: {} };
  const query = document.querySelector;
  const swap = nav.swap;
  function link(key, preview = false) {
    const row = Object.assign(new EventTarget(), {
      dataset: preview ? {} : { postKey: key, postTitle: '文章 ' + key },
      href: new URL('/posts/' + key, document.baseURI).href,
      isConnected: true,
      matches: selector => selector === ':focus-visible',
      closest(selector) {
        if (selector === 'a[href]' || selector.includes(preview ? 'preview-action' : '[data-post-key]')) return this;
        if (selector.includes('[inert]') && this.inert) return this;
        return null;
      },
      getClientRects() { return this.hidden ? [] : [{}]; },
      checkVisibility() { return !this.hidden; },
      focus(options) {
        assert.equal(options.preventScroll, true);
        document.activeElement = this;
        this.dispatchEvent(new Event('focus'));
        const event = new Event('focusin', { bubbles: true });
        this.dispatchEvent(event);
        if (!event.cancelBubble) {
          Object.defineProperty(event, 'target', { value: this });
          document.dispatchEvent(event);
        }
      }
    });
    row.addEventListener('focus', () => {
      assert.ok(row.isConnected, 'the previous document must never receive focus');
      focused.push(key);
      if (app === 'author') nav.state.selectPost(key, row.dataset.postTitle);
      else nav.state.selectPost(row);
      // x-text updates on the next flush. Author switches whole panels with x-show at paint.
      const pane = nav.preview;
      queueMicrotask(() => {
        if (app === 'author') window.requestAnimationFrame(() => { pane.scrollTop = 0; });
        else pane.scrollTop = 0;
      });
    });
    return row;
  }
  nav.swap = visit => {
    for (const row of nav.rows || []) row.isConnected = false;
    swap();
    const post = visit?.to.url.split('/posts/')[1];
    document.body.dataset.appId = post ? 'reader' : 'explorer-' + app;
    document.activeElement = post ? document.body : { matches: selector => selector.includes('[data-window-content-variant]') };
    nav.state = createState();
    nav.rows = post ? [] : ['first', 'one', 'two'].map(key => link(key));
    document.querySelectorAll = selector => selector.includes('[data-post-key]') ? nav.rows : [];
    document.querySelector = selector => {
      if (post && selector.includes('.post-reader-frame')) return { dataset: { postName: post } };
      if (selector.endsWith('-posts-scroll')) return nav.posts;
      if (selector.endsWith('-preview-scroll')) return nav.preview;
      return query(selector);
    };
  };
  nav.swap();
  return Object.assign(nav, { hints, focused, link });
}

for (const app of Object.keys(explorers)) {
  test(`Swup returns to the live ${app} post without speculative focus work or preview scroll loss`, async t => {
    const nav = await explorerNavigation(t, app);
    const focusEvents = [];
    document.addEventListener('focusin', event => focusEvents.push(event.target.dataset.postKey));
    const list = nav.history.state;
    nav.posts.scrollTop = 427;
    nav.preview.scrollTop = 91;
    const source = app === 'author' ? nav.link('two', true) : nav.rows[2];
    await nav.push('/posts/two', source);
    const reader = nav.history.state;
    const saved = nav.store.snapshot(list.__skyScrollKey);
    assert.deepEqual(structuredClone(saved), saved, 'the scroll snapshot only contains data');
    nav.swup.hooks.once('content:replace', visit => {
      nav.rows.reverse();
      visit.a11y = { focus: { selector: 'body', wait: true } };
    });
    await nav.pop(list);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(nav.focused, ['two']);
    assert.deepEqual(focusEvents, ['two'], 'restoring a row must not suppress unrelated focus listeners');
    assert.equal(document.activeElement, nav.rows[0]);
    assert.equal(nav.swup.visit.a11y.focus, false, 'late a11y focus must not displace the row');
    assert.equal(nav.state.activePostKey, 'two');
    assert.equal(nav.state.activePostTitle, '文章 two');
    assert.equal(nav.posts.scrollTop, 427);
    assert.equal(nav.preview.scrollTop, 91);
    assert.deepEqual(nav.hints, []);
    await nav.pop(reader);
    await nav.pop(list);
    assert.deepEqual(nav.focused, ['two', 'two']);
    assert.deepEqual(nav.hints, []);
    document.activeElement = document.body;
    nav.rows[2].focus({ preventScroll: true });
    assert.deepEqual(nav.hints, ['reader', '/posts/two'], 'later keyboard focus on that row still preloads');
  });
}

test('return focus yields to missing or hidden rows, another app and an existing control', async t => {
  const nav = await explorerNavigation(t);
  const list = nav.history.state;
  nav.posts.scrollTop = 210;
  await nav.push('/posts/two', nav.rows[2]);
  const reader = nav.history.state;
  for (const change of [
    () => nav.rows.pop(),
    () => { nav.rows[2].hidden = true; },
    () => { nav.rows[2].inert = true; },
    () => { nav.rows[2].checkVisibility = () => false; },
    () => { document.hidden = true; },
    () => { document.activeElement = { matches: () => false }; },
    () => { document.body.dataset.appId = 'photos'; }
  ]) {
    nav.swup.hooks.once('content:replace', change);
    await nav.pop(list);
    assert.deepEqual(nav.focused, []);
    assert.equal(nav.posts.scrollTop, 210);
    document.hidden = false;
    await nav.pop(reader);
  }
  assert.deepEqual(nav.hints, []);
});

test('a hash does not select the previous row, even when its target is missing', async t => {
  const nav = await explorerNavigation(t);
  const list = nav.history.state;
  nav.posts.scrollTop = 95;
  await nav.push('/posts/one', nav.rows[1]);
  const reader = nav.history.state;
  await nav.pop({ ...list, url: '/archives#missing' });
  assert.equal(nav.posts.scrollTop, 95);
  await nav.pop(reader);
  await nav.pop({ ...list, url: '/archives#section' });
  assert.equal(nav.body.scrollTop, 810);
  assert.deepEqual(nav.focused, []);
});

test('a mismatched reader or unrelated navigation cannot leave a stale return target', async t => {
  const nav = await explorerNavigation(t);
  const list = nav.history.state;
  await nav.push('/posts/two', nav.rows[1]);
  await nav.pop(list);
  assert.deepEqual(nav.focused, []);
  await nav.push('/posts/two', nav.rows[2]);
  await nav.pop(list);
  assert.deepEqual(nav.focused, ['two']);
  await nav.push('/posts/one');
  await nav.pop(list);
  assert.deepEqual(nav.focused, ['two']);
});

test('a late response to an interrupted click cannot change the committed post for that list', async t => {
  const nav = await explorerNavigation(t);
  const list = nav.history.state;
  const loading = Promise.withResolvers();
  const delayed = Promise.withResolvers();
  nav.swup.hooks.once('page:load', () => {
    loading.resolve();
    return delayed.promise;
  });
  const first = nav.push('/posts/one', nav.rows[1]);
  await loading.promise;
  await nav.push('/posts/two', nav.rows[2]);
  delayed.resolve();
  await first;
  await nav.pop(list);
  assert.deepEqual(nav.focused, ['two']);
});

test('popstate uses the exact list entry and skips a superseded swap even if history already moved', async t => {
  const nav = await explorerNavigation(t);
  const first = nav.history.state;
  nav.posts.scrollTop = 201;
  await nav.push('/posts/one', nav.rows[1]);
  const reader = nav.history.state;
  nav.body.scrollTop = 690;
  await nav.push('/archives');
  assert.deepEqual(nav.focused, [], 'a new visit to the same URL is not a return');
  const second = nav.history.state;
  nav.posts.scrollTop = 402;
  await nav.push('/posts/two', nav.rows[2]);
  const gate = Promise.withResolvers();
  const entering = Promise.withResolvers();
  nav.swup.hooks.once('content:replace', () => {
    entering.resolve(nav.body);
    return gate.promise;
  });
  const back = nav.pop(second);
  const transientBody = await entering.promise;
  await nav.pop(reader);
  gate.resolve();
  await back;
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(nav.focused, []);
  assert.equal(transientBody.scrollTop, 0, 'the intermediate list must not adopt the queued reader scroll');
  assert.equal(nav.body.scrollTop, 690, 'a queued back must not save the intermediate list over the reader');
  await nav.pop(first);
  assert.deepEqual(nav.focused, ['one']);
  assert.equal(nav.posts.scrollTop, 201);
  await nav.pop(reader);
  await nav.pop(second);
  assert.deepEqual(nav.focused, ['one', 'two']);
  assert.equal(nav.posts.scrollTop, 402);
});

test('Swup honors a local history key and prioritizes a matching hash without losing the new page key', async t => {
  const nav = await createScrollNavigation(t);
  const local = { ...nav.history.state, __skyScrollKey: 'local', __skyHistIdx: 9, title: 'Local' };
  nav.history.replaceState(local, '', local.url);
  nav.body.scrollTop = 155;
  await nav.push('/posts/two');
  const reader = nav.history.state;
  nav.body.scrollTop = 340;
  await nav.pop({ ...local, url: '/archives#missing' });
  assert.equal(nav.body.scrollTop, 155);
  assert.equal(nav.history.state.__skyHistIdx, 9);
  assert.equal(nav.history.state.title, 'Local');
  await nav.pop({ ...reader, url: '/posts/two#section' });
  assert.equal(nav.body.scrollTop, 810);
  nav.body.scrollTop = 910;
  await nav.pop(local);
  assert.equal(nav.body.scrollTop, 155);
  await nav.pop(reader);
  assert.equal(nav.body.scrollTop, 910);
});

for (const hook of ['visit:abort', 'visit:fail']) {
  test(`Swup ${hook} before replacement keeps the displayed page's scroll key`, async t => {
    const nav = await createScrollNavigation(t);
    const archives = nav.history.state;
    nav.body.scrollTop = 123;
    await nav.push('/posts/three');
    const reader = nav.history.state;
    nav.body.scrollTop = 456;
    nav.history.replaceState(archives, '', archives.url);
    const interrupted = nav.swup.createVisit({ to: archives.url, hash: '' });
    interrupted.history.popstate = true;
    await nav.swup.hooks.call('visit:start', interrupted, undefined);
    await nav.swup.hooks.call(hook, interrupted, {}, () => {});
    nav.body.scrollTop = 567;
    await nav.push('/other');
    const saved = {};
    nav.store.restore(reader.__skyScrollKey, selector => selector === '.window-body' ? saved : null);
    assert.equal(saved.scrollTop, 567);
    await nav.pop(archives);
    assert.equal(nav.body.scrollTop, 123);
  });
}
