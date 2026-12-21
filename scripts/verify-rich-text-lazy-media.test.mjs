import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { isPlaceholderImageSrc, prepareRichTextHtml, prepareRichTextImages } from '../src/shared/rich-text-media.js';

let browser;
let page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  const modules = new Set([
    '/src/shared/rich-text-media.js',
    '/src/shell/desktop-shell/runtime/shared/lazy-media.js',
    '/src/shell/desktop-shell/runtime/shared/plugin-compat.js'
  ]);
  // Exercise native HTML parsing offline, isolating the unrelated optical reveal effect.
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (path === '/src/design-system/primitives/index.ts') {
      return route.fulfill({ contentType: 'text/javascript', body: 'export function bindOpticalMediaReveal() {}' });
    }
    if (!modules.has(path)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL('..' + path, import.meta.url)), contentType: 'text/javascript' });
  });
  await page.goto('https://media.test/');
});
after(async () => browser?.close());

test('no DOM and SVG placeholders', () => {
  assert.equal(prepareRichTextHtml('<img>'), '<img>');
  assert.deepEqual(prepareRichTextImages(null), { processed: 0, eager: 0, lazy: 0 });
  assert.equal(isPlaceholderImageSrc('/assets/transparent.svg?v=2'), true);
  assert.equal(isPlaceholderImageSrc('data:image/svg+xml,%3Csvg%20width="1"/%3E'), true);
  assert.equal(isPlaceholderImageSrc('data:image/svg+xml,<svg><circle/></svg>'), false);
});

for (const [name, cover, article, expected] of [
  ['covered post', '<figure class="post-cover"><img src="cover"></figure>', 'id="article-content"', 'lazy'],
  ['uncovered post', '', 'id="article-content"', 'eager'],
  ['single page', '', 'class="post-content" id="article-content"', 'eager'],
  ['Docsme', '', 'class="docsme-article" id="content"', 'eager']
]) {
  test(name + ' in detached incomingDoc', async () => {
    const result = await page.evaluate(async ({ cover, article }) => {
      const { prepareDocumentRichTextMedia } = await import('/src/shared/rich-text-media.js');
      const incomingDoc = new DOMParser().parseFromString(`${cover}<article ${article}>
        <img data-no-lazy src="skip"><img src="transparent.svg"><img srcset="a.jpg 1x">
        <img src="b.jpg"><img loading="eager" fetchpriority="high" decoding="sync" src="c.jpg">
      </article>`, 'text/html');
      prepareDocumentRichTextMedia(incomingDoc);
      const container = incomingDoc.querySelector('article');
      return [container.dataset.swupPostNativeMedia, ...Array.from(container.querySelectorAll('img'),
        img => [img.getAttribute('loading'), img.getAttribute('decoding'), img.getAttribute('fetchpriority'), img.dataset.src ?? null])];
    }, { cover, article });
    assert.deepEqual(result, ['true', [null, null, null, null], [null, null, null, null],
      [expected, 'async', null, null], ['lazy', 'async', null, null], ['eager', 'sync', 'high', null]]);
  });
}

test('inert HTML preserves embedded literals and explicit attributes', async () => {
  const result = await page.evaluate(async () => {
    const { prepareRichTextHtml } = await import('/src/shared/rich-text-media.js');
    const literals = ['script', 'style', 'textarea', 'template', 'noscript']
      .map(tag => `<${tag}><img src="literal"></${tag}>`).join('');
    // Chromium serializes textarea text with escaped angle brackets.
    const baseline = document.createElement('template');
    baseline.innerHTML = literals;
    const html = prepareRichTextHtml(literals + '<img src="a" loading="lazy"><img src="b">', { preserveFirstImage: true });
    return [html.startsWith(baseline.innerHTML), html.match(/loading="lazy"/g)?.length, html.match(/decoding="async"/g)?.length];
  });
  assert.deepEqual(result, [true, 2, 2]);
});

test('moment, author and product bodies use native lazy images', async () => {
  const result = await page.evaluate(async () => {
    const { prepareDocumentRichTextMedia } = await import('/src/shared/rich-text-media.js');
    const doc = new DOMParser().parseFromString(`
      <article class="moment-content"><img src="a"></article>
      <div class="moment-feed-body"><img src="b"></div>
      <div class="author-moment-preview-body"><img src="c"></div>
      <div class="shop-product-content"><div><img src="d"></div></div>`, 'text/html');
    prepareDocumentRichTextMedia(doc);
    return doc.querySelectorAll('[data-swup-post-native-media="true"] > img[loading="lazy"][decoding="async"]').length;
  });
  assert.equal(result, 4);
});

test('repeated lazy scans preserve LightGallery URLs and leave deferred thumbnails functional', async () => {
  const result = await page.evaluate(async () => {
    const { initLazyImages } = await import('/src/shell/desktop-shell/runtime/shared/lazy-media.js');
    const { mountLightGallery } = await import('/src/shell/desktop-shell/runtime/shared/plugin-compat.js');
    window.lightGallery = gallery => gallery.setAttribute('lg-uid', '1');
    window.IntersectionObserver = undefined;
    document.body.innerHTML = `<article id="article-content">
      <img src="thumb" data-lg-src="full"><img src="small" data-src="original">
      <img src="transparent.svg"><img src="transparent.svg" data-src="deferred">
    </article>`;
    mountLightGallery();
    initLazyImages();
    initLazyImages();
    return Array.from(document.images, img => [img.getAttribute('src'), img.dataset.src ?? null, img.dataset.lgSrcManaged ?? null]);
  });
  assert.deepEqual(result, [['thumb', 'full', 'true'], ['small', 'original', null],
    ['transparent.svg', null, null], ['deferred', null, null]]);
});

test('empty sources and placeholder SVGs leave the first real image pending', async () => {
  const result = await page.evaluate(async () => {
    const { prepareRichTextImages } = await import('/src/shared/rich-text-media.js');
    const tpl = document.createElement('template');
    tpl.innerHTML = '<img data-src="deferred"><img src="data:image/svg+xml,%3Csvg%2F%3E">'
      + '<img src="transparent.svg" srcset="real 1x"><img src="second">';
    const counts = prepareRichTextImages(tpl.content, { preserveFirstImage: true });
    return [counts, ...Array.from(tpl.content.querySelectorAll('img'),
      img => [img.getAttribute('loading'), img.getAttribute('decoding')])];
  });
  assert.deepEqual(result, [{ processed: 2, eager: 1, lazy: 1 }, [null, null], [null, null],
    ['eager', 'async'], ['lazy', 'async']]);
});

test('SSR fragment respects Thymeleaf ACL, bounded raw text and block-start offsets', () => {
  const read = path => readFileSync(new URL('../templates/modules/' + path + '.html', import.meta.url), 'utf8');
  const fragment = read('shared/rich-text-media');
  assert.doesNotMatch(fragment, /\bT\s*\(|\b(?:getClass|class|forName|getMethod|invoke|reflect|trim)\b/);
  assert.ok(fragment.includes('\\s{0,16}>'));
  assert.ok(fragment.includes('(?i)(?=&lt;img(?=[\\s/>]))'));
  assert.ok(fragment.includes("(' ' + block).split(boundary, -1)"));
  assert.ok(fragment.includes('parts[0].substring(1)'));
  assert.ok(fragment.includes('#lists.toList(parts).subList(1, parts.length)'));
  for (const [path, policy] of [
    ['browser-reader/post', '#strings.isEmpty(post.spec.cover)'],
    ['browser-reader/page', 'true'], ['docsme-app/content', 'true'],
    ['moments-app/list', 'false'], ['moments-app/detail', 'false'],
    ['browser-explorer/author', 'false'], ['shop-app/product', 'false']
  ]) {
    const template = read(path);
    assert.match(template, /th:replace="~\{modules\/shared\/rich-text-media :: render\(/, path);
    assert.ok(template.includes('preserveFirstImage=${' + policy + '}'), path);
  }
});
