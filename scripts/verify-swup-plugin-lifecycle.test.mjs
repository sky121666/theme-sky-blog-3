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

test('text-diagram 1.6.0 honors root data-theme precedence, rejects Mermaid 13 error SVGs, serializes WeakMap redraws, and ignores inert PJAX scripts', async t => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['src/shared/rich-content-plugins.js'], bundle: true, format: 'iife', globalName: 'rich', write: false
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.route('https://theme.test/**', async route => {
    const url = route.request().url();
    if (url.includes('/plugins/text-diagram/assets/static/mermaid.min.js')) {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.mermaid = { initialize() {}, async run({ nodes: [n] }) { n.innerHTML = "<svg></svg>"; n.setAttribute("data-processed", "true"); } };' });
    }
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' });
  });
  await page.goto('https://theme.test/');
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const html = document.documentElement;
    const body = document.body;
    const selectorHasQuote = rich.DOCSME_MERMAID_SELECTOR.includes("'");

    html.classList.add('dark');
    body.classList.add('dark');
    html.dataset.colorScheme = 'dark';
    html.dataset.theme = 'light';
    const lightOverridesDark = rich.resolveDocsmeRichContentTheme(document);
    html.dataset.theme = 'dark';
    html.classList.remove('dark');
    body.classList.remove('dark');
    html.dataset.colorScheme = 'light';
    const darkOverridesLight = rich.resolveDocsmeRichContentTheme(document);
    delete html.dataset.theme;
    html.classList.add('dark');
    const fallbackDark = rich.resolveDocsmeRichContentTheme(document);

    const errHost = document.createElement('div');
    errHost.innerHTML = '<svg aria-roledescription="error"></svg>';
    const rejectsV13ErrorSvg = !rich.hasUsableMermaidSvg(errHost);

    // Rapid theme toggles with WeakMap source cache + data-processed clearing + serialized runs
    html.dataset.theme = 'light';
    html.classList.remove('dark');
    const article = document.createElement('article');
    const diagram = document.createElement('text-diagram');
    diagram.setAttribute('data-type', 'mermaid');
    diagram.textContent = 'flowchart LR;A-->B';
    article.appendChild(diagram);
    body.appendChild(article);

    let active = 0;
    let maxConcurrent = 0;
    const seenProcessed = [];
    let currentTheme = '';
    const runtime = {
      initialize({ theme }) { currentTheme = theme; },
      async run({ nodes: [target] }) {
        active += 1;
        maxConcurrent = Math.max(maxConcurrent, active);
        seenProcessed.push(target.hasAttribute('data-processed'));
        await new Promise(resolve => setTimeout(resolve, 10));
        target.innerHTML = `<svg id="mermaid-0" class="mermaid mermaid-flowchart" data-theme="${currentTheme}"><text>flowchart label</text></svg>`;
        target.setAttribute('data-processed', 'true');
        active -= 1;
      }
    };
    const first = rich.renderMermaidNodes(article, runtime, 'default');
    await first;
    const fingerprintAfterRender = rich.docsmeRichContentFingerprint(article);
    // Remove data-content and dataset fallback to prove WeakMap cache holds source
    delete diagram.dataset.docsmeMermaidSource;
    diagram.removeAttribute('data-content');
    const second = rich.renderMermaidNodes(article, runtime, 'dark');
    html.dataset.theme = 'dark';
    const third = rich.renderMermaidNodes(article, runtime, 'default');
    const fourth = rich.renderMermaidNodes(article, runtime, 'dark');
    const [, , fourthRes] = await Promise.all([second, third, fourth]);
    const redrawFailed = fourthRes.result.failed;
    const finalTheme = diagram.dataset.skyMermaidTheme;
    const finalProcessed = diagram.getAttribute('data-processed');
    const finalSvgCount = diagram.querySelectorAll('svg').length;
    article.remove();

    // PJAX inert script handling
    window.mermaid = undefined;
    const pjaxArticle = document.createElement('article');
    pjaxArticle.innerHTML = '<script defer src="/plugins/text-diagram/assets/static/mermaid.min.js"></script><text-diagram data-type="mermaid">graph TD;X-->Y</text-diagram>';
    body.appendChild(pjaxArticle);
    const inertTag = pjaxArticle.querySelector('script');
    const pjaxCtrl = new AbortController();
    rich.bindRichContentPlugins(pjaxArticle, pjaxCtrl.signal, { isPjax: true });
    await new Promise(resolve => setTimeout(resolve, 80));
    const headScripts = Array.from(document.head.querySelectorAll('script[data-docsme-plugin-runtime="mermaid"]'), s => s.src);
    const inertMarked = inertTag.dataset.skyInertPluginScript === 'true';
    pjaxCtrl.abort();
    pjaxArticle.remove();

    return {
      selectorHasQuote, lightOverridesDark, darkOverridesLight, fallbackDark,
      rejectsV13ErrorSvg, maxConcurrent, seenProcessed,
      fingerprintAfterRender, redrawFailed,
      finalTheme, finalProcessed, finalSvgCount,
      inertMarked, headScripts
    };
  });

  // Cold load reuse in a fresh page (fresh module cache)
  const coldPage = await browser.newPage({ offline: true });
  await coldPage.route('https://theme.test/**', async route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' }));
  await coldPage.goto('https://theme.test/');
  await coldPage.addScriptTag({ content: outputFiles[0].text });
  const coldResult = await coldPage.evaluate(async () => {
    window.mermaid = undefined;
    const coldArticle = document.createElement('article');
    coldArticle.innerHTML = '<script defer src="/plugins/text-diagram/assets/static/mermaid.min.js"></script><text-diagram data-type="mermaid">graph TD;C-->D</text-diagram>';
    document.body.appendChild(coldArticle);
    const coldTag = coldArticle.querySelector('script');
    const coldCtrl = new AbortController();
    rich.bindRichContentPlugins(coldArticle, coldCtrl.signal, { isPjax: false });
    await new Promise(resolve => setTimeout(resolve, 20));
    const coldInjected = document.head.querySelectorAll('script[data-docsme-plugin-runtime="mermaid"]').length;
    const coldNotInert = coldTag.dataset.skyInertPluginScript !== 'true';
    coldCtrl.abort();
    coldArticle.remove();
    return { coldInjected, coldNotInert };
  });

  assert.equal(result.selectorHasQuote, false);
  assert.equal(result.lightOverridesDark, 'default');
  assert.equal(result.darkOverridesLight, 'dark');
  assert.equal(result.fallbackDark, 'dark');
  assert.equal(result.rejectsV13ErrorSvg, true);
  assert.equal(result.maxConcurrent, 1);
  assert.ok(result.seenProcessed.every(v => v === false));
  assert.equal(result.fingerprintAfterRender, 'default:0:1');
  assert.equal(result.redrawFailed, 0);
  assert.equal(result.finalTheme, 'dark');
  assert.equal(result.finalProcessed, 'true');
  assert.equal(result.finalSvgCount, 1);
  assert.equal(result.inertMarked, true);
  assert.equal(result.headScripts.length, 1);
  assert.ok(result.headScripts[0].includes('mermaid.min.js?version=1.6.0'));
  assert.equal(coldResult.coldInjected, 0);
  assert.equal(coldResult.coldNotInert, true);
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

test('beginPageSession and bindRichContentPlugins uniformly mark inert PJAX mermaid & katex scripts without touching head runtimes', async (t) => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const [lifecycleBundle, richBundle] = await Promise.all([
    build({ entryPoints: ['src/core/navigation/plugin-lifecycle.ts'], bundle: true, write: false, format: 'iife', globalName: 'pluginLifecycle' }),
    build({ entryPoints: ['src/shared/rich-content-plugins.js'], bundle: true, write: false, format: 'iife', globalName: 'rich' })
  ]);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.route('https://theme.test/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/plugins/plugin-katex/assets/static/katex.min.js')) {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.katex = { render(_src, el) { el.innerHTML = "<span class=\\"katex\\"><math></math></span>"; } };' });
    }
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' });
  });
  await page.goto('https://theme.test/');
  await page.addScriptTag({ content: lifecycleBundle.outputFiles[0].text });
  await page.addScriptTag({ content: richBundle.outputFiles[0].text });

  const result = await page.evaluate(async () => {
    const headKatex = document.createElement('script');
    headKatex.src = '/plugins/plugin-katex/assets/static/katex.min.js?version=3.1.0';
    headKatex.type = 'text/plain';
    document.head.appendChild(headKatex);

    const dynamicTag = document.createElement('script');
    dynamicTag.src = '/plugins/text-diagram/assets/static/mermaid.min.js?version=1.6.0';
    dynamicTag.type = 'text/plain';
    dynamicTag.dataset.docsmePluginRuntime = 'mermaid';
    document.body.appendChild(dynamicTag);

    document.body.insertAdjacentHTML('beforeend', '<main id="window-frame-root"><article><script defer src="/plugins/text-diagram/assets/static/mermaid.min.js"></script><script defer src="/plugins/plugin-katex/assets/static/katex.min.js"></script><span class="math-inline">x+1</span></article></main>');
    const swapMermaid = document.querySelector('#window-frame-root script[src*="mermaid"]');
    const swapKatex = document.querySelector('#window-frame-root script[src*="katex"]');

    const manager = pluginLifecycle.createPluginLifecycleManager();
    // Cold start must not mark body scripts inert
    manager.beginPageSession(document, document);
    const coldMarked = [swapMermaid.dataset.skyInertPluginScript, swapKatex.dataset.skyInertPluginScript];

    // Real Swup navigation (incomingDoc !== document) must mark both, leaving head & runtime tags untouched
    const incoming = document.implementation.createHTMLDocument('next');
    manager.beginPageSession(incoming, document);
    const pjaxMarked = [
      swapMermaid.dataset.skyInertPluginScript === 'true',
      swapKatex.dataset.skyInertPluginScript === 'true',
      headKatex.dataset.skyInertPluginScript === 'true',
      dynamicTag.dataset.skyInertPluginScript === 'true'
    ];

    // Remove headKatex so bindRichContentPlugins must inject a fresh runtime script ignoring the inert body tag
    headKatex.remove();
    window.katex = undefined;
    const ctrl = new AbortController();
    rich.bindRichContentPlugins(document.querySelector('#window-frame-root article'), ctrl.signal, { isPjax: true });
    await new Promise((resolve) => setTimeout(resolve, 120));
    const injectedKatex = Array.from(document.head.querySelectorAll('script[data-docsme-plugin-runtime="katex"]'), (s) => s.src);
    const katexState = document.querySelector('.math-inline')?.dataset.docsmeKatexState || '';
    ctrl.abort();
    return { coldMarked, pjaxMarked, injectedKatex, katexState };
  });

  assert.deepEqual(result.coldMarked, [undefined, undefined], 'cold start must not mark scripts inert');
  assert.deepEqual(result.pjaxMarked, [true, true, false, false], 'PJAX swap marks mermaid & katex body tags only');
  assert.equal(result.injectedKatex.length, 1, 'inert katex script must trigger fresh head injection');
  assert.ok(result.injectedKatex[0].includes('/plugins/plugin-katex/assets/static/katex.min.js?version=3.1.0'));
  assert.equal(result.katexState, 'rendered');
});

test('captureColdMermaidSources preserves source before DOMContentLoaded so late reader hydrate still redraws on theme switch', async (t) => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const richBundle = await build({ entryPoints: ['src/shared/rich-content-plugins.js'], bundle: true, write: false, format: 'iife', globalName: 'rich' });
  const entryBundle = await build({
    stdin: { contents: "export { captureColdMermaidSources } from './src/shell-core/entry.js';", resolveDir: process.cwd() },
    bundle: true, write: false, format: 'iife', globalName: 'shellEntry',
    plugins: [{
      name: 'stub-desktop-shell',
      setup(b) {
        b.onResolve({ filter: /entry-main\.js$/ }, () => ({ path: 'stub', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: '' }));
      }
    }]
  });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.addScriptTag({ content: `${entryBundle.outputFiles[0].text}\nwindow.captureColdMermaidSources = shellEntry.captureColdMermaidSources;` });
  await page.addScriptTag({ content: richBundle.outputFiles[0].text });

  const result = await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'light';
    document.body.innerHTML = '<article id="article-content"><text-diagram data-type="mermaid">flowchart LR;A-->B</text-diagram></article>';
    const captured = window.captureColdMermaidSources(document);
    const node = document.querySelector('text-diagram');
    // Simulate upstream JSInjector replacing text with Mermaid 13.x SVG before reader hydrates
    node.innerHTML = '<svg id="mermaid-0" class="mermaid mermaid-flowchart" data-theme="default"></svg>';
    node.setAttribute('data-processed', 'true');
    const seenThemes = [];
    window.mermaid = {
      initialize({ theme }) { this._theme = theme; },
      async run({ nodes: [target] }) {
        seenThemes.push(this._theme);
        target.innerHTML = `<svg id="mermaid-0" class="mermaid mermaid-flowchart" data-theme="${this._theme}"></svg>`;
      }
    };
    const ctrl = new AbortController();
    rich.bindRichContentPlugins(document.querySelector('#article-content'), ctrl.signal, { isPjax: false });
    await new Promise((resolve) => setTimeout(resolve, 40));
    document.documentElement.dataset.theme = 'dark';
    await new Promise((resolve) => setTimeout(resolve, 60));
    const after = {
      captured,
      redrawSkip: node.dataset.skyMermaidRedraw || null,
      theme: node.dataset.skyMermaidTheme || null,
      seenThemes,
      svgCount: node.querySelectorAll('svg').length
    };
    ctrl.abort();
    return after;
  });

  assert.equal(result.captured, 1);
  assert.equal(result.redrawSkip, null);
  assert.equal(result.theme, 'dark');
  assert.deepEqual(result.seenThemes, ['dark']);
  assert.equal(result.svgCount, 1);
});
