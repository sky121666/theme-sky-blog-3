import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('normalize the current collection on direct and Swup visits without rewriting other entities', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const nav = (await build({
    entryPoints: ['src/core/navigation/index.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'navigation', footer: { js: 'navigation.initNavigation();' }
  })).outputFiles[0].text;
  const origin = 'https://theme.test';
  const old = origin + '//tags';
  const collection = { '@type': 'CollectionPage', url: old, mainEntityOfPage: { '@id': old } };
  const other = [
    { ...collection, url: 'https://other.test//tags' },
    { ...collection, url: old + '?p=9' }, { ...collection, url: old + '#anchor' },
    { ...collection, '@type': 'Article' }, { hasPart: collection }
  ];
  await page.route('**/*', route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin || req.method() !== 'GET') return route.abort();
    if (url.pathname === '/nav.js') return route.fulfill({ contentType: 'text/javascript', body: nav });
    const canonical = url.href;
    const configured = url.search === '?p=3' ? origin + '/other' : canonical;
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><head>
      <title>Fixture</title><link rel="canonical" href="${canonical}">
      <meta name="description" data-theme-seo-fallback="description" content="fallback">
      <meta name="description" content="original"><meta property="og:site_name" data-theme-seo-fallback="og:site_name" content="keep">
      <meta name="twitter:creator" content="${url.search ? 'https://other.test/' : '@null'}">
      <meta name="twitter:site" content="@site"><meta property="og:image" content="a"><meta property="og:image" content="b">
      <script type="application/json" id="theme-seo-fallback-config" data-canonical="${configured}"></script>
      <script type="application/ld+json" data-graph>${JSON.stringify({ '@graph': [collection, ...other] })}</script>
      <script type="application/ld+json">{broken</script>
      <script defer src="/nav.js"></script></head><body data-app-id="reader" data-page-mode="browser-reader" data-window-variant="browser">
      <main id="window-frame-root"><section data-window-content-root data-route="${url.search}"></section></main></body>` });
  });
  await page.goto(origin + '/tags');
  await page.evaluate(() => { window.initial = document; });
  for (const query of ['', '?p=2', '?p=3', '?filter=all']) {
    if (query) {
      await page.evaluate(q => { void window.__SKY_NAVIGATE__('/tags' + q); }, query);
      await page.waitForFunction(q => document.querySelector('[data-route]')?.dataset.route === q &&
        !document.documentElement.hasAttribute('data-swup-busy'), query);
    }
    const id = query === '' || query === '?p=2' ? origin + '/tags' + query : old;
    const result = await page.evaluate(() => {
      const meta = s => Array.from(document.head.querySelectorAll(s), n => n.content);
      const ld = document.querySelectorAll('script[type="application/ld+json"]');
      if (ld.length !== 2) throw Error('JSON-LD count changed');
      return [window.initial === document, meta('[name="description"]'), meta('[property="og:site_name"]'),
        meta('[name^="twitter:"]'), meta('[property="og:image"]'), JSON.parse(document.querySelector('script[data-graph]').textContent)['@graph'],
        document.querySelector('script[type="application/ld+json"]:not([data-graph])').textContent];
    });
    assert.deepEqual(result, [true, ['original'], ['keep'], ['@site'], ['a', 'b'],
      [{ ...collection, url: id, mainEntityOfPage: { '@id': id } }, ...other], '{broken']);
  }
});

test('syncDocumentSeoHead deduplicates robots/canonical fallbacks and clears stale noindex across visits', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const seoBundle = (await build({
    entryPoints: ['src/core/navigation/seo-head.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'seoHead'
  })).outputFiles[0].text;
  await page.addScriptTag({ content: seoBundle });

  const result = await page.evaluate(() => {
    document.head.innerHTML = `
      <link rel="stylesheet" href="/keep.css">
      <meta name="robots" content="noindex,nofollow">
      <link rel="canonical" href="https://theme.test/shop/cart">
      <meta name="description" content="old private">
      <meta property="og:title" content="Cart">
    `;
    const incoming = document.implementation.createHTMLDocument('Public');
    incoming.head.innerHTML = `
      <meta name="robots" data-theme-seo-fallback="robots" content="noindex,follow">
      <meta name="robots" content="index,follow">
      <link rel="canonical" data-theme-seo-fallback="canonical" href="https://theme.test/fallback">
      <link rel="canonical" href="https://theme.test/posts/hello">
      <meta name="description" data-theme-seo-fallback="description" content="Fallback desc">
      <meta name="description" data-theme-seo-fallback="description" content="Dup fallback">
      <meta property="og:title" content="Hello Post">
      <meta name="twitter:card" content="summary_large_image">
    `;
    window.seoHead.syncDocumentSeoHead(incoming.head, document.head);
    const read = (sel, attr = 'content') => Array.from(document.head.querySelectorAll(sel), n => n.getAttribute(attr));
    return {
      stylesheets: read('link[rel="stylesheet"]', 'href'),
      robots: read('meta[name="robots"]'),
      canonicals: read('link[rel="canonical"]', 'href'),
      descriptions: read('meta[name="description"]'),
      ogTitles: read('meta[property="og:title"]'),
      twitterCards: read('meta[name="twitter:card"]')
    };
  });

  assert.deepEqual(result, {
    stylesheets: ['/keep.css'],
    robots: ['index,follow'],
    canonicals: ['https://theme.test/posts/hello'],
    descriptions: ['Fallback desc'],
    ogTitles: ['Hello Post'],
    twitterCards: ['summary_large_image']
  });
});
