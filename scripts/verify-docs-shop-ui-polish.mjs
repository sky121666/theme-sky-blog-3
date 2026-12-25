import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readCssBundleSync } from './lib/read-css-bundle.mjs';
const source = await readFile(new URL('../src/apps/docsme/runtime.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(href = 'https://docs.test/docs/project/v1/chapter?preview-theme=theme-sky-blog-3&lang=zh#section') {
  const navigation = deferred(), calls = [], attrs = new Map();
  const select = new EventTarget();
  Object.assign(select, {
    dataset: { currentLink: '/docs/project/v1' }, disabled: false, isConnected: true,
    options: [{ dataset: { link: '/docs/project/v1' }, value: 'v1' }, { dataset: { link: '/docs/project/v2' }, value: 'v2' }], selectedIndex: 0, getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, String(value)), removeAttribute: key => attrs.delete(key)
  });
  Object.defineProperty(select, 'selectedOptions', { get: () => [select.options[select.selectedIndex]] });
  const location = new URL(href);
  const window = { location, __SKY_NAVIGATE__(href, options) { calls.push({ href, options }); return navigation.promise; } };
  const root = { querySelectorAll: () => [select], isConnected: true, _docsmeDisposed: false };
  const context = vm.createContext({
    window, location, document: {}, URL, console, isNavigationReady: () => true,
    navigate: (href, options) => window.__SKY_NAVIGATE__(href, options), openSearchWidget: () => true
  });
  vm.runInContext(source.replace(/^import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"];\r?\n/gm, '').replace(/^export\s+\{[^}]*\};\r?\n/gm, '').replace(/^export /gm, '') + '\nglobalThis.bind = bindSwitchers;', context);
  context.bind(root);
  return { select, root, calls, navigation, change() { select.selectedIndex = 1; select.dispatchEvent(new Event('change')); } };
}
test('Docsme version navigation preserves the document suffix, preview, query and chapter with its actual trigger', async () => {
  const f = fixture();
  f.change();
  assert.equal(f.calls[0]?.href, 'https://docs.test/docs/project/v2/chapter?preview-theme=theme-sky-blog-3&lang=zh#section');
  assert.equal(f.calls[0].options?.sourceEl, f.select);
  f.navigation.resolve(false);
  await flush();
});
test('Docsme veto restores the committed selection and control state', async () => {
  const f = fixture();
  f.change();
  assert.equal(f.select.disabled, true);
  assert.equal(f.select.getAttribute('aria-busy'), 'true');
  f.navigation.resolve(false);
  await flush();
  assert.equal(f.select.selectedIndex, 0);
  assert.equal(f.select.disabled, false);
  assert.equal(f.select.getAttribute('aria-busy'), null);
});
test('Docsme a pending representation switch cannot enqueue another switch', async () => {
  const f = fixture();
  f.change();
  f.change();
  assert.equal(f.calls.length, 1);
  f.navigation.resolve(false);
  await flush();
});
test('Docsme a rejected switch retains the old representation and allows another attempt', async () => {
  const f = fixture();
  f.change();
  f.navigation.reject(new Error('offline'));
  await flush();
  assert.equal(f.select.selectedIndex, 0);
  assert.equal(f.select.disabled, false);
  assert.equal(f.select.getAttribute('aria-busy'), null);
});
test('Docsme keeps every repeated query value while the target owns explicit keys', async () => {
  const f = fixture('https://docs.test/docs/project/v1/chapter?tag=one&tag=two&lang=zh#section');
  f.select.options[1].dataset.link = '/docs/project/v2?lang=en';
  f.change();
  const target = new URL(f.calls[0].href);
  assert.deepEqual(target.searchParams.getAll('tag'), ['one', 'two']);
  assert.equal(target.searchParams.get('lang'), 'en');
  f.navigation.resolve(false);
  await flush();
});
const shopBundle = await build({ entryPoints: ['src/apps/shop/runtime.js'], bundle: true, write: false, format: 'iife', globalName: 'ShopPolish', logLevel: 'silent' });
test('Shop representation and failed filters keep control, content and focus consistent', async (t) => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const reducedMotion of ['no-preference', 'reduce'])
    await t.test(reducedMotion, async () => {
      const context = await browser.newContext({ reducedMotion });
      try {
        const page = await context.newPage(), errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' }));
        await page.goto('https://theme.test/shop/products?view=all');
        await page.setContent(`<div data-app-root="shop" data-shop-scene="products" data-shop-entry-view="catalog"><main class="shop-main">
        <form data-shop-filter><select name="categoryId"><option value="">全部</option><option value="a">分类A</option></select><select name="sort"><option value="">默认</option><option value="title,asc">名称</option></select></form>
        <form data-shop-search><input name="keyword" aria-label="搜索商品"><input name="view" value="all" type="hidden"></form>
        <p data-shop-browse-status role="status" hidden></p>
        <button data-shop-display-layout="cards">卡片</button><button data-shop-display-layout="list">列表</button>
        <select data-shop-display-size-select><option value="medium">中</option><option value="small">小</option></select>
        <span data-shop-display-status role="status"></span><div data-shop-catalog><a href="/shop/products/demo">商品</a></div>
      </main></div>`);
        await page.addScriptTag({ content: shopBundle.outputFiles[0].text });
        await page.evaluate(() => {
          window.__calls = [];
          window.__resolvers = [];
          window.__SKY_NAVIGATE__ = (href, options) => { window.__calls.push({ href, trigger: options?.sourceEl?.tagName }); return new Promise(resolve => { window.__resolve = resolve; window.__resolvers.push(resolve); }); };
          window.__cleanup = ShopPolish.hydrateShop(document.querySelector('[data-app-root="shop"]'));
        });
        await page.getByText('列表', { exact: true }).click();
        assert.match(await page.locator('[data-shop-display-status]').innerText(), /列表/);
        assert.equal(await page.locator('[data-shop-catalog] a').count(), 1);
        assert.equal(await page.locator('[data-shop-display-layout="list"]').getAttribute('aria-pressed'), 'true');
        await page.locator('select[name="categoryId"]').selectOption('a');
        assert.equal(await page.locator('select[name="categoryId"]').isDisabled(), true);
        assert.equal(await page.locator('[data-shop-filter]').getAttribute('aria-busy'), 'true');
        await page.evaluate(() => window.__resolve(false));
        await page.waitForFunction(() => !document.querySelector('select[name="categoryId"]').disabled);
        assert.equal(await page.locator('select[name="categoryId"]').inputValue(), '');
        assert.equal(await page.locator('[data-shop-filter]').getAttribute('aria-busy'), null);
        assert.match(await page.locator('[data-shop-browse-status]').innerText(), /未完成|重试/);
        await page.locator('select[name="sort"]').selectOption('title,asc');
        assert.equal(await page.evaluate(() => window.__calls.length), 2);
        await page.evaluate(() => window.__resolve(false));
        await page.waitForFunction(() => !document.querySelector('select[name="categoryId"]').disabled);
        await page.locator('select[name="categoryId"]').selectOption('a');
        await page.getByLabel('搜索商品').fill('新的搜索');
        await page.getByLabel('搜索商品').press('Enter');
        assert.equal(await page.evaluate(() => window.__calls.length), 4, 'A new search supersedes an in-flight filter');
        await page.evaluate(() => window.__resolvers[2](false));
        assert.equal(await page.locator('select[name="categoryId"]').isDisabled(), true, 'A stale completion cannot release the new request');
        await page.evaluate(() => window.__resolve(false));
        await page.waitForFunction(() => !document.querySelector('select[name="categoryId"]').disabled);
        await page.locator('select[name="categoryId"]').selectOption('a');
        await page.evaluate(() => { window.__cleanup(); window.__cleanup = ShopPolish.hydrateShop(document.querySelector('[data-app-root="shop"]')); });
        assert.equal(await page.locator('select[name="categoryId"]').inputValue(), '');
        assert.equal(await page.locator('select[name="categoryId"]').isDisabled(), false);
        assert.equal(await page.locator('[data-shop-filter]').getAttribute('aria-busy'), null);
        await page.evaluate(() => window.__resolvers[4](false));
        await page.locator('select[name="sort"]').selectOption('title,asc');
        await page.evaluate(() => window.__resolve(false));
        await page.waitForFunction(() => !document.querySelector('select[name="sort"]').disabled);
        assert.equal(await page.locator('select[name="categoryId"]').inputValue(), '', 'Remount cannot commit an abandoned filter');
        await page.evaluate(() => window.__cleanup());
        assert.deepEqual(errors, []);
      }
      finally {
        await context.close();
      }
    });
});

test('Book covers follow keyboard focus on the real card owners and restore CSS on teardown', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'no-preference' });
  const bundle = await build({ entryPoints: ['src/core/showcase/book-card.ts'], write: false, format: 'iife', globalName: 'Books' });
  await page.setContent(`<main><a class="docsme-project-card" href="#docs"><span data-showcase="book-card">Docs</span></a>
    <article class="douban-card" tabindex="0" role="button"><div data-showcase="book-card" style="--book-open-angle: 3deg !important">Book</div>
    <button>Details</button></article></main><button>Outside</button>`);
  await page.addStyleTag({ path: 'src/core/showcase/book-card.css' });
  await page.keyboard.press('Tab');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    window.mount = () => {
      const controller = new AbortController();
      window.refresh = Books.mountBookCards(document.querySelector('main'), { signal: controller.signal });
      return controller;
    };
    window.first = mount();
  });
  const covers = page.locator('[data-showcase]');
  const angles = () => covers.evaluateAll(nodes => nodes.map(node => node.style.getPropertyValue('--book-open-angle')));
  assert.deepEqual(await angles(), ['-12deg', '3deg']);
  await page.evaluate(() => { window.second = mount(); first.abort(); });
  assert.deepEqual(await angles(), ['-12deg', '3deg']);
  await page.keyboard.press('Tab');
  assert.deepEqual(await angles(), ['', '-12deg']);
  await page.evaluate(() => {
    window.mutations = [];
    const article = document.querySelector('article');
    new MutationObserver(records => mutations.push(...records)).observe(article.firstElementChild, { attributes: true });
    article.insertAdjacentHTML('afterend', '<article class="douban-card" tabindex="0"><div data-showcase="book-card"></div></article>');
    refresh();
  });
  await page.keyboard.press('Tab');
  assert.deepEqual(await angles(), ['', '-12deg', '']);
  assert.equal(await page.evaluate(() => mutations.length), 0);
  await page.evaluate(() => document.querySelector('article:last-child').remove());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.querySelector('article div').style.getPropertyPriority('--book-open-angle') === 'important', null, { timeout: 2000 });
  assert.deepEqual(await angles(), ['', '3deg']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.querySelector('article div').style.getPropertyValue('--book-open-angle') === '-12deg', null, { timeout: 2000 });
  await page.keyboard.press('Tab');
  assert.deepEqual(await angles(), ['', '3deg']);
  await page.locator('a').click();
  assert.deepEqual(await angles(), ['', '3deg']);
  assert.equal(await covers.first().evaluate(node => getComputedStyle(node).getPropertyValue('--book-open-angle')), '-14deg');
  await page.keyboard.press('Tab');
  assert.deepEqual(await angles(), ['', '-12deg']);
  await page.evaluate(() => { second.abort(); refresh(); });
  assert.deepEqual(await angles(), ['', '3deg']);
  await page.keyboard.press('Shift+Tab');
  assert.deepEqual(await angles(), ['', '3deg']);
});

test('Book imports are optional and Douban releases removed covers without remounting on append', async () => {
  for (const app of ['docsme', 'douban']) {
    const hydrate = await readFile(new URL(`../src/apps/${app}/hydrate.js`, import.meta.url), 'utf8');
    const root = new EventTarget(), signals = [], loads = [];
    let cards = false, fail = true;
    root.querySelector = selector => selector.includes('book-card') && cards ? {} : null;
    const context = vm.createContext({
      AbortController, document: {}, queuePageAppRegistrar() {}, registerPageAppLifecycle(_, hooks) { context.hooks = hooks; },
      resolveDocsmeAppProtocol() {}, resolveDoubanAppProtocol() {}, watchCommentPermalink: () => () => {},
      invokeAlpineDestroyHooks() {}, mountDoubanApp: () => () => {},
      async load(path) {
        loads.push(path);
        if (fail) throw new Error('offline');
        return { mountBookCards(_, { signal }) { signals.push(signal); } };
      }
    });
    vm.runInContext(hydrate.replace(/^import .*;\n/gm, '').replaceAll('import(', 'load('), context);
    const render = () => root.dispatchEvent(new Event('douban:items-rendered'));
    context.hooks.hydrate(root);
    assert.equal(loads.length, 0);
    cards = true;
    root.dataset = { bookshelf: 'false', 'enable-3dBooks': 'false' };
    context.hooks.hydrate(root);
    render();
    await flush();
    assert.equal(loads.length, 0, 'disabled effects must not load on stale cards');
    root.dataset = { bookshelf: 'true', 'enable-3dBooks': 'true' };
    context.hooks.hydrate(root);
    await flush();
    assert.equal(loads.length, 2);
    assert.equal(signals.length, 0);
    render();
    await flush();
    assert.equal(loads.length, 2);
    fail = false;
    const cleanup = context.hooks.hydrate(root);
    await flush();
    assert.equal(signals.length, 1);
    if (app === 'douban') {
      render();
      await flush();
      assert.equal(signals[0].aborted, false);
      cards = false;
      render();
      assert.equal(signals[0].aborted, true);
      cards = true;
      render();
      await flush();
      assert.equal(signals.at(-1).aborted, false);
    }
    cleanup();
    assert.equal(signals.at(-1).aborted, true);
    context.hooks.dispose(root);
  }
});

test('排版、锁屏和豆瓣书封的开关改变实际 DOM 与计算样式', async t => {
  const { DoubanApp } = await import('../src/apps/douban/runtime.js');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  await page.setContent('<html lang="zh-CN"><body class="auth-gateway-page auth-gateway-page--lockscreen"><div class="auth-login-flow"><time data-auth-lockscreen-clock></time></div></body></html>');
  for (const path of ['src/design-system/tokens/typography-mobile.css', 'src/entries/auth.css'])
    await page.addStyleTag({ content: readCssBundleSync(path) });
  const bundle = await build({ entryPoints: ['src/entries/auth.js'], bundle: true, write: false, format: 'iife', globalName: 'Auth' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const enabled of [true, false]) {
    const result = await page.evaluate(enabled => {
      const body = document.body;
      for (const attr of ['cjk-autospace', 'tabular-nums', 'lockscreen-glass-card', 'enable-3d-books'])
        body.setAttribute('data-' + attr, String(enabled));
      const time = document.querySelector('time');
      const style = getComputedStyle(time);
      const card = getComputedStyle(document.querySelector('.auth-login-flow'), '::before');
      if (!enabled) time.removeAttribute('data-auth-lockscreen-clock');
      const cleanup = Auth.initLockscreenClock(document);
      cleanup?.();
      return [style.textAutospace, style.fontVariantNumeric, card.backdropFilter, !!cleanup, time.textContent, { ...body.dataset }];
    }, enabled);
    assert.equal(result[0] === 'no-autospace', !enabled);
    assert.equal(result[1], enabled ? 'tabular-nums' : 'normal');
    assert.equal(result[2] === 'none', !enabled);
    assert.equal(result[3], enabled);
    if (enabled) assert.match(result[4], /^\d\d:\d\d$/);
    for (const type of ['book', 'movie']) {
      const html = DoubanApp.prototype.renderGridCard.call({ root: { dataset: result[5] }, state: { type } }, {}, 0);
      assert.equal(html.includes('data-showcase="book-card"'), enabled && type === 'book');
    }
  }
});

test('追番首次访问替换当前记录，保留类型、预览、锚点与显式筛选', async () => {
  const { applyBangumisDefaultTab } = await import('../src/apps/bangumis/runtime.js');
  for (const [tab, status] of [['watching', 2], ['wish', 1], ['done', 3], [undefined, 2]]) {
    const location = { href: 'https://example.test/bangumis?typeNum=2&preview-theme=fixture#list', replace(href) { this.href = href; } };
    assert.equal(applyBangumisDefaultTab(tab, location), true);
    assert.equal(location.href, `https://example.test/bangumis?typeNum=2&preview-theme=fixture&status=${status}#list`);
    assert.equal(applyBangumisDefaultTab(tab, location), false);
  }
  for (const path of ['?status=0', '?status=1', '?status=2', '?status=3', '/page/2'])
    assert.equal(applyBangumisDefaultTab('done', { href: 'https://example.test/bangumis' + path }), false);
});
