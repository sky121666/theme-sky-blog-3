import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  computeRimThickness,
  initRefractionPool,
  isChromiumDesktopForRefraction
} from '../src/design-system/materials/refraction-pool.ts';
import {
  buildChromaticRimFilterMarkup,
  buildSuperellipseDisplacementPixels,
  computeSlabOffset
} from '../src/design-system/materials/refraction-map.ts';
import { evaluateTrimmedBackdropGrid, sampleWallpaperOptics, syncAdaptiveGlassSurfaces } from '../src/design-system/materials/wallpaper-optics.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function stubGlobal(t, name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete globalThis[name];
  });
}

function fakeStyle() {
  const values = new Map();
  return {
    setProperty: (key, value) => values.set(key, value),
    getPropertyValue: key => values.get(key) ?? '',
    removeProperty: key => values.delete(key)
  };
}

const flushTasks = () => new Promise(resolve => { setTimeout(resolve, 0); });
async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (predicate()) return;
    await flushTasks();
  }
  assert.fail(`timed out waiting for ${label}`);
}

test('010 thick-slab rim lens skips <32px surfaces, clamps rim to [4, 44], and folds inward monotonically', () => {
  assert.equal(computeRimThickness(28, 120), 0, 'surfaces under 32px must skip lens');
  assert.equal(computeRimThickness(120, 28), 0);
  assert.equal(computeRimThickness(32, 32), 32 / 3.5);
  assert.equal(computeRimThickness(400, 300), 44, 'rim capped at 44px');
  assert.ok(computeSlabOffset(0, 20) > computeSlabOffset(5, 20));
  assert.ok(computeSlabOffset(5, 20) > computeSlabOffset(15, 20));
  assert.equal(computeSlabOffset(20, 20), 0, 'interior beyond rim must stay flat');
  assert.equal(computeSlabOffset(30, 20), 0);
});

test('superellipse displacement map keeps flat (128,128) interior and encodes opposite inward bends on edges', () => {
  const { pixels, maxOffset } = buildSuperellipseDisplacementPixels(40, 40, 10, 8, true);
  assert.ok(maxOffset > 0);
  // Exact center (20, 20) must be flat (128, 128)
  const centerIdx = (20 * 40 + 20) * 4;
  assert.equal(pixels[centerIdx], 128);
  assert.equal(pixels[centerIdx + 1], 128);
  assert.equal(pixels[centerIdx + 3], 255);
  // Left edge (0, 20) bends rightward (R > 128); right edge (39, 20) bends leftward (R < 128)
  const leftIdx = (20 * 40 + 0) * 4;
  const rightIdx = (20 * 40 + 39) * 4;
  assert.ok(pixels[leftIdx] > 128, `left edge R=${pixels[leftIdx]} should bend inward (>128)`);
  assert.ok(pixels[rightIdx] < 128, `right edge R=${pixels[rightIdx]} should bend inward (<128)`);
  // Top edge (20, 0) bends downward (G > 128); bottom edge (20, 39) bends upward (G < 128)
  const topIdx = (0 * 40 + 20) * 4;
  const bottomIdx = (39 * 40 + 20) * 4;
  assert.ok(pixels[topIdx + 1] > 128);
  assert.ok(pixels[bottomIdx + 1] < 128);
});

test('3-pass RGB chromatic rim SVG filter separates R/G/B with screen blends and rejects Firefox', () => {
  const svg = buildChromaticRimFilterMarkup('sky-lg-rim-9', 'data:image/png;base64,AA==', 18, 16);
  assert.match(svg, /id="sky-lg-rim-9"/);
  assert.match(svg, /<feImage\b/);
  assert.equal((svg.match(/<feDisplacementMap\b/g) || []).length, 3, 'expected 3 RGB displacement passes');
  assert.equal((svg.match(/mode="screen"/g) || []).length, 2, 'expected screen blends to recombine R+G+B');

  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0',
    maxTouchPoints: 0,
    innerWidth: 1440,
    supportsBackdropUrl: true
  }), false, 'Firefox must always be skipped even if CSS.supports reports true');
  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 Chrome/136.0.0.0 Safari/537.36',
    maxTouchPoints: 0,
    innerWidth: 1440,
    supportsBackdropUrl: false
  }), false, 'must respect CSS.supports(backdrop-filter, url(#a)) === false');
});

test('5×3 trimmed backdrop grid drops 2 darkest & 2 brightest points and applies ±0.05 hysteresis', () => {
  // 11 mid-light points (~0.70), plus 2 pure black and 2 pure white outliers -> outliers MUST be dropped
  const mid = { r: 179, g: 179, b: 179 };
  const samples = [
    { r: 0, g: 0, b: 0 },
    { r: 2, g: 2, b: 2 },
    ...Array.from({ length: 11 }, () => mid),
    { r: 255, g: 255, b: 255 },
    { r: 254, g: 254, b: 254 }
  ];
  const res = evaluateTrimmedBackdropGrid(samples, null, false);
  assert.ok(Math.abs(res.luma - 179 / 255) < 0.01, `expected trimmed luma ~0.702, got ${res.luma}`);
  assert.equal(res.ink, 'dark');
  assert.ok(res.texture > 0.95);
  assert.ok(res.density >= 0 && res.density <= 1);
  assert.ok(res.satKeep >= 0.45 && res.satKeep <= 1);

  // Hysteresis band [0.45, 0.55]: luma = 0.48 keeps prevInk='dark' instead of flickering to 'light'
  const nearMid = Array.from({ length: 15 }, () => ({ r: 122, g: 122, b: 122 }));
  assert.equal(evaluateTrimmedBackdropGrid(nearMid, 'dark', false).ink, 'dark');
  assert.equal(evaluateTrimmedBackdropGrid(nearMid, 'light', false).ink, 'light');
  // Dark mode always outputs light ink regardless of bright samples
  assert.equal(evaluateTrimmedBackdropGrid(samples, 'dark', true).ink, 'light');
  // High chroma lowers satKeep but floors at 0.45
  const neon = Array.from({ length: 15 }, () => ({ r: 255, g: 0, b: 0 }));
  assert.equal(evaluateTrimmedBackdropGrid(neon, null, false).satKeep, 0.45);
});

test('liquid-glass.css puts SVG url() LAST in backdrop-filter, supports forced-colors, and registers dual tint @property', () => {
  const css = read('src/design-system/materials/liquid-glass.css');
  assert.match(css, /backdrop-filter:\s*var\(--_glass-filter\)\s+var\(--sky-refract-filter/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/);
  const props = read('src/design-system/tokens/properties.css');
  for (const token of ['--sky-glass-tint-light', '--sky-glass-tint-dark', '--sky-glass-tint-scale', '--sky-glass-density', '--sky-glass-sat-keep']) {
    assert.ok(props.includes(`@property ${token}`), `missing @property ${token}`);
  }
  // Dock glass must NOT override refraction with backdrop-filter: ... !important or will-change
  const dockCss = read('src/shell/desktop-shell/styles/desktop/dock.css');
  assert.doesNotMatch(dockCss, /backdrop-filter:[^;]*!important/);
  assert.doesNotMatch(dockCss, /will-change:\s*backdrop-filter/);
});

test('Dock coalesces bar hits, reuses its lens, and stops on leave, drag, preference changes and teardown', async (t) => {
  const host = new EventTarget();
  const glass = {
    isConnected: true, parentElement: host, dataset: {}, style: fakeStyle(),
    matches: selector => selector.includes('.dock-container > .dock-glass'),
    getBoundingClientRect() { assert.fail('hover must never measure the animated Dock'); }
  };
  let resize;
  const watched = new Set();
  stubGlobal(t, 'ResizeObserver', class {
    constructor(callback) { resize = callback; }
    observe(el) { watched.add(el); }
    unobserve(el) { watched.delete(el); }
    disconnect() { watched.clear(); }
  });
  const motion = Object.assign(new EventTarget(), { matches: false });
  const frames = new Map();
  let frame = 0;
  const win = Object.assign(new EventTarget(), {
    matchMedia: query => {
      for (const pref of ['prefers-reduced-motion', 'prefers-reduced-transparency', 'prefers-contrast', 'forced-colors', 'pointer: coarse']) {
        assert.ok(query.includes(pref));
      }
      return motion;
    },
    getComputedStyle: () => ({ borderTopLeftRadius: '22px', willChange: 'auto' }),
    requestAnimationFrame: callback => { frames.set(++frame, callback); return frame; },
    cancelAnimationFrame: id => frames.delete(id)
  });
  const flush = () => {
    assert.equal(frames.size, 1);
    const callback = frames.get(frame);
    frames.clear();
    callback();
    assert.equal(frames.size, 0, 'no idle frame loop');
  };
  const nodes = new Set();
  const lensCount = () => [...nodes].filter(node => node.dataset.skyRefractSurface).length;
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    documentElement: { dataset: { glassRefraction: 'true' } },
    body: { appendChild: node => nodes.add(node) },
    querySelectorAll: selector => selector === '.surface-liquid-glass--refract' ? [glass] : [],
    createElementNS: () => ({
      dataset: {}, style: {}, setAttribute() {}, querySelector() { return null; },
      remove() { nodes.delete(this); }
    }),
    createElement: () => ({
      getContext: () => ({
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {}
      }),
      toDataURL: () => 'data:image/png;base64,AA=='
    })
  });
  const pool = initRefractionPool({
    doc, env: { userAgent: 'Chrome/136.0', maxTouchPoints: 0, innerWidth: 1280, supportsBackdropUrl: true }
  });
  t.after(() => pool.destroy());
  const move = (clientX, pointerType = 'mouse', buttons = 0) =>
    host.dispatchEvent(Object.assign(new Event('pointermove'), { clientX, pointerType, buttons }));
  const checkIdle = () => {
    assert.equal(frames.size, 0);
    assert.equal(watched.size, 0);
    assert.equal(glass.dataset.rimActive, undefined);
    assert.equal(glass.style.getPropertyValue('--sky-rim-client-x'), '');
  };
  move(150, 'touch');
  move(180, 'mouse', 1);
  checkIdle();
  move(200);
  move(340);
  flush();
  assert.equal(glass.style.getPropertyValue('--sky-rim-client-x'), '340px');
  assert.equal(glass.dataset.rimActive, 'true');
  assert.ok(watched.has(glass));
  const box = { target: glass, borderBoxSize: [{ inlineSize: 430, blockSize: 60 }] };
  resize([{ target: glass, borderBoxSize: [{ inlineSize: 430, blockSize: 31.9 }] }]);
  await flushTasks();
  assert.equal(glass.dataset.refractReady, undefined);
  // The first lens use starts the on-demand chunk. A resize in the same turn
  // must replace the pending record instead of appending the stale 200×200 lens.
  resize([{ target: glass, borderBoxSize: [{ inlineSize: 200, blockSize: 200 }] }]);
  resize([box]);
  await waitFor(() => glass.style.getPropertyValue('--sky-refract-filter') !== '', 'first refraction lens');
  assert.equal(lensCount(), 1, 'only the latest pending lens may append its svg');
  const filter = glass.style.getPropertyValue('--sky-refract-filter');
  assert.match(filter, /^url\(#sky-lg-rim-/);
  move(340);
  assert.equal(frames.size, 0);
  move(380);
  host.dispatchEvent(new Event('pointerleave'));
  checkIdle();
  move(400);
  flush();
  resize([box]);
  assert.equal(glass.style.getPropertyValue('--sky-refract-filter'), filter);
  // A map image that never decodes must leave the plain CSS glass and no dead svg.
  stubGlobal(t, 'Image', class {
    set src(_) { queueMicrotask(() => this.onerror?.()); }
    decode() { return Promise.resolve(); }
  });
  resize([{ target: glass, borderBoxSize: [{ inlineSize: 512, blockSize: 64 }] }]);
  await flushTasks();
  await flushTasks();
  assert.equal(glass.style.getPropertyValue('--sky-refract-filter'), '', 'failed decode must not publish a half-built filter');
  assert.equal(glass.dataset.refractReady, undefined);
  assert.equal(lensCount(), 0, 'failed decode must not append its svg');
  pool.setWindowInteracting(true);
  pool.setWindowInteracting(true);
  pool.setWindowInteracting(false);
  move(420);
  checkIdle();
  pool.setWindowInteracting(false);
  for (const [target, type] of [[host, 'pointercancel'], [host, 'pointerdown'], [win, 'blur'], [doc, 'visibilitychange']]) {
    move(425);
    flush();
    target.dispatchEvent(new Event(type));
    checkIdle();
  }
  move(430);
  motion.matches = true;
  motion.dispatchEvent(new Event('change'));
  move(440);
  checkIdle();
  assert.equal(nodes.size, 0);
  motion.matches = false;
  motion.dispatchEvent(new Event('change'));
  move(450);
  flush();
  resize([box]);
  pool.destroy();
  await flushTasks();
  move(470);
  checkIdle();
  assert.equal(nodes.size, 0);
  assert.equal(glass.style.getPropertyValue('--sky-refract-filter'), '', 'teardown must release the lens style');
  assert.equal(glass.dataset.refractReady, undefined, 'late decode must not restore a released filter');
});

test('a missing refraction chunk degrades silently, never appends a lens and is not retried in a loop', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-refraction-offline-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(
    path.join(root, 'src/design-system/materials/refraction-pool.ts'),
    path.join(dir, 'refraction-pool.ts')
  );
  const { initRefractionPool: initOfflinePool } = await import(pathToFileURL(path.join(dir, 'refraction-pool.ts')).href);

  const nodes = new Set();
  const lensNodes = () => [...nodes].filter(node => node.dataset.skyRefractSurface).length;
  const glass = {
    isConnected: true, dataset: {}, style: fakeStyle(), matches: () => false,
    getBoundingClientRect() { assert.fail('a shrinking lens must never read layout'); }
  };
  let resize;
  stubGlobal(t, 'ResizeObserver', class {
    constructor(callback) { resize = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const motion = Object.assign(new EventTarget(), { matches: false });
  const win = Object.assign(new EventTarget(), {
    matchMedia: () => motion,
    getComputedStyle: () => ({ borderTopLeftRadius: '22px', willChange: 'auto' })
  });
  const doc = Object.assign(new EventTarget(), {
    defaultView: win,
    documentElement: { dataset: { glassRefraction: 'true' } },
    body: { appendChild: node => nodes.add(node) },
    querySelectorAll: () => [glass],
    createElementNS: () => ({ dataset: {}, style: {}, setAttribute() {}, remove() { nodes.delete(this); } }),
    createElement: () => ({ getContext: () => null })
  });
  const pool = initOfflinePool({
    doc, env: { userAgent: 'Chrome/136.0', maxTouchPoints: 0, innerWidth: 1280, supportsBackdropUrl: true }
  });
  t.after(() => pool.destroy());
  const box = { target: glass, borderBoxSize: [{ inlineSize: 430, blockSize: 60 }] };
  resize([box]);
  await flushTasks();
  await flushTasks();
  assert.equal(glass.style.getPropertyValue('--sky-refract-filter'), '', 'a failed chunk must not fake a lens');
  assert.equal(glass.dataset.refractReady, undefined);
  assert.equal(lensNodes(), 0, 'a failed chunk must not append its svg');
  resize([box]);
  await flushTasks();
  assert.equal(lensNodes(), 0, 'repeat sync must not resurrect a failed chunk');
  assert.equal(glass.dataset.refractReady, undefined);
});

test('the refraction chunk is fetched only for an enabled desktop Chromium lens', async (t) => {
  const source = fs.readFileSync(path.join(root, 'src/design-system/materials/refraction-pool.ts'), 'utf8');
  const setup = async (dataset, env, reduced = false) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sky-refraction-gate-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'refraction-pool.ts'), source);
    fs.writeFileSync(path.join(dir, 'refraction-map.ts'), `
globalThis.__skyRefractionLoads = (globalThis.__skyRefractionLoads || 0) + 1;
export function computeSlabOffset() { return 0; }
export function createDisplacementMap() { return null; }
export function buildChromaticRimFilterMarkup() { return '<defs />'; }
`);
    const { initRefractionPool: init } = await import(pathToFileURL(path.join(dir, 'refraction-pool.ts')).href);
    let resize;
    const previousObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      value: class {
        constructor(callback) { resize = callback; }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    });
    t.after(() => {
      if (previousObserver) Object.defineProperty(globalThis, 'ResizeObserver', previousObserver);
      else delete globalThis.ResizeObserver;
    });
    const motion = Object.assign(new EventTarget(), { matches: reduced });
    const glass = { isConnected: true, dataset: {}, style: fakeStyle(), matches: () => false };
    const doc = Object.assign(new EventTarget(), {
      defaultView: Object.assign(new EventTarget(), {
        matchMedia: () => motion,
        getComputedStyle: () => ({ borderTopLeftRadius: '22px', willChange: 'auto' })
      }),
      documentElement: { dataset },
      body: { appendChild() {} },
      querySelectorAll: () => [glass],
      createElementNS: () => ({ dataset: {}, style: {}, setAttribute() {}, remove() {} }),
      createElement: () => ({ getContext: () => null })
    });
    const pool = init({ doc, env });
    t.after(() => pool.destroy());
    globalThis.__skyRefractionLoads = 0;
    resize([{ target: glass, borderBoxSize: [{ inlineSize: 430, blockSize: 60 }] }]);
    await flushTasks();
    await flushTasks();
    return globalThis.__skyRefractionLoads;
  };
  const desktop = { userAgent: 'Chrome/136.0', maxTouchPoints: 0, innerWidth: 1280, supportsBackdropUrl: true };
  assert.equal(await setup({ glassRefraction: 'true' }, desktop), 1, 'enabled desktop Chromium may fetch the lens chunk');
  assert.equal(await setup({ glassRefraction: 'true' }, {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    maxTouchPoints: 5, innerWidth: 390
  }), 0, 'touch phones must not fetch the lens chunk');
  assert.equal(await setup({ glassRefraction: 'true' }, {
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
    maxTouchPoints: 0, innerWidth: 1440
  }), 0, 'WebKit must not fetch the lens chunk');
  assert.equal(await setup({ glassRefraction: 'true' }, desktop, true), 0, 'reduced motion must not fetch the lens chunk');
  assert.equal(await setup({ glassRefraction: 'false' }, desktop), 0, 'disabled refraction must not fetch the lens chunk');
});

test('Dock uses the visible center/cover crop and restores matched pixels after wallpaper switches', async (t) => {
  const requests = new Map();
  const glass = {
    dataset: { glassAdaptive: 'dock' }, style: fakeStyle(),
    getBoundingClientRect: () => ({ left: 400, top: 520, width: 400, height: 60 })
  };
  const root = { dataset: {}, style: fakeStyle(), getAttribute: () => null };
  stubGlobal(t, 'document', { documentElement: root, querySelectorAll: () => [glass] });
  stubGlobal(t, 'window', { innerWidth: 1200, innerHeight: 600 });
  stubGlobal(t, 'Image', class {
    naturalWidth = 400;
    naturalHeight = 1600;
    set src(url) { this.url = url; requests.set(url, this); }
  });
  stubGlobal(t, 'OffscreenCanvas', class {
    getContext() { return this; }
    drawImage(img) { this.image = img; }
    getImageData(_x, _y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      if (this.image.url === 'strip') data.fill(255, 4 * w * 20, 4 * w * 34);
      return { data };
    }
  });
  const old = sampleWallpaperOptics('slow');
  const first = sampleWallpaperOptics('strip');
  requests.get('strip').onload();
  await first;
  const luma = () => glass.style.getPropertyValue('--sky-glass-luma');
  assert.equal(luma(), '1', 'the bottom of the viewport still intersects the bright middle of a portrait image');
  assert.equal(glass.dataset.glassInk, 'dark');
  assert.match(glass.style.getPropertyValue('--sky-glass-density'), /var\(--dock-opacity,/);
  requests.get('slow').onerror();
  await old;
  assert.equal(luma(), '1', 'a late failure cannot clear the current grid');
  const second = sampleWallpaperOptics('night');
  requests.get('night').onload();
  await second;
  assert.equal(luma(), '0');
  assert.equal(glass.dataset.glassInk, 'light');
  await sampleWallpaperOptics('strip');
  assert.equal(luma(), '1', 'cached luma and cached grid must belong to the same image');
  await sampleWallpaperOptics('');
  assert.equal(luma(), '0.45');
  document.body = { style: { backgroundColor: 'rgb(0, 0, 0)' } };
  syncAdaptiveGlassSurfaces();
  assert.equal(luma(), '0');
  assert.equal(root.dataset.wallpaperTone, 'dark');
  document.body.style.backgroundColor = 'rgb(255, 255, 255)';
  syncAdaptiveGlassSurfaces();
  assert.equal(luma(), '1');
  assert.equal(root.dataset.wallpaperTone, 'light');
});

function countedStyle(stats) {
  const values = new Map();
  return {
    getPropertyValue: key => values.get(key) ?? '',
    setProperty: (key, value) => {
      stats.style += 1;
      values.set(key, value);
    }
  };
}

test('repeated glass sync writes nothing twice and zero-size hidden surfaces never vote', async (t) => {
  const stats = { style: 0, dataset: 0, stored: 0 };
  const requests = new Map();
  const hiddenRect = { left: 0, top: 0, width: 0, height: 0 };
  const surface = (id, row, rect) => ({
    dataset: new Proxy({ glassAdaptive: id, glassRow: row }, {
      set(target, prop, value) {
        stats.dataset += 1;
        target[prop] = value;
        return true;
      }
    }),
    style: countedStyle(stats),
    getBoundingClientRect: () => rect()
  });
  // Top quarter of the buffer is black, everything below it is white.
  const dark = surface('dock', 'bar', () => ({ left: 0, top: 0, width: 1200, height: 60 }));
  const bright = surface('menubar', 'bar', () => ({ left: 0, top: 540, width: 1200, height: 60 }));
  const hidden = surface('drawer', 'bar', () => hiddenRect);
  const surfaces = [dark, bright, hidden];
  let store = null;
  stubGlobal(t, 'document', {
    documentElement: { dataset: {}, style: fakeStyle(), getAttribute: () => null },
    querySelectorAll: () => surfaces
  });
  stubGlobal(t, 'window', { innerWidth: 1200, innerHeight: 600 });
  stubGlobal(t, 'localStorage', {
    getItem: () => store,
    setItem: (_key, value) => {
      stats.stored += 1;
      store = value;
    }
  });
  stubGlobal(t, 'Image', class {
    naturalWidth = 400;
    naturalHeight = 1600;
    set src(url) { this.url = url; requests.set(url, this); }
  });
  stubGlobal(t, 'OffscreenCanvas', class {
    getContext() { return this; }
    drawImage(img) { this.image = img; }
    getImageData(_x, _y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y += 1) {
        const value = y <= 24 ? 0 : 255;
        for (let x = 0; x < w; x += 1) data.fill(value, (y * w + x) * 4, (y * w + x) * 4 + 3);
      }
      return { data };
    }
  });

  const pending = sampleWallpaperOptics('half');
  requests.get('half').onload();
  await pending;
  for (const el of surfaces) assert.equal(el.dataset.glassInk, 'dark', 'hidden zero-size surface must not drag the row to light ink');
  assert.equal(hidden.style.getPropertyValue('--sky-glass-luma'), '0.45');

  stats.style = 0;
  stats.dataset = 0;
  stats.stored = 0;
  syncAdaptiveGlassSurfaces();
  assert.deepEqual(stats, { style: 0, dataset: 0, stored: 0 }, 'an unchanged sync must not rewrite ink, tone, styles or the stored map');

  hiddenRect.width = 1200;
  hiddenRect.height = 60;
  hiddenRect.top = 540;
  stats.style = 0;
  stats.stored = 0;
  syncAdaptiveGlassSurfaces();
  assert.equal(hidden.style.getPropertyValue('--sky-glass-luma'), '1', 'a restored surface must pick up its live samples again');
  assert.equal(hidden.dataset.glassInk, 'dark');
  assert.ok(stats.style > 0, 'changed values must still be written');
  assert.equal(stats.stored, 0, 'an unchanged ink map must not be persisted again');
});

test('stale wallpaper decode stops before drawing and keeps A→B→A stable', async (t) => {
  const requests = new Map();
  const draws = [];
  let created = 0;
  const glass = {
    dataset: { glassAdaptive: 'dock' }, style: fakeStyle(),
    getBoundingClientRect: () => ({ left: 400, top: 520, width: 400, height: 60 })
  };
  const root = { dataset: {}, style: fakeStyle(), getAttribute: () => null };
  stubGlobal(t, 'document', { documentElement: root, querySelectorAll: () => [glass] });
  stubGlobal(t, 'window', { innerWidth: 1200, innerHeight: 600 });
  stubGlobal(t, 'Image', class {
    naturalWidth = 400;
    naturalHeight = 1600;
    constructor() { created += 1; }
    set src(url) { this.url = url; requests.set(url, this); }
  });
  stubGlobal(t, 'OffscreenCanvas', class {
    getContext() { return this; }
    drawImage(img) { draws.push(img.url); this.image = img; }
    getImageData(_x, _y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      data.fill(this.image.url === 'bright' ? 255 : 0);
      return { data };
    }
  });
  const luma = () => glass.style.getPropertyValue('--sky-glass-luma');

  const slow = sampleWallpaperOptics('dark');
  const fast = sampleWallpaperOptics('bright');
  requests.get('bright').onload();
  await fast;
  assert.equal(luma(), '1');
  assert.equal(root.dataset.wallpaperTone, 'light');

  const createdBeforeStale = created;
  requests.get('dark').onload();
  await slow;
  assert.deepEqual(draws, ['bright'], 'an expired decode must stop before canvas draw / getImageData');
  assert.equal(luma(), '1', 'an expired decode must not replace the live grid');
  assert.equal(root.dataset.wallpaperTone, 'light');

  const again = sampleWallpaperOptics('dark');
  assert.equal(created, createdBeforeStale + 1, 'the skipped grid was not cached, so A decodes again');
  requests.get('dark').onload();
  await again;
  assert.equal(luma(), '0');
  assert.equal(root.dataset.wallpaperTone, 'dark');

  const drawsBeforeCached = draws.length;
  const createdBeforeCached = created;
  await sampleWallpaperOptics('bright');
  assert.equal(luma(), '1', 'A→B→A must reuse the cached B grid');
  assert.equal(created, createdBeforeCached, 'a cached URL must not decode again');
  assert.equal(draws.length, drawsBeforeCached, 'a cached URL must not redraw');
});

test('fallback sync leaves unchanged wallpaper tone and glass styles untouched', async (t) => {
  const stats = { style: 0, tone: 0 };
  const glass = {
    dataset: { glassAdaptive: 'dock' }, style: countedStyle(stats),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 60 })
  };
  const root = { style: countedStyle(stats), getAttribute: () => null };
  root.dataset = new Proxy({}, {
    set(target, prop, value) {
      if (prop === 'wallpaperTone') stats.tone += 1;
      target[prop] = value;
      return true;
    }
  });
  stubGlobal(t, 'document', {
    documentElement: root,
    body: { style: { backgroundColor: 'rgb(0, 0, 0)' } },
    querySelectorAll: () => [glass]
  });
  stubGlobal(t, 'window', { innerWidth: 1200, innerHeight: 600 });

  await sampleWallpaperOptics('');
  assert.equal(root.dataset.wallpaperTone, 'dark');
  stats.style = 0;
  stats.tone = 0;
  syncAdaptiveGlassSurfaces();
  syncAdaptiveGlassSurfaces();
  assert.deepEqual(stats, { style: 0, tone: 0 }, 'unchanged fallback values must not be rewritten');

  document.body.style.backgroundColor = 'rgb(255, 255, 255)';
  syncAdaptiveGlassSurfaces();
  assert.equal(root.dataset.wallpaperTone, 'light');
  assert.equal(stats.tone, 1, 'a real tone change must still write once');
  syncAdaptiveGlassSurfaces();
  assert.equal(stats.tone, 1, 'a repeated sync must not rewrite the same tone');
});

test('built-in optics resolves one same-origin CSS background and keeps the measured fallback', async (t) => {
  const { presetWallpaperUrl } = await import('../src/design-system/materials/wallpaper-optics.ts');
  const origin = 'https://example.test';
  const path = '/themes/theme-sky-blog-3/assets/images/wallpapers/tahoe-blue.webp';
  const url = presetWallpaperUrl(`url("${path}")`, origin);
  assert.equal(url, origin + path);
  assert.equal(presetWallpaperUrl('url("https://other.test/image.webp")', origin), '');
  assert.equal(presetWallpaperUrl('none', origin), '');
  const previous = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle, Image: globalThis.Image };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.document = { body: { style: {} } };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '0.427304' });
  let requested;
  globalThis.Image = class { set src(value) { requested = value; this.onerror(); } };
  assert.equal((await sampleWallpaperOptics(url, true)).luma, 0.427);
  assert.equal(requested, url);
});
