import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { createShikiIncrementalBridge } from '../src/core/navigation/plugin-lifecycle.ts';
const root = process.cwd();
const momentsPath = path.join(root, 'templates/modules/moments-app/list.html');
const navIndexPath = path.join(root, 'src/core/navigation/index.ts');
const pluginLifecyclePath = path.join(root, 'src/core/navigation/plugin-lifecycle.ts');
const momentsSource = fs.readFileSync(momentsPath, 'utf8');
const navIndexSource = fs.readFileSync(navIndexPath, 'utf8');
const pluginLifecycleSource = fs.readFileSync(pluginLifecyclePath, 'utf8');
function extractAlpineData(source, marker) {
  const markerIndex = source.indexOf(marker);
  assert.ok(markerIndex >= 0, `missing ${marker}`);
  const dataIndex = source.indexOf('x-data="', markerIndex);
  assert.ok(dataIndex >= 0, `missing x-data after ${marker}`);
  const dataStart = dataIndex + 'x-data="'.length;
  const dataEnd = source.indexOf('"\n', dataStart);
  assert.ok(dataEnd > dataStart, `unterminated x-data after ${marker}`);
  return source.slice(dataStart, dataEnd);
}
function assertWaterfallContract(source, marker, appId) {
  const expression = extractAlpineData(source, marker);
  assert.doesNotThrow(() => new Function('$el', `return (${expression});`)({ dataset: { nextUrl: '/next' } }), `${appId} Alpine data must remain valid JavaScript`);
  const required = ['requestController: null', 'generation: 0', 'resumePaginationAfterNavigationError: false', 'new AbortController()', 'if (!res.ok)', 'generation !== this.generation', 'requestPath !== this.currentPath()',
    'requestUrl !== this.nextUrl', 'this.appRoot() !== appRoot', 'this.feedList() !== targetList', 'this.requestController?.abort()', 'navigationIntentId: null', "document.addEventListener('sky:visit:start', this._onVisitStart)",
    "document.addEventListener('sky:visit:ready', this._onVisitReady)", "document.addEventListener('sky:visit:abort', this._onVisitAbort)", "document.removeEventListener('sky:visit:start', this._onVisitStart)",
    "document.removeEventListener('sky:visit:ready', this._onVisitReady)", "document.removeEventListener('sky:visit:abort', this._onVisitAbort)", "this.$el.closest('[data-app-root]')",
    `root.dataset.appRoot === '${appId}'`,
    'const targetList = this.feedList()', "loadError = '\u52a0\u8f7d\u5931\u8d25\uff0c\u70b9\u51fb\u91cd\u8bd5'"];
  required.forEach((contract) => {
    assert.ok(expression.includes(contract), `${appId} missing lifecycle contract: ${contract}`);
  });
  assert.ok(expression.includes("this.loadError = '加载已中断，点击重试'"), `${appId} must expose a retry only when navigation interrupted active pagination`);
  assert.ok(expression.split('this.cancelPending();').length >= 3, `${appId} must abort from both accepted navigation and destroy`);
  assert.equal(source.includes(`document.querySelector('.${appId}-feed-list')`), false, `${appId} waterfall must not resolve its feed list globally`);
  assert.match(source, /@click="loadNext\(\)" x-text="loadError"/, `${appId} must expose an explicit retry action`);
  return expression;
}
function createEventDocument() {
  const listeners = new Map();
  return {
    body: { dataset: {} }, addEventListener(type, listener) {
      if (!listeners.has(type))
        listeners.set(type, new Set()); listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); }, emit(type, detail = {}) { Array.from(listeners.get(type) || []).forEach((listener) => listener({ type, detail })); }, listenerCount(type) {
      return listeners.get(type)?.size || 0;
    }
  };
}
async function verifyWaterfallRuntime(expression, appId) {
  const previousGlobals = new Map(['document', 'window', 'location', 'sessionStorage', 'fetch', 'DOMParser'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const eventDocument = createEventDocument();
  const storage = new Map();
  const feedList = { children: [], querySelectorAll() { return []; }, insertAdjacentHTML() { } };
  const scroller = { scrollTop: 0 };
  const appRoot = {
    dataset: { appRoot: appId }, querySelector(selector) {
      return selector === `.${appId}-feed-list` ? feedList : null;
    }
  };
  const trigger = {
    dataset: { nextUrl: `/${appId}?page=2` },
    isConnected: true, closest(selector) {
      if (selector === '[data-app-root]')
        return appRoot;
      if (selector === `.${appId}-body`)
        return scroller;
      return null;
    }
  };
  let abortedSignal = null;
  Object.defineProperty(globalThis, 'document', { configurable: true, value: eventDocument });
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { pathname: `/${appId}`, search: '', href: `https://moments.test/${appId}` }
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: globalThis.location, dispatchEvent() { } } });
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, value: {
      getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key)
    }
  });
  try {
    globalThis.fetch = (_url, options = {}) => {
      abortedSignal = options.signal;
      return new Promise((_resolve, reject) => {
        const rejectAbort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        if (options.signal?.aborted)
          rejectAbort();
        else
          options.signal?.addEventListener('abort', rejectAbort, { once: true });
      });
    };
    const model = new Function('$el', `return (${expression});`)(trigger);
    model.$el = trigger;
    model.init();
    for (const type of ['sky:visit:start', 'sky:visit:ready', 'sky:visit:abort']) {
      assert.equal(eventDocument.listenerCount(type), 1, `${appId} must subscribe once to ${type}`);
    }
    const pendingLoad = model.loadNext();
    assert.equal(model.loading, true, `${appId} should enter a loading state before navigation`);
    eventDocument.emit('sky:visit:start', { toUrl: `https://moments.test/${appId}?next=1` });
    assert.equal(abortedSignal?.aborted, true, `${appId} should abort pagination on visit start`);
    assert.equal(model.loading, false, `${appId} should release loading when navigation takes ownership`);
    const acceptedGeneration = model.generation;
    eventDocument.emit('sky:visit:start', { toUrl: `https://moments.test/${appId}?next=1` });
    assert.equal(model.generation, acceptedGeneration, `${appId} duplicate visit start must not cancel twice`);
    await pendingLoad;
    eventDocument.emit('sky:visit:start', { toUrl: `https://moments.test/${appId}?next=2` });
    eventDocument.emit('sky:visit:abort', { toUrl: `https://moments.test/${appId}?next=1`, abortedToNative: false });
    assert.equal(model.loadError, '', `${appId} stale abort must not change the active navigation`);
    assert.equal(model.navigationIntentId, `https://moments.test/${appId}?next=2`);
    eventDocument.emit('sky:visit:ready', { toUrl: `https://moments.test/${appId}?next=1`, appId });
    assert.equal(model.navigationIntentId, `https://moments.test/${appId}?next=2`);
    eventDocument.emit('sky:visit:abort', { toUrl: `https://moments.test/${appId}?next=2`, abortedToNative: false });
    assert.equal(model.loadError, '加载已中断，点击重试');
    assert.equal(model.navigationIntentId, null);
    eventDocument.emit('sky:visit:start', { toUrl: `https://moments.test/${appId}?next=3` });
    eventDocument.emit('sky:visit:ready', { toUrl: `https://moments.test/${appId}?next=3`, appId });
    assert.equal(model.navigationIntentId, null);
    model.destroy();
    for (const type of ['sky:visit:start', 'sky:visit:ready', 'sky:visit:abort']) {
      assert.equal(eventDocument.listenerCount(type), 0, `${appId} destroy should remove ${type}`);
    }
  }
  finally {
    previousGlobals.forEach((descriptor, key) => {
      if (descriptor)
        Object.defineProperty(globalThis, key, descriptor);
      else
        delete globalThis[key];
    });
  }
}
async function verifyCacheQuotaFailureInBrowser(expression) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }));
    await page.goto('https://moments.test/moments');
    await page.setContent(`
      <div class="moments-body" style="height:80px;overflow:auto">
        <main data-app-root="moments">
          <div class="moments-feed-list"><article class="waterfall-injected">cached card</article></div>
          <div class="moments-feed-pagination" data-next-url="/moments?page=2"></div>
        </main>
        <div style="height:400px"></div>
      </div>
    `);
    const result = await page.evaluate((realExpression) => {
      const trigger = document.querySelector('.moments-feed-pagination');
      const model = new Function('$el', `return (${realExpression});`)(trigger);
      model.$el = trigger;
      model.init();
      const scroller = document.querySelector('.moments-body');
      scroller.scrollTop = 100;
      const pending = new AbortController();
      model.requestController = pending;
      model.loading = true;
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException('fixture quota full', 'QuotaExceededError'); };
      try {
        document.dispatchEvent(new CustomEvent('sky:visit:start', {
          detail: { toUrl: 'https://moments.test/links' }
        }));
      }
      finally {
        Storage.prototype.setItem = originalSetItem;
      }
      const snapshot = { aborted: pending.signal.aborted, loading: model.loading, intentId: model.navigationIntentId, retryFlag: model.resumePaginationAfterNavigationError };
      model.destroy();
      return snapshot;
    }, expression);
    assert.deepEqual(result, {
      aborted: true, loading: false,
      intentId: 'https://moments.test/links',
      retryFlag: true
    });
    assert.deepEqual(errors, []);
  }
  finally {
    await browser.close();
  }
}
function createCodeFixture(language, alreadyRendered = false) {
  const code = {
    classList: language ? [`language-${language}`] : [],
    rendered: alreadyRendered, parentElement: null, closest(selector) { return selector === 'shiki-code' && this.rendered ? {} : null; }
  };
  const container = { insertBefore(host) { host.parentElement = this; } };
  const pre = { tagName: 'PRE', parentElement: container };
  code.parentElement = pre;
  return { code, pre };
}
function verifyShikiBridgeBehavior() {
  const previousDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const raw = createCodeFixture('js');
  const excluded = createCodeFixture('text');
  const rendered = createCodeFixture('js', true);
  const hosts = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true, value: {
      createElement(tagName) {
        assert.equal(tagName, 'shiki-code');
        const host = {
          attributes: {},
          setAttribute(name, value) { this.attributes[name] = value; }, appendChild(pre) {
            pre.parentElement = this;
            raw.code.parentElement === pre && (raw.code.rendered = true);
            excluded.code.parentElement === pre && (excluded.code.rendered = true);
            rendered.code.parentElement === pre && (rendered.code.rendered = true);
          }
        };
        hosts.push(host);
        return host;
      }
    }
  });
  try {
    const fixtureRoot = {
      isConnected: true,
      querySelectorAll(selector) {
        if (selector === 'shiki-code shiki-code') return [];
        assert.equal(selector, 'pre > code');
        return [raw.code, excluded.code, rendered.code];
      }
    };
    const bridge = createShikiIncrementalBridge();
    bridge.configure({
      lightTheme: 'configured-light', darkTheme: 'configured-dark', variant: 'configured-variant', fontSize: 'configured-size', excludedLanguages: ['text']
    }, 'fixture-config');
    assert.equal(bridge.render(fixtureRoot), 1);
    assert.equal(bridge.render(fixtureRoot), 0);
    assert.equal(hosts.length, 1);
    assert.deepEqual(hosts[0].attributes, {
      'light-theme': 'configured-light', 'dark-theme': 'configured-dark', variant: 'configured-variant',
      'font-size': 'configured-size'
    });
  }
  finally {
    if (previousDoc)
      Object.defineProperty(globalThis, 'document', previousDoc);
    else
      delete globalThis.document;
  }
}
const momentsExpression = assertWaterfallContract(momentsSource, '<div class="moments-feed-pagination"', 'moments');
assert.ok(momentsExpression.includes("detail: { source: 'waterfall', root: targetList }") &&
  momentsExpression.includes("detail: { source: 'cache', root: targetList }"), 'Moments updates must identify the local root for incremental Shiki rendering');
['readShikiDescriptor(incomingDoc)', "codeEl.closest('shiki-code')",
  "window.addEventListener('moments:feed-updated'", "document.querySelector('[data-app-root=\"moments\"]')", 'win.__themeShikiBridge?.render?.(root)'].forEach((contract) => {
    assert.ok(pluginLifecycleSource.includes(contract), `Shiki bridge missing contract: ${contract}`);
  });
assert.ok(navIndexSource.includes('browserLifecycle.beginPageSession(incomingDoc, document)'));
assert.doesNotMatch(pluginLifecycleSource, /github-(?:light|dark)|one-(?:light|dark)/);
verifyShikiBridgeBehavior();
await verifyWaterfallRuntime(momentsExpression, 'moments');
await verifyCacheQuotaFailureInBrowser(momentsExpression);
console.log('Moments waterfall lifecycle and incremental Shiki contracts passed.');
