import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { arb, forAll } from './lib/pbt.mjs';
import { readPhotosTemplateSource } from './lib/photos-template-source.mjs';

// 只在当前测试进程内把 Vite 的 .css 副作用导入变成空模块，使 Node 侧能走进
// shop 展廊的真实 open() 路径（浏览器仍由 Playwright 用真实 CSS 验证）。
registerHooks({
  load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', source: 'export default {};', shortCircuit: true };
    return next(url, context);
  }
});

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

  const photosHtml = readPhotosTemplateSource('templates/photos.html');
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

async function timeMachineFixture(count = 3) {
  const { mountTimeMachineArchive } = await import('../src/core/showcase/time-machine.ts');
  const listeners = new Map();
  const changes = [];
  const focus = [];
  const layers = Array.from({ length: count }, (_, index) => {
    const attrs = new Map();
    const props = new Map();
    return {
      dataset: {}, inert: false, attrs, props, writes: 0,
      contains: el => el === layers[index],
      querySelector: () => ({ focus: () => focus.push(index) }),
      getAttribute: key => attrs.get(key) ?? null,
      setAttribute(key, value) { this.writes++; attrs.set(key, value); },
      removeAttribute(key) { this.writes++; attrs.delete(key); },
      style: {
        getPropertyValue: key => props.get(key)?.[0] ?? '',
        getPropertyPriority: key => props.get(key)?.[1] ?? '',
        setProperty(key, value, priority = '') { layers[index].writes++; props.set(key, [value, priority]); },
        removeProperty: key => props.delete(key)
      }
    };
  });
  const root = {
    dataset: {}, ownerDocument: { activeElement: null },
    querySelectorAll: () => layers,
    addEventListener(type, fn, { signal }) {
      listeners.set(type, fn);
      signal.addEventListener('abort', () => {
        if (listeners.get(type) === fn) listeners.delete(type);
      });
    }
  };
  const mount = (ac, options) => mountTimeMachineArchive(root, {
    signal: ac.signal, onChange: index => changes.push(index), ...options
  });
  return { root, layers, listeners, changes, focus, mount };
}

test('mountTimeMachineArchive rejects a pre-aborted mount without touching the stage', async () => {
  const { mount, root, layers, listeners, changes } = await timeMachineFixture();
  const ac = new AbortController();
  ac.abort();
  mount(ac).setActiveIndex(2);
  assert.deepEqual(changes, []);
  assert.deepEqual(root.dataset, {});
  assert.equal(listeners.size, 0);
  assert.ok(layers.every(layer => layer.writes === 0));
});

test('mountTimeMachineArchive restores existing inline declarations and accessibility independently', async () => {
  const { mount, root, layers } = await timeMachineFixture();
  const ac = new AbortController();
  root.dataset.timeMachineActive = 'false';
  const first = layers[0];
  first.dataset.depthState = 'original';
  first.style.setProperty('--tm-z', '9px', 'important');
  first.attrs.set('aria-hidden', 'true');
  first.attrs.set('inert', '');
  first.inert = true;
  mount(ac);
  first.style.setProperty('color', 'red');
  ac.abort();
  assert.deepEqual([...first.props], [['--tm-z', ['9px', 'important']], ['color', ['red', '']]]);
  assert.equal(root.dataset.timeMachineActive, 'false');
  assert.equal(first.dataset.depthState, 'original');
  assert.equal(first.inert, true);
  assert.deepEqual([...first.attrs], [['aria-hidden', 'true'], ['inert', '']]);
  assert.equal(layers[1].props.size, 0);
  assert.equal(layers[1].attrs.size, 0);
  assert.equal(layers[1].inert, false);
});

test('mountTimeMachineArchive ignores stale handles and captured listeners across remounts', async () => {
  const { mount, root, layers, listeners, changes, focus } = await timeMachineFixture();
  const old = new AbortController();
  const stale = mount(old);
  const wheel = listeners.get('wheel');
  const keydown = listeners.get('keydown');
  const current = new AbortController();
  const handle = mount(current, { initialIndex: 1 });
  root.ownerDocument.activeElement = layers[1];
  stale.setActiveIndex(2);
  old.abort();
  wheel({ deltaY: 50, preventDefault: assert.fail });
  keydown({ key: 'End', preventDefault: assert.fail });
  stale.setActiveIndex(1);
  assert.equal(stale.getActiveIndex(), 0);
  assert.equal(layers[1].dataset.depthState, 'active');
  assert.deepEqual(focus, []);
  handle.setActiveIndex(2);
  assert.deepEqual(focus, [2]);
  root.ownerDocument.activeElement = layers[2];
  const currentWheel = listeners.get('wheel');
  const currentKey = listeners.get('keydown');
  current.abort();
  currentWheel({ deltaY: -40, preventDefault: assert.fail });
  currentKey({ key: 'Home', preventDefault: assert.fail });
  handle.setActiveIndex(0);
  assert.equal(handle.getActiveIndex(), 2);
  assert.deepEqual(focus, [2]);
  assert.deepEqual(changes, [0, 1, 2]);
  assert.equal(layers[1].props.size, 0);
  assert.equal(listeners.size, 0);
});

test('mountTimeMachineArchive stops before notifying when focus aborts a transition', async () => {
  const { mount, root, layers, changes } = await timeMachineFixture();
  const ac = new AbortController();
  const handle = mount(ac);
  root.ownerDocument.activeElement = layers[0];
  layers[1].querySelector = () => ({ focus: () => ac.abort() });
  handle.setActiveIndex(1);
  assert.ok(ac.signal.aborted);
  assert.deepEqual(changes, [0]);
  assert.ok(layers.every(layer => layer.props.size === 0));
});

test('mountTimeMachineArchive skips unchanged foreground months and keeps exact depth after jumps', async () => {
  const { mount, layers } = await timeMachineFixture(240);
  const ac = new AbortController();
  const handle = mount(ac, { initialIndex: 230 });
  for (const next of [231, 30, 239, 0, 102]) {
    const prefix = layers.slice(0, Math.min(next, handle.getActiveIndex()));
    const writes = prefix.map(layer => layer.writes);
    handle.setActiveIndex(next);
    assert.deepEqual(prefix.map(layer => layer.writes), writes);
    layers.forEach((layer, i) => {
      const delta = i - next;
      assert.equal(layer.dataset.depthState, delta < 0 ? 'past-foreground' : delta ? 'stacked' : 'active');
      assert.equal(layer.style.getPropertyValue('--tm-z'), delta < 0 ? '60px' : `${-48 * delta}px`);
      const visible = Math.min(7, Math.max(0, delta));
      const scale = [1, 0.948, 0.896, 0.844, 0.792, 0.74, 0.688, 0.66];
      const opacity = [1, 0.84, 0.68, 0.52, 0.36, 0.2, 0.15, 0];
      assert.equal(layer.style.getPropertyValue('--tm-y'), delta < 0 ? '48px' : `${-22 * visible}px`);
      assert.equal(layer.style.getPropertyValue('--tm-scale'), String(delta < 0 ? 1.08 : scale[visible]));
      assert.equal(layer.style.getPropertyValue('--tm-opacity'), String(delta < 0 ? 0 : opacity[visible]));
      assert.equal(layer.style.getPropertyValue('--tm-index'), String(240 + (delta < 0 ? 2 : delta ? -delta : 1)));
      assert.equal(layer.inert, delta !== 0);
      assert.equal(layer.attrs.get('aria-hidden'), String(delta !== 0));
    });
  }
  ac.abort();
});

test('mountTimeMachineArchive leaves native input alone and cools down only accepted wheel steps', async () => {
  const { mount, listeners, changes } = await timeMachineFixture();
  const ac = new AbortController();
  mount(ac, { wheelCooldownMs: 60000 });
  const wheel = listeners.get('wheel');
  const keydown = listeners.get('keydown');
  const list = { scrollHeight: 310, clientHeight: 100, scrollTop: 30 };
  const target = { closest: selector => selector.includes('data-tm-card-scroll') ? list : null };
  for (const extra of [{ ctrlKey: true }, { deltaX: -80 }, { shiftKey: true }, { defaultPrevented: true }, { target }, { deltaY: 10 }])
    wheel({ deltaY: 30, ...extra, preventDefault: assert.fail });
  for (const extra of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true },
    { defaultPrevented: true }, { target }, { target: { isContentEditable: true } }, { target: { tagName: 'INPUT' } }])
    keydown({ key: 'PageDown', ...extra, preventDefault: assert.fail });
  assert.deepEqual(changes, [0]);
  list.scrollTop = 210;
  let prevented = 0;
  for (let i = 0; i < 2; i++) wheel({ deltaY: 30, target, preventDefault() { prevented++; } });
  assert.equal(prevented, 2);
  keydown({ key: 'PageDown', target });
  keydown({ key: 'ArrowUp' });
  assert.deepEqual(changes, [0, 1, 2, 1]);
  ac.abort();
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

async function coverFlowFixture() {
  const { mountCoverFlowStage } = await import('../src/core/showcase/coverflow.ts');
  const { root, layers: slides, listeners, changes } = await timeMachineFixture(10);
  root.ownerDocument = Object.assign(new EventTarget(), { defaultView: new EventTarget() });
  const mount = (ac, initialIndex = 1) => mountCoverFlowStage(root, {
    signal: ac.signal, initialIndex, wheelCooldownMs: 0, onChange: index => changes.push(index)
  });
  const fire = (type, data) => listeners.get(type)?.({
    pointerId: 1, pointerType: 'touch', clientX: type === 'pointerdown' ? 160 : 80, clientY: 0, ...data
  });
  return { root, slides, listeners, changes, mount, fire };
}

test('mountCoverFlowStage requires a single matching live swipe and preserves strict thresholds', async () => {
  const { root, changes, mount, fire } = await coverFlowFixture();
  const ac = new AbortController();
  mount(ac);
  fire('pointerup');
  for (const type of ['pointercancel', 'lostpointercapture', 'visibilitychange', 'blur', 'pagehide']) {
    fire('pointerdown');
    fire(type);
    root.ownerDocument.dispatchEvent(new Event(type));
    root.ownerDocument.defaultView.dispatchEvent(new Event(type));
    fire('pointerup');
  }
  for (const invalid of [{ pointerId: 2 }, { pointerId: undefined }, { pointerType: 'pen' },
    { pointerType: 'mouse' }, { isPrimary: false }, { clientX: NaN }, { clientY: Infinity },
    { pointerId: Infinity }, { clientX: undefined }, { button: 2 }]) {
    fire('pointerdown', invalid);
    fire('pointerup');
    fire('pointerdown');
    fire('pointerup', invalid);
    fire('pointerup');
  }
  fire('pointerdown');
  root.ownerDocument.dispatchEvent(new Event('pointerdown'));
  fire('pointerup');
  fire('pointerdown');
  fire('pointerdown', { pointerId: 2, isPrimary: false });
  fire('pointerup');
  fire('pointerdown');
  fire('pointerup', { clientX: 124 });
  fire('pointerdown');
  fire('pointerup', { clientX: 100, clientY: 50 });
  assert.deepEqual(changes, [1]);
  fire('pointerdown');
  fire('pointerup', { clientX: 123 });
  fire('pointerup');
  fire('pointerdown', { pointerType: 'pen' });
  fire('pointerup', { pointerType: 'pen', clientX: 210 });
  assert.deepEqual(changes, [1, 2, 1]);
  ac.abort();
});

test('mountCoverFlowStage yields native controls, composition, modifiers, zoom and handled input', async () => {
  const { mount, fire, changes } = await coverFlowFixture();
  const ac = new AbortController();
  mount(ac);
  const preventDefault = () => assert.fail('native input was consumed');
  for (const data of [{ target: { tagName: 'INPUT', type: 'range' } }, { target: { isContentEditable: true } },
    { target: { tagName: 'SELECT' } }, { target: { closest: () => ({}) } },
    { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { metaKey: true }, { defaultPrevented: true }]) {
    fire('keydown', { key: 'End', preventDefault, ...data });
    fire('wheel', { deltaY: 100, preventDefault, ...data });
    fire('pointerdown', data);
    fire('pointerup');
    fire('pointerdown');
    fire('pointerup', data);
  }
  fire('keydown', { key: 'End', isComposing: true, preventDefault });
  fire('wheel', { deltaX: NaN, deltaY: 100, preventDefault });
  fire('wheel', { deltaY: Infinity, preventDefault });
  fire('keydown', { key: 'ArrowLeft' });
  fire('wheel', { deltaY: 16 });
  fire('keydown', { key: 'ArrowRight' });
  fire('wheel', { deltaX: -50, deltaY: 20 });
  assert.deepEqual(changes, [1, 0, 1, 2, 1]);
  ac.abort();
});

test('mountCoverFlowStage restores ownership across remounts and rejects stale input', async () => {
  const { mount, slides, listeners, changes, fire } = await coverFlowFixture();
  const old = new AbortController();
  const current = new AbortController();
  const slide = slides[0];
  slide.dataset.coverflowOffset = 'prior';
  slide.style.setProperty('--cf-z', '4px', 'important');
  const attrs = [['aria-current', 'page'], ['tabindex', '3'], ['aria-hidden', 'false'], ['inert', '']];
  for (const [key, value] of attrs) slide.attrs.set(key, value);
  slide.inert = true;
  const handle = mount(old);
  const stale = new Map(listeners);
  fire('pointerdown');
  const next = mount(current, 2);
  old.abort();
  handle.setActiveIndex(4);
  stale.get('pointerup')({ pointerType: 'touch', pointerId: 1, clientX: 40, clientY: 0 });
  stale.get('keydown')({ key: 'End', preventDefault: assert.fail });
  stale.get('wheel')({ deltaY: 40, preventDefault: assert.fail });
  assert.deepEqual(changes, [1, 2]);
  fire('keydown', { key: 'ArrowLeft' });
  slide.style.setProperty('color', 'red');
  current.abort();
  next.setActiveIndex(4);
  assert.deepEqual(changes, [1, 2, 1]);
  assert.equal(listeners.size, 0);
  assert.deepEqual(slide.attrs, new Map(attrs));
  assert.equal(slide.inert, true);
  assert.equal(slide.dataset.coverflowOffset, 'prior');
  assert.deepEqual([...slide.props], [['--cf-z', ['4px', 'important']], ['color', ['red', '']]]);
  assert.ok(slides.slice(1).every(s => !s.attrs.size && !s.props.size && !s.inert && !('coverflowOffset' in s.dataset)));
});

test('mountCoverFlowStage ignores pre-abort and stops notification after focus abort', async () => {
  const { mount, slides, root, changes, listeners } = await coverFlowFixture();
  const ac = new AbortController();
  ac.abort();
  mount(ac).setActiveIndex(3);
  assert.ok(slides.every(s => !s.writes));
  assert.equal(listeners.size, 0);
  const live = new AbortController();
  const handle = mount(live);
  root.ownerDocument.activeElement = slides[1];
  slides[2].focus = () => live.abort();
  handle.setActiveIndex(2);
  assert.deepEqual(changes, [1]);
  assert.ok(slides.every(s => !s.props.size));
});

test('mountCoverFlowStage updates distant geometry without rewriting constant tokens or attributes', async () => {
  const { mount, slides } = await coverFlowFixture();
  const ac = new AbortController();
  const handle = mount(ac, 0);
  const far = slides[9];
  far.writes = 0;
  handle.setActiveIndex(1);
  assert.equal(far.dataset.coverflowOffset, '8');
  assert.equal(far.style.getPropertyValue('--cf-x'), '690px');
  assert.equal(far.style.getPropertyValue('--cf-index'), '42');
  assert.equal(far.writes, 2);
  ac.abort();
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
  // Keep import list frozen at 3 lines (request-deadline, catalog, shared/utils) for legacy vm.runInContext tests
  const importCount = (runtimeJs.match(/^import\s+/gm) || []).length;
  assert.equal(importCount, 3, 'douban/runtime.js must not add unexpected static imports');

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
  const photoHtml = readPhotosTemplateSource('templates/photo.html');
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
      closest() { return this.hidden || this.inert || attrs.get('aria-hidden') === 'true' ? this : null; },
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
      body: { dataset: { pageApp: 'douban' } },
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

  // The page can become inactive before its old app is disposed.
  app.closePreview({ restoreFocus: false });
  throwOnStart = false;
  for (const reason of ['changed-page', 'hidden', 'inert']) {
    const page = sandbox.document.body.dataset;
    app.openPreview('m1', t1.trigger);
    const pending = pendingTransitions.at(-1);
    if (reason === 'changed-page') page.pageApp = 'archives';
    else root[reason] = true;
    pending.run();
    pending.finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(quicklook.classList.contains('is-open'), false, reason);
    assert.equal(bgShell.inert, false, reason);
    assert.equal(t1.poster.style.viewTransitionName, '');
    page.pageApp = 'douban';
    root.hidden = root.inert = false;
  }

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

test('opt-in showcase flags gate SSR entries with default-true config expressions', () => {
  const read = (rel) => fs.readFileSync(rel, 'utf8');
  const archives = read('templates/modules/browser-explorer/archives.html');
  const windowHtml = read('templates/modules/photos-app/window.html');
  const photos = readPhotosTemplateSource('templates/photos.html');
  const shop = read('templates/modules/shop-app/home.html');

  const defaultTrue = (path) => `${path} == null or #strings.toLowerCase(#strings.toString(`;
  assert.ok(archives.includes(defaultTrue('theme.config.pages?.archives?.enable_time_machine')), 'archives must default the flag to true when absent');
  assert.ok(archives.includes("theme.config.pages.archives.enable_time_machine)) == 'true'}"), 'archives must compare the parsed boolean to true');
  const archivesFooter = archives.match(/<div class="archive-sidebar-footer"[^>]*>/)?.[0] || '';
  const archivesStage = archives.match(/<section class="archive-tm-stage"[\s\S]*?>/)?.[0] || '';
  assert.ok(archivesFooter.includes('th:if="${enableTimeMachine}"'), 'archives toggle must be gated by the flag');
  assert.ok(archivesStage.includes('th:if="${enableTimeMachine}"'), 'archives stage must be gated by the flag');

  assert.ok(windowHtml.includes(defaultTrue('theme.config.plugins?.photos?.enable_coverflow')), 'photos window must default the flag to true when absent');
  const photosToggle = windowHtml.match(/<button[^>]*data-photos-coverflow-toggle[^>]*>/s)?.[0] || '';
  assert.ok(photosToggle.includes('th:if="${enableCoverflow}"'), 'photos Cover Flow toggle must be gated by the flag');

  assert.ok(photos.includes(defaultTrue('theme.config.plugins?.photos?.enable_coverflow')), 'photos page must default the flag to true when absent');
  const photosStage = photos.match(/<section class="photos-cf-stage"[\s\S]*?>/)?.[0] || '';
  assert.ok(photosStage.includes('th:if="${enablePhotosCoverflow}"'), 'photos stage must be gated by the flag');

  assert.ok(shop.includes(defaultTrue('theme.config.plugins?.shop?.enable_coverflow')), 'shop must default the flag to true when absent');
  const shopToggle = shop.match(/<button[^>]*data-shop-coverflow-toggle[^>]*>/s)?.[0] || '';
  const shopStage = shop.match(/<section class="photos-cf-stage shop-cf-stage"[\s\S]*?>/)?.[0] || '';
  assert.ok(shopToggle.includes('th:if="${enableShopCoverflow}"'), 'shop Cover Flow toggle must be gated by the flag');
  assert.ok(shopStage.includes('th:if="${enableShopCoverflow'), 'shop stage must be gated by the flag');
  assert.ok(shopStage.includes('data-shop-cf-container') && shopStage.includes('hidden'), 'shop stage must start hidden');
  assert.ok(/\bhidden\b/.test(shopToggle), 'shop toggle must start hidden until enough valid cards are collected');
  assert.ok(shopToggle.includes('aria-label="打开 3D 商品展廊"'), 'shop toggle must have an accessible name independent of title');

  const shopCss = read('src/apps/shop/styles/index.css');
  assert.match(
    shopCss,
    /\.shop-home-featured\[hidden\]\s*\{[^}]*display\s*:\s*none\s*!important/,
    'author display:flex on .shop-editorial-carousel must not defeat [hidden] on the recommend area'
  );
});

test('showcase mode resolvers stay off without an entry even when a stale static stage remains', async () => {
  const archives = await withWindowStub(() => import('../src/apps/explorer/archives/hydrate.js'));
  const photos = await withWindowStub(() => import('../src/apps/photos/hydrate.js'));
  const shop = await withWindowStub(() => import('../src/apps/shop/hydrate.js'));

  const archiveWorkspace = (hasToggle, hasStaleStage) => ({
    querySelector(sel) {
      if (sel === '[data-archive-tm-toggle]') return hasToggle ? {} : null;
      if (sel.includes('[data-time-machine-stage]')) return hasStaleStage ? {} : null;
      return null;
    }
  });
  const archiveRoot = (ws) => ({ querySelector: (sel) => (sel === '.archive-workspace' ? ws : null) });
  assert.equal(archives.resolveArchiveShowcaseMode(archiveRoot(archiveWorkspace(true, false))), 'opt-in');
  assert.equal(archives.resolveArchiveShowcaseMode(archiveRoot(archiveWorkspace(true, true))), 'cold');
  assert.equal(archives.resolveArchiveShowcaseMode(archiveRoot(archiveWorkspace(false, true))), 'off', 'stale stage without toggle must not initialize');

  const photosWin = (hasToggle) => ({ querySelector: (sel) => (sel === '[data-photos-coverflow-toggle]' ? (hasToggle ? {} : null) : null) });
  const photosRoot = (win, hasStaleStage) => ({
    closest: (sel) => (sel === '.photos-window' ? win : null),
    querySelector: (sel) => (sel === '[data-coverflow-stage]' ? (hasStaleStage ? {} : null) : null)
  });
  assert.equal(photos.resolvePhotosShowcaseMode(photosRoot(photosWin(true), false)), 'opt-in');
  assert.equal(photos.resolvePhotosShowcaseMode(photosRoot(photosWin(true), true)), 'cold');
  assert.equal(photos.resolvePhotosShowcaseMode(photosRoot(photosWin(false), true)), 'off', 'stale stage without toggle must not initialize');

  const shopRoot = (hasToggle, hasStage) => ({
    querySelector: (sel) => {
      if (sel === '[data-shop-coverflow-toggle]') return hasToggle ? {} : null;
      if (sel === '[data-shop-cf-container]') return hasStage ? {} : null;
      return null;
    }
  });
  assert.equal(shop.resolveShopShowcaseMode(shopRoot(true, true)), 'opt-in');
  assert.equal(shop.resolveShopShowcaseMode(shopRoot(false, true)), 'off', 'flag-off shop must not mount the showcase');
  assert.equal(shop.resolveShopShowcaseMode(shopRoot(true, false)), 'off', 'missing shop stage must not mount the showcase');
});

function asProductCard(card) {
  return {
    dataset: { shopHomeProduct: card.id },
    getAttribute(key) { return key === 'href' ? card.href : null; },
    querySelector(selector) {
      if (selector === 'img') return card.src ? { getAttribute: (attr) => (attr === 'src' ? card.src : null) } : null;
      if (selector === '.shop-product-name') return { textContent: card.name };
      return null;
    }
  };
}

function makeShopShowcaseRoot({ cards = [], otherAreaCards = [], hasToggle = true, hasStage = true } = {}) {
  const listeners = new Map();
  const attrs = { 'aria-pressed': 'false' };
  const classes = new Set();
  const toggle = hasToggle ? {
    hidden: false,
    isConnected: true,
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        const on = force === undefined ? !classes.has(name) : !!force;
        if (on) classes.add(name); else classes.delete(name);
        return on;
      }
    },
    setAttribute(key, value) { attrs[key] = String(value); },
    getAttribute(key) { return attrs[key] ?? null; },
    addEventListener(type, fn, options) {
      listeners.set(type, fn);
      options?.signal?.addEventListener('abort', () => listeners.delete(type));
    },
    focus() { this.focused = true; }
  } : null;
  const stage = hasStage ? {
    hidden: true,
    replaceChildren() {},
    removeAttribute() {},
    setAttribute() {},
    focus() { this.focused = true; }
  } : null;
  const cardEls = cards.map(asProductCard);
  const otherEls = otherAreaCards.map(asProductCard);
  const carousel = { hidden: false, querySelectorAll: (selector) => (selector === '[data-shop-home-product]' ? cardEls : []) };
  const home = { querySelectorAll: (selector) => (selector === '[data-shop-home-product]' ? otherEls : []) };
  const root = {
    querySelector(selector) {
      if (selector === '[data-shop-coverflow-toggle]') return toggle;
      if (selector === '[data-shop-cf-container]') return stage;
      if (selector === '.shop-home-featured') return carousel;
      if (selector === '.shop-home') return home;
      return null;
    },
    querySelectorAll(selector) { return selector === '[data-shop-home-product]' ? [...cardEls, ...otherEls] : []; },
    addEventListener(type, fn, options) {
      listeners.set(type, fn);
      options?.signal?.addEventListener('abort', () => listeners.delete(type));
    },
    matches: () => false
  };
  return { root, toggle, stage, carousel, listeners, attrs, classes };
}

test('shop showcase reuses configured product cards and requires at least two valid samples', async () => {
  const mod = await withWindowStub(() => import('../src/apps/shop/hydrate.js'));
  const one = makeShopShowcaseRoot({
    cards: [{ id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: '商品 A' }]
  });
  assert.deepEqual(
    mod.collectShopCoverFlowItems(one.root).map((item) => item.id),
    ['a'],
    'single valid card must not reach the two-sample threshold'
  );
  const many = makeShopShowcaseRoot({
    cards: [
      { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: '商品 A' },
      { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: '商品 A' },
      { id: 'b', href: 'javascript:alert(1)', src: '/upload/b.jpg', name: '商品 B' },
      { id: 'c', href: '/shop/product/c', src: '/upload/c.jpg', name: '商品 C' }
    ],
    // 主推/精选/预览复用同一个 data 属性，不能污染普通推荐区的样本数。
    otherAreaCards: [
      { id: 'hero', href: '/shop/product/hero', src: '/upload/hero.jpg', name: '主推' },
      { id: 'preview', href: '/shop/product/preview', src: '/upload/preview.jpg', name: '预览' }
    ]
  });
  const collected = mod.collectShopCoverFlowItems(many.root);
  assert.deepEqual(collected.map((item) => item.id), ['a', 'b', 'c'], 'cards must be deduplicated and limited to .shop-home-featured');
  assert.equal(collected[1].href, '', 'unsafe href must be stripped while the card remains displayable');
});

test('shop lifecycle hides the entry without samples and detaches listeners on dispose', async () => {
  await withWindowStub(async () => {
    await import('../src/apps/shop/hydrate.js?lifecycle-test');
    const lifecycle = globalThis.window.__THEME_PAGE_APP_REGISTRY__.appLifecycles.shop;
    assert.ok(lifecycle, 'shop lifecycle must be registered');

    const sparse = makeShopShowcaseRoot({ cards: [{ id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: 'A' }] });
    lifecycle.hydrate(sparse.root);
    assert.equal(sparse.toggle.hidden, true, 'no-sample shop must hide the showcase entry');
    assert.equal(sparse.listeners.size, 0, 'no-sample shop must not attach the showcase click handler');
    lifecycle.dispose(sparse.root);

    const ready = makeShopShowcaseRoot({
      cards: [
        { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: 'A' },
        { id: 'b', href: '/shop/product/b', src: '/upload/b.jpg', name: 'B' }
      ]
    });
    lifecycle.hydrate(ready.root);
    assert.equal(ready.toggle.hidden, false, 'two valid cards must enable the entry');
    assert.equal(ready.listeners.has('click'), true, 'entry must attach an opt-in click handler');
    lifecycle.dispose(ready.root);
    assert.equal(ready.listeners.size, 0, 'dispose must detach the showcase click handler');
    assert.equal(ready.stage.hidden, true, 'dispose must keep the showcase stage hidden');
    assert.equal(ready.carousel.hidden, false, 'dispose must leave the normal recommend area visible');
  });
});

// ---- 用本地 DOM stub 驱动真实的 shop 展廊 open()/close() 交互路径 ----

function makeShopDoc() {
  const makeEl = () => {
    const attrs = new Map();
    const listeners = new Map();
    const classes = new Set();
    const el = {
      children: [],
      attrs,
      listeners,
      classes,
      dataset: {},
      style: { setProperty() {} },
      textContent: '',
      hidden: false,
      isConnected: true,
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        toggle(name, force) {
          const on = force === undefined ? !classes.has(name) : !!force;
          if (on) classes.add(name); else classes.delete(name);
          return on;
        }
      },
      getAttribute(key) { return attrs.has(key) ? attrs.get(key) : null; },
      setAttribute(key, value) { attrs.set(key, String(value)); },
      removeAttribute(key) { attrs.delete(key); },
      hasAttribute(key) { return attrs.has(key); },
      toggleAttribute(key, force) {
        const on = force === undefined ? !attrs.has(key) : !!force;
        if (on) attrs.set(key, ''); else attrs.delete(key);
        return on;
      },
      append(...nodes) { el.children.push(...nodes); },
      replaceChildren(...nodes) { el.children = nodes; },
      addEventListener(type, fn, options) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
        options?.signal?.addEventListener('abort', () => {
          const arr = listeners.get(type);
          const i = arr?.indexOf(fn);
          if (i >= 0) arr.splice(i, 1);
        });
      },
      dispatch(type, event = {}) {
        const evt = {
          type,
          defaultPrevented: false,
          button: 0,
          preventDefault() { this.defaultPrevented = true; },
          stopPropagation() { this.stopped = true; },
          ...event
        };
        for (const fn of [...(listeners.get(type) || [])]) fn(evt);
        return evt;
      },
      focus() { el.focused = true; doc.activeElement = el; },
      contains(other) {
        if (el === other) return true;
        return (el.children || []).some((c) => c.contains?.(other));
      },
      // Core 只查询 [data-coverflow-item]；按需递归匹配，覆盖 viewport 中的卡片。
      querySelectorAll(selector) {
        const out = [];
        const walk = (node) => {
          for (const c of node.children || []) {
            if (selector === '[data-coverflow-item]' && c.getAttribute?.('data-coverflow-item') !== null) out.push(c);
            walk(c);
          }
        };
        walk(el);
        return out;
      }
    };
    return el;
  };
  let overlays = [];
  const doc = {
    styles: new WeakMap(),
    createElement() { return makeEl(); },
    activeElement: null,
    setOverlays(list) { overlays = list; },
    querySelectorAll() { return overlays; },
    querySelector() { return null; }
  };
  return doc;
}

async function withShopShowcaseDom(query, fn) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const doc = makeShopDoc();
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.document = doc;
  globalThis.getComputedStyle = (el) => doc.styles.get(el) || { display: 'block', visibility: 'visible', opacity: '1' };
  try {
    await import(`../src/apps/shop/hydrate.js${query}`);
    const lifecycle = globalThis.window.__THEME_PAGE_APP_REGISTRY__.appLifecycles.shop;
    return await fn({ doc, lifecycle });
  } finally {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document; else globalThis.document = prevDocument;
    if (prevGetComputedStyle === undefined) delete globalThis.getComputedStyle; else globalThis.getComputedStyle = prevGetComputedStyle;
  }
}

function makeInteractiveShopRoot(doc, cards) {
  const stage = doc.createElement('section');
  stage.hidden = true;
  const carousel = doc.createElement('div');
  carousel.hidden = false;
  const toggle = doc.createElement('button');
  toggle.hidden = false;
  const rootListeners = new Map();
  const cardEls = cards.map(asProductCard);
  carousel.querySelectorAll = (selector) => (selector === '[data-shop-home-product]' ? cardEls : []);
  const root = {
    querySelector(selector) {
      if (selector === '[data-shop-coverflow-toggle]') return toggle;
      if (selector === '[data-shop-cf-container]') return stage;
      if (selector === '.shop-home-featured') return carousel;
      return null;
    },
    addEventListener(type, fn, options) {
      if (!rootListeners.has(type)) rootListeners.set(type, []);
      rootListeners.get(type).push(fn);
      options?.signal?.addEventListener('abort', () => {
        const arr = rootListeners.get(type);
        const i = arr?.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      });
    },
    dispatch(type, event = {}) {
      const evt = {
        type,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...event
      };
      for (const fn of [...(rootListeners.get(type) || [])]) fn(evt);
      return evt;
    },
    listenerCount(type) { return (rootListeners.get(type) || []).length; },
    matches: () => false
  };
  return { root, toggle, stage, carousel };
}

function shopStageNodes(stage) {
  const out = [];
  const walk = (node) => {
    for (const c of node.children || []) { out.push(c); walk(c); }
  };
  walk(stage);
  return out;
}

const flushOpen = () => new Promise((resolve) => setTimeout(resolve, 0));

test('shop CoverFlow centers side cards, keeps native navigation for center/modifier clicks, and returns focus on exit', async () => {
  await withShopShowcaseDom('?interaction-click', async ({ doc, lifecycle }) => {
    const ctx = makeInteractiveShopRoot(doc, [
      { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: '商品 A' },
      { id: 'b', href: '/shop/product/b', src: '/upload/b.jpg', name: '商品 B' },
      { id: 'c', href: '/shop/product/c', src: '/upload/c.jpg', name: '商品 C' }
    ]);
    lifecycle.hydrate(ctx.root);
    assert.equal(ctx.toggle.hidden, false, 'three valid cards must enable the toggle');

    ctx.toggle.dispatch('click');
    await flushOpen();
    assert.equal(ctx.stage.hidden, false, 'open must reveal the stage');
    assert.equal(ctx.carousel.hidden, true, 'open must hide the normal recommend area');
    assert.equal(ctx.toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(ctx.toggle.classes.has('is-active'));

    const slides = shopStageNodes(ctx.stage).filter((el) => el.getAttribute('data-coverflow-item') !== null);
    assert.equal(slides.length, 3);
    const exitBtn = shopStageNodes(ctx.stage).find((el) => el.getAttribute('data-shop-coverflow-exit') !== null);
    assert.ok(exitBtn, 'stage must expose an exit button');

    const centered = slides[1].dispatch('click');
    assert.equal(centered.defaultPrevented, true, 'side-card click must prevent native navigation');
    assert.equal(centered.stopped, true, 'side-card click must stop propagation');
    assert.equal(slides[1].hasAttribute('data-no-swup'), false, 'centered card keeps the full purchase link');
    assert.ok(slides[0].hasAttribute('data-no-swup'), 'non-active cards must stay opt-out of Swup');
    const counter = shopStageNodes(ctx.stage).find((el) => el.className === 'photos-cf-counter');
    assert.equal(counter.textContent, '2 / 3');

    for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      assert.equal(slides[1].dispatch('click', { [modifier]: true }).defaultPrevented, false, `${modifier} must keep native navigation`);
    }
    assert.equal(slides[1].dispatch('click', { button: 2 }).defaultPrevented, false, 'non-primary button must keep native navigation');
    assert.equal(slides[1].dispatch('click').defaultPrevented, false, 'center card must keep native purchase navigation');

    exitBtn.dispatch('click');
    assert.equal(ctx.stage.hidden, true, 'exit must close the stage');
    assert.equal(ctx.carousel.hidden, false, 'exit must restore the recommend area');
    assert.equal(ctx.toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(ctx.toggle.getAttribute('aria-expanded'), 'false');
    assert.equal(ctx.toggle.focused, true, 'exit must restore focus to the toggle button');
    assert.equal(ctx.stage.hasAttribute('data-coverflow-stage'), false);
  });
});

test('shop CoverFlow Escape yields only to a visibly rendered overlay', async () => {
  await withShopShowcaseDom('?interaction-esc', async ({ doc, lifecycle }) => {
    const ctx = makeInteractiveShopRoot(doc, [
      { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: 'A' },
      { id: 'b', href: '/shop/product/b', src: '/upload/b.jpg', name: 'B' }
    ]);
    lifecycle.hydrate(ctx.root);
    ctx.toggle.dispatch('click');
    await flushOpen();
    assert.equal(ctx.stage.hidden, false);

    const dead = { getAttribute: () => null, hidden: false, getBoundingClientRect: () => ({ width: 0, height: 0 }) };
    doc.styles.set(dead, { display: 'none', visibility: 'visible', opacity: '1' });
    doc.setOverlays([dead]);
    assert.equal(ctx.root.dispatch('keydown', { key: 'Escape' }).defaultPrevented, true, 'display:none dialog must not block Escape');
    assert.equal(ctx.stage.hidden, true, 'Escape must close the showcase');
    assert.equal(ctx.carousel.hidden, false);
    assert.equal(ctx.toggle.focused, true, 'Escape must restore focus to the toggle button');

    ctx.toggle.dispatch('click');
    await flushOpen();
    const live = { getAttribute: () => null, hidden: false, getBoundingClientRect: () => ({ width: 200, height: 120 }) };
    doc.setOverlays([live]);
    assert.equal(ctx.root.dispatch('keydown', { key: 'Escape' }).defaultPrevented, false, 'visible overlay must keep Escape');
    assert.equal(ctx.stage.hidden, false, 'showcase must stay open under a visible overlay');

    lifecycle.dispose(ctx.root);
    assert.equal(ctx.stage.hidden, true);
    assert.equal(ctx.carousel.hidden, false);
    assert.equal(ctx.root.listenerCount('keydown'), 0, 'dispose must detach the keydown handler');
  });
});

test('shop CoverFlow leaves no double display across in-flight open, build failure, and dispose', async () => {
  await withShopShowcaseDom('?interaction-race', async ({ doc, lifecycle }) => {
    const ctx = makeInteractiveShopRoot(doc, [
      { id: 'a', href: '/shop/product/a', src: '/upload/a.jpg', name: 'A' },
      { id: 'b', href: '/shop/product/b', src: '/upload/b.jpg', name: 'B' }
    ]);
    lifecycle.hydrate(ctx.root);

    // 导入尚未完成时再次点击开关：关闭，不等待异步结果回写。
    ctx.toggle.dispatch('click');
    ctx.toggle.dispatch('click');
    await flushOpen();
    assert.equal(ctx.stage.hidden, true, 'in-flight double toggle must not leave the stage visible');
    assert.equal(ctx.carousel.hidden, false, 'in-flight double toggle must not hide the recommend area');
    assert.equal(ctx.toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(ctx.root.listenerCount('keydown'), 0, 'aborted open must detach its keydown handler');

    // 构建失败：回到普通推荐区，焦点不被留在已移除的展廊里。
    const create = doc.createElement;
    doc.createElement = () => { throw new Error('simulated showcase build failure'); };
    ctx.toggle.dispatch('click');
    await flushOpen();
    assert.equal(ctx.stage.hidden, true, 'failed build must close the stage');
    assert.equal(ctx.carousel.hidden, false, 'failed build must restore the recommend area');
    assert.equal(ctx.toggle.focused, true, 'failed build must restore focus to the toggle button');
    doc.createElement = create;

    // 打开后 Swup dispose：清理显隐与监听，退出路径保持回按钮。
    ctx.toggle.dispatch('click');
    await flushOpen();
    assert.equal(ctx.stage.hidden, false);
    lifecycle.dispose(ctx.root);
    assert.equal(ctx.stage.hidden, true, 'dispose must close the stage');
    assert.equal(ctx.carousel.hidden, false, 'dispose must restore the recommend area');
    assert.equal(ctx.root.listenerCount('keydown'), 0);
    assert.equal(ctx.toggle.listeners.get('click')?.length || 0, 0, 'dispose must detach the toggle listener');
  });
});

test('Chromium fixture: real CSS and overlay helper reproduce the hidden/display failures', async () => {
  const shopCss = fs.readFileSync('src/apps/shop/styles/index.css', 'utf8');
  const coverflowCss = fs.readFileSync('src/core/showcase/coverflow.css', 'utf8');
  const carouselRule = shopCss.match(/\.shop-hero-carousel, \.shop-editorial-carousel, \.shop-gallery-carousel \{[\s\S]*?\}/)?.[0];
  const hiddenRule = shopCss.match(/\.shop-home-featured\[hidden\]\s*\{[^}]*\}/)?.[0];
  const stageDisplayRule = coverflowCss.match(/\.photos-cf-stage\s*\{[\s\S]*?\}/)?.[0];
  const stageHiddenRule = coverflowCss.match(/\.photos-cf-stage\[hidden\]\s*\{[^}]*\}/)?.[0];
  assert.ok(carouselRule && hiddenRule && stageDisplayRule && stageHiddenRule, 'fixture must reuse the real CSS rules');

  const { hasOpenTopLayerOverlay, TOP_OVERLAY_SELECTOR } = await withWindowStub(
    () => import('../src/core/overlay/top-layer.js')
  );
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <style>${carouselRule}\n${stageDisplayRule}</style>
      <div class="shop-home-featured shop-editorial-carousel" id="carousel" hidden><span>推荐商品</span></div>
      <div class="photos-cf-stage shop-cf-stage" id="stage" hidden></div>
    `);
    // 失败模式：作者 display:flex 覆盖 UA [hidden]，隐藏属性未真正生效。
    assert.equal(await page.$eval('#carousel', (el) => getComputedStyle(el).display), 'flex');
    assert.equal(await page.$eval('#stage', (el) => getComputedStyle(el).display), 'flex');

    await page.addStyleTag({ content: `${hiddenRule}\n${stageHiddenRule}` });
    assert.equal(await page.$eval('#carousel', (el) => getComputedStyle(el).display), 'none', 'explicit hidden rule must hide the recommend area');
    assert.equal(await page.$eval('#stage', (el) => getComputedStyle(el).display), 'none', 'stage must stay hidden');
    await page.$eval('#carousel', (el) => { el.hidden = false; });
    assert.equal(await page.$eval('#carousel', (el) => getComputedStyle(el).display), 'flex', 'visible recommend area keeps its flex layout');

    await page.evaluate(({ source, selector }) => {
      // eval 出来的函数体引用顶层常量，注入为同名的全局量即可复用真实实现。
      window.TOP_OVERLAY_SELECTOR = selector;
      window.__hasOverlay = eval(`(${source})`);
    }, { source: hasOpenTopLayerOverlay.toString(), selector: TOP_OVERLAY_SELECTOR });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="dead" style="display:none"></div>');
    });
    assert.equal(await page.evaluate(() => window.__hasOverlay(document)), false, 'display:none dialog must not block Escape');
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', '<div role="dialog" id="live" style="display:block;width:120px;height:90px"></div>');
    });
    assert.equal(await page.evaluate(() => window.__hasOverlay(document)), true, 'visible dialog must keep Escape');

    // Dispatch browser touch input, since synthetic pointer events bypass gesture arbitration.
    await page.setContent(`<style>${coverflowCss}</style><div class="photos-cf-stage">
      <div class="photos-cf-viewport"></div><input type="range"></div>`);
    await page.evaluate(() => {
      window.gestures = [];
      for (const type of ['pointerdown', 'pointerup', 'pointercancel'])
        document.querySelector('.photos-cf-viewport').addEventListener(type, () => window.gestures.push(type));
    });
    const cdp = await page.context().newCDPSession(page);
    try {
      for (const x of [210, 180, 150, 120, 90]) {
        await cdp.send('Input.dispatchTouchEvent', { type: x === 210 ? 'touchStart' : 'touchMove', touchPoints: [{ x, y: 100 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.deepEqual(await page.evaluate(() => window.gestures), ['pointerdown', 'pointerup']);
    } finally {
      await cdp.detach();
    }
  } finally {
    await browser.close();
  }
});

test('PBT: archive pagination keeps exact boundaries, merges cross-page months, and reports truncation/failure', async () => {
  const { loadAllArchivePosts, groupPostsIntoTimeMachineSnapshots } = await withWindowStub(
    () => import('../src/apps/explorer/archives/hydrate.js')
  );

  const arbitrary = arb.tuple(
    arb.int(1, 6),   // pageSize
    arb.int(2, 7),   // totalPages
    arb.int(1, 3),   // month spread for normal pages
    arb.bool(),      // one shared month across all pages
    arb.bool(),      // simulate a failed (invalid) page
    arb.bool(),      // simulate truncation via maxPages
    arb.int(1, 4)    // final page count (clamped to pageSize)
  );

  await forAll(arbitrary, ([pageSize, totalPages, monthSpread, splitMonth, fail, truncate, lastRaw]) => {
    const lastCount = Math.min(lastRaw, pageSize);
    const total = (totalPages - 1) * pageSize + lastCount;
    const maxPages = truncate ? totalPages - 1 : totalPages + 2;
    const posts = [];
    for (let i = 0; i < total; i += 1) {
      const pageIndex = Math.floor(i / pageSize);
      const year = splitMonth ? 2024 : 2020 + (pageIndex % monthSpread);
      const month = splitMonth ? 3 : 1 + (pageIndex % 12);
      posts.push({
        metadata: {
          name: `post-${i}`,
          labels: { 'content.halo.run/archive-year': String(year), 'content.halo.run/archive-month': String(month) }
        },
        spec: { title: `post-${i}`, publishTime: `${year}-${String(month).padStart(2, '0')}-01T00:00:00Z` },
        status: { permalink: `/archives/post-${i}` }
      });
    }
    const failPage = fail && !truncate ? 2 : 0;
    const fetchImpl = async (url) => {
      const page = Number(new URL(url).searchParams.get('page'));
      if (page === failPage) {
        return { ok: true, json: async () => ({ page: page + 99, size: pageSize, total, totalPages, hasNext: true, items: [] }) };
      }
      return {
        ok: true,
        json: async () => ({
          page,
          size: pageSize,
          total,
          totalPages,
          hasNext: page < totalPages,
          items: posts.slice((page - 1) * pageSize, page * pageSize)
        })
      };
    };

    return loadAllArchivePosts('https://archive.test/apis/posts', {
      fetchImpl, pageSize, maxPages, concurrency: 1, baseOrigin: 'https://archive.test'
    }).then((result) => {
      assert.equal(result.total, total, 'total must be preserved from the first page');
      if (fail && !truncate) {
        assert.equal(result.complete, false, 'a failed page must never be reported complete');
        assert.equal(result.truncated, false, 'failure is not truncation');
        assert.equal(result.items.length, pageSize, 'only the valid first page may be returned');
      } else if (truncate) {
        assert.equal(result.complete, false, 'truncated reads must not be complete');
        assert.equal(result.truncated, true);
        assert.equal(result.items.length, maxPages * pageSize, 'truncated reads stop at maxPages');
      } else {
        assert.equal(result.complete, true, 'fully fetched exact boundaries must be complete');
        assert.equal(result.truncated, false);
        assert.equal(result.items.length, total, 'every post must be returned exactly once');
        const groups = groupPostsIntoTimeMachineSnapshots(result.items);
        if (splitMonth) {
          assert.equal(groups.length, 1, 'cross-page same-month posts must merge into one group');
          assert.equal(groups[0].posts.length, total);
        } else {
          assert.equal(groups.reduce((sum, group) => sum + group.posts.length, 0), total);
        }
      }
    });
  }, { runs: 80, seed: 0x20261211, label: 'archive-pagination-boundaries' });
});

test('archive snapshot cache accepts complete reads and rejects truncated or failed reads', async () => {
  const { loadTimeMachineSnapshots, clearTimeMachineSnapshotCache } = await withWindowStub(
    () => import('../src/apps/explorer/archives/hydrate.js')
  );
  clearTimeMachineSnapshotCache();

  const makeFetch = ({ fail = false, totalPages = 3, pageSize = 2 } = {}) => {
    const total = totalPages * pageSize;
    const posts = Array.from({ length: total }, (_, i) => ({
      metadata: {
        name: `p-${i}`,
        labels: { 'content.halo.run/archive-year': '2025', 'content.halo.run/archive-month': String(1 + (i % 3)) }
      },
      spec: { title: `p-${i}`, publishTime: `2025-0${1 + (i % 3)}-05T00:00:00Z` },
      status: { permalink: `/p-${i}` }
    }));
    let calls = 0;
    const fetchImpl = async (url) => {
      calls += 1;
      const page = Number(new URL(url).searchParams.get('page'));
      if (fail && page === 2) {
        return { ok: true, json: async () => ({ page: 99, size: pageSize, total, totalPages, hasNext: true, items: [] }) };
      }
      return {
        ok: true,
        json: async () => ({
          page, size: pageSize, total, totalPages, hasNext: page < totalPages,
          items: posts.slice((page - 1) * pageSize, page * pageSize)
        })
      };
    };
    return { fetchImpl, calls: () => calls };
  };
  const workspace = (url) => ({ dataset: { archiveCatalogUrl: url, archiveCatalogScope: 'u1' }, querySelectorAll: () => [] });

  const truncated = makeFetch({ totalPages: 4, pageSize: 2 });
  const truncatedWorkspace = workspace('https://cache.test/truncated');
  const truncatedOptions = { fetchImpl: truncated.fetchImpl, pageSize: 2, maxPages: 2, concurrency: 1, baseOrigin: 'https://cache.test' };
  const firstTruncated = await loadTimeMachineSnapshots(truncatedWorkspace, null, truncatedOptions);
  assert.equal(firstTruncated.truncated, true);
  assert.equal(firstTruncated.complete, false);
  const callsBefore = truncated.calls();
  await loadTimeMachineSnapshots(truncatedWorkspace, null, truncatedOptions);
  assert.ok(truncated.calls() > callsBefore, 'truncated reads must not be cached');

  const failed = makeFetch({ fail: true, totalPages: 3, pageSize: 2 });
  const failedWorkspace = workspace('https://cache.test/failed');
  const failedOptions = { fetchImpl: failed.fetchImpl, pageSize: 2, maxPages: 5, concurrency: 1, baseOrigin: 'https://cache.test' };
  const firstFailed = await loadTimeMachineSnapshots(failedWorkspace, null, failedOptions);
  assert.equal(firstFailed.complete, false);
  assert.equal(firstFailed.partial, true);
  const fallback = await loadTimeMachineSnapshots(failedWorkspace, null, {
    fetchImpl: async () => { throw new Error('failed reads must not be cached'); },
    pageSize: 2, maxPages: 5, concurrency: 1, baseOrigin: 'https://cache.test'
  });
  assert.equal(fallback.partial, true, 'failed reads must fall back instead of using a cache entry');

  const complete = makeFetch({ totalPages: 2, pageSize: 2 });
  const completeWorkspace = workspace('https://cache.test/complete');
  const completeOptions = { fetchImpl: complete.fetchImpl, pageSize: 2, maxPages: 5, concurrency: 1, baseOrigin: 'https://cache.test' };
  const firstComplete = await loadTimeMachineSnapshots(completeWorkspace, null, completeOptions);
  assert.equal(firstComplete.complete, true);
  const cached = await loadTimeMachineSnapshots(completeWorkspace, null, {
    fetchImpl: async () => { throw new Error('complete reads must be cached'); },
    pageSize: 2, maxPages: 5, concurrency: 1, baseOrigin: 'https://cache.test'
  });
  assert.equal(cached.partial, false, 'complete reads must be served from cache');
  assert.deepEqual(cached.snapshots, firstComplete.snapshots);

  clearTimeMachineSnapshotCache();
});

test('backend default_view/default_layout are published to the existing hydrate paths', () => {
  const archivesHtml = fs.readFileSync('templates/modules/browser-explorer/archives.html', 'utf8');
  assert.match(
    archivesHtml,
    /data-archive-default-view=\$\{defaultViewTimeMachine \? 'time-machine' : 'split'\}/,
    'archives workspace must publish the backend default view to hydrate'
  );
  const defaultViewExpr = archivesHtml.match(/defaultViewTimeMachine=\$\{([\s\S]*?)\}"/)?.[1] || '';
  assert.match(defaultViewExpr, /default_view/, 'defaultViewTimeMachine must read default_view');
  assert.match(defaultViewExpr, /enableTimeMachine\s+and/, 'enable_time_machine=false must always win');
  assert.match(archivesHtml, /archive-sidebar-footer" th:if="\$\{enableTimeMachine\}"/);
  assert.match(archivesHtml, /data-archive-tm-container\s+th:if="\$\{enableTimeMachine\}"/);

  const photosHtml = readPhotosTemplateSource('templates/photos.html');
  assert.match(
    photosHtml,
    /data-photos-default-layout=\$\{defaultPhotosLayout\}/,
    'photos shell must publish the backend default layout to hydrate'
  );
  const layoutExpr = photosHtml.match(/defaultPhotosLayout=\$\{([\s\S]*?)\}">/)?.[1] || '';
  assert.match(layoutExpr, /'grid'\s*\?\s*'square'/, 'grid must map to square');
  assert.match(layoutExpr, /'masonry'\s*\?\s*'aspect'/, 'masonry must map to aspect');
});

test('archives default_view only auto-opens from the explicit backend signal and never steals focus', async () => {
  const mod = await withWindowStub(() => import('../src/apps/explorer/archives/hydrate.js'));
  const ws = (value) => ({ dataset: value === undefined ? {} : { archiveDefaultView: value } });
  assert.equal(mod.shouldAutoOpenTimeMachine(ws('time-machine')), true);
  assert.equal(mod.shouldAutoOpenTimeMachine(ws('split')), false);
  assert.equal(mod.shouldAutoOpenTimeMachine(ws()), false);
  assert.equal(mod.shouldAutoOpenTimeMachine(null), false);

  const src = fs.readFileSync('src/apps/explorer/archives/hydrate.js', 'utf8');
  assert.match(src, /if \(!auto\) stage\.focus\(\{ preventScroll: true \}\)/,
    'auto-open must not move focus to the stage');
  assert.match(src, /open\(\{ auto: true \}\)/, 'backend default must reuse the existing open() path');
});

test('photos default_layout maps only valid backend values and keeps visitor preference priority', async () => {
  const mod = await withWindowStub(() => import('../src/apps/photos/runtime/explorer.js'));
  const shell = (value) => ({ dataset: value === undefined ? {} : { photosDefaultLayout: value } });
  assert.equal(mod.resolveConfiguredLayoutMode(shell('square')), 'square');
  assert.equal(mod.resolveConfiguredLayoutMode(shell('aspect')), 'aspect');
  assert.equal(mod.resolveConfiguredLayoutMode(shell('grid')), '', 'invalid backend value must be ignored');
  assert.equal(mod.resolveConfiguredLayoutMode(shell()), '', 'missing backend value must keep component default');
  assert.equal(mod.resolveConfiguredLayoutMode(null), '');

  await withWindowStub(() => {
    let createExplorer;
    mod.registerPhotosExplorer({ data(_name, factory) { createExplorer = factory; } });
    for (const [stored, configured, expected] of [
      [null, 'aspect', 'aspect'],
      ['null', 'aspect', 'aspect'],
      ['{"activeMode":"invalid","colCount":4}', 'aspect', 'aspect'],
      ['{"activeMode":"square"}', 'aspect', 'square'],
      ['{"layoutMode":"aspect"}', 'square', 'aspect'],
      [null, undefined, 'square']
    ]) {
      window.localStorage = { getItem: () => stored };
      const explorer = createExplorer();
      explorer.$el = shell(configured);
      explorer._isCompactSurface = () => false;
      explorer.syncEffectiveColCount = () => {};
      explorer._getEngine = () => {};
      explorer._queueLayoutUpdate = () => {};
      explorer.init();
      assert.equal(explorer.layoutMode, expected, `storage ${JSON.stringify(stored)} with backend mode ${configured}`);
    }
  });
});

test('top overlay visibility converges on one shared helper without touching the global document manager', async () => {
  const shared = await withWindowStub(() => import('../src/core/overlay/top-layer.js'));

  const overlay = (width, height) => ({
    querySelectorAll: () => [{ hidden: false, getAttribute: () => null, getBoundingClientRect: () => ({ width, height }) }]
  });
  assert.equal(shared.hasOpenTopLayerOverlay(overlay(120, 90)), true, 'visible overlay must block Escape');
  assert.equal(shared.hasOpenTopLayerOverlay(overlay(0, 0)), false, 'zero-size overlay must not block Escape');

  for (const rel of [
    'src/apps/explorer/archives/hydrate.js',
    'src/apps/photos/hydrate.js',
    'src/apps/shop/hydrate.js'
  ]) {
    const src = fs.readFileSync(rel, 'utf8');
    assert.match(src, /from '[^']*core\/overlay\/top-layer\.js'/, `${rel} must import the shared helper`);
    assert.equal(/^function hasOpenTopLayerOverlay\(/m.test(src), false,
      `${rel} must not keep a local visibility copy`);
  }
  const stack = fs.readFileSync('src/core/overlay/stack.ts', 'utf8');
  assert.match(stack, /globalOverlayStack/, 'the global document manager must remain in stack.ts');
});

async function momentsScrollFixture({ observe = true, height = 300, top = 0 } = {}) {
  const vm = await import('node:vm');
  const source = fs.readFileSync('src/apps/moments/hydrate.js', 'utf8');
  const setup = source.match(/function setupMomentsScrollChrome\b[\s\S]*?\n}/)[0];
  const counts = { queries: 0, heights: 0, positions: 0, writes: 0 };
  const frames = new Map();
  const observers = [];
  let id = 0;
  const state = { height, top, feed: true, scrolled: false };
  const cover = {
    isConnected: true,
    get offsetHeight() { counts.heights++; return state.height; }
  };
  const bar = {
    isConnected: true,
    classList: {
      contains(name) { return name === 'scrolled' && state.scrolled; },
      toggle(name, value) { assert.equal(name, 'scrolled'); counts.writes++; state.scrolled = value; },
      remove(name) { this.toggle(name, false); }
    }
  };
  const body = new EventTarget();
  body.isConnected = true;
  Object.defineProperty(body, 'scrollTop', { get() { counts.positions++; return state.top; } });
  body.querySelector = (selector) => {
    if (selector === '.moments-app--feed') return state.feed ? body : null;
    assert.equal(selector, '.moments-cover');
    counts.queries++;
    return state.height === null ? null : cover;
  };
  const win = { querySelector: (selector) => selector === '.moments-body' ? body : bar };
  const sandbox = {
    document: { querySelector: () => win },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    ResizeObserver: observe ? class {
      constructor(fn) { this.notify = fn; observers.push(this); }
      observe(target) { assert.equal(target, cover); this.active = true; }
      disconnect() { this.active = false; }
    } : undefined
  };
  sandbox.window = Object.assign(new EventTarget(), sandbox);
  function tick() {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((fn) => fn());
  }
  function scroll(to, times = 1) {
    state.top = to;
    for (let i = 0; i < times; i++) body.dispatchEvent(new Event('scroll'));
  }
  return {
    mount: vm.runInNewContext(`(${setup})`, sandbox), body, state, counts, frames, observers, tick, scroll,
    resize: () => sandbox.window.dispatchEvent(new Event('resize'))
  };
}

test('moments scroll batches bursts, caches cover geometry and writes only on threshold changes', async () => {
  const f = await momentsScrollFixture({ top: 252 });
  const dispose = f.mount();
  f.tick();
  assert.equal(f.state.scrolled, false);
  const before = { ...f.counts };
  assert.deepEqual(before, { queries: 1, heights: 1, positions: 1, writes: 0 });
  f.scroll(253, 100);
  assert.equal(f.frames.size, 1);
  assert.deepEqual(f.counts, before);
  f.tick();
  assert.equal(f.state.scrolled, true);
  f.scroll(400, 100);
  f.tick();
  assert.deepEqual(f.counts, { ...before, positions: before.positions + 2, writes: before.writes + 1 });
  f.state.height = 448;
  f.observers[0].notify();
  f.observers[0].notify();
  f.scroll(400);
  f.tick();
  assert.equal(f.counts.heights, before.heights + 1);
  assert.equal(f.state.scrolled, false);
  dispose();
});

test('moments handles missing and initially hidden covers, including without ResizeObserver', async () => {
  const missing = await momentsScrollFixture({ height: null, top: 201 });
  const cleanup = missing.mount();
  for (let i = 0; i < 25; i++) missing.tick();
  assert.equal(missing.frames.size, 0);
  assert.equal(missing.state.scrolled, true);
  missing.scroll(200);
  missing.tick();
  assert.equal(missing.state.scrolled, false);
  cleanup();

  const delayed = await momentsScrollFixture({ height: null, top: 201 });
  const stop = delayed.mount();
  delayed.state.height = 300;
  delayed.tick();
  assert.equal(delayed.state.scrolled, false);
  assert.equal(delayed.frames.size, 0);
  assert.equal(delayed.counts.heights, 1);
  stop();

  for (const observe of [true, false]) {
    const f = await momentsScrollFixture({ observe, height: 0, top: 150 });
    const dispose = f.mount();
    f.tick();
    assert.equal(f.state.scrolled, false);
    f.state.height = 190;
    if (observe) f.observers[0].notify();
    f.tick();
    assert.equal(f.state.scrolled, true);
    f.state.height = 198;
    if (observe) f.observers[0].notify();
    else f.resize();
    f.tick();
    assert.equal(f.state.scrolled, false);
    dispose();
    f.resize();
    assert.equal(f.frames.size, 0);
  }
});

test('moments remount owns pending frames and observers across feed, detail and disconnect', async () => {
  const f = await momentsScrollFixture({ height: 0 });
  const oldDispose = f.mount();
  f.scroll(10);
  const staleFrame = [...f.frames.values()][0];
  f.state.height = 300;
  f.state.top = 260;
  const dispose = f.mount();
  f.tick();
  assert.equal(f.state.scrolled, true);
  assert.equal(f.observers[0].active, false);
  const before = { ...f.counts };
  f.state.top = 0;
  oldDispose();
  staleFrame();
  f.observers[0].notify();
  assert.deepEqual(f.counts, before);
  assert.equal(f.frames.size, 0);
  f.scroll(0);
  f.tick();
  assert.equal(f.state.scrolled, false);
  f.scroll(300);
  f.tick();
  f.state.feed = false;
  const detailDispose = f.mount();
  assert.equal(f.state.scrolled, false);
  f.scroll(300);
  assert.equal(f.frames.size, 0);
  f.state.feed = true;
  const latest = f.mount();
  f.tick();
  detailDispose();
  dispose();
  assert.equal(f.state.scrolled, true);
  f.scroll(0);
  f.body.isConnected = false;
  const reads = f.counts.positions;
  f.tick();
  assert.equal(f.counts.positions, reads);
  assert.equal(f.observers.at(-1).active, false);
  latest();
  f.scroll(300);
  assert.equal(f.frames.size, 0);
});

test('moments cleanup cancels initial cover polling and ignores late callbacks', async () => {
  const f = await momentsScrollFixture({ observe: false, height: 0 });
  const dispose = f.mount();
  const [late] = f.frames.values();
  dispose();
  assert.equal(f.frames.size, 0);
  const before = { ...f.counts };
  late();
  f.scroll(300);
  f.resize();
  assert.deepEqual(f.counts, before);
  assert.equal(f.frames.size, 0);
});
