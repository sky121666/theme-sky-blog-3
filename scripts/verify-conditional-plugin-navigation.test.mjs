import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Synthetic route declarations. Verify the real sanitizer, native handoff and
// Swup container swap without requiring a server or enabled plugin.
test('conditional plugin entries change documents only when the active bootstrap changes', async t => {
  const bundle = (await build({
    entryPoints: ['src/core/navigation/index.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'navigation', footer: { js: 'navigation.initNavigation();' }
  })).outputFiles[0].text;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const origin = 'https://theme.test';
  const entry = '/plugins/ai-assistant/assets/static/rag-ui/rag-ui.js?v=3.1.0';
  const rag = (method, n) => `<script type="module" nonce="n${n}">import { ${method} } from "${entry}";
    /* page ${n} */ ${method}("fixture", {});</script>`;
  const loaders = [
    ['restricted-reading/assets/static/content-restrict-widget.iife.js', 'content-restrict-widget'],
    ['ai-assistant/assets/static/ai-summary/index.js', 'ai-summary-widget'],
    ['PluginContactForm/assets/static/contact-form-loader.iife.js', 'halo-contact-form']
  ];
  const pages = new Map([
    ['/plain', ['', '']],
    ['/docs/a', [rag('renderRagChatBotButton', 1), '']],
    ['/docs/b', [rag('renderRagChatBotButton', 2), '']],
    ['/search', [rag('rewriteSearchWidget', 3), '']]
  ]);
  for (const [i, [path, tag]] of loaders.entries()) {
    const script = `<script src="/plugins/${path}"></script>`;
    pages.set('/asset' + i, [script, '']);
    pages.set('/item' + i, [script, `<${tag}></${tag}>`]);
  }
  let documents = 0;
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (req.method() !== 'GET' || url.origin !== origin) return route.abort();
    const js = body => route.fulfill({ contentType: 'text/javascript', body });
    if (url.pathname === '/nav.js') return js(bundle);
    if (url.pathname + url.search === entry) return js(`
      export function renderRagChatBotButton(){ document.body.append(document.createElement('chat-bot-button')) }
      export function rewriteSearchWidget(){ window.fixtureSearch = true }
    `);
    const asset = loaders.find(([path]) => url.pathname === '/plugins/' + path);
    if (asset) return js(`customElements.define('${asset[1]}',class extends HTMLElement {});`);
    if (!pages.has(url.pathname)) return route.abort();
    const [head, body] = pages.get(url.pathname);
    if (req.isNavigationRequest()) documents++;
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><head><title>Test</title>
      ${head}<script defer src="/nav.js"></script></head>
      <body data-page-mode="browser-reader" data-app-id="reader" data-window-variant="browser">
      <main id="window-frame-root"><section data-window-content-root data-page="${url.pathname}">${body}</section></main></body>` });
  });
  await page.goto(origin + '/plain');
  async function visit(path, delta, button = 0, search = false) {
    const before = documents;
    await page.evaluate(path => { void window.__SKY_NAVIGATE__(path); }, path);
    await page.waitForFunction(path => document.querySelector('[data-page]')?.dataset.page === path &&
      document.readyState === 'complete' && !document.documentElement.hasAttribute('data-swup-busy'), path);
    assert.equal(documents - before, delta, path);
    assert.equal(await page.locator('chat-bot-button').count(), button, path);
    assert.equal(await page.evaluate(() => !!window.fixtureSearch), search, path);
  }
  await visit('/docs/a', 1, 1);
  await visit('/docs/b', 0, 1);
  await visit('/search', 1, 0, true);
  await visit('/plain', 1);
  for (const [i, [, tag]] of loaders.entries()) {
    await visit('/asset' + i, 0);
    await visit('/item' + i, 1);
    assert.equal(await page.locator(tag + ':defined').count(), 1);
    await visit('/asset' + i, 0);
    await visit('/item' + i, 0);
    await visit('/plain', 0);
  }
  assert.deepEqual(errors, []);
});

// The 2.1.1 TemplateHeadProcessor emits the assignment in head. The Swup
// sanitizer sees it before the shell stages contact forms for a committed visit.
test('Swup retains strict ContactForm head data without running inline scripts', async t => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { contactFormHeads, initNavigation } from './src/core/navigation/index.ts';
      import { preparePluginCompatibilityFromResponse, initPluginCompatibility } from './src/shell/desktop-shell/runtime/shared/plugin-compat.js';
      initPluginCompatibility();
      initNavigation({ onBeforeSwap: ({ incomingDoc }) =>
        preparePluginCompatibilityFromResponse('', { document: incomingDoc, contactFormHead: contactFormHeads.get(incomingDoc) }) });
    ` }, bundle: true, write: false, format: 'iife'
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const origin = 'https://theme.test';
  const loader = '/plugins/PluginContactForm/assets/static/contact-form-loader.iife.js';
  let documents = 0;
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (req.method() !== 'GET' || url.origin !== origin) return route.abort();
    if (url.pathname === loader) return route.fulfill({ contentType: 'text/javascript', body: `
      customElements.define('halo-contact-form', class extends HTMLElement {});
      customElements.define('halo-contact-form-auto-display', class extends HTMLElement {});
    ` });
    if (req.isNavigationRequest()) documents++;
    const code = url.pathname === '/bad' ? '[{}]; window.unexpected = true' :
      JSON.stringify(url.pathname === '/' ? [] : [{ formId: url.pathname, displayFormConfig: { displayForm: 'aside_button' } }]);
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><head>
      <script src="${loader}"></script><script class="pjax">var autoContactFrom = ${code}</script>
      </head><body data-page-mode="window" data-window-variant="browser" data-app-id="reader">
      <main id="window-frame-root"><div data-window-content-root>${url.pathname}</div></main></body>` });
  });
  await page.goto(origin + '/');
  await page.addScriptTag({ content: outputFiles[0].text });
  for (const path of ['/a', '/b', '/bad', '/a', '/']) {
    await page.evaluate(p => window.__SKY_NAVIGATE__(p), path);
    await page.waitForFunction(p => document.querySelector('[data-window-content-root]').textContent === p, path);
    const expected = path === '/' || path === '/bad' ? [] : [path];
    assert.deepEqual(await page.evaluate(() => window.autoContactFrom.map(form => form.formId)), expected);
    assert.equal(await page.locator('halo-contact-form-auto-display').count(), expected.length);
    assert.equal(await page.evaluate(() => window.unexpected), undefined);
    assert.equal(await page.locator('head script.pjax').count(), 1);
  }
  assert.equal(documents, 1);
  assert.deepEqual(errors, []);
});

// A missing optional chunk must leave the sanitizer and normal Swup swaps intact.
test('unavailable plugin bootstrap keeps navigation in the same document', async t => {
  const nav = (await build({
    entryPoints: ['src/core/navigation/index.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'navigation', footer: { js: 'navigation.initNavigation();' },
    external: ['./plugin-bootstrap.ts']
  })).outputFiles[0].text;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const origin = 'https://theme.test';
  let requests = 0;
  let documents = 0;
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (req.method() !== 'GET' || url.origin !== origin) return route.abort();
    if (url.pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: nav });
    if (url.pathname === '/plugin-bootstrap.ts') {
      requests++;
      return route.abort('failed');
    }
    if (req.isNavigationRequest()) documents++;
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><head>
      <meta name="twitter:site" content="@valid">
      <script defer src="/nav.js"></script>${url.pathname === '/' ? '' : '<script>window.unexpected = true</script>'}
      </head><body data-page-mode="window" data-window-variant="browser" data-app-id="reader">
      <main id="window-frame-root"><div data-window-content-root>${url.pathname}</div></main></body>` });
  });
  await page.goto(origin + '/');
  for (const path of ['/next', '/again']) {
    await page.evaluate(p => { void window.__SKY_NAVIGATE__(p); }, path);
    await page.waitForFunction(p => document.querySelector('[data-window-content-root]').textContent === p &&
      !document.documentElement.hasAttribute('data-swup-busy'), path);
    assert.equal(await page.evaluate(() => window.unexpected), undefined);
  }
  assert.ok(requests > 0);
  assert.equal(documents, 1);
  assert.deepEqual(errors, []);
});
