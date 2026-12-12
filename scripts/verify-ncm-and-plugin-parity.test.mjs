import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ensureNcmCardAssets, readNcmCardAssets, shouldForceNativeNcmCardReload } from '../src/core/navigation/plugin-lifecycle.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function createMockElement(tagName, attrs = {}) {
  const map = new Map(Object.entries(attrs).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    tagName: tagName.toUpperCase(),
    rel: attrs.rel || '',
    href: attrs.href || '',
    src: attrs.src || '',
    defer: Boolean(attrs.defer),
    hasAttribute(name) {
      return map.has(String(name).toLowerCase());
    },
    getAttribute(name) {
      const key = String(name).toLowerCase();
      if (key === 'href' && this.href && !map.has('href')) return this.href;
      if (key === 'src' && this.src && !map.has('src')) return this.src;
      return map.has(key) ? map.get(key) : null;
    },
    setAttribute(name, value) {
      const key = String(name).toLowerCase();
      map.set(key, String(value));
      if (key === 'href') this.href = String(value);
      if (key === 'src') this.src = String(value);
    }
  };
}

function createMockDoc(initialNodes = []) {
  const nodes = [...initialNodes];
  return {
    nodes,
    head: {
      appendChild(node) {
        nodes.push(node);
        return node;
      }
    },
    createElement(tagName) {
      return createMockElement(tagName);
    },
    querySelectorAll(selector) {
      if (selector.includes('link')) {
        return nodes.filter((n) => n.tagName === 'LINK' && n.getAttribute('href'));
      }
      if (selector.includes('script')) {
        return nodes.filter((n) => n.tagName === 'SCRIPT' && n.getAttribute('src'));
      }
      return [];
    },
    querySelector(selector) {
      if (selector.includes('data-music-card') || selector.includes('data-ncm-card')) {
        return nodes.find((n) => n.hasAttribute('data-music-card') || n.hasAttribute('data-ncm-card')) || null;
      }
      return null;
    }
  };
}

test('readNcmCardAssets extracts 1.0 card assets, both card API attrs, same-origin only, deduped', () => {
  const incoming = createMockDoc([
    createMockElement('link', { rel: 'stylesheet', href: '/plugins/plugin-ncm/assets/static/card.css?v=1.0.1-457fe22c', 'data-ncm-card-css': '' }),
    createMockElement('link', { rel: 'stylesheet', href: '/plugins/plugin-ncm/assets/static/card.css?v=1.0.1-457fe22c', 'data-ncm-card-css': '' }),
    createMockElement('link', { rel: 'stylesheet', href: 'https://evil.example/card.css', 'data-ncm-card-css': '' }),
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=1.0.1-457fe22c', 'data-music-card-api': '/music/v1/cards/', 'data-legacy-card-api': '/music/card/' }),
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=1.0.1-457fe22c', 'data-ncm-card-js': '', 'data-music-card-api': '/music/v1/cards/', 'data-legacy-card-api': '/music/card/' }),
    createMockElement('script', { src: 'https://evil.example/card.js', 'data-ncm-card-js': '', 'data-music-card-api': '/music/v1/cards/', 'data-legacy-card-api': 'https://evil.example/' })
  ]);
  assert.deepEqual(readNcmCardAssets(incoming), {
    styles: ['/plugins/plugin-ncm/assets/static/card.css?v=1.0.1-457fe22c'],
    scripts: [{
      src: '/plugins/plugin-ncm/assets/static/card.js?v=1.0.1-457fe22c',
      endpoint: '/music/card/',
      musicCardApi: '/music/v1/cards/',
      legacyCardApi: '/music/card/'
    }]
  });

  const legacyEndpoint = createMockDoc([
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1', 'data-ncm-card-js': '', 'data-endpoint': '/music/card/' })
  ]);
  assert.deepEqual(readNcmCardAssets(legacyEndpoint).scripts[0], {
    src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1',
    endpoint: '/music/card/',
    musicCardApi: '/music/v1/cards/',
    legacyCardApi: '/music/card/'
  });

  const unsafe = createMockDoc([
    createMockElement('script', {
      src: '/plugins/plugin-ncm/assets/static/card.js',
      'data-ncm-card-js': '',
      'data-endpoint': 'javascript:alert(1)',
      'data-music-card-api': '//evil.example/cards/',
      'data-legacy-card-api': 'https://evil.example/card/'
    })
  ]);
  assert.deepEqual(readNcmCardAssets(unsafe).scripts[0], {
    src: '/plugins/plugin-ncm/assets/static/card.js',
    endpoint: '/music/card/',
    musicCardApi: '/music/v1/cards/',
    legacyCardApi: '/music/card/'
  });
  assert.equal(readNcmCardAssets(createMockDoc([])), null);
});

test('ensureNcmCardAssets injects card CSS/JS once with both card APIs and skips script when the plugin is booted', () => {
  const targetDoc = createMockDoc([]);
  const assets = {
    styles: ['/plugins/plugin-ncm/assets/static/card.css?v=1.0.1-457fe22c'],
    scripts: [{
      src: '/plugins/plugin-ncm/assets/static/card.js?v=1.0.1-457fe22c',
      endpoint: '/music/card/',
      musicCardApi: '/music/v1/cards/',
      legacyCardApi: '/music/card/'
    }]
  };
  assert.equal(ensureNcmCardAssets(assets, targetDoc), true);
  assert.equal(targetDoc.nodes.length, 2);
  assert.equal(targetDoc.nodes[0].getAttribute('data-theme-plugin-compat'), 'ncm-card');
  assert.equal(targetDoc.nodes[1].getAttribute('data-endpoint'), '/music/card/');
  assert.equal(targetDoc.nodes[1].getAttribute('data-music-card-api'), '/music/v1/cards/');
  assert.equal(targetDoc.nodes[1].getAttribute('data-legacy-card-api'), '/music/card/');
  assert.equal(targetDoc.nodes[1].hasAttribute('data-ncm-card-js'), true);
  assert.equal(ensureNcmCardAssets(assets, targetDoc), false, 'repeat call must deduplicate');

  const prevWindow = globalThis.window;
  try {
    for (const sentinel of ['__ncmCard', '__haloMusicCard']) {
      globalThis.window = { [sentinel]: true };
      const freshDoc = createMockDoc([]);
      assert.equal(ensureNcmCardAssets(assets, freshDoc), true);
      assert.equal(freshDoc.nodes.length, 1, `must inject stylesheet only when ${sentinel} already booted`);
      assert.equal(freshDoc.nodes[0].tagName, 'LINK');
    }
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('navigating into another card page reloads natively once the upstream scanner has booted', () => {
  const prevWindow = globalThis.window;
  try {
    const cardDoc = createMockDoc([
      createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=1.0.1-457fe22c' }),
      createMockElement('div', { 'data-music-card': '', 'data-ref': 'song:1' }),
      createMockElement('div', { 'data-ncm-card': '', 'data-type': 'song', 'data-id': '1' })
    ]);
    const plainDoc = createMockDoc([]);
    const assets = readNcmCardAssets(cardDoc);

    globalThis.window = { __haloMusicCard: true };
    assert.equal(shouldForceNativeNcmCardReload(cardDoc, assets), true);
    assert.equal(shouldForceNativeNcmCardReload(plainDoc, assets), false);
    assert.equal(shouldForceNativeNcmCardReload(cardDoc, null), false, 'no reload without incoming card script');

    globalThis.window = { __ncmCard: true };
    assert.equal(shouldForceNativeNcmCardReload(cardDoc, assets), true);

    globalThis.window = {};
    assert.equal(shouldForceNativeNcmCardReload(cardDoc, assets), false, 'cold entry must keep the first Swup card mount');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('navigation runtime implements plugin-ncm 1.0 Swup 4 continuity and card-page reload fallback', () => {
  const navSource = read('src/core/navigation/index.ts');
  assert.match(navSource, /export function installNcmSwupBridge\(/);
  assert.match(navSource, /new CustomEvent\('ncm:swup-ready',\s*\{\s*detail:\s*swup\s*\}\)/);
  assert.match(navSource, /addEventListener\('ncm:request-swup',\s*emitReady\)/);
  assert.match(navSource, /swup\.hooks\?\.once\?\.\('disable',\s*cleanup\)/);
  const guards = navSource.match(/visit\?\.meta\?\.ncmMusic === true/g) || [];
  assert.equal(guards.length >= 3, true, `expected >= 3 visit.meta.ncmMusic guards, got ${guards.length}`);
  assert.match(navSource, /new CustomEvent\('swup:page:view',\s*\{\s*detail:\s*\{\s*visit\s*\}\s*\}\)/);
  assert.match(navSource, /isCommentPageOnlyNavigation\(lastAcceptedUrl,\s*window\.location\.href\)/);
  assert.match(navSource, /shouldForceNativeNcmCardReload\(visit\.to\.document, cardAssets\)/);
  assert.match(navSource, /if \(window\.location\.href === nativeTarget\.href\)\s*window\.location\.reload\(\);\s*else\s*window\.location\.replace\(nativeTarget\.href\)/);
  assert.match(navSource, /nativeTarget\.hash = visit\.to\.hash/);
});

test('reader styles cover both plugin-ncm 1.0 card DOM generations', () => {
  const css = read('src/apps/reader/styles/post.css');
  assert.match(css, /@halo-contract plugin=plugin-ncm surface=css-vars,custom:music-card contract=1\.0\.2\s/);
  assert.match(css, /\.music-card\[data-music-card\]/, 'new card host must be styled');
  assert.match(css, /\.ncm-card\[data-ncm-card\]/, 'legacy card host must stay styled');
  for (const cls of ['ncm-card__head', 'ncm-card__cover', 'ncm-card__title', 'ncm-card__play', 'ncm-card__tracks', 'ncm-card__track']) {
    assert.ok(css.includes(cls), `post.css missing ${cls} layout`);
  }
});

test('moments cover stays full-bleed inside 560px desktop window and deleted owner has placeholder', () => {
  const css = read('src/apps/moments/styles/moment.css');
  const containerBlock = css.slice(css.lastIndexOf('@container windowframe (max-width: 719px)'));
  assert.match(containerBlock, /padding-inline:\s*0;/, 'moments-feed-shell must not add horizontal inset that pinches full-bleed cover');
  assert.match(css, /\.moment-detail-avatar--placeholder\s*\{/);

  const detail = read('templates/modules/moments-app/detail.html');
  assert.match(detail, /th:if="\$\{moment\.owner != null and !#strings\.isEmpty\(moment\.owner\.avatar\)\}"/);
  assert.match(detail, /moment-detail-avatar--placeholder/);
  assert.doesNotMatch(detail, /moment\.owner\.avatar\s*:\s*''/);
});

test('data-color-scheme normalizes system mode to standard auto across shell & auth', () => {
  for (const file of [
    'templates/modules/shell/head-meta.html',
    'src/shell/desktop-shell/runtime/shared/theme.js',
    'src/entries/auth.js'
  ]) {
    const text = read(file);
    assert.match(text, /setAttribute\('data-color-scheme',\s*\w+\s*===\s*'system'\s*\?\s*'auto'\s*:\s*\w+\)/, `${file} must emit auto instead of system`);
  }
});

test('docsme hydrates official comment permalinks & surface.css exposes plugin-ncm tokens without deprecated search vars', () => {
  const docsme = read('src/apps/docsme/hydrate.js');
  assert.match(docsme, /watchCommentPermalink/);
  assert.match(docsme, /scrollCommentContainer/);

  const surfaceCss = read('src/shell/desktop-shell/styles/desktop/surface.css');
  for (const token of ['--ncm-player-accent', '--ncm-player-glass-tint', '--ncm-card-bg', '--ncm-card-text', '--ncm-card-radius']) {
    assert.ok(surfaceCss.includes(token), `surface.css missing ${token}`);
  }
  assert.doesNotMatch(surfaceCss, /--halo-search-widget-color-/);
});

test('plugin-ncm bridge stops replying after a completed Swup visit and destroy', async t => {
  const { build } = await import('esbuild');
  const { chromium } = await import('playwright');
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: ['src/core/navigation/index.ts'],
    bundle: true, write: false, format: 'iife', globalName: 'navigationFixture'
  });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (route.request().method() !== 'GET' || origin !== 'https://theme.test' || !['/', '/next'].includes(pathname)) {
      return route.abort();
    }
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Test</title><main id="window-frame-root"><a href="/next">${pathname}</a></main>`
    });
  });
  await page.goto('https://theme.test/');
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    window.replies = [];
    document.addEventListener('ncm:swup-ready', event => window.replies.push(event.detail));
    window.active = navigationFixture.initNavigation();
  });
  await page.waitForSelector('html.swup-enabled');
  await page.locator('a').click();
  await page.waitForFunction(() => window.active?.visit.done && document.querySelector('a')?.textContent === '/next');
  const observed = await page.evaluate(async () => {
    document.dispatchEvent(new Event('ncm:request-swup'));
    const before = window.replies.length;
    await window.active.destroy();
    document.dispatchEvent(new Event('ncm:request-swup'));
    return { before, after: window.replies.length, same: window.replies.every(swup => swup === window.active) };
  });
  assert.deepEqual(observed, { before: 2, after: 2, same: true });
});

test('both generations of music cards inherit shell colors and use cover lengths', async t => {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', route => route.abort());
  const shell = read('src/shell/desktop-shell/styles/desktop/surface.css').replace(/@import [^;]+;/g, '');
  const reader = read('src/apps/reader/styles/post.css');
  // Reproduce the per-host defaults in the upstream 1.0.2 stylesheet.
  await page.setContent(`<!doctype html><style>${shell}\n${reader}</style><style>
    .ncm-card[data-ncm-card] { --ncm-card-accent: #ec4141; --ncm-card-bg: transparent; --ncm-card-radius: 12px; }
    html.dark .ncm-card[data-ncm-card] { --ncm-card-accent: #f05a5a; --ncm-card-shadow: none; }
  </style><article id="article-content" class="post-content">
    <div class="music-card ncm-card" data-music-card><img class="ncm-card__cover" alt=""></div>
    <div class="ncm-card" data-ncm-card><img class="ncm-card__cover" alt=""></div>
  </article>`);
  for (const [width, size] of [[1280, '72px'], [390, '56px']]) {
    await page.setViewportSize({ width, height: 800 });
    for (const mode of ['light', 'dark']) {
      const rows = await page.evaluate(mode => {
        document.documentElement.className = mode;
        document.documentElement.dataset.colorScheme = mode;
        return Array.from(document.querySelectorAll('.ncm-card'), el => {
          const css = getComputedStyle(el);
          const cover = getComputedStyle(el.querySelector('img'));
          const names = ['accent', 'bg', 'radius', 'shadow', 'muted', 'text', 'line', 'hover'];
          const inherited = names.every(name => {
            const key = '--ncm-card-' + name;
            return css.getPropertyValue(key).trim() === getComputedStyle(document.body).getPropertyValue(key).trim();
          });
          return [inherited, css.getPropertyValue('--ncm-card-cover').trim(), cover.width, cover.height, css.backgroundColor];
        });
      }, mode);
      const background = mode === 'dark' ? 'rgba(34, 34, 38, 0.9)' : 'rgba(255, 255, 255, 0.88)';
      const expected = [true, size, size, size, background];
      assert.deepEqual(rows, [expected, expected], mode + ' at ' + width);
    }
  }
});
