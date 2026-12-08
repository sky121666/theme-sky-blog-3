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

  // Cover Flow toggles data-no-swup on non-active side slides and binds Esc on window frame (not document)
  const photosHydrate = fs.readFileSync('src/apps/photos/hydrate.js', 'utf8');
  assert.match(photosHydrate, /toggleAttribute\('data-no-swup',\s*i !== index\)/);
  assert.match(photosHydrate, /event\.stopPropagation\(\)/);
  assert.match(photosHydrate, /win\.addEventListener\('keydown'/);
  assert.equal(/document\.addEventListener\('keydown'/.test(photosHydrate), false, 'Cover Flow must not bind Esc globally on document');

  const archivesHydrate = fs.readFileSync('src/apps/explorer/archives/hydrate.js', 'utf8');
  assert.match(archivesHydrate, /workspace\.addEventListener\('keydown'/);
  assert.equal(/document\.addEventListener\('keydown'/.test(archivesHydrate), false, 'Time Machine must not bind Esc globally on document');

  // verify-theme-reload preserves origin and resolves against pageUrl
  const reloadScript = fs.readFileSync('scripts/verify-theme-reload.mjs', 'utf8');
  assert.match(reloadScript, /new URL\(rawHref,\s*pageUrl\)/);
  assert.match(reloadScript, /\$\{parsed\.origin\}\$\{parsed\.pathname\}\$\{parsed\.search\}/);
});

test('Time Machine paginated loader fetches >100 posts completely, merges split months, isolates auth caches, and never caches incomplete reads', async () => {
  const { loadTimeMachineSnapshots, clearTimeMachineSnapshotCache } = await withWindowStub(
    () => import('../src/apps/explorer/archives/hydrate.js')
  );
  clearTimeMachineSnapshotCache();

  // Build 105 posts: #1..#99 in 2026-01, #100 & #101 split across page boundary in 2025-05, #102..#105 in 2024-03
  const allPosts = Array.from({ length: 105 }, (_, i) => {
    const n = i + 1;
    const [year, month] = n <= 99 ? ['2026', '01'] : n <= 101 ? ['2025', '05'] : ['2024', '03'];
    return {
      metadata: { name: `post-${n}`, labels: { 'content.halo.run/archive-year': year, 'content.halo.run/archive-month': month } },
      spec: { title: `文章 ${n}`, publishTime: `${year}-${month}-10T00:00:00Z` },
      status: { permalink: `/archives/post-${n}` }
    };
  });

  const requestedUrls = [];
  const makeFetch = ({ failPage2 = false, totalOverridePage2 = null } = {}) => async (url) => {
    requestedUrls.push(url);
    const u = new URL(url);
    const page = Number(u.searchParams.get('page'));
    const size = Number(u.searchParams.get('size'));
    if (failPage2 && page === 2) return { ok: false, status: 500, async json() { return {}; } };
    const slice = allPosts.slice((page - 1) * size, page * size);
    const total = (page === 2 && totalOverridePage2 !== null) ? totalOverridePage2 : allPosts.length;
    return {
      ok: true,
      status: 200,
      async json() {
        return { page, size, total, totalPages: 2, hasNext: page < 2, items: slice };
      }
    };
  };

  const anonWorkspace = {
    dataset: { archiveCatalogUrl: '/apis/api.content.halo.run/v1alpha1/posts', archiveCatalogScope: 'anonymous', activeMonthKey: '2024-03' },
    querySelectorAll: () => []
  };

  // Incomplete read (total drift on page 2) must NOT be cached
  const drifted = await loadTimeMachineSnapshots(anonWorkspace, new AbortController().signal, {
    fetchImpl: makeFetch({ totalOverridePage2: 106 }),
    baseOrigin: 'http://localhost:8090'
  });
  assert.equal(drifted.complete, false);
  assert.equal(drifted.partial, true);
  assert.equal(requestedUrls.length, 2);

  // Full valid read succeeds, merges post-100 & post-101 into 2025-05 (2 posts), and preserves 2024-03
  requestedUrls.length = 0;
  const full = await loadTimeMachineSnapshots(anonWorkspace, new AbortController().signal, {
    fetchImpl: makeFetch(),
    baseOrigin: 'http://localhost:8090'
  });
  assert.equal(full.complete, true);
  assert.equal(full.truncated, false);
  assert.equal(full.total, 105);
  assert.equal(full.snapshots.length, 3);
  assert.equal(full.snapshots.find((g) => g.key === '2025-05')?.posts.length, 2, 'split-boundary month must keep both post-100 and post-101');
  assert.equal(full.snapshots.find((g) => g.key === '2024-03')?.posts.length, 4);
  assert.equal(requestedUrls.length, 2);

  // Cached hit for same scope makes zero extra fetches
  requestedUrls.length = 0;
  const cached = await loadTimeMachineSnapshots(anonWorkspace, new AbortController().signal, {
    fetchImpl: makeFetch({ failPage2: true }),
    baseOrigin: 'http://localhost:8090'
  });
  assert.equal(cached.snapshots.length, 3);
  assert.equal(requestedUrls.length, 0);

  // Different auth scope must NOT share anonymous cache
  const userWorkspace = {
    dataset: { archiveCatalogUrl: '/apis/api.content.halo.run/v1alpha1/posts', archiveCatalogScope: 'user:alice' },
    querySelectorAll: () => []
  };
  await loadTimeMachineSnapshots(userWorkspace, new AbortController().signal, {
    fetchImpl: makeFetch(),
    baseOrigin: 'http://localhost:8090'
  });
  assert.equal(requestedUrls.length, 2, 'authenticated scope must fetch independently from anonymous cache');
  clearTimeMachineSnapshotCache();
});

test('Time Machine sets inert on non-active layers and Cover Flow isolates tabindex / aria-hidden with abort cleanup', async () => {
  const { mountTimeMachineArchive } = await import('../src/core/showcase/time-machine.ts');
  const { mountCoverFlowStage } = await import('../src/core/showcase/coverflow.ts');

  const makeNode = (id) => {
    const attrs = new Map();
    const props = new Map();
    let focused = false;
    return {
      id,
      inert: false,
      dataset: { id },
      attrs,
      style: { props, setProperty(k, v) { props.set(k, String(v)); } },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      focus() { focused = true; },
      wasFocused() { return focused; }
    };
  };

  const layers = [makeNode('l0'), makeNode('l1'), makeNode('l2')];
  const ac = new AbortController();
  const tm = mountTimeMachineArchive({ dataset: {}, querySelectorAll: () => layers, addEventListener() {} }, { signal: ac.signal });
  assert.equal(layers[0].inert, false);
  assert.equal(layers[0].attrs.has('inert'), false);
  assert.equal(layers[1].inert, true);
  assert.equal(layers[1].attrs.get('inert'), '');
  assert.equal(layers[2].inert, true);
  tm.setActiveIndex(1);
  assert.equal(layers[0].inert, true, 'past-foreground layer must be inert');
  assert.equal(layers[1].inert, false, 'active layer must not be inert');
  assert.equal(layers[2].inert, true, 'stacked layer must be inert');

  const slides = Array.from({ length: 8 }, (_, i) => makeNode(`s${i}`));
  const cf = mountCoverFlowStage({ dataset: {}, querySelectorAll: () => slides, addEventListener() {} }, { signal: ac.signal });
  assert.equal(slides[0].attrs.get('tabindex'), '0');
  assert.equal(slides[1].attrs.get('tabindex'), '-1');
  assert.equal(slides[1].attrs.has('aria-hidden'), false, 'visible side slide stays accessible to pointer clicks');
  assert.equal(slides[6].attrs.get('aria-hidden'), 'true', 'far opacity-0 slide |offset| > 5 must be aria-hidden');
  assert.equal(slides[6].inert, true, 'far opacity-0 slide must be inert');
  cf.setActiveIndex(6);
  assert.equal(slides[6].attrs.get('tabindex'), '0');
  assert.equal(slides[6].inert, false);
  assert.equal(slides[0].attrs.get('tabindex'), '-1');
  assert.equal(slides[0].inert, true);

  ac.abort();
  assert.equal(layers[0].inert, false);
  assert.equal(layers[0].attrs.has('inert'), false);
  assert.equal(slides[0].inert, false);
  assert.equal(slides[0].attrs.has('tabindex'), false);
});

test('Photos collectCoverFlowItems preserves data-photo-order across masonry columns and syncPhotosModeButtons keeps aria-pressed & is-active consistent', async () => {
  const { collectCoverFlowItems, syncPhotosModeButtons } = await withWindowStub(
    () => import('../src/apps/photos/hydrate.js')
  );
  const makeCard = (order, name) => ({
    dataset: { photoName: name, photoOrder: String(order) },
    getAttribute(k) { return k === 'href' ? `/photos/${name}` : k === 'aria-label' ? name : null; },
    querySelector: () => ({ dataset: { src: `/img/${name}.webp` }, getAttribute: () => `/img/${name}.webp` })
  });
  // Simulated 2-column masonry DOM order: col0=[0,2,4], col1=[1,3]
  const root = { querySelectorAll: () => [makeCard(0, 'p0'), makeCard(2, 'p2'), makeCard(4, 'p4'), makeCard(1, 'p1'), makeCard(3, 'p3')] };
  const items = collectCoverFlowItems(root);
  assert.deepEqual(items.map((x) => x.name), ['p0', 'p1', 'p2', 'p3', 'p4']);

  const makeBtn = (mode) => {
    const classes = new Set();
    const attrs = new Map();
    return {
      dataset: mode ? { photosModeBtn: mode } : {},
      classes,
      attrs,
      classList: { toggle(c, force) { if (force) classes.add(c); else classes.delete(c); } },
      setAttribute(k, v) { attrs.set(k, String(v)); }
    };
  };
  const sq = makeBtn('square');
  const as = makeBtn('aspect');
  const cf = makeBtn('');
  syncPhotosModeButtons([sq, as], cf, 'coverflow');
  assert.equal(cf.classes.has('is-active'), true);
  assert.equal(cf.attrs.get('aria-pressed'), 'true');
  assert.equal(sq.classes.has('is-active'), false);
  assert.equal(sq.attrs.get('aria-pressed'), 'false');
  assert.equal(as.attrs.get('aria-pressed'), 'false');

  // Clicking back to square restores exact active + aria-pressed state even when explorer.js returns early
  syncPhotosModeButtons([sq, as], cf, 'square');
  assert.equal(cf.classes.has('is-active'), false);
  assert.equal(cf.attrs.get('aria-pressed'), 'false');
  assert.equal(sq.classes.has('is-active'), true);
  assert.equal(sq.attrs.get('aria-pressed'), 'true');
  assert.equal(as.classes.has('is-active'), false);
  assert.equal(as.attrs.get('aria-pressed'), 'false');
});

test('Douban Quick Look view transition guards stale open callbacks after close/destroy, out-of-order reopen, and sync throw cleanup', async () => {
  const vm = await import('node:vm');
  const raw = fs.readFileSync('src/apps/douban/runtime.js', 'utf8')
    .replace(/^import\s+.*$/gm, '')
    .replace(/^export\s+(?=(?:class|function|const)\b)/gm, '');

  const pendingTransitions = [];
  let throwOnStart = false;
  const makeEl = (tag = 'div', visible = true) => {
    const classes = new Set();
    const attrs = new Map();
    return {
      tagName: tag.toUpperCase(),
      isConnected: true,
      hidden: false,
      inert: false,
      style: { viewTransitionName: '' },
      textContent: '',
      dataset: {},
      children: [],
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      getBoundingClientRect: () => (visible ? { width: 120, height: 180 } : { width: 0, height: 0 }),
      focus() {},
      querySelector() { return null; },
      addEventListener() {},
      removeEventListener() {}
    };
  };

  const sandbox = {
    URL, URLSearchParams, Map, Set, WeakMap, Promise, Number, String, Array, Boolean, Object, JSON,
    setTimeout, clearTimeout,
    withRequestDeadline: (fn) => fn(),
    warnApiCall() {},
    requestAnimationFrame: (cb) => { cb(); return 1; },
    HTMLElement: class {},
    window: {
      location: { search: '', origin: 'http://localhost:8090' },
      matchMedia: () => ({ matches: false })
    },
    document: {
      activeElement: null,
      addEventListener() {},
      removeEventListener() {},
      startViewTransition(cb) {
        if (throwOnStart) {
          cb();
          throw new Error('VT aborted');
        }
        let resolveDone;
        let resolveFinished;
        const entry = {
          run: cb,
          finish() { resolveDone(); resolveFinished(); },
          updateCallbackDone: new Promise((r) => { resolveDone = r; }),
          finished: new Promise((r) => { resolveFinished = r; })
        };
        pendingTransitions.push(entry);
        return entry;
      }
    }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(`${raw}\nglobalThis.__DoubanApp = DoubanApp;`, sandbox);

  const bgShell = makeEl('section');
  const quicklook = makeEl('div');
  const targetPoster = makeEl('div');
  quicklook.querySelector = (sel) => (sel === '.douban-quicklook-poster' ? targetPoster : null);
  const root = makeEl('div');
  root.children = [bgShell, quicklook];
  const makeTrigger = () => {
    const poster = makeEl('div');
    const trigger = new sandbox.HTMLElement();
    trigger.isConnected = true;
    trigger.focus = () => {};
    trigger.querySelector = () => null;
    trigger.closest = () => ({ querySelector: () => poster });
    return { trigger, poster };
  };

  const app = new sandbox.__DoubanApp(root);
  app.query = (sel) => (sel === '[data-douban-quicklook]' ? quicklook : null);
  app.queryAll = () => [];
  app.state.visibleItems = [
    { metadata: { name: 'm1' }, spec: { name: '电影一' } },
    { metadata: { name: 'm2' }, spec: { name: '电影二' } }
  ];

  // Case A: closePreview() before delayed open callback resolves
  const t1 = makeTrigger();
  app.openPreview('m1', t1.trigger);
  assert.equal(pendingTransitions.length, 1);
  app.closePreview();
  pendingTransitions[0].run();
  pendingTransitions[0].finish();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(quicklook.classList.contains('is-open'), false, 'stale open callback must NOT reopen closed modal');
  assert.equal(bgShell.inert, false);
  assert.equal(t1.poster.style.viewTransitionName, '');
  assert.equal(targetPoster.style.viewTransitionName, '');

  // Case B: rapid reopen (m1 -> m2) + out-of-order finish
  pendingTransitions.length = 0;
  const t2 = makeTrigger();
  app.openPreview('m1', t1.trigger);
  app.openPreview('m2', t2.trigger);
  assert.equal(pendingTransitions.length, 2);
  pendingTransitions[0].run(); // stale m1
  pendingTransitions[1].run(); // active m2
  assert.equal(quicklook.classList.contains('is-open'), true);
  assert.equal(bgShell.inert, true);
  assert.equal(targetPoster.style.viewTransitionName, 'sky-douban-quicklook-card');
  pendingTransitions[0].finish(); // stale m1 finishes first — must NOT clobber m2's active transition name
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(targetPoster.style.viewTransitionName, 'sky-douban-quicklook-card');
  pendingTransitions[1].finish();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(targetPoster.style.viewTransitionName, '');
  assert.equal(t1.poster.style.viewTransitionName, '');
  assert.equal(t2.poster.style.viewTransitionName, '');

  // Case C: sync throw inside startViewTransition still clears viewTransitionName
  app.closePreview({ restoreFocus: false });
  throwOnStart = true;
  app.openPreview('m1', t1.trigger);
  assert.equal(quicklook.classList.contains('is-open'), true);
  assert.equal(t1.poster.style.viewTransitionName, '');
  assert.equal(targetPoster.style.viewTransitionName, '');

  // Case D: destroy() invalidates pending open callback
  app.closePreview({ restoreFocus: false });
  throwOnStart = false;
  pendingTransitions.length = 0;
  app.openPreview('m2', t2.trigger);
  app.destroy();
  pendingTransitions[0].run();
  pendingTransitions[0].finish();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(quicklook.classList.contains('is-open'), false, 'destroyed app must ignore pending open transition');
  assert.equal(bgShell.inert, false);
  assert.equal(targetPoster.style.viewTransitionName, '');
});
