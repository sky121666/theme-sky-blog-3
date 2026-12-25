import test from 'node:test';
import assert from 'node:assert/strict';
const { isPrivateCacheControl } = await import('../src/core/navigation/preload.ts');
const { PHOTOS_SHARED_TRANSITION_NAME, PHOTOS_SHARED_TRANSITION_CLASS, setDocumentNavigationBusyState } = await import('../src/core/navigation/transitions.ts');
const { cleanupTransientPluginHosts, createPluginLifecycleManager, createShikiIncrementalBridge } = await import('../src/core/navigation/plugin-lifecycle.ts');
test('isPrivateCacheControl detects private and no-store cache headers', () => {
  assert.equal(isPrivateCacheControl('public, max-age=300'), false);
  assert.equal(isPrivateCacheControl('private, max-age=0'), true);
  assert.equal(isPrivateCacheControl('no-store, must-revalidate'), true);
  assert.equal(isPrivateCacheControl(null), false);
});
test('setDocumentNavigationBusyState toggles data-swup-busy and data-swup-scope cleanly', () => {
  const fakeDoc = { documentElement: { dataset: {} } };
  setDocumentNavigationBusyState(true, 'content', fakeDoc);
  assert.equal(fakeDoc.documentElement.dataset.swupBusy, 'true');
  assert.equal(fakeDoc.documentElement.dataset.swupScope, 'content');
  setDocumentNavigationBusyState(false, undefined, fakeDoc);
  assert.equal('swupBusy' in fakeDoc.documentElement.dataset, false);
  assert.equal('swupScope' in fakeDoc.documentElement.dataset, false);
  assert.equal(PHOTOS_SHARED_TRANSITION_NAME, 'photos-active-photo');
  assert.equal(PHOTOS_SHARED_TRANSITION_CLASS, 'photos-shared-view-transition');
});
test('createPluginLifecycleManager manages per-visit AbortSignal sessions cleanly', () => {
  const manager = createPluginLifecycleManager();
  const s1 = manager.beginPageSession();
  assert.equal(s1.aborted, false);
  assert.equal(manager.getCurrentSignal(), s1);
  const s2 = manager.beginPageSession();
  assert.equal(s1.aborted, true);
  assert.equal(s2.aborted, false);
  manager.abortCurrentSession();
  assert.equal(s2.aborted, true);
});

// A DOM swap leaves Halo's inline module inert. Exercise the real page activation
// path with a local stand-in for the plugin, including its deferred attachment.
test('Swup restores the official comment widget once per live host', async (t) => {
  const { build } = await import('esbuild');
  const { chromium } = await import('playwright');
  const bundle = await build({
    entryPoints: ['src/shell/desktop-shell/runtime/shared/page-app.js'],
    bundle: true, write: false, format: 'iife', globalName: 'pageApp'
  });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const modulePath = '/plugins/PluginCommentWidget/assets/static/comment-widget.js?version=3.6.0';
  const requests = [];
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === 'https://theme.test/')
      return route.fulfill({ contentType: 'text/html', body: '<main></main>' });
    requests.push(url);
    if (url !== 'https://theme.test' + modulePath) return route.abort();
    return route.fulfill({ contentType: 'text/javascript', body: `
      export function init(selector, subject) {
        window.calls.push(subject);
        const el = document.createElement('comment-widget');
        Object.assign(el, subject);
        document.querySelector(selector).append(el);
      }
    ` });
  });
  await page.goto('https://theme.test/');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const subjects = [
    ['content', 'Post', '<section id="post-comments"><div class="post-comments-shell">'],
    ['content', 'SinglePage', '<section id="post-comments"><div class="post-comments-shell">'],
    ['moment', 'Moment', '<section id="moment-comments"><div data-moment-official-comments>'],
    ['core', 'Photo', '<aside id="photos-detail-comments-panel"><section>'],
    ['doc', 'DocTree', '<div id="comment" class="docsme-comment">'],
    ['plugin', 'Plugin', '<section id="links-comments">']
  ];
  function markup([domain, kind, host], name = 'example') {
    const id = `comment-${domain}-halo-run-${kind}-${name}`;
    return `${host}<div id="${id}"></div>
      <script type="module" data-pjax>
        import { init } from "${modulePath}";
        init("#${id}", { group: "${domain}.halo.run", kind: "${kind}", name: "${name}", });
      </script>`;
  }
  await page.evaluate(html => {
    window.calls = [];
    const root = document.querySelector('main');
    root.innerHTML = html;
    pageApp.activatePageApp('', root, { reason: 'initial-load' });
  }, markup(subjects[0]));
  assert.deepEqual(requests, [], 'the first document owns its native module');

  for (const [i, subject] of subjects.entries()) {
    const [domain, kind] = subject;
    await page.evaluate(({ html, i }) => {
      const root = document.querySelector('main');
      root.innerHTML = html;
      const options = { reason: i % 2 ? 'swup-content' : 'swup-window', signal: new AbortController().signal };
      pageApp.activatePageApp('', root, options);
      pageApp.runPageInitializers(root, options);
    }, { html: markup(subject), i });
    await page.locator('main comment-widget').waitFor({ state: 'attached', timeout: 2500 });
    assert.deepEqual(await page.evaluate(() => window.calls.splice(0)), [
      { group: domain + '.halo.run', kind, name: 'example' }
    ]);
  }

  // A pending import must not initialize a different visit. Other providers
  // and already-populated targets remain under their own lifecycle.
  const cases = [
    markup(subjects[0], 'aborted'),
    markup(subjects[0], 'occupied').replace('</div>', '<comment-widget></comment-widget></div>'),
    markup(subjects[0], 'alternative').replace(modulePath, '/other-provider.js')
  ];
  await page.evaluate(({ cases, valid }) => {
    const root = document.querySelector('main');
    root.innerHTML = [...cases, valid].map(html => '<article>' + html + '</article>').join('');
    for (const [index, host] of [...root.children].entries()) {
      const controller = new AbortController();
      pageApp.runPageInitializers(host, { reason: 'swup-form', signal: controller.signal });
      if (index === 0) controller.abort();
    }
  }, { cases, valid: markup(subjects[4], 'current') });
  await page.locator('article:last-child comment-widget').waitFor({ state: 'attached', timeout: 2500 });
  assert.deepEqual(await page.evaluate(() => window.calls.map(c => c.name)), ['current']);
  assert.deepEqual(requests, ['https://theme.test' + modulePath]);
});

test('swap removes only transient body hosts and protects unrelated dialog locks', async () => {
  const { cleanupTransientPluginHosts } = await import('../src/core/navigation/plugin-lifecycle.ts');
  for (const active of [true, false]) {
    const hosts = ['vote-user-modal', 'content-restrict-answer-modal', 'content-restrict-mp-modal', 'content-restrict-pay-modal']
      .map(localName => ({
        localName, open: true, close() { this.closed = true; },
        removeAttribute(name) { assert.equal(name, 'open'); },
        remove() { this.removed = true; }
      }));
    const portals = ['popup', 'floating', 'trigger'].map(type => ({
      localName: 'halo-contact-form-' + type, remove() { this.removed = true; }
    }));
    const style = { overflow: 'hidden', removeProperty(key) { delete this[key]; } };
    cleanupTransientPluginHosts({
      body: { style, querySelectorAll(selector) {
        const selected = selector.includes('halo-contact-form-') ? portals : hosts;
        for (const host of selected) assert.ok(selector.includes(':scope > ' + host.localName));
        return selected;
      } },
      querySelector: () => active ? {} : null
    });
    assert.ok(portals.every(host => host.removed));
    assert.ok(hosts.every(host => host.removed));
    assert.ok(hosts.slice(1).every(host => host.closed && !host.open));
    assert.equal(style.overflow, active ? 'hidden' : undefined);
  }
});

test('Reader swaps skip rendered math and commit only current, valid Mermaid redraws', async t => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['src/shared/rich-content-plugins.js'], bundle: true, write: false,
    format: 'iife', globalName: 'rich'
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const calls = [];
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    window.katex = { render(source, node) {
      calls.push(source);
      node.innerHTML = '<span class="katex"></span>';
    } };
    let mode = 'ok';
    let controller;
    let runs = 0;
    window.mermaid = { async run({ nodes: [target] }) {
      runs++;
      if (!target.isConnected || target.classList.contains('mermaid')) throw Error('expected staging node');
      target.innerHTML = '<svg><g/></svg>';
      if (mode === 'invalid') target.querySelector('g').classList.add('error-icon');
      if (mode === 'reject') throw Error('failed');
      if (mode === 'stale') document.documentElement.classList.remove('dark');
      if (mode === 'abort') controller.abort();
    } };
    for (const source of ['x', 'y']) {
      controller?.abort();
      controller = new AbortController();
      document.body.innerHTML = '<article><i class="math-inline katex">a</i><i class="math-inline"><math></math></i><i class="katex-block"><b class="katex-display"></b></i><i math-inline>' + source + '</i><div class="mermaid" data-content="graph TD"><svg id="old"></svg></div></article>';
      const article = document.querySelector('article');
      article.insertAdjacentHTML('beforeend', '<div class="mermaid"><svg id="preserve"></svg></div>');
      rich.bindRichContentPlugins(article, controller.signal);
      if (article.querySelector('.mermaid').dataset.docsmeMermaidSource !== 'graph TD')
        throw Error('Source must be saved before asynchronous rendering');
      await settle();
    }
    const node = document.querySelector('.mermaid');
    const old = node.firstElementChild;
    const preserved = [];
    for (mode of ['invalid', 'reject', 'stale', 'ok', 'abort']) {
      const owner = mode === 'ok' || mode === 'abort' ? document.body : document.documentElement;
      owner.classList.toggle('dark', mode !== 'abort');
      await settle();
      preserved.push(node.firstElementChild === old);
      if (mode !== 'ok') {
        document.documentElement.classList.remove('dark');
        await settle();
      }
    }
    const skipped = document.querySelector('#preserve')?.parentElement.dataset.skyMermaidRedraw;
    return { calls, runs, preserved, skipped, theme: node.dataset.skyMermaidTheme, leftovers: document.body.children.length };
  });
  assert.deepEqual(result, {
    calls: ['x', 'y'], skipped: 'skipped-no-source', runs: 5, preserved: [true, true, true, false, false], theme: 'dark', leftovers: 1
  });
});

test('Online 1.0.5 associates privatePage with the target history entry and discards cancelled visits', async t => {
  const compat = await import('../src/shell/desktop-shell/runtime/shared/plugin-compat.js?online');
  const original = { window: globalThis.window, document: globalThis.document };
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  const location = new URL('https://theme.test/public');
  const write = (state, title, url) => {
    history.state = state;
    location.href = new URL(url, location).href;
  };
  const history = { state: { index: 1 }, pushState: write, replaceState: write };
  globalThis.window = Object.assign(new EventTarget(), {
    history, location, requestAnimationFrame: () => 1, __ONLINE_MONITOR_META__: { privatePage: false }
  });
  globalThis.document = Object.assign(new EventTarget(), { readyState: 'loading' });
  const visit = (type, toUrl) => document.dispatchEvent(new CustomEvent('sky:visit:' + type, { detail: { toUrl } }));
  const parsed = { querySelectorAll: selector => selector === 'script:not([src])'
    ? [{ textContent: 'window.__ONLINE_MONITOR_META__ = Object.assign({}, window.__ONLINE_MONITOR_META__, { privatePage: true });' }] : [] };
  const stage = (targetUrl, onlinePrivatePage) => compat.preparePluginCompatibilityFromResponse('', {
    document: parsed, targetUrl, stageOnlineHistory: true, onlinePrivatePage
  });
  compat.initPluginCompatibility();
  visit('start', '/private');
  await stage('/private');
  history.replaceState({ index: 1 }, '', '/public');
  assert.equal(history.state.__themeOnlinePrivatePage, false);
  history.pushState({ index: 2 }, '', '/private#anchor');
  assert.equal(history.state.__themeOnlinePrivatePage, true);
  assert.equal(window.__ONLINE_MONITOR_META__.privatePage, true);
  visit('start', '/public');
  history.pushState({ index: 3 }, '', '/public');
  await stage('/public', false);
  assert.deepEqual(history.state, { index: 3, __themeOnlinePrivatePage: false });
  for (const event of ['abort', 'start']) {
    visit('start', '/cancelled');
    await stage('/cancelled', true);
    visit(event, event === 'abort' ? '/cancelled' : '/other');
    history.replaceState({}, '', '/cancelled');
    assert.equal(window.__ONLINE_MONITOR_META__.privatePage, false);
    history.pushState({}, '', '/public');
  }
  visit('start', '/next');
  await stage('/next', true);
  await stage('/old', false);
  visit('abort', '/old');
  history.replaceState({}, '', '/next');
  assert.equal(history.state.__themeOnlinePrivatePage, true);
});

test('cleanupTransientPluginHosts removes restricted-reading and vote body-level hosts', () => {
  const removed = [];
  const selectors = [];
  const fakeDoc = {
    body: {
      style: { overflow: '', removeProperty() {} },
      querySelectorAll(selector) {
        selectors.push(selector);
        return selector.split(',').map((item) => {
          const tag = item.trim();
          const localName = tag.replace(/^:scope\s*>\s*/, '');
          return {
            tag,
            localName,
            hasAttribute: () => false,
            removeAttribute() {},
            remove() { removed.push(this.tag); }
          };
        });
      }
    },
    querySelector: () => null
  };
  cleanupTransientPluginHosts(fakeDoc);
  const combined = selectors.join(',');
  for (const host of [
    ':scope > vote-toast-container',
    ':scope > content-restrict-base-modal',
    ':scope > content-restrict-loading',
    ':scope > content-restrict-toast',
    ':scope > content-restrict-toast-container'
  ]) {
    assert.ok(combined.includes(host), `cleanupTransientPluginHosts must target ${host}`);
    assert.ok(removed.includes(host), `cleanupTransientPluginHosts must remove ${host}`);
  }
});

test('createShikiIncrementalBridge unwraps nested shiki-code elements before re-rendering', async (t) => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['src/core/navigation/plugin-lifecycle.ts'],
    bundle: true, write: false, format: 'iife', globalName: 'pluginLifecycle'
  });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    document.body.innerHTML = '<main><shiki-code><shiki-code><pre><code class="language-js">const x = 1;</code></pre></shiki-code></shiki-code></main>';
    const bridge = pluginLifecycle.createShikiIncrementalBridge();
    bridge.configure({ lightTheme: 'github-light', darkTheme: 'github-dark', variant: 'default', fontSize: '14px' }, 'k1');
    const rendered = bridge.render(document.querySelector('main'));
    return {
      rendered,
      nestedCount: document.querySelectorAll('shiki-code shiki-code').length,
      singleCount: document.querySelectorAll('main > shiki-code').length,
      codeText: document.querySelector('main pre > code')?.textContent || ''
    };
  });
  assert.equal(result.rendered, 1, 'unwrapped code block must be re-wrapped once');
  assert.equal(result.nestedCount, 0, 'nested shiki-code elements must be unwrapped');
  assert.equal(result.singleCount, 1, 'exactly one top-level shiki-code wrapper should remain');
  assert.equal(result.codeText, 'const x = 1;', 'inner code content must be preserved after unwrap');
});
