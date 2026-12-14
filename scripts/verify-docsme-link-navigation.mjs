import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeSource = await readFile(path.join(root, 'src/apps/docsme/runtime.js'), 'utf8');
const runtimeBundle = await build({
  stdin: {
    contents: `${runtimeSource}
      import Alpine from 'alpinejs';
      import { initNavigation } from '../../core/navigation/index.ts';
      import { markAppAssetsLoaded } from '../../shell-core/runtime/app-loader.js';
      import { runPageAppRegistrars, activateCurrentPageApp, deactivateCurrentPageApp } from '../../shell/desktop-shell/runtime/shared/page-app.js';
      import './hydrate.js';
      window.__verifyDocsmeLinks = enhanceDocsmeLinks;
      window.__verifyDocsmeRegister = registerDocsmeApp;
      window.__verifyDocsmeStart = () => {
        window.Alpine = Alpine;
        Alpine.store('windowManager', { show: true, minimized: false, showDesktop() {}, revealAfterNavigation() {} });
        markAppAssetsLoaded('docsme');
        runPageAppRegistrars(Alpine);
        Alpine.start();
        window.__THEME_ALPINE_STARTED__ = true;
        activateCurrentPageApp(document);
        window.__swup = initNavigation({
          activateCurrentPageApp,
          deactivateCurrentPageApp,
          ensureAppAssetsLoaded: async () => {}
        });
      };
    `,
    resolveDir: path.join(root, 'src/apps/docsme'), sourcefile: 'docsme-link-fixture.js', loader: 'ts'
  }, bundle: true, loader: { '.css': 'empty' }, format: 'iife', platform: 'browser', write: false, logLevel: 'silent'
});
const browser = await chromium.launch();
const appHtml = `
  <div class="docsme-app" data-app-root="docsme" x-data="docsmeApp" data-docsme-scene="document">
    <a id="prebound" href="/docs/already">已缓存</a>
    <a id="fresh" href="/docs/next">下一篇</a>
    <a id="download" href="/docs/export" download>下载</a>
    <a id="top" href="/docs/top" target="_top">顶层页面</a>
    <a id="hash" href="#section">本页章节</a>
    <a id="outside" href="https://outside.test/docs/next">外部文档</a>
    <a id="other-app" href="/links">其它应用</a>
    <a id="base-inherited" href="/docs/base">继承 base target</a>
    <a id="base-empty" href="/docs/self" target="">显式覆盖 base target</a>
    <main class="docsme-main" style="height:180px;overflow:auto"><article class="docsme-article" style="min-height:1200px"><h1>Docs</h1><h2 id="section">章节</h2></article></main>
  </div>`;
function html(url, appId = 'docsme', variant = 'docsme', mode = 'browser-docsme') {
  return `<!doctype html><html><head><title>Docs</title>
    <link rel="stylesheet" data-app-css="${appId}" href="/assets/css/apps/${appId}/index.css">
    </head><body data-page-app="${appId}" data-app-id="${appId}" data-window-variant="${variant}" data-page-mode="${mode}">
    <main id="window-frame-root"><header class="window-titlebar" data-window-titlebar><span data-window-title>Docs</span></header>
    <section data-window-content-root><div data-window-content-variant="${variant}" data-page-label="${url}">${appHtml}</div></section></main>
    </body></html>`;
}
try {
  const page = await browser.newPage();
  const pageErrors = [];
  const requests = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('https://theme.test/**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/assets/')) {
      return route.fulfill({ contentType: pathname.endsWith('.css') ? 'text/css' : 'text/javascript', body: '' });
    }
    if (!request.isNavigationRequest())
      requests.push({ url: request.url(), method: request.method() });
    const isLinks = pathname === '/links';
    return route.fulfill({
      status: 200, contentType: 'text/html',
      body: isLinks ? html(pathname, 'links', 'links', 'browser-links') : html(pathname)
    });
  });
  await page.goto('https://theme.test/docs/current');
  await page.addScriptTag({ content: runtimeBundle.outputFiles[0].text });
  await page.waitForFunction(() => typeof window.__verifyDocsmeLinks === 'function');
  await page.evaluate(async () => {
    history.replaceState({}, '', '/docs/current?preview-theme=theme-sky-blog-3');
    document.head.insertAdjacentHTML('beforeend', '<base href="https://theme.test/docs/current">');
    const app = document.querySelector('.docsme-app');
    for (const id of ['base-inherited', 'base-empty'])
      document.getElementById(id).remove();
    window.__verifyDocsmeLinks(app);
    window.__verifyDocsmeLinks(app);
    document.querySelector('base').setAttribute('target', '_blank');
    app.insertAdjacentHTML('beforeend', `
      <a id="base-inherited" href="/docs/base">继承 base target</a>
      <a id="base-empty" href="/docs/self" target="">显式覆盖 base target</a>`);
    window.__verifyDocsmeLinks(app);
    window.__docsmeCalls = [];
    window.__docsmeNative = [];
    window.__docsmeReady = [];
    window.__docsmeEnded = [];
    document.addEventListener('click', (event) => { window.__docsmeTriggerId = event.target.closest('a')?.id; }, true);
    document.addEventListener('sky:visit:start', ({ detail }) => { window.__docsmeCalls.push({ href: detail.toUrl, id: detail.sourceEl?.id || window.__docsmeTriggerId }); });
    document.addEventListener('sky:visit:ready', ({ detail }) => window.__docsmeReady.push(detail.toUrl));
    document.addEventListener('sky:visit:end', ({ detail }) => window.__docsmeEnded.push(detail.toUrl));
    window.__verifyDocsmeStart();
    window.addEventListener('click', (event) => {
      window.__docsmeNative.push({ preventedBeforeSink: event.defaultPrevented });
      event.preventDefault();
    });
  });
  await page.waitForFunction(() => typeof window.__SKY_NAVIGATE__ === 'function' && window.pjax === undefined);
  const previewPropagated = await page.evaluate(() => new URL(document.getElementById('base-empty').href).searchParams.get('preview-theme'));
  assert.equal(previewPropagated, 'theme-sky-blog-3', 'enhanceDocsmeLinks must propagate preview-theme on eligible Docsme links');
  const click = async (id) => {
    const before = await page.evaluate(() => ({
      calls: window.__docsmeCalls.length,
      ready: window.__docsmeReady.length
    }));
    const requestCount = requests.length;
    await page.click(`#${id}`);
    const accepted = await page.evaluate(() => window.__docsmeCalls.length);
    if (accepted > before.calls) {
      await page.waitForFunction((ready) => window.__docsmeReady.length === ready + 1, before.ready);
      await page.waitForFunction(() => !document.documentElement.hasAttribute('data-swup-busy'));
    }
    const actual = await page.evaluate(({ calls }) => ({ calls: window.__docsmeCalls.length - calls, sink: window.__docsmeNative.at(-1), last: window.__docsmeCalls.at(-1) }), before);
    return { ...actual, requests: requests.length - requestCount };
  };
  const expectManaged = async (id) => {
    const result = await click(id);
    assert.equal(result.calls, 1, `${id} must enter Swup visit exactly once`);
    assert.equal(result.sink.preventedBeforeSink, true, `${id} must be claimed synchronously`);
    assert.equal(result.last.id, id, `${id} must preserve its trigger element`);
  };
  const expectNative = async (id) => {
    const result = await click(id);
    assert.equal(result.calls, 0, `${id} must not enter Swup visit`);
    assert.equal(result.requests, 0, `${id} must not start a Swup fetch`);
    assert.equal(result.sink.preventedBeforeSink, false, `${id} must remain native`);
  };
  await expectNative('base-inherited');
  await expectManaged('base-empty');
  await page.evaluate(() => { document.querySelector('base')?.remove(); });
  for (const id of ['fresh', 'prebound', 'other-app'])
    await expectManaged(id);
  for (const id of ['download', 'top', 'hash', 'outside'])
    await expectNative(id);
  await page.evaluate(() => {
    const app = document.querySelector('.docsme-app');
    app.insertAdjacentHTML('beforeend', '<a id="dynamic" href="/docs/later">后插入文档链接</a>');
  });
  await expectManaged('dynamic');
  const traversal = await page.evaluate(async () => {
    const pane = () => document.querySelector('.docsme-main');
    const read = () => [location.pathname, history.state.__skyHistIdx, history.state.__skyScrollKey, pane().scrollTop];
    let before;
    const move = async direction => {
      before = window.__docsmeCalls.length;
      const done = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('History visit did not settle')), 4000);
        // Back can be pressed between the prior page's ready and end. Only a
        // visit started by this traversal can report its restored scroll offset.
        const onEnd = () => {
          if (window.__docsmeCalls.length <= before) return;
          document.removeEventListener('sky:visit:end', onEnd);
          clearTimeout(timeout);
          resolve();
        };
        document.addEventListener('sky:visit:end', onEnd);
      });
      history.go(direction);
      await done;
      return read();
    };
    let approvals = 0;
    const guards = [];
    const unregister = window.__SKY_REGISTER_GUARD__(async () => {
      approvals++;
      await new Promise(resolve => setTimeout(resolve, 0));
      guards.push(window.__docsmeCalls.length === before);
      return true;
    });
    pane().scrollTop = 617;
    const start = read();
    const back = await move(-1);
    const forward = await move(1);
    unregister();
    return { start, back, forward, approvals, guards, ready: window.__docsmeReady, ended: window.__docsmeEnded };
  });
  assert.equal(traversal.start[3], 617);
  assert.equal(traversal.back[1], traversal.start[1] - 1);
  assert.equal(traversal.back[3], 0);
  assert.deepEqual(traversal.forward, traversal.start, 'an approved traversal retains the original record and reading position');
  assert.equal(traversal.approvals, 2);
  assert.deepEqual(traversal.guards, [true, true], 'Swup must wait for approval before starting either visit');
  assert.deepEqual(traversal.ended, traversal.ready, 'a queued traversal must not relabel the preceding visit');
  const lifecycle = await page.evaluate(() => {
    const app = document.querySelector('.docsme-app');
    Alpine.destroyTree(app);
    let factory = null;
    window.__verifyDocsmeRegister({
      data(name, candidate) {
        if (name === 'docsmeApp')
          factory = candidate;
      }
    });
    const model = factory();
    model.$root = app;
    model.init();
    const snapshot = () => ({
      targetUrl: model._docsmeTargetUrl || '', loading: app.dataset.swupBusy === 'true', suspended: app._docsmeRichContentSuspended === true, generation: app._docsmeRichContentGeneration || 0,
      hasController: Boolean(app._docsmeRichContentController), controllerAborted: app._docsmeRichContentController?.signal.aborted === true
    });
    const emit = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));
    const initial = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/docs/next' });
    const accepted = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/docs/next' });
    const duplicate = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/docs/later' });
    const newer = snapshot();
    emit('sky:visit:abort', { toUrl: 'https://theme.test/docs/next', abortedToNative: false });
    const staleFailure = snapshot();
    emit('sky:visit:ready', { toUrl: 'https://theme.test/docs/next', appId: 'docsme' });
    const staleReady = snapshot();
    emit('sky:visit:abort', { toUrl: 'https://theme.test/docs/later', abortedToNative: false });
    const restored = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/docs/third' });
    const thirdAccepted = snapshot();
    emit('sky:visit:ready', { toUrl: 'https://theme.test/docs/third', appId: 'docsme' });
    const ready = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/archives' });
    const leavingApp = snapshot();
    emit('sky:visit:abort', { toUrl: 'https://theme.test/archives', abortedToNative: false });
    const leavingFailed = snapshot();
    model.destroy();
    const destroyed = snapshot();
    emit('sky:visit:start', { toUrl: 'https://theme.test/docs/seventh' });
    const afterDestroy = snapshot();
    return { initial, accepted, duplicate, newer, staleFailure, staleReady, restored, thirdAccepted, ready, leavingApp, leavingFailed, destroyed, afterDestroy };
  });
  assert.deepEqual({ targetUrl: lifecycle.accepted.targetUrl, loading: lifecycle.accepted.loading, suspended: lifecycle.accepted.suspended }, { targetUrl: 'https://theme.test/docs/next', loading: true, suspended: true });
  assert.equal(lifecycle.accepted.generation, lifecycle.initial.generation + 1);
  assert.equal(lifecycle.leavingApp.loading, false);
  assert.equal(lifecycle.leavingApp.suspended, true);
  assert.equal(lifecycle.leavingFailed.suspended, false);
  assert.equal(lifecycle.duplicate.generation, lifecycle.accepted.generation);
  assert.equal(lifecycle.newer.targetUrl, 'https://theme.test/docs/later');
  for (const state of [lifecycle.staleFailure, lifecycle.staleReady]) {
    assert.equal(state.targetUrl, 'https://theme.test/docs/later');
    assert.equal(state.loading, true);
    assert.equal(state.suspended, true);
  }
  assert.deepEqual({ targetUrl: lifecycle.restored.targetUrl, loading: lifecycle.restored.loading, suspended: lifecycle.restored.suspended, hasController: lifecycle.restored.hasController, controllerAborted: lifecycle.restored.controllerAborted }, { targetUrl: '', loading: false, suspended: false, hasController: true, controllerAborted: false });
  assert.equal(lifecycle.thirdAccepted.loading, true);
  assert.deepEqual({ targetUrl: lifecycle.ready.targetUrl, loading: lifecycle.ready.loading, suspended: lifecycle.ready.suspended }, { targetUrl: '', loading: false, suspended: false });
  assert.deepEqual(lifecycle.afterDestroy, lifecycle.destroyed);
  assert.deepEqual(pageErrors, []);
  console.log('Docsme links and Pure Swup 4 navigation lifecycle passed');
}
finally {
  await browser.close();
}
