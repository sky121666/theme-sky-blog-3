import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('archives and photos SSR templates keep Time Machine and Cover Flow strictly opt-in (no static stage mount)', () => {
  const archivesHtml = fs.readFileSync('templates/modules/browser-explorer/archives.html', 'utf8');
  assert.match(archivesHtml, /data-archive-tm-toggle/, 'archives sidebar must expose opt-in Time Machine toggle');
  assert.match(archivesHtml, /data-archive-tm-container[\s\S]*?\bhidden\b/, 'archives Time Machine container must start hidden');
  assert.equal(archivesHtml.includes('data-time-machine-stage'), false, 'archives SSR must not mount data-time-machine-stage by default');
  assert.equal(archivesHtml.includes('data-time-machine-active'), false, 'archives SSR must not activate Time Machine wheel handler by default');

  const photosWindowHtml = fs.readFileSync('templates/modules/photos-app/window.html', 'utf8');
  assert.match(photosWindowHtml, /data-photos-coverflow-toggle/, 'photos titlebar must expose opt-in Cover Flow toggle');
  const toggleTag = photosWindowHtml.match(/<button[^>]*data-photos-coverflow-toggle[^>]*>/s)?.[0] || '';
  assert.equal(toggleTag.includes('data-photos-mode-btn'), false, 'Cover Flow toggle must not collide with square/aspect layoutMode persistence');

  const photosHtml = fs.readFileSync('templates/photos.html', 'utf8');
  assert.match(photosHtml, /data-photos-cf-container[\s\S]*?\bhidden\b/, 'photos Cover Flow container must start hidden');
  assert.equal(photosHtml.includes('data-coverflow-stage'), false, 'photos SSR must not mount data-coverflow-stage by default');
});

test('showcase CSS files keep zero transition: all and zero raw backdrop-filter', () => {
  for (const rel of [
    'src/core/showcase/time-machine.css',
    'src/core/showcase/coverflow.css',
    'src/apps/explorer/archives/styles.css'
  ]) {
    const css = fs.readFileSync(rel, 'utf8');
    assert.equal(/\btransition\s*:\s*all\b/i.test(css), false, `${rel} must not use transition: all`);
    const bfMatches = [...css.matchAll(/backdrop-filter\s*:\s*([^;}{]+);/gi)]
      .map((m) => m[1].trim().toLowerCase())
      .filter((val) => val !== 'none');
    assert.deepEqual(bfMatches, [], `${rel} must not contain raw backdrop-filter`);
  }
});

function withWindowStub(fn) {
  const prevWindow = globalThis.window;
  if (typeof globalThis.window === 'undefined') {
    globalThis.window = { addEventListener() {}, removeEventListener() {} };
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    });
}

test('groupPostsIntoTimeMachineSnapshots groups by YYYY-MM descending, prefers Halo labels, deduplicates, and strips unsafe URLs', async () => {
  const { groupPostsIntoTimeMachineSnapshots } = await withWindowStub(() => import('../src/apps/explorer/archives/hydrate.js'));
  const grouped = groupPostsIntoTimeMachineSnapshots([
    {
      metadata: {
        name: 'p-old',
        labels: { 'content.halo.run/archive-year': '2025', 'content.halo.run/archive-month': '3' }
      },
      spec: { title: '三月旧文', publishTime: '2025-03-10T08:00:00Z' },
      status: { permalink: '/archives/march-old', excerpt: '摘要 A' }
    },
    {
      metadata: {
        name: 'p-new',
        labels: { 'content.halo.run/archive-year': '2026', 'content.halo.run/archive-month': '08' }
      },
      spec: { title: '八月新文', publishTime: '2026-08-21T12:00:00Z' },
      status: { permalink: 'https://example.com/posts/aug', excerpt: '摘要 B' }
    },
    {
      metadata: { name: 'p-new' },
      spec: { title: '重复文章', publishTime: '2026-08-21T12:00:00Z' },
      status: { permalink: '/archives/dup' }
    },
    {
      metadata: { name: 'p-xss' },
      spec: { title: '危险链接', publishTime: '2026-08-05T00:00:00Z' },
      status: { permalink: 'javascript:alert(1)' }
    },
    {
      metadata: { name: 'p-proto-rel' },
      spec: { title: '协议相对链接', publishTime: '2026-08-02T00:00:00Z' },
      status: { permalink: '//evil.example/x' }
    }
  ]);

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].key, '2026-08');
  assert.equal(grouped[0].label, '2026 年 08 月');
  assert.equal(grouped[0].shortLabel, '2026.08');
  assert.equal(grouped[0].posts.length, 3);
  assert.equal(grouped[0].posts[0].href, 'https://example.com/posts/aug');
  assert.equal(grouped[0].posts[1].href, '', 'javascript: URL must be stripped');
  assert.equal(grouped[0].posts[2].href, '', 'protocol-relative URL must be stripped');
  assert.equal(grouped[1].key, '2025-03');
  assert.equal(grouped[1].posts[0].href, '/archives/march-old');
});

test('collectCoverFlowItems prefers data-src over transparent.svg and skips unsafe URLs', async () => {
  const { collectCoverFlowItems } = await withWindowStub(() => import('../src/apps/photos/hydrate.js'));
  const makeCard = ({ href, label, dataSrc, src, name }) => ({
    dataset: { photoName: name },
    getAttribute(k) {
      if (k === 'href') return href;
      if (k === 'aria-label') return label;
      return null;
    },
    querySelector(sel) {
      if (sel !== 'img') return null;
      return {
        dataset: dataSrc ? { src: dataSrc } : {},
        currentSrc: src || '',
        getAttribute(k) {
          if (k === 'data-src') return dataSrc || null;
          if (k === 'src') return src || null;
          if (k === 'alt') return label;
          return null;
        }
      };
    }
  });
  const root = {
    querySelectorAll: () => [
      makeCard({ href: '/photos/p1', label: '晚霞', dataSrc: '/upload/sunset.webp', src: '/themes/t/assets/images/transparent.svg', name: 'p1' }),
      makeCard({ href: 'javascript:alert(1)', label: '坏链接', dataSrc: 'javascript:evil()', src: '/images/transparent.svg', name: 'bad' }),
      makeCard({ href: 'https://cdn.example.com/p2', label: '山海', dataSrc: '', src: 'https://cdn.example.com/p2.jpg', name: 'p2' })
    ]
  };
  const items = collectCoverFlowItems(root);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], { href: '/photos/p1', src: '/upload/sunset.webp', title: '晚霞', name: 'p1' });
  assert.deepEqual(items[1], { href: 'https://cdn.example.com/p2', src: 'https://cdn.example.com/p2.jpg', title: '山海', name: 'p2' });
});

test('mountTimeMachineArchive preserves inner card scroll pass-through, flips at boundary, supports Home/End, and cleans up on abort', async () => {
  const { mountTimeMachineArchive } = await import('../src/core/showcase/time-machine.ts');
  const makeLayer = (key) => {
    const attrs = new Map();
    const props = new Map();
    return {
      dataset: { monthKey: key },
      attrs,
      style: { props, setProperty(k, v) { props.set(k, String(v)); } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); }
    };
  };
  const layers = [makeLayer('2026-08'), makeLayer('2026-07'), makeLayer('2025-11')];
  const listeners = new Map();
  const root = {
    dataset: {},
    querySelectorAll: () => layers,
    addEventListener(type, fn, opts) {
      listeners.set(type, fn);
      opts?.signal?.addEventListener('abort', () => listeners.delete(type));
    }
  };
  const ac = new AbortController();
  const changes = [];
  const handle = mountTimeMachineArchive(root, {
    signal: ac.signal,
    onChange: (idx) => changes.push(idx)
  });

  assert.equal(root.dataset.timeMachineActive, 'true');
  assert.equal(layers[0].attrs.get('aria-hidden'), 'false');
  assert.equal(layers[1].attrs.get('aria-hidden'), 'true');
  assert.ok(layers[1].style.props.has('--tm-y'));
  assert.ok(layers[1].style.props.has('--tm-scale'));

  // Mid-scroll inner list must NOT flip layer or call preventDefault
  let prevented = false;
  listeners.get('wheel')?.({
    deltaY: 40,
    target: { closest: () => ({ scrollHeight: 500, clientHeight: 200, scrollTop: 50 }) },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, false);
  assert.equal(handle.getActiveIndex(), 0);

  // At bottom boundary of inner list, wheel down advances to next layer
  listeners.get('wheel')?.({
    deltaY: 40,
    target: { closest: () => ({ scrollHeight: 500, clientHeight: 200, scrollTop: 300 }) },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.equal(handle.getActiveIndex(), 1);

  // End / Home traversal
  listeners.get('keydown')?.({ key: 'End', preventDefault() {} });
  assert.equal(handle.getActiveIndex(), 2);
  listeners.get('keydown')?.({ key: 'Home', preventDefault() {} });
  assert.equal(handle.getActiveIndex(), 0);
  assert.deepEqual(changes, [0, 1, 2, 0]);

  ac.abort();
  assert.equal(listeners.size, 0);
  assert.equal(root.dataset.timeMachineActive, undefined);
  assert.equal(layers[0].dataset.depthState, undefined);
  assert.equal(layers[0].attrs.has('aria-hidden'), false);
});

test('mountCoverFlowStage updates 3D tokens, aria-current, Home/End, swipe, and cleans up on abort', async () => {
  const { mountCoverFlowStage } = await import('../src/core/showcase/coverflow.ts');
  const makeSlide = (id) => {
    const attrs = new Map();
    const props = new Map();
    return {
      dataset: { id },
      attrs,
      style: { props, setProperty(k, v) { props.set(k, String(v)); } },
      setAttribute(k, v) { attrs.set(k, String(v)); }
    };
  };
  const slides = Array.from({ length: 8 }, (_, i) => makeSlide(`s${i}`));
  const listeners = new Map();
  const root = {
    dataset: {},
    querySelectorAll: () => slides,
    addEventListener(type, fn, opts) {
      listeners.set(type, fn);
      opts?.signal?.addEventListener('abort', () => listeners.delete(type));
    }
  };
  const ac = new AbortController();
  const handle = mountCoverFlowStage(root, { signal: ac.signal, wheelCooldownMs: 0 });

  assert.equal(slides[0].attrs.get('aria-current'), 'true');
  assert.equal(slides[1].attrs.get('aria-current'), 'false');
  assert.equal(slides[0].style.props.get('--cf-ry'), '0deg');
  assert.equal(slides[1].style.props.get('--cf-ry'), '-46deg');
  assert.equal(slides[7].style.props.get('--cf-opacity'), '0', 'far slides |offset| > 5 fade out');

  listeners.get('keydown')?.({ key: 'End', preventDefault() {} });
  assert.equal(handle.getActiveIndex(), 7);
  assert.equal(slides[7].attrs.get('aria-current'), 'true');
  assert.equal(slides[6].style.props.get('--cf-ry'), '46deg');

  listeners.get('keydown')?.({ key: 'Home', preventDefault() {} });
  assert.equal(handle.getActiveIndex(), 0);

  // Touch swipe left advances slide
  listeners.get('pointerdown')?.({ pointerType: 'touch', clientX: 260, clientY: 120 });
  listeners.get('pointerup')?.({ pointerType: 'touch', clientX: 180, clientY: 125 });
  assert.equal(handle.getActiveIndex(), 1);

  ac.abort();
  assert.equal(listeners.size, 0);
});

test('douban Quick Look guards shared-element View Transition cleanly with reduced-motion check and CSS rule', () => {
  const runtimeJs = fs.readFileSync('src/apps/douban/runtime.js', 'utf8');
  assert.match(runtimeJs, /startViewTransition/, 'douban runtime should feature-detect startViewTransition');
  assert.match(runtimeJs, /prefers-reduced-motion:\s*reduce/, 'douban View Transition must respect prefers-reduced-motion');
  assert.match(runtimeJs, /clearDoubanViewTransitionName/, 'douban runtime must unconditionally clear viewTransitionName');
  // Keep import list frozen at 2 lines for legacy vm.runInContext tests
  const importCount = (runtimeJs.match(/^import\s+/gm) || []).length;
  assert.equal(importCount, 2, 'douban/runtime.js must not add new static imports');

  const doubanCss = fs.readFileSync('src/apps/douban/styles/index.css', 'utf8');
  assert.match(doubanCss, /::view-transition-group\(sky-douban-quicklook-card\)/, 'douban CSS must define view-transition-group styling');
  assert.match(doubanCss, /--douban-bg:\s*#f6f7f8;/, 'douban light canvas must stay opaque to prevent desktop ghosting');
  assert.match(doubanCss, /--douban-bg:\s*#141518;/, 'douban dark canvas must stay opaque to prevent desktop ghosting');
  assert.match(doubanCss, /\.douban-mobile-lights\s*\{\s*display:\s*none;\s*\}/, 'mobile douban header should hide traffic lights consistently');
});

test('audit regression guards: docsme vibrancy blur, CSP broken-image fallbacks, payment rel=noopener, moments thumb scheme, widget a11y, and coverflow data-no-swup', () => {
  // Docsme sidebar must not kill .surface-vibrancy-sidebar backdrop blur
  const docsmeCss = fs.readFileSync('src/apps/docsme/styles/index.css', 'utf8');
  const sidebarBlock = docsmeCss.match(/\.docsme-sidebar\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(sidebarBlock.length > 0, '.docsme-sidebar rule must exist');
  assert.equal(/backdrop-filter\s*:\s*none/i.test(sidebarBlock), false, '.docsme-sidebar must not override .surface-vibrancy-sidebar blur');

  // CSP-safe broken-image sibling fallbacks on moments, links rail, and photo detail filmstrip
  const momentsList = fs.readFileSync('templates/modules/moments-app/list.html', 'utf8');
  assert.match(momentsList, /moments-cover-avatar[\s\S]*?data-fallback-sibling="true"/);
  assert.match(momentsList, /moment-feed-avatar[\s\S]*?data-fallback-sibling="true"/);
  const momentsDetail = fs.readFileSync('templates/modules/moments-app/detail.html', 'utf8');
  assert.match(momentsDetail, /moment-detail-avatar[\s\S]*?data-fallback-sibling="true"/);
  const linksList = fs.readFileSync('templates/modules/links-app/list.html', 'utf8');
  assert.match(linksList, /links-rail-avatar[\s\S]*?data-fallback-sibling="true"/);
  const photoHtml = fs.readFileSync('templates/photo.html', 'utf8');
  assert.match(photoHtml, /photos-detail-neighbor[\s\S]*?data-fallback-sibling="true"/);
  assert.match(photoHtml, /photos-detail-neighbor-fallback/);

  // Shop payment redirect links enforce rel="noopener noreferrer" and http(s) URL check
  for (const rel of [
    'src/apps/shop/commerce-ui/pages/components/payment-methods/EasyPay.svelte',
    'src/apps/shop/commerce-ui/pages/components/payment-methods/Stripe.svelte'
  ]) {
    const svelte = fs.readFileSync(rel, 'utf8');
    assert.match(svelte, /target="_blank"\s+rel="noopener noreferrer"/, `${rel} must include rel="noopener noreferrer"`);
    assert.match(svelte, /safeHttpUrl/, `${rel} must validate payment redirect protocol`);
  }

  // Moments notification thumbnail uses normalizeMomentHref
  const momentsHydrate = fs.readFileSync('src/apps/moments/hydrate.js', 'utf8');
  assert.match(momentsHydrate, /function firstImageFromHtml[\s\S]*?normalizeMomentHref\(/);

  // Latest-posts medium widget cover link provides aria-label
  const latestPostsRender = fs.readFileSync('src/widgets/halo/latest-posts/render.js', 'utf8');
  assert.match(latestPostsRender, /className:\s*'wg-news-md-cover'[\s\S]*?aria-label=/);

  // Cover Flow toggles data-no-swup on non-active side slides
  const photosHydrate = fs.readFileSync('src/apps/photos/hydrate.js', 'utf8');
  assert.match(photosHydrate, /toggleAttribute\('data-no-swup',\s*i !== index\)/);
  assert.match(photosHydrate, /event\.stopPropagation\(\)/);
});
