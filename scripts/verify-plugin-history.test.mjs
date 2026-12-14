import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium, webkit } from 'playwright';

const bundle = (await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { initNavigation, submitFormVisit } from './src/core/navigation/index.ts';
    import { watchCommentPermalink } from './src/shared/comment-permalink.js';
    window.submitFormVisit = submitFormVisit;
    window.warmed = [];
    window.testSwup = initNavigation({
      inferAppId: url => new URL(url).pathname.startsWith('/shop/') ? 'shop' : '',
      warmAppAssets: async id => { window.warmed.push(id); }
    });
    watchCommentPermalink(document.body, () => {});
  ` }, bundle: true, write: false, format: 'iife'
})).outputFiles[0].text;

async function mobile(t, start, setup) {
  const browser = process.env.SKY_HISTORY_WEBKIT === '1' ? await webkit.launch() : await chromium.launch();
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

test('a native article anchor owns one mobile back step without a comment target', async t => {
  const { page, read } = await mobile(t, '/post?keep=1');
  await page.evaluate(() => new Promise(resolve => {
    const link = document.querySelector('a');
    link.href = '#section';
    window.addEventListener('hashchange', () => resolve(), { once: true });
    link.click();
  }));
  assert.deepEqual(await read(), ['/post?keep=1#section', 1, 1, true]);
  await page.evaluate(() => location.replace('#next'));
  await page.waitForFunction(() => location.hash === '#next' && history.state?.source === 'swup');
  assert.deepEqual(await read(), ['/post?keep=1#next', 1, 1, true]);
  await page.locator('button').tap();
  await page.waitForFunction(() => !location.hash);
  assert.deepEqual(await read(), ['/post?keep=1', 0, 1, false]);
  await page.evaluate(() => history.forward());
  await page.waitForFunction(() => location.hash === '#next');
  assert.deepEqual(await read(), ['/post?keep=1#next', 1, 1, true]);
});

test('shop intent warms assets only and completed private responses never replace a fresh visit', async t => {
  const { page } = await mobile(t, '/post');
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await page.waitForFunction(() => typeof testSwup.preload === 'function');
  for (const path of ['/shop/cart', '/shop/order/demo', '/shop/order/demo/payments']) {
    const count = await page.evaluate(path => {
      const link = document.body.appendChild(document.createElement('a'));
      link.href = path;
      link.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      return warmed.length;
    }, path);
    await page.waitForFunction(n => warmed.length > n, count);
  }
  for (const [path, control, expected] of [
    ['/docs/fresh', 'no-store', 2], ['/docs/personal', 'private, max-age=60', 2], ['/docs/revalidate', 'no-cache', 2],
    ['/docs/public', 'public, max-age=60', 1], ['/shop/cart', 'public', 2]
  ]) {
    let revision = 0;
    await page.route('**' + path, route => route.fulfill({
      contentType: 'text/html', headers: { 'Cache-Control': control },
      body: '<body data-page-mode="browser-reader" data-app-id="reader" data-window-variant="browser"><main id="window-frame-root"><section data-window-content-root>' + (++revision) + '</section></main></body>'
    }));
    if (path === '/shop/cart') {
      assert.deepEqual(requests.filter(url => url.startsWith('/shop/')), []);
      await page.evaluate(path => window.__SKY_NAVIGATE__(path), path);
      await page.evaluate(() => window.__SKY_NAVIGATE__('/post'));
    } else await page.evaluate(path => testSwup.preload(path), path);
    await page.evaluate(path => window.__SKY_NAVIGATE__(path), path);
    assert.equal(await page.locator('[data-window-content-root]').textContent(), String(expected), path);
    assert.equal(revision, expected);
  }
});

test('a late shop POST cannot take over a newer visit, and a current POST can be traversed', { timeout: 15000 }, async t => {
  const { page, read, ready } = await mobile(t, '/shop/product/demo');
  const first = Promise.withResolvers();
  let submissions = 0;
  const response = { contentType: 'text/html', body: '<main id="window-frame-root"><section data-window-content-root data-page="/shop/cart"></section></main>' };
  await page.route('**/shop/cart', route => {
    if (route.request().method() === 'GET') return route.fallback();
    if (++submissions === 1) return first.resolve(route);
    return route.fulfill(response);
  });
  const submit = () => page.evaluate(() => {
    const form = document.querySelector('main').appendChild(document.createElement('form'));
    form.method = 'POST';
    form.action = '/shop/cart';
    window.result = window.submitFormVisit(form);
  });
  await submit();
  const route = await first.promise;
  await page.evaluate(() => window.__SKY_NAVIGATE__('/archives'));
  await route.fulfill(response);
  assert.equal(await page.evaluate(() => window.result), false);
  assert.deepEqual(await read(), ['/archives', 1, 1, true]);
  await ready('/archives');
  await page.goBack();
  await ready('/shop/product/demo');
  await submit();
  assert.equal(await page.evaluate(() => window.result), true);
  assert.deepEqual(await read(), ['/shop/cart', 1, 1, true]);
  await page.goBack();
  await ready('/shop/product/demo');
  assert.equal(submissions, 2);
});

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

test('a comment replaces the forward branch after back, even when history length stays flat', async t => {
  const { page, read } = await mobile(t, '/post?keep=1');
  await page.evaluate(() => { location.hash = '#halo-comment=old'; });
  await page.waitForFunction(() => history.state?.__skyHistIdx === 1);
  await page.locator('button').tap();
  await page.waitForFunction(() => !location.hash);
  await page.evaluate(() => { location.hash = '#halo-comment=new&reply=second'; });
  await page.waitForFunction(() => history.state?.source === 'swup');
  const entry = ['/post?keep=1#halo-comment=new&reply=second', 1, 1, true];
  assert.deepEqual(await read(), entry);
  await page.locator('button').tap();
  await page.waitForFunction(() => !location.hash);
  assert.deepEqual(await read(), ['/post?keep=1', 0, 1, false]);
  await page.evaluate(() => history.forward());
  await page.waitForFunction(() => location.hash.includes('reply=second'));
  assert.deepEqual(await read(), entry);
});

test('replacing the initial entry must not create a phantom back step', async t => {
  const { page, read, ready } = await mobile(t, '/start');
  await page.evaluate(() => window.__SKY_NAVIGATE__('/post', { history: 'replace' }));
  await ready('/post');
  assert.deepEqual(await read(), ['/post', 0, 0, false]);
  await page.evaluate(() => window.__SKY_NAVIGATE__('/article', { history: 'replace' }));
  await ready('/article');
  assert.deepEqual(await read(), ['/article', 0, 0, false]);
});
