import test from 'node:test';
import assert from 'node:assert/strict';
test('renderBuildScripts emits parallel modulepreloads, synchronous build identity, and zero manifest fetch', async () => {
  const mod = await import('./theme-build-scripts.mjs').catch(() => ({}));
  assert.equal(typeof mod.renderBuildScripts, 'function', 'renderBuildScripts must be exported');
  const manifest = {
    __meta: { version: '0.9.60', revision: 'abcdef123456', query: 'v=0.9.60&r=abcdef123456' }, 'shell-core': {
      js: ['/themes/theme-sky-blog-3/assets/js/shell-core/index.js'], css: ['/themes/theme-sky-blog-3/assets/css/shell-core/index.css']
    }, reader: {
      js: ['/themes/theme-sky-blog-3/assets/js/apps/reader/index.js'],
      css: ['/themes/theme-sky-blog-3/assets/css/apps/reader/index.css']
    }, 'explorer-archives': { js: ['/themes/theme-sky-blog-3/assets/js/apps/archives/index.js'], css: ['/themes/theme-sky-blog-3/assets/css/apps/archives/index.css'] },
    'lazy-theme-settings': { js: ['/themes/theme-sky-blog-3/assets/js/lazy-panels/theme-settings/index.js'], css: ['/themes/theme-sky-blog-3/assets/css/lazy-panels/theme-settings/index.css'] }
  };
  const html = mod.renderBuildScripts(manifest);
  assert.match(html, /th:fragment="scripts\(pageApp\)"/);
  assert.match(html, /rel="modulepreload"[^>]*js\/shell-core\/index\.js\?v=0\.9\.60&amp;r=abcdef123456/);
  assert.match(html, /th:if="\$\{pageApp == 'reader'\}"[^>]*rel="modulepreload"[^>]*js\/apps\/reader\/index\.js\?v=0\.9\.60&amp;r=abcdef123456/);
  assert.match(html, /th:if="\$\{pageApp == 'explorer-archives'\}"[^>]*js\/apps\/archives\/index\.js\?v=0\.9\.60&amp;r=abcdef123456/);
  assert.doesNotMatch(html, /pageApp == 'lazy-theme-settings'/, 'lazy panel entries must not emit pageApp head preloads');
  assert.doesNotMatch(html, /fetch\s*\(/, 'zero-waterfall bootstrap must never fetch asset-manifest.json at runtime');
  assert.doesNotMatch(html, /cache:\s*['"]no-store['"]/);
  assert.match(html, /__THEME_ASSET_IDENTITY__/);
  assert.match(html, /__THEME_ASSET_MANIFEST__/);
  assert.throws(() => mod.renderBuildScripts({ ...manifest, __meta: { ...manifest.__meta, query: 'v=0.9.60&r=wrong' } }), /identity/i);
});
test('openLazyPanel deduplicates concurrent panel loads (single-flight)', async () => {
  const loaderMod = await import('../src/shell/lazy-panels/loader.ts').catch(() => ({}));
  assert.equal(typeof loaderMod.createLazyPanelLoader, 'function', 'createLazyPanelLoader must be exported');
  let loadCalls = 0;
  const fakeHost = { id: 'theme-settings-host', dataset: {} };
  const loader = loaderMod.createLazyPanelLoader({ 'theme-settings': async () => { loadCalls += 1; await new Promise((resolve) => setTimeout(resolve, 15)); return fakeHost; } });
  const [first, second] = await Promise.all([loader.openLazyPanel('theme-settings'), loader.openLazyPanel('theme-settings')]);
  assert.equal(loadCalls, 1, 'concurrent openLazyPanel calls must share one in-flight load');
  assert.equal(first, fakeHost);
  assert.equal(second, fakeHost);
});
