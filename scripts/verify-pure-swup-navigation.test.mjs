import test from 'node:test';
import assert from 'node:assert/strict';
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
  const containersPageA = new Map([['.window-body', { scrollTop: 420, scrollLeft: 0 }], ['.docsme-sidebar-scroll', { scrollTop: 185, scrollLeft: 0 }]]);
  store.save('key-a', (selector) => containersPageA.get(selector) || null);
  const restored = new Map([['.window-body', { scrollTop: 0, scrollLeft: 0 }], ['.docsme-sidebar-scroll', { scrollTop: 0, scrollLeft: 0 }]]);
  const didRestore = store.restore('key-a', (selector) => restored.get(selector) || null);
  assert.equal(didRestore, true);
  assert.equal(restored.get('.window-body')?.scrollTop, 420);
  assert.equal(restored.get('.docsme-sidebar-scroll')?.scrollTop, 185);
});
