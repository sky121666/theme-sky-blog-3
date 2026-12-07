import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { readModularShellSource } from './lib/shell-template-source.mjs';
const root = process.cwd();
const layout = readModularShellSource(root);
assert.equal(layout.includes('fetch(manifestUrl'), false, 'layout.html 严禁在运行时 fetch asset-manifest.json');
assert.equal(layout.includes("cache: 'no-store'"), false, 'layout.html 严禁包含 no-store 阻塞引导请求');
assert.equal(layout.includes('modules/shell/theme-settings :: window('), false, 'layout.html 首屏不得全量内联渲染 theme-settings 表单');
assert.match(layout, /assets\/build-scripts :: scripts\(\$\{pageAppValue\}\)/, 'layout.html 必须直出 build-scripts 零瀑布片段');
assert.match(layout, /modules\/shell\/theme-settings :: host\(/, 'layout.html 必须仅输出轻量 theme-settings 懒加载宿主槽位');
const manifestPath = path.join(root, 'templates/assets/asset-manifest.json');
assert.equal(fs.existsSync(manifestPath), true, '构建必须继续产出 asset-manifest.json 供发布包与身份校验');
const { renderBuildScripts } = await import('./theme-build-scripts.mjs');
const fixtureManifest = {
  __meta: { version: '1', revision: 'build-2', query: 'v=1&r=build-2' }, 'shell-core': {
    js: ['/themes/theme-sky-blog-3/assets/js/shell-core/index.js'], css: ['/themes/theme-sky-blog-3/assets/css/shell-core/index.css']
  }, reader: {
    js: ['/themes/theme-sky-blog-3/assets/js/apps/reader/index.js'],
    css: ['/themes/theme-sky-blog-3/assets/css/apps/reader/index.css']
  }
};
const renderedFragment = renderBuildScripts(fixtureManifest);
const bootstrap = [...renderedFragment.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1]).find((code) => code.includes('__THEME_BOOTSTRAP_READY__'));
assert.ok(bootstrap, '无法从 build-scripts.html 提取零瀑布 bootstrap');
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
async function verifyDeferredModuleReadiness() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const parserGate = deferred();
  const pluginGate = deferred();
  const errors = [];
  const requestedPaths = [];
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.on('pageerror', (error) => errors.push(error.message));
    const html = `<!doctype html><html><head>
      <link rel="stylesheet" href="/assets/css/shell-core/index.css?v=1&r=build-2">
      <link rel="stylesheet" data-app-css="reader" href="/assets/css/apps/reader/index.css?v=1&r=build-2">
      <link rel="modulepreload" href="/assets/js/shell-core/index.js?v=1&r=build-2">
      <link rel="modulepreload" data-initial-app-script data-app-script="reader" href="/assets/js/apps/reader/index.js?v=1&r=build-2">
      <script>
        window.__fixtureBoots = [];
        window.__fixtureDcl = false;
        document.addEventListener('DOMContentLoaded', () => { window.__fixtureDcl = true; });
        const addListener = document.addEventListener.bind(document);
        document.addEventListener = (type, listener, options) => {
          if (type === 'DOMContentLoaded') window.__fixtureWaiting = true;
          return addListener(type, listener, options);
        };
      </script>
      <script>${bootstrap}</script>
      <script type="module" src="/plugins/fixture/deferred.js"></script>
      </head><body><script src="/parser-gate.js"></script>
      <main id="ssr-end">Complete SSR DOM</main></body></html>`;
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      requestedPaths.push(url.pathname);
      if (url.pathname === '/')
        return route.fulfill({ contentType: 'text/html', body: html });
      if (url.pathname.endsWith('.css'))
        return route.fulfill({ contentType: 'text/css', body: '' });
      if (url.pathname === '/parser-gate.js') {
        await parserGate.promise;
        return route.fulfill({ contentType: 'application/javascript', body: '' });
      }
      if (url.pathname === '/plugins/fixture/deferred.js') {
        await pluginGate.promise;
        return route.fulfill({ contentType: 'application/javascript', body: 'window.__fixturePluginReady = true;' });
      }
      if (['/assets/js/apps/reader/index.js', '/assets/js/shell-core/index.js'].includes(url.pathname)) {
        const stage = url.pathname.includes('/reader/') ? 'app' : 'shell';
        return route.fulfill({
          contentType: 'application/javascript', body: `
          window.__fixtureBoots.push({ stage: ${JSON.stringify(stage)}, state: document.readyState,
            completeDom: Boolean(document.getElementById('ssr-end')), dcl: window.__fixtureDcl });` });
      }
      errors.push(`unexpected fixture request: ${url.pathname}`);
      return route.abort('blockedbyclient');
    });
    await page.goto('https://bootstrap.example.test/', { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__fixtureWaiting, undefined, { timeout: 5000 });
    assert.equal(await page.evaluate(() => document.readyState), 'loading', '夹具必须先进入真实 parser 等待');
    assert.deepEqual(await page.evaluate(() => window.__fixtureBoots), [], 'SSR 未解析完整时不得启动');
    parserGate.resolve();
    await page.waitForFunction(() => document.readyState === 'interactive', undefined, { timeout: 5000 });
    await page.waitForFunction(() => window.__fixtureBoots.length === 2, undefined, { timeout: 5000 });
    await page.evaluate(() => window.__THEME_BOOTSTRAP_READY__);
    assert.equal(requestedPaths.includes('/assets/asset-manifest.json'), false, '零瀑布首屏不得请求 asset-manifest.json');
    assert.deepEqual(await page.evaluate(() => window.__fixtureBoots), [
      { stage: 'app', state: 'interactive', completeDom: true, dcl: false }, { stage: 'shell', state: 'interactive', completeDom: true, dcl: false }
    ], '插件 module 阻塞 DCL 时，完整 DOM 已可用于 App→Shell 启动');
    pluginGate.resolve();
    await page.waitForLoadState('domcontentloaded');
    assert.equal(await page.evaluate(() => window.__fixtureBoots.length), 2, '迟到 DCL 不得重复启动');
    assert.equal(await page.evaluate(() => window.__THEME_BOOTSTRAP_ERROR__), undefined);
    assert.deepEqual(errors, []);
    console.log('shell bootstrap deferred-module browser fixture passed');
  }
  finally {
    parserGate.resolve();
    pluginGate.resolve();
    await browser.close();
  }
}
if (process.argv.includes('--browser'))
  await verifyDeferredModuleReadiness();
function harness({ withApp = true, appImport = Promise.resolve(), shellImport = Promise.resolve(), domLoading = false } = {}) {
  const timers = new Map();
  const imports = [];
  const fetches = [];
  const errors = [];
  const alerts = [];
  const domListeners = new Map();
  let reloads = 0;
  let timerId = 0;
  const appLink = withApp
    ? {
      href: 'https://example.test/assets/js/apps/reader/index.js?v=1&r=build-2',
      getAttribute(key) { return key === 'href' ? '/assets/js/apps/reader/index.js?v=1&r=build-2' : null; }, dataset: { appScript: 'reader' }
    }
    : null;
  const shellPreload = {
    href: 'https://example.test/assets/js/shell-core/index.js?v=1&r=build-2',
    getAttribute(key) { return key === 'href' ? '/assets/js/shell-core/index.js?v=1&r=build-2' : null; }, dataset: {}
  };
  const window = { location: { origin: 'https://example.test', pathname: '/', search: '', reload() { reloads += 1; } } };
  function element(tagName) {
    const attributes = new Map();
    const listeners = new Map();
    return {
      tagName, children: [], style: {}, textContent: '', id: '', setAttribute(name, value) { attributes.set(name, value); },
      getAttribute(name) { return attributes.get(name) || null; }, addEventListener(name, listener) { listeners.set(name, listener); }, dispatch(name) { listeners.get(name)?.(); }, append(...children) { this.children.push(...children); }
    };
  }
  const document = {
    readyState: domLoading ? 'loading' : 'complete', body: { appendChild(node) { alerts.push(node); } }, documentElement: { appendChild(node) { alerts.push(node); } },
    addEventListener(type, listener) { domListeners.set(type, listener); }, removeEventListener(type, listener) {
      if (domListeners.get(type) === listener)
        domListeners.delete(type);
    },
    getElementById(id) { return alerts.find((node) => node.id === id) || null; }, createElement: element, querySelector(selector) {
      if (selector.includes('data-initial-app-script'))
        return appLink;
      if (selector.includes('data-shell-core-preload'))
        return shellPreload;
      return null;
    }
  };
  const context = {
    Object, URL, URLSearchParams, window, document,
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); }, fetch(url, options) { fetches.push({ url, options }); throw new Error('bootstrap must not call fetch'); },
    importModule(url) { imports.push(url); return url.includes('/reader/') ? appImport : shellImport; }, console: { error: (...args) => errors.push(args) }
  };
  vm.runInNewContext(bootstrap.replaceAll('import(', 'importModule('), context);
  return {
    window, timers, imports, fetches, errors, appLink, alerts, domListeners, setDocumentState(state) { document.readyState = state; domListeners.get('readystatechange')?.(); },
    finishDom() { domListeners.get('DOMContentLoaded')?.(); }, get reloads() { return reloads; }, fireDeadline(ms = 15000) {
      const timer = [...timers.values()].find((entry) => entry.ms === ms);
      assert.ok(timer, `missing ${ms}ms deadline`);
      timer.fn();
    }
  };
}
const appReady = deferred();
const normal = harness({ appImport: appReady.promise });
await tick();
assert.equal(normal.fetches.length, 0, '零瀑布启动必须 0 次 fetch 调用');
assert.equal(Object.isFrozen(normal.window.__THEME_ASSET_IDENTITY__), true);
assert.equal(Object.isFrozen(normal.window.__THEME_ASSET_MANIFEST__), true);
assert.equal(normal.window.__THEME_ASSET_IDENTITY__.version, '1');
assert.equal(normal.window.__THEME_ASSET_IDENTITY__.revision, 'build-2');
assert.deepEqual(normal.imports, ['/assets/js/apps/reader/index.js?v=1&r=build-2']);
appReady.resolve();
await normal.window.__THEME_BOOTSTRAP_READY__;
assert.deepEqual(normal.imports, ['/assets/js/apps/reader/index.js?v=1&r=build-2',
  '/assets/js/shell-core/index.js?v=1&r=build-2']);
assert.equal(normal.appLink.dataset.appScriptState, 'ready');
assert.equal(normal.timers.size, 0);
assert.equal(normal.alerts.length, 0);
assert.equal(normal.window.__THEME_BOOTSTRAP_CANCELLED__, false);
const parsing = harness({ domLoading: true });
await tick();
assert.deepEqual(parsing.imports, [], 'HTML 尚未解析完成时不得执行 App 或 Alpine Shell');
parsing.setDocumentState('interactive');
await parsing.window.__THEME_BOOTSTRAP_READY__;
assert.equal(parsing.imports.length, 2, 'interactive 时无需等待迟到 DCL 即可按 App→Shell 启动');
assert.equal(parsing.domListeners.size, 0);
assert.equal(parsing.timers.size, 0);
parsing.finishDom();
await tick();
assert.equal(parsing.imports.length, 2, '迟到 DCL 不得重复启动');
const unparsed = harness({ domLoading: true });
await tick();
unparsed.fireDeadline(15000);
await unparsed.window.__THEME_BOOTSTRAP_READY__;
assert.equal(unparsed.window.__THEME_BOOTSTRAP_ERROR__, 'Theme document parsing timed out');
assert.equal(unparsed.window.__THEME_BOOTSTRAP_CANCELLED__, true);
assert.equal(unparsed.imports.length, 0);
assert.equal(unparsed.alerts.length, 1);
const importFailure = harness({ appImport: Promise.reject(new Error('app failed')) });
await importFailure.window.__THEME_BOOTSTRAP_READY__;
assert.equal(importFailure.imports.length, 1, '应用注册失败后不能抢先启动 Alpine');
assert.equal(importFailure.window.__THEME_BOOTSTRAP_ERROR__, 'app failed');
assert.equal(importFailure.alerts.length, 1);
for (const stage of ['App', 'Shell']) {
  const pending = deferred();
  const stalled = harness({ withApp: stage === 'App', appImport: pending.promise, shellImport: pending.promise });
  await tick();
  stalled.fireDeadline(15000);
  await stalled.window.__THEME_BOOTSTRAP_READY__;
  assert.match(stalled.window.__THEME_BOOTSTRAP_ERROR__, new RegExp(`Theme ${stage} module timed out:`));
  assert.equal(stalled.window.__THEME_BOOTSTRAP_CANCELLED__, true);
  assert.equal(stalled.alerts.length, 1);
  stalled.alerts[0].children[1].dispatch('click');
  assert.equal(stalled.reloads, 1);
  pending.resolve();
  await tick();
  assert.equal(stalled.imports.length, 1, `${stage}: 迟到模块不得启动下一模块`);
}
const shellEntry = fs.readFileSync(path.join(root, 'src/shell/desktop-shell/entry-main.js'), 'utf8').replace(/^import[^\n]*;\s*$/gm, '');
const lateWindow = { __THEME_BOOTSTRAP_CANCELLED__: true };
vm.runInNewContext(shellEntry, {
  window: lateWindow, getCurrentThemeAssetIdentity: () => ({ version: '1', revision: 'build-2' })
});
assert.equal(lateWindow.__THEME_MAIN_LOADED__, undefined, '超时后迟到的 Shell 不得初始化 Alpine 或插件');
const builtManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const shellJsEntry = String(builtManifest['shell-core']?.js?.[0] || '').split('/assets/')[1]?.split('?')[0];
assert.ok(shellJsEntry, 'asset-manifest.json 缺少 shell-core JS 入口');
const jsRoot = path.join(root, 'templates/assets');
const closureRun = spawnSync(process.execPath, ['--experimental-vm-modules', '--disable-warning=ExperimentalWarning',
  '--input-type=module', '-e',
  `
      import fs from 'node:fs';
      import path from 'node:path';
      import vm from 'node:vm';
      const [jsRoot, entry] = process.argv.slice(1);
      const closure = new Set();
      const walk = (relFile) => {
        if (closure.has(relFile)) return;
        closure.add(relFile);
        const code = fs.readFileSync(path.join(jsRoot, relFile), 'utf8');
        const mod = new vm.SourceTextModule(code, { identifier: relFile });
        for (const spec of mod.dependencySpecifiers) {
          if (!spec.startsWith('.')) continue;
          walk(path.posix.normalize(path.posix.join(path.posix.dirname(relFile), spec.split('?')[0])));
        }
      };
      walk(entry);
      process.stdout.write(JSON.stringify([...closure]));
    `,
  '--', jsRoot, shellJsEntry], { encoding: 'utf8' });
assert.equal(closureRun.status, 0, closureRun.stderr);
const closure = JSON.parse(closureRun.stdout);
assert.ok(closure.length <= 4, `shell-core 静态 JS 闭包须 <= 4 个文件，当前为 ${closure.length}: ${closure.join(', ')}`);
const shellCssBytes = fs.readFileSync(path.join(jsRoot, 'css/shell-core/index.css'));
const shellCssGzip = gzipSync(shellCssBytes, { level: 9 }).byteLength;
assert.ok(shellCssGzip <= 49152, `shell-core CSS gzip 须 <= 48 KiB (49152 B)，当前为 ${shellCssGzip} B`);
assert.equal(layout.includes('photoFinder.listAll()'), false, '桌面 bootstrap 禁止重新读取全部照片');
const photoSize = Number(layout.match(/photoFinder\.list\(1,\s*(\d+)(?:,\s*widgetsPhotoGroupName)?\)/)?.[1]);
const steamSize = Number(layout.match(/steamFinder\.getOwnedGames\(1,\s*(\d+)\)/)?.[1]);
assert.ok(Number.isInteger(photoSize) && photoSize > 0 && photoSize <= 12, '照片 Finder 首批大小必须在预算内');
assert.ok(Number.isInteger(steamSize) && steamSize > 0 && steamSize <= 12, 'Steam Finder 首批大小必须在预算内');
assert.match(layout, /photos=\$\{widgetsPhotos != null \? widgetsPhotos\.items : \{\}\}/, 'Photo Page 必须消费 items');
assert.match(layout, /steamOwnedGames=\$\{widgetsSteamWidgetGames != null \? widgetsSteamWidgetGames\.items : \{\}\}/, 'Steam Page 必须消费 items');
assert.match(layout, /widgetsPhotosAvailable \? photoFinder\.list\(1,\s*\d+(?:,\s*widgetsPhotoGroupName)?\) : null/, 'Photos 插件不可用时必须短路 Finder');
assert.match(layout, /widgetsSteamAvailable \? steamFinder\.getOwnedGames\(1,\s*\d+\) : null/, 'Steam 插件不可用时必须短路 Finder');
assert.match(layout, /dockImageAllowed\s*=\s*\$\{[^}]*https:\/\//, 'Dock 必须使用图片 URL 协议白名单');
assert.match(layout, /iconType == 'image' and dockImageAllowed/, 'Dock img 只能输出允许的 URL');
assert.match(layout, /dock-icon-svg dock-icon-svg--fallback/, 'Dock data URI 必须有轻量回退图标');
assert.match(layout, /dock-icon-initial[\s\S]*?#strings\.substring\(menuItem\.status\.displayName, 0, 1\)/, 'Dock 图片 URL 被拒绝时，回退图标须显示菜单名首字');
const header = fs.readFileSync(path.join(root, 'templates/modules/shell/header.html'), 'utf8');
assert.equal((header.match(/childImageAllowed\s*=\s*\$\{/g) || []).length, 2, '桌面和移动 Header 必须分别校验图片 URL');
assert.equal((header.match(/childIconType == 'image' and childImageAllowed/g) || []).length, 2, 'Header img 只能输出允许的 URL');
assert.equal((header.match(/childIconType == 'image' and !childImageAllowed/g) || []).length, 2, 'Header 无效图片必须有回退图标');
console.log('shell bootstrap contract passed');
