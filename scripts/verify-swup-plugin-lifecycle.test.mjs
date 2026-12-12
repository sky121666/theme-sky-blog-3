import test from 'node:test';
import assert from 'node:assert/strict';
const { isPrivateCacheControl } = await import('../src/core/navigation/preload.ts');
const { PHOTOS_SHARED_TRANSITION_NAME, PHOTOS_SHARED_TRANSITION_CLASS, setDocumentNavigationBusyState } = await import('../src/core/navigation/transitions.ts');
const { createPluginLifecycleManager } = await import('../src/core/navigation/plugin-lifecycle.ts');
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
  const modulePath = '/plugins/PluginCommentWidget/assets/static/comment-widget.js?version=3.5.1';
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
