import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const bundle = (await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { initNavigation } from './src/core/navigation/index.ts';
    import { watchCommentPermalink } from './src/shared/comment-permalink.js';
    window.testSwup = initNavigation();
    watchCommentPermalink(document.body, () => {});
  ` }, bundle: true, write: false, format: 'iife'
})).outputFiles[0].text;

async function mobile(t, start, setup) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce'
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  const origin = 'https://theme.test';
  const loader = '/plugins/ai-assistant/assets/static/ai-summary/index.js';
  await page.route('**/*', route => {
    const req = route.request(), { origin: host, pathname } = new URL(req.url());
    if (req.method() !== 'GET' || host !== origin) return route.abort();
    if (pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: bundle });
    if (pathname === loader) return route.fulfill({ contentType: 'text/javascript',
      body: "customElements.define('ai-summary-widget', class extends HTMLElement {});" });
    const ai = pathname === '/article';
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><head>
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      ${ai ? '<script src="' + loader + '"></script>' : ''}<script defer src="/nav.js"></script></head>
      <body data-page-mode="browser-reader" data-app-id="reader" data-window-variant="browser">
      <button onclick="window.__browserBackOrHome('/')">返回</button>
      <main id="window-frame-root"><section data-window-content-root data-page="${pathname}">
        ${ai ? '<ai-summary-widget></ai-summary-widget>' : '<a href="/article">Article</a>'}
      </section></main></body>` });
  });
  if (setup) await page.addInitScript(setup);
  await page.goto(origin + start);
  const length = await page.evaluate(() => history.length);
  const read = () => page.evaluate(initial => [
    location.pathname + location.search + location.hash, history.state?.__skyHistIdx,
    history.length - initial, window.__browserCanGoBackWithinSite()
  ], length);
  const ready = async path => {
    await page.waitForFunction(path => document.querySelector('[data-page]')?.dataset.page === path &&
      document.readyState === 'complete' && !document.documentElement.hasAttribute('data-swup-busy'), path);
  };
  return { page, read, ready };
}

test('mobile back returns to the archive after a cold AI summary handoff', async t => {
  const { page, read, ready } = await mobile(t, '/archives');
  await page.getByText('Article').tap();
  await ready('/article');
  await page.locator('ai-summary-widget:defined').waitFor({ state: 'attached' });
  const article = await read();
  await page.locator('button').tap();
  await page.waitForFunction(() => location.pathname !== '/article');
  assert.deepEqual([article, new URL(page.url()).pathname], [['/article', 1, 1, true], '/archives']);
  await ready('/archives');
  assert.deepEqual(await read(), ['/archives', 0, 1, false]);
  await page.evaluate(() => history.forward());
  await ready('/article');
  assert.deepEqual(await read(), article);
});

test('a native comment hash owns one back step even after repeated notifications and traversal', async t => {
  const { page, read } = await mobile(t, '/post?keep=1');
  const hash = '#halo-comment=sample&reply=response';
  await page.evaluate(value => { location.hash = value; }, hash);
  await page.waitForFunction(() => history.state?.source === 'swup');
  await page.evaluate(() => dispatchEvent(new Event('hashchange')));
  const reply = await read();
  await page.locator('button').tap();
  await page.waitForFunction(() => !location.hash);
  assert.deepEqual([reply, await read()], [
    ['/post?keep=1' + hash, 1, 1, true], ['/post?keep=1', 0, 1, false]
  ]);
  await page.evaluate(() => history.forward());
  await page.waitForFunction(h => location.hash === h, hash);
  assert.deepEqual(await read(), reply);
  await page.evaluate(() => location.replace('#halo-comment=next'));
  await page.waitForFunction(() => location.hash === '#halo-comment=next' && history.state?.source === 'swup');
  assert.deepEqual(await read(), ['/post?keep=1#halo-comment=next', 1, 1, true]);
  await page.evaluate(() => {
    history.replaceState({ owner: 'external', index: 13 }, '', '#halo-comment=owned');
    dispatchEvent(new Event('hashchange'));
  });
  assert.deepEqual(await page.evaluate(() => history.state), { owner: 'external', index: 13 });
});

test('Swup replace preserves the existing index and custom state across a plugin reload', async t => {
  const { page, read, ready } = await mobile(t, '/archives');
  await page.evaluate(() => window.__SKY_NAVIGATE__('/post'));
  await ready('/post');
  await page.evaluate(() => {
    history.replaceState({ ...history.state, retained: 7 }, '');
    void window.__SKY_NAVIGATE__('/article', { history: 'replace' });
  });
  await ready('/article');
  assert.deepEqual(await read(), ['/article', 1, 1, true]);
  assert.equal(await page.evaluate(() => history.state.retained), 7);
  await page.evaluate(() => window.__SKY_NAVIGATE__('/other', { history: 'replace' }));
  await ready('/other');
  assert.deepEqual(await read(), ['/other', 1, 1, true]);
});

test('mobile comment back works without the Navigation API', async t => {
  const { page, read } = await mobile(t, '/post', () => {
    Object.defineProperty(window, 'navigation', { value: undefined });
  });
  await page.evaluate(() => { location.hash = '#halo-comment=first'; });
  await page.waitForFunction(() => history.state?.source === 'swup');
  assert.deepEqual(await read(), ['/post#halo-comment=first', 1, 1, true]);
  await page.evaluate(() => location.replace('#halo-comment=next'));
  await page.waitForFunction(() => location.hash === '#halo-comment=next' && history.state?.source === 'swup');
  assert.deepEqual(await read(), ['/post#halo-comment=next', 1, 1, true]);
  await page.locator('button').tap();
  await page.waitForFunction(() => !location.hash);
  assert.deepEqual(await read(), ['/post', 0, 1, false]);
});

test('destroy removes the native entry listener after a completed visit', async t => {
  const { page, ready } = await mobile(t, '/archives', () => {
    const listeners = new Set();
    window.listenerCount = () => listeners.size;
    for (const method of ['addEventListener', 'removeEventListener']) {
      const original = navigation[method].bind(navigation);
      navigation[method] = (type, handler, options) => {
        if (type === 'currententrychange') {
          if (method === 'addEventListener') listeners.add(handler);
          else listeners.delete(handler);
        }
        return original(type, handler, options);
      };
    }
  });
  await page.evaluate(() => window.__SKY_NAVIGATE__('/post'));
  await ready('/post');
  assert.deepEqual(await page.evaluate(async () => {
    const before = window.listenerCount();
    await window.testSwup.destroy();
    return [before, window.listenerCount()];
  }), [1, 0]);
});
