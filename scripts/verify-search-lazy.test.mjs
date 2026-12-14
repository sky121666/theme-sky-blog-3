import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../src/shared/search-widget.js', import.meta.url), 'utf8');
function deferred() {
  let resolve, reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
function eventTarget(properties = {}) {
  const listeners = new Map();
  return Object.assign(properties, {
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
    emit(type, data = {}) { for (const listener of [...(listeners.get(type) || [])]) listener({ type, ...data }); },
    listenerCount: () => [...listeners.values()].reduce((sum, entries) => sum + entries.size, 0),
  });
}
function fixture({ installed = true } = {}) {
  const loads = [], events = [], warnings = [], openedOptions = [];
  const window = eventTarget({
    requestAnimationFrame() {}, setTimeout, clearTimeout,
    SearchWidget: installed ? { open(options) { openedOptions.push(options); events.push('official-open'); } } : undefined,
  });
  const document = eventTarget({
    querySelectorAll: () => [{ shadowRoot: {
      getElementById: () => ({}), querySelector: (selector) => selector === 'form' ? {} : null,
    } }],
  });
  const context = vm.createContext({
    window, document,
    console: { warn: (...args) => warnings.push(args) },
    __loadSearchRuntime() { const load = deferred(); loads.push(load); return load.promise; },
  });
  vm.runInContext(source.replace(/^export /gm, '').replace("import('./search-widget-runtime.js')", '__loadSearchRuntime()'), context);
  const runtime = { openSearchWidget(options) { events.push('style-ready'); window.SearchWidget?.open?.(options); } };
  return { window, document, loads, events, warnings, openedOptions, runtime, open: context.openSearchWidget,
    listenerCount: () => window.listenerCount() + document.listenerCount() };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('search has no first-paint import/listener and missing official plugin returns false', () => {
  const f = fixture({ installed: false });
  assert.equal(f.loads.length, 0);
  assert.equal(f.listenerCount(), 0);
  assert.equal(f.open(), false);
  assert.equal(f.loads.length, 0);
  assert.equal(f.listenerCount(), 0);
});

test('the synchronous boolean wrapper merges repeated triggers and prepares styles before official open', async () => {
  const f = fixture();
  assert.equal(f.open(), true);
  assert.equal(f.open(), true);
  assert.equal(f.loads.length, 1);
  assert.deepEqual(f.events, [], 'official search must not open before its runtime is ready');
  f.loads[0].resolve(f.runtime);
  await flush();
  assert.deepEqual(f.events, ['style-ready', 'official-open']);
  assert.equal(f.listenerCount(), 0);
  assert.equal(f.open(), true);
  await flush();
  assert.equal(f.loads.length, 1, 'a loaded runtime is reused without another network request');
  assert.equal(f.events.filter((event) => event === 'official-open').length, 2);
});

for (const [target, type, data] of [
  ['window', 'keydown', { key: 'Escape' }],
  ['document', 'theme:navigation-accepted', {}],
  ['document', 'sky:visit:start', {}],
  ['window', 'pagehide', {}],
  ['window', 'popstate', {}],
]) {
  test(`${type} cancels a pending search without leaving listeners`, async () => {
    const f = fixture();
    f.open();
    f[target].emit(type, data);
    assert.equal(f.listenerCount(), 0);
    f.loads[0].resolve(f.runtime);
    await flush();
    assert.deepEqual(f.events, []);
    f.open();
    await flush();
    assert.deepEqual(f.events, ['style-ready', 'official-open'], 'a fresh request may open after cancellation');
  });
}

test('a fresh request during a cancelled import opens exactly once', async () => {
  const f = fixture();
  f.open();
  f.window.emit('keydown', { key: 'Escape' });
  f.open();
  assert.equal(f.loads.length, 1);
  f.loads[0].resolve(f.runtime);
  await flush();
  assert.deepEqual(f.events, ['style-ready', 'official-open']);
  assert.equal(f.listenerCount(), 0);
});

test('failed import warns, falls back to official search, and is retried next time', async () => {
  const f = fixture();
  const failure = new Error('offline chunk');
  f.open();
  f.loads[0].reject(failure);
  await flush();
  assert.deepEqual(f.events, ['official-open']);
  assert.equal(f.warnings.length, 1);
  assert.equal(f.warnings[0][1], failure);
  assert.equal(f.listenerCount(), 0);
  f.open();
  assert.equal(f.loads.length, 2);
  f.loads[1].resolve(f.runtime);
  await flush();
  assert.deepEqual(f.events, ['official-open', 'style-ready', 'official-open']);
});

test('a cancelled failed load cannot reopen the official fallback', async () => {
  const f = fixture();
  f.open();
  f.document.emit('theme:navigation-accepted');
  f.loads[0].reject(new Error('offline chunk'));
  await flush();
  assert.deepEqual(f.events, []);
  assert.equal(f.listenerCount(), 0);
});

test('a Swup visit supersedes an old project search even when styling fails', async () => {
  const f = fixture();
  f.open({ includeCategoryNames: ['project:previous'] });
  f.document.emit('sky:visit:start');
  assert.equal(f.listenerCount(), 0);
  f.open();
  f.loads[0].reject(new Error('offline chunk'));
  await flush();
  assert.deepEqual(f.openedOptions, [undefined]);
  assert.equal(f.listenerCount(), 0);
});

test('removal of the official plugin while loading cancels the open', async () => {
  const f = fixture();
  f.open();
  delete f.window.SearchWidget;
  f.loads[0].resolve(f.runtime);
  await flush();
  assert.deepEqual(f.events, []);
  assert.equal(f.listenerCount(), 0);
});

test('official fallback errors remain visible and the next attempt is still usable', async () => {
  const f = fixture();
  const failure = new Error('official search failed');
  f.window.SearchWidget.open = () => { throw failure; };
  f.open();
  f.loads[0].reject(new Error('offline chunk'));
  await flush();
  assert.ok(f.warnings.some((args) => args[1] === failure));
  assert.equal(f.listenerCount(), 0);
  f.open();
  assert.equal(f.loads.length, 2);
  f.loads[1].resolve({ openSearchWidget() {} });
  await flush();
});

for (const failure of [false, true]) test(`project-scoped search retains official options after lazy styling (fallback=${failure})`, async () => {
  const f = fixture();
  const options = { includeCategoryNames: ['project:theme', 'version:v2', 'lang:zh'] };
  assert.equal(f.open(options), true);
  if (failure) f.loads[0].reject(new Error('style unavailable'));
  else f.loads[0].resolve(f.runtime);
  await flush();
  assert.deepEqual(f.openedOptions, [options]);
});

for (const failure of [false, true]) test(`pending search keeps only the latest requested scope (fallback=${failure})`, async () => {
  const f = fixture(), project = { includeCategoryNames: ['project:current'] };
  f.open(); f.open(project);
  assert.equal(f.loads.length, 1);
  if (failure) f.loads[0].reject(new Error('style unavailable')); else f.loads[0].resolve(f.runtime);
  await flush(); assert.deepEqual(f.openedOptions, [project]);
  f.open(project); f.open();
  if (failure) f.loads[1].resolve(f.runtime);
  await flush(); assert.deepEqual(f.openedOptions, [project, undefined]);
});

const runtimeSource = await readFile(new URL('../src/shared/search-widget-runtime.js', import.meta.url), 'utf8');
function runtimeFixture() {
  const jobs = new Map(), observers = new Set(), modals = [], saved = [], warnings = [];
  let id = 0, scans = 0;
  function schedule(fn, delay) { jobs.set(++id, { fn, delay }); return id; }
  function run(delay) {
    for (const [key, job] of [...jobs]) {
      if (job.delay === delay && jobs.delete(key)) job.fn();
    }
  }
  const window = eventTarget({
    SearchWidget: { open() {} }, location: new URL('https://offline.test/'),
    localStorage: { setItem(key, value) { saved.push([key, JSON.parse(value)]); } },
    setTimeout: schedule, clearTimeout: key => jobs.delete(key),
    requestAnimationFrame: fn => schedule(fn, 'frame'), cancelAnimationFrame: key => jobs.delete(key),
  });
  const document = eventTarget({
    documentElement: {}, createElement: () => ({}),
    querySelectorAll() { scans++; return modals.slice(); },
    getElementsByTagName() { scans++; return modals; },
  });
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  }
  const context = vm.createContext({ window, document, MutationObserver, URL, console: { warn: (...args) => warnings.push(args) } });
  vm.runInContext(runtimeSource.replace(/^export /gm, ''), context);
  function mount(modal) {
    const styles = new Map();
    modal.shadowRoot = eventTarget({
      getElementById: key => styles.get(key), appendChild: style => styles.set(style.id, style),
      querySelector: selector => selector === 'form' ? {} : null,
    });
    return styles;
  }
  // Keep the official method's source shape, with only in-memory dependencies.
  const unique = hits => hits, localStorage = window.localStorage, key = 'native';
  function replace(ready = false) {
    if (modals.length) modals[0].isConnected = false;
    const modal = eventTarget({
      isConnected: true, closed: 0, close() { this.closed++; }, historyHits: [],
      handleOpenLink(hit) {
        let hits = unique([hit, ...this.historyHits], 'id').slice(0, 50);
        localStorage.setItem(key, JSON.stringify(hits)), this.historyHits = hits, window.location.href = hit.permalink
      },
    });
    modals.splice(0, 1, modal);
    if (ready) mount(modal);
    return modal;
  }
  function idle() {
    assert.deepEqual([jobs.size, observers.size, window.listenerCount(), document.listenerCount()], [0, 0, 0, 0]);
  }
  return { open: context.openSearchWidget, replace, mount, run, jobs, observers, window, document, saved, warnings, idle, scans: () => scans };
}

test('official open replaces a styled modal with a delayed shadow root', () => {
  const f = runtimeFixture(), old = f.replace(true);
  let next;
  f.window.SearchWidget.open = () => {
    assert.ok(old.shadowRoot.getElementById('mac-search-style'));
    next = f.replace();
  };
  f.open();
  f.run('frame'); f.run(0);
  const styles = f.mount(next);
  f.run(50);
  assert.ok(styles.has('mac-search-form-style'));
  f.idle();
});

test('reentry discards stale work, coalesces DOM churn and releases on pagehide or deadline', () => {
  const f = runtimeFixture(), modal = f.replace();
  f.open(); f.run('frame');
  const stale = [...f.jobs.values()].map(job => job.fn).concat([...f.observers].map(observer => observer.fn));
  for (let i = 0; i < 10; i++) f.open();
  assert.ok(f.jobs.size <= 3 && f.observers.size <= 1);
  f.run('frame');
  assert.equal(f.observers.size, 1);
  const scans = f.scans();
  for (let i = 0; i < 20; i++) for (const observer of f.observers) observer.fn([]);
  assert.equal([...f.jobs.values()].filter(job => job.delay === 'frame').length, 1);
  for (const fn of stale) fn([]);
  assert.equal(f.scans(), scans);
  const styles = f.mount(modal);
  f.run('frame');
  assert.ok(styles.has('mac-search-style'));
  f.idle();
  f.replace(); f.open(); f.run(2000); f.idle();
  f.open(); f.window.emit('pagehide'); f.idle();
  f.window.SearchWidget.open = () => { throw new Error('plugin'); };
  assert.throws(() => f.open(), /plugin/);
  f.idle();
});

const hit = { id: 1, permalink: '/post' };
test('synchronous navigation failure unlocks retry and removes visit listeners', async () => {
  const f = runtimeFixture(), form = f.replace(true);
  f.open(); f.run('frame'); f.run(0);
  f.window.__SKY_NAVIGATE__ = () => { throw new Error('sync'); };
  assert.equal(await form.handleOpenLink(hit), false);
  assert.equal(f.warnings.length, 1);
  f.idle();
  f.window.__SKY_NAVIGATE__ = toUrl => f.document.emit('sky:visit:start', { detail: { toUrl } });
  await form.handleOpenLink(hit);
  assert.equal(form.closed, 1);
  assert.deepEqual(f.saved, [['halo:search-widgets:history:hits', [hit]]]);
  f.idle();
});

test('late visits cannot close a reopened modal or remove its pending handler', async () => {
  const f = runtimeFixture(), form = f.replace(true), old = deferred(), current = deferred();
  f.open();
  f.window.__SKY_NAVIGATE__ = () => old.promise;
  const first = form.handleOpenLink(hit);
  f.open();
  f.window.__SKY_NAVIGATE__ = () => current.promise;
  const second = form.handleOpenLink({ id: 2, permalink: '/new' });
  f.document.emit('sky:visit:start', { detail: { toUrl: 'https://offline.test/post' } });
  assert.equal(form.closed, 0);
  old.resolve(); await first;
  f.document.emit('sky:visit:start', { detail: { toUrl: 'https://offline.test/new' } });
  assert.equal(form.closed, 1);
  current.resolve(); await second;
  f.run('frame'); f.run(0); f.idle();
});

test('pagehide cancels unsettled navigation and a detached form cannot close the modal', async () => {
  const f = runtimeFixture(), form = f.replace(true), visit = deferred();
  f.open();
  f.window.__SKY_NAVIGATE__ = () => visit.promise;
  const pending = form.handleOpenLink(hit);
  f.replace(true);
  f.document.emit('sky:visit:start', { detail: { toUrl: 'https://offline.test/post' } });
  assert.equal(form.closed, 0);
  f.window.emit('pagehide');
  f.idle();
  visit.resolve(); await pending;
  assert.deepEqual(f.saved, []);
});

test('unknown methods stay untouched and external results use native history and navigation', () => {
  const f = runtimeFixture(), unknown = f.replace(true);
  const custom = unknown.handleOpenLink = () => 'custom';
  f.open();
  assert.equal(unknown.handleOpenLink, custom);
  const form = f.replace(true), external = { id: 3, permalink: 'https://external.test/' };
  f.window.__SKY_NAVIGATE__ = () => assert.fail('external link intercepted');
  f.open();
  form.handleOpenLink(external);
  assert.equal(f.window.location.href, external.permalink);
  assert.deepEqual(f.saved, [['native', [external]]]);
  f.run('frame'); f.idle();
});
