import assert from 'node:assert/strict';
import { test } from 'node:test';
import morphPlugin from '@alpinejs/morph/dist/module.esm.js';
import { runBundledInVm } from './lib/bundle-vm.mjs';

// Real morph reconciliation and the actual directive callback run below.
// These nodes supply only DOM primitives; no attributes are patched by the fixture.
class ElementFixture {
  constructor(tag, attributes = {}, children = []) {
    this.nodeType = 1;
    this.nodeName = this.tagName = tag.toUpperCase();
    this.values = new Map(Object.entries(attributes));
    this.children = children;
    this.nextSibling = null;
    this.innerHTML = '<section>previous content</section>';
    for (let index = 0; index < children.length; index += 1) {
      children[index].nextSibling = children[index + 1] || null;
    }
  }
  get firstChild() { return this.children[0] || null; }
  get firstElementChild() { return this.firstChild; }
  get attributes() { return [...this.values].map(([name, value]) => ({ name, value })); }
  get dataset() { return { widgetRenderMode: this.getAttribute('data-widget-render-mode') }; }
  get classList() { return { contains: (name) => (this.getAttribute('class') || '').split(/\s+/).includes(name) }; }
  getAttribute(name) { return this.values.get(name) ?? null; }
  hasAttribute(name) { return this.values.has(name); }
  setAttribute(name, value) { this.values.set(name, String(value)); }
  removeAttribute(name) { this.values.delete(name); }
}

async function loadWidgetDirective(alpineMock) {
  let capturedDirective = null;
  const Alpine = {
    plugin() {},
    start() {},
    nextTick() {},
    directive(name, callback) {
      if (name === 'widget-content') capturedDirective = callback;
      alpineMock.directive?.(name, callback);
    },
    morph: (...args) => alpineMock.morph?.(...args)
  };
  const fakeWindow = {
    addEventListener() {},
    removeEventListener() {},
    location: { reload() {} }
  };
  const fakeDocument = {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
    createElement: (name) => new ElementFixture(name)
  };
  await runBundledInVm('src/shell/desktop-shell/entry-main.js', {
    window: fakeWindow,
    document: fakeDocument,
    queueMicrotask,
    MutationObserver: class { observe() {} disconnect() {} },
    __testAlpine: Alpine
  }, {
    stubs: {
      alpinejs: 'export default globalThis.__testAlpine;',
      '@alpinejs/morph': 'export default function morphStub() {};',
      '@alpinejs/intersect': 'export default function intersectStub() {};',
      './runtime/desktop.js': 'export function registerComponents() {};',
      './runtime/shared/page-app.js': 'export function activateCurrentPageApp() {};',
      './runtime/shared/lazy-media.js': 'export function initLazyImages() {};',
      './runtime/shared/plugin-compat.js': 'export function initPluginCompatibility() {};',
      './runtime/shared/error-dialog.js': 'export function initErrorDialog() {};',
      './runtime/widgets/preview-runtime.js': 'export function createWidgetPreviewLifecycle() { return { sync() {}, clear() {}, dispose() {} }; };',
      '../../shell-core/runtime/resource-registry.js': 'export function getCurrentThemeAssetIdentity() { return { version: "", revision: "" }; } export async function getLatestThemeAssetIdentity() { return { version: "", revision: "" }; } export function isSameThemeAssetIdentity() { return true; }',
      '../../shared/startup-signals.js': 'export function signalStartupReady() {} export function markStartupRecoveryReload() {}'
    }
  });
  assert.equal(typeof capturedDirective, 'function', 'entry-main.js must register the widget-content Alpine directive');
  return capturedDirective;
}

test('unchanged widget HTML keeps the focused link and image fallback until the content or root changes', async () => {
  let render, markup = '', writes = 0;
  const directive = await loadWidgetDirective({ morph() {} });
  const host = new ElementFixture('div', { 'data-widget-render-mode': 'html' });
  Object.defineProperty(host, 'innerHTML', {
    get() { return markup; },
    set(value) {
      markup = value;
      writes++;
      this.children = value ? [new ElementFixture('a')] : [];
    }
  });
  directive(host, { expression: 'widget' }, {
    evaluateLater: () => receive => { render = receive; },
    effect: run => run(), cleanup() {}
  });
  const link = '<a href="/one"><img src="/broken"></a>';
  render(link);
  const first = host.firstElementChild;
  // Media fallback and HTML serialization change the DOM after the initial render.
  markup = '<a href="/one"><img src="/broken" hidden class="is-broken"></a>';
  for (let i = 0; i < 6; i++) render(link);
  assert.equal(writes, 1);
  assert.equal(host.firstElementChild, first);
  assert.match(markup, /is-broken/);
  host.children = [new ElementFixture('aside')];
  markup = '<aside></aside>';
  render(link);
  assert.equal(markup, link, 'a replaced root must be repaired');
  render('<a href="/two">updated</a>');
  assert.match(markup, /updated/);
  host.setAttribute('data-widget-render-mode', 'morph');
  render('<a href="/three">other mode</a>');
  markup = '<a href="/three">other mode</a>';
  host.setAttribute('data-widget-render-mode', 'html');
  render('<a href="/two">updated</a>');
  assert.match(markup, /updated/, 'changing modes invalidates the HTML snapshot');
  render('');
  assert.equal(host.firstElementChild, null);
});

test('widget morph preserves host bindings while updating reused Douban configuration and state attributes', async () => {
  const previousGlobals = { Element: globalThis.Element, document: globalThis.document, window: globalThis.window };
  globalThis.Element = ElementFixture;
  globalThis.document = { createElement: (name) => new ElementFixture(name) };
  globalThis.window = {};
  try {
    const section = new ElementFixture('section', {
      'data-douban-showcase': '', 'data-douban-type': 'movie', 'data-douban-status': 'all',
      'data-douban-showcase-mounted': 'false', class: 'wg-douban is-error'
    });
    const host = new ElementFixture('div', {
      'x-widget-content': 'renderWidgetBody(widget)',
      'data-widget-render-mode': 'morph',
      'data-widget-appearance': 'light'
    }, [section]);
    const target = new ElementFixture('div', {}, [new ElementFixture('section', {
      'data-douban-showcase': '', 'data-douban-type': 'book', 'data-douban-status': 'done', class: 'wg-douban'
    })]);
    const engine = {};
    morphPlugin(engine);
    const directive = await loadWidgetDirective({
      // Passing the parsed target isolates HTML parsing; the installed morph
      // engine still performs every comparison and DOM attribute mutation.
      morph(from, _html, options) { engine.morph(from, target, options); }
    });
    directive(host, { expression: 'fixture' }, {
      evaluateLater: () => (receive) => receive('<section data-douban-showcase data-douban-type="book" data-douban-status="done" class="wg-douban"></section>'),
      effect: (run) => run(), cleanup() {}
    });
    assert.equal(host.firstElementChild, section, 'morph should reuse the existing widget section');
    assert.equal(section.getAttribute('data-douban-type'), 'book', 'the next enhancement must read the newly selected type');
    assert.equal(section.getAttribute('data-douban-status'), 'done', 'the next enhancement must read the newly selected status');
    assert.equal(section.getAttribute('class'), 'wg-douban', 'stale error presentation must not survive new markup');
    assert.equal(section.hasAttribute('data-douban-showcase-mounted'), false, 'runtime attributes absent from fresh markup are removed');
    assert.equal(host.getAttribute('x-widget-content'), 'renderWidgetBody(widget)', 'outer Alpine bindings remain attached');
    assert.equal(host.getAttribute('data-widget-render-mode'), 'morph');
    assert.equal(host.getAttribute('data-widget-appearance'), 'light');
  } finally {
    for (const [name, value] of Object.entries(previousGlobals)) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  }
});
