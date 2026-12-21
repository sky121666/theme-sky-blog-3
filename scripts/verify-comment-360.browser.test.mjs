import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { build } from 'esbuild';

// Explicit standalone fixture. Supply the verified GitHub release artifact.
// The page, lists, comment and reply are synthetic. No server or writes.
const jar = process.env.COMMENT_WIDGET_PLUGIN_JAR;
const skip = jar ? false : 'Set COMMENT_WIDGET_PLUGIN_JAR to the official 3.6.0 release JAR';
if (jar) assert.equal(createHash('sha256').update(readFileSync(jar)).digest('hex'),
  '84d231f973080782689a8686bba7540e3715173fac65853378980c12485e54bf');
const assets = new Map();
function asset(file) {
  assert.match(file, /^[\w.-]+\.(?:js|css)$/);
  if (!assets.has(file)) assets.set(file, execFileSync('unzip', ['-p', jar, 'static/' + file], { maxBuffer: 8 * 1024 * 1024 }));
  return assets.get(file);
}
const origin = 'https://cw.invalid';
const prefix = '/plugins/PluginCommentWidget/assets/static/';
const api = '/apis/api.halo.run/v1alpha1/comments';
const hash = '#halo-comment=sample&reply=response';
const cases = [
  ['content', 'Post', '<section id="post-comments"><div class="post-comments-shell">'],
  ['content', 'SinglePage', '<section id="post-comments"><div class="post-comments-shell">'],
  ['moment', 'Moment', '<section id="moment-comments"><div data-moment-official-comments>'],
  ['core', 'Photo', '<aside id="photos-detail-comments-panel"><section>'],
  ['doc', 'DocTree', '<div id="comment" class="docsme-comment">'],
  ['plugin', 'Plugin', '<section id="links-comments">']
];
const bundle = (await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { initNavigation } from './src/core/navigation/index.ts';
    import { initLazyComments } from './src/shell/desktop-shell/runtime/shared/lazy-comment.js';
    import { watchCommentPermalink, scrollCommentContainer } from './src/shared/comment-permalink.js';
    let dispose;
    function attach(root, opts) {
      const section = root.querySelector('main');
      if (!section) return;
      initLazyComments(root, opts);
      dispose = watchCommentPermalink(section, target => target && scrollCommentContainer(section));
    }
    window.original = document;
    window.visits = 0;
    window.swup = initNavigation({
      activateCurrentPageApp: attach,
      deactivateCurrentPageApp() { dispose?.(); }
    });
    swup.hooks.on('visit:end', () => window.visits++);
    attach(document, { reason: 'initial-load' });
  ` }, bundle: true, write: false, format: 'iife'
})).outputFiles[0].text;
const tests = [...cases.flatMap(subject => [[subject, 'history'], [subject, 'pagination']]), ...['resize', 'wheel'].map(mode => [cases[0], mode])];

for (const [[domain, kind, markup], mode] of tests) test(kind + ' ' + mode, { skip }, async t => {
  const b = await chromium.launch({ headless: true });
  t.after(() => b.close());
  const p = await b.newPage({ serviceWorkers: 'block', viewport: { width: 840, height: 740 }, reducedMotion: 'reduce' });
  p.setDefaultTimeout(2700);
  const errors = [];
  const pages = [];
  p.on('pageerror', e => errors.push(e.message));
  const id = 'comment-' + domain + '-halo-run-' + kind + '-fixture';
  const subject = { group: domain + '.halo.run', kind, name: 'fixture' };
  const comment = {
    metadata: { name: 'sample', creationTimestamp: '2026-12-01T00:00:00Z' },
    spec: { content: mode === 'history' || mode === 'pagination' ? 'sample' : '<img src="/slow.svg">', approved: true, hidden: false,
      owner: { kind: 'User', name: 'example' }, subjectRef: subject },
    owner: { displayName: 'Example' }, stats: { upvote: 0 }, status: { visibleReplyCount: 1 }
  };
  const reply = { ...comment, metadata: { ...comment.metadata, name: 'response' }, spec: { ...comment.spec, commentName: 'sample', content: 'reply' } };
  const { promise: waitImage, resolve: loadImage } = Promise.withResolvers();
  await p.routeWebSocket('**/*', socket => socket.close());
  await p.route('**/*', async r => {
    const req = r.request(), u = new URL(req.url()), path = u.pathname;
    if (req.method() !== 'GET' || u.origin !== origin) { errors.push('unexpected request'); return r.abort(); }
    if (path === '/host' || path === '/other') {
      const contents = path === '/other' ? '<div id="other">archive</div>' :
        `<main><a id="anchor" href="${hash}">Target</a>${mode === 'pagination' ? '<div style="height:2400px"></div>' : ''}${markup}<div id="${id}"></div>
        <script type="module" data-pjax>
          import { init } from "${prefix}comment-widget.js?version=3.6.0";
          init("#${id}", { group: "${subject.group}", kind: "${kind}", name: "fixture" });
        </script></main>`;
      return r.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><title>Fixture</title></head>
        <body data-page-mode="window" data-window-variant="browser" data-app-id="reader"><div id="window-frame-root">
        <div data-window-surface><div data-window-content-root class="window-body" style="overflow:auto;height:500px;overflow-anchor:none">${contents}</div></div></div></body></html>` });
    }
    if (path === '/slow.svg') {
      await waitImage;
      return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="1000"/>' });
    }
    if (path.startsWith(prefix)) return r.fulfill({ contentType: 'text/javascript', body: asset(path.slice(prefix.length)) });
    if (path.endsWith('/globalinfo')) return r.fulfill({ json: { allowAnonymousComments: true } });
    if (path.endsWith('/config')) return r.fulfill({ json: { basic: {}, editor: {}, security: { captcha: {} }, avatar: { enable: false } } });
    if (path.endsWith('/users/-')) return r.fulfill({ json: { user: { metadata: { name: 'anonymousUser' } } } });
    if (path === api + '/sample') return r.fulfill({ json: comment });
    if (path === api + '/sample/reply/response') return r.fulfill({ json: reply });
    if (path === api) pages.push(u.searchParams.get('page'));
    if (path === api) return r.fulfill({ json: { items: [comment], page: Number(u.searchParams.get('page') || 1), size: 10, total: 11, totalPages: 2 } });
    errors.push(path); return r.abort();
  });
  await p.goto(origin + (mode === 'pagination' ? '/host?comment-page=2' : '/host?keep=1'));
  await p.addScriptTag({ content: bundle });
  await p.locator('comment-list comment-item').waitFor({ state: 'visible' });
  if (mode === 'pagination') {
    assert.deepEqual(pages, ['2']);
    const scroller = p.locator('.window-body');
    assert.equal(await scroller.evaluate(el => el.scrollTop), 0);
    assert.deepEqual(await p.locator('comment-widget').evaluate(el => [el.group, el.kind, el.name, el.version]),
      [subject.group, kind, subject.name, 'v1alpha1']);
    await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    assert.equal(await p.locator('comment-widget').count(), 1);
    assert.deepEqual(errors, []);
    return;
  }
  // A native fragment entry has no Swup state.
  await p.evaluate(h => { location.hash = h; }, hash);
  const target = p.locator('reply-item.target-reply');
  await target.waitFor({ state: 'visible' });
  if (mode === 'history') {
    await p.evaluate(() => { window.old = document.querySelector('comment-widget'); swup.navigate('/other'); });
    await p.waitForFunction(() => window.visits === 1 && !!document.getElementById('other'));
    await p.evaluate(() => history.back());
    await p.waitForFunction(() => window.visits === 2 && location.pathname === '/host');
    await target.waitFor({ state: 'visible' });
    assert.equal(await p.evaluate(() => document === window.original && !window.old.isConnected && document.querySelectorAll('comment-widget').length === 1), true);
    assert.equal(p.url(), origin + '/host?keep=1' + hash);
  } else {
    const visible = () => target.evaluate(el => {
      const box = el.getBoundingClientRect(), parent = document.querySelector('.window-body').getBoundingClientRect();
      return box.bottom > parent.top && box.top < parent.bottom;
    });
    await p.waitForTimeout(80);
    assert.equal(await visible(), true, 'official initial scroll');
    if (mode === 'wheel') await p.evaluate(() => window.dispatchEvent(new WheelEvent('wheel')));
    loadImage();
    await p.waitForFunction(() => document.querySelector('comment-widget').offsetHeight > 1050);
    await p.waitForTimeout(160);
    assert.equal(await visible(), mode !== 'wheel', 'late image resize and manual cancellation');
  }
  assert.deepEqual(errors, []);
});
