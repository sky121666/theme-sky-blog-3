import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ensureNcmCardAssets, readNcmCardAssets } from '../src/core/navigation/plugin-lifecycle.ts';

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
    }
  };
}

test('readNcmCardAssets extracts valid same-origin card assets and rejects untrusted URLs', () => {
  const incoming = createMockDoc([
    createMockElement('link', { rel: 'stylesheet', href: '/plugins/plugin-ncm/assets/static/card.css?v=0.1.1', 'data-ncm-card-css': '' }),
    createMockElement('link', { rel: 'stylesheet', href: '/plugins/plugin-ncm/assets/static/card.css?v=0.1.1', 'data-ncm-card-css': '' }),
    createMockElement('link', { rel: 'stylesheet', href: 'https://evil.example/card.css', 'data-ncm-card-css': '' }),
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1', 'data-ncm-card-js': '', 'data-endpoint': '/music/card/' }),
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1', 'data-ncm-card-js': '', 'data-endpoint': '/music/card/' }),
    createMockElement('script', { src: 'https://evil.example/card.js', 'data-ncm-card-js': '', 'data-endpoint': 'https://evil.example/' })
  ]);
  assert.deepEqual(readNcmCardAssets(incoming), {
    styles: ['/plugins/plugin-ncm/assets/static/card.css?v=0.1.1'],
    scripts: [{ src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1', endpoint: '/music/card/' }]
  });

  const unsafeEndpoint = createMockDoc([
    createMockElement('script', { src: '/plugins/plugin-ncm/assets/static/card.js', 'data-ncm-card-js': '', 'data-endpoint': 'javascript:alert(1)' })
  ]);
  assert.equal(readNcmCardAssets(unsafeEndpoint).scripts[0].endpoint, '/music/card/');
  assert.equal(readNcmCardAssets(createMockDoc([])), null);
});

test('ensureNcmCardAssets injects card CSS/JS once and skips script when window.__ncmCard is active', () => {
  const targetDoc = createMockDoc([]);
  const assets = {
    styles: ['/plugins/plugin-ncm/assets/static/card.css?v=0.1.1'],
    scripts: [{ src: '/plugins/plugin-ncm/assets/static/card.js?v=0.1.1', endpoint: '/music/card/' }]
  };
  assert.equal(ensureNcmCardAssets(assets, targetDoc), true);
  assert.equal(targetDoc.nodes.length, 2);
  assert.equal(targetDoc.nodes[0].getAttribute('data-theme-plugin-compat'), 'ncm-card');
  assert.equal(targetDoc.nodes[1].getAttribute('data-endpoint'), '/music/card/');
  assert.equal(targetDoc.nodes[1].hasAttribute('data-ncm-card-js'), true);
  assert.equal(ensureNcmCardAssets(assets, targetDoc), false, 'repeat call must deduplicate');

  const prevWindow = globalThis.window;
  globalThis.window = { __ncmCard: true };
  try {
    const freshDoc = createMockDoc([]);
    assert.equal(ensureNcmCardAssets(assets, freshDoc), true);
    assert.equal(freshDoc.nodes.length, 1, 'must inject stylesheet only when __ncmCard already booted');
    assert.equal(freshDoc.nodes[0].tagName, 'LINK');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('navigation runtime implements plugin-ncm 0.1.1 Swup 4 continuity contract', () => {
  const navSource = read('src/core/navigation/index.ts');
  assert.match(navSource, /export function installNcmSwupBridge\(/);
  assert.match(navSource, /new CustomEvent\('ncm:swup-ready',\s*\{\s*detail:\s*swup\s*\}\)/);
  assert.match(navSource, /addEventListener\('ncm:request-swup',\s*emitReady\)/);
  assert.match(navSource, /swup\.hooks\?\.once\?\.\('disable',\s*cleanup\)/);
  const guards = navSource.match(/visit\?\.meta\?\.ncmMusic === true/g) || [];
  assert.equal(guards.length >= 3, true, `expected >= 3 visit.meta.ncmMusic guards, got ${guards.length}`);
  assert.match(navSource, /new CustomEvent\('swup:page:view',\s*\{\s*detail:\s*\{\s*visit\s*\}\s*\}\)/);
  assert.match(navSource, /isCommentPageOnlyNavigation\(lastAcceptedUrl,\s*window\.location\.href\)/);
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
