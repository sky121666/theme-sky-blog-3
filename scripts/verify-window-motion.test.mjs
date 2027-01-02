import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { morphRectToWindow, playWindowMotion } from '../src/core/motion/continuity.ts';
import { registerWindowManager } from '../src/shell/desktop-shell/runtime/desktop/window-manager.js';
import { registerWindowComponents, runGenieAnimation } from '../src/shell/desktop-shell/runtime/desktop/window.js';
import { captureLaunchOrigin, moveLauncherFocus, presentWindowVisit } from '../src/shell/desktop-shell/runtime/desktop/window-visit.js';

const originalGlobals = Object.fromEntries(
  ['window', 'document', 'localStorage', 'requestAnimationFrame'].map((key) => [key, globalThis[key]])
);
afterEach(() => Object.assign(globalThis, originalGlobals));

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

// Only the browser's layout and WAAPI clock are controlled. The store and Genie
// implementation run together, including abort listeners and ghost cleanup.
function fixture({ reducedMotion = false, dockPresent = true } = {}) {
  const frames = [];
  const ghosts = new Set();
  const animations = [];
  const titlebar = { style: {} };
  const winEl = {
    isConnected: true,
    style: { visibility: 'visible', opacity: '1', pointerEvents: 'auto' },
    querySelector: () => titlebar,
    getBoundingClientRect: () => ({ left: 120, top: 80, width: 900, height: 600 })
  };
  const dockIcon = {
    style: {},
    querySelector: () => null,
    getBoundingClientRect: () => ({ left: 700, top: 850, width: 48, height: 48 })
  };
  const persisted = [];
  globalThis.document = {
    title: '测试窗口',
    head: { querySelector: () => null },
    body: { dataset: {}, classList: { remove() {} }, appendChild: (element) => ghosts.add(element) },
    activeElement: null,
    querySelector: (selector) => selector === '[data-window-surface]' ? winEl
      : selector === '#minimized-dock-icon' && dockPresent ? dockIcon : null,
    getElementById: () => dockPresent ? dockIcon : null,
    createElement: () => ({
      style: {},
      children: [],
      appendChild(child) { this.children.push(child); },
      querySelector() { return this.children[0] || null; },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
      remove() { ghosts.delete(this); },
      animate(keyframes, options) {
        const animation = {
          element: this,
          keyframes,
          options,
          currentTime: 0,
          cancelled: false,
          effect: { getComputedTiming: () => ({ progress: animation.currentTime / options.duration }) },
          cancel() { this.cancelled = true; this.oncancel?.(); }
        };
        animations.push(animation);
        return animation;
      }
    })
  };
  globalThis.window = {
    innerWidth: 1440,
    location: { pathname: '/archives', href: 'https://example.com/archives', origin: 'https://example.com' },
    matchMedia: () => ({ matches: reducedMotion }),
    getComputedStyle: (element) => ({ ...element.style, transform: element.currentTransform || 'none' }),
    setTimeout,
    clearTimeout
  };
  globalThis.localStorage = {
    getItem: () => null,
    setItem(_key, value) { persisted.push(JSON.parse(value)); }
  };
  globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  const stores = new Map();
  registerWindowManager({
    data() {},
    store(name, value) { if (value) stores.set(name, value); return stores.get(name); },
    nextTick(callback) { callback?.(); }
  });
  const manager = stores.get('windowManager');
  manager.show = true;
  return {
    manager, winEl, dockIcon, titlebar, ghosts, animations, persisted,
    paint() { while (frames.length) frames.shift()(); },
    sampleMotion() {
      const [wrapper, inner] = animations.slice(-2);
      wrapper.currentTime = wrapper.options.duration / 4;
      inner.currentTime = inner.options.duration / 4;
      wrapper.element.currentTransform = 'matrix(1, 0, 0, 1, 0, 160)';
      inner.element.currentTransform = 'matrix(0.8, 0, 0, 0.8, 40, 0)';
    },
    finish() { animations.at(-1).onfinish?.(); }
  };
}

async function startMinimize(f) {
  const pending = f.manager.minimize();
  f.paint();
  await settle();
  return { pending };
}

test('a launcher measures its graphic before the swap and the new window only after reveal', async () => {
  const { winEl, dockIcon, manager, paint, animations, finish } = fixture();
  const launcher = { querySelector: () => dockIcon };
  const origin = captureLaunchOrigin({ closest: () => launcher });
  assert.deepEqual(origin, dockIcon.getBoundingClientRect());
  assert.equal(captureLaunchOrigin({ closest: () => null }), null);
  const layer = { style: { display: 'none' } };
  winEl.closest = () => layer;
  winEl.querySelector = () => null;
  winEl.animate = document.createElement().animate;
  const read = winEl.getBoundingClientRect;
  winEl.getBoundingClientRect = () => {
    assert.notEqual(layer.style.display, 'none');
    return read();
  };
  const changes = [];
  const pool = { setWindowInteracting: value => changes.push(value) };
  const start = signal => presentWindowVisit(manager, { signal }, { animate: true, origin }, pool);
  const old = new AbortController();
  start(old.signal);
  old.abort();
  start(new AbortController().signal);
  manager.invalidateAnimation();
  start(new AbortController().signal);
  paint();
  await settle();
  assert.equal(animations.length, 0);
  layer.style.display = '';
  paint();
  assert.equal(animations.length, 1);
  assert.match(animations[0].keyframes[0].transform, /scale\(0\.08, 0\.08\)/);
  finish();
  assert.deepEqual(changes, [true, false]);
});

test('visible history visits reverse direction without replaying shared or reduced motion', () => {
  for (const reducedMotion of [false, true]) {
    const { manager, winEl, animations } = fixture({ reducedMotion });
    const pane = document.createElement();
    winEl.closest = () => null;
    winEl.querySelector = selector => selector === '[data-window-content-root]' ? pane : null;
    const detail = { scope: 'content', fromUrl: 'https://test.local/a', toUrl: 'https://test.local/b', signal: new AbortController().signal };
    const enter = (appId, backwards, animate = true) =>
      presentWindowVisit(manager, { ...detail, appId }, { animate, backwards });
    enter('photos', false);
    enter('docsme', true);
    enter('reader', true, false);
    assert.equal(animations.length, 0);
    enter('reader', false);
    enter('reader', true);
    assert.deepEqual(animations.map(a => a.keyframes[0].translate), reducedMotion ? [] : ['10px 0px', '-10px 0px']);
    if (!reducedMotion) assert.equal(animations[0].cancelled, true);
  }
});

test('an explorer title moves only to the matching live reader heading and relinquishes the next visit immediately', async () => {
  const { manager, winEl, animations } = fixture();
  window.innerHeight = 800;
  const pane = document.createElement();
  const reader = { dataset: { postName: 'entry' } };
  const heading = Object.assign(document.createElement(), {
    matches: selector => selector === 'h1.post-title',
    closest: selector => selector === '.post-reader-frame[data-post-name]' ? reader : null,
    textContent: '共享标题',
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ left: 420, top: 100, width: 300, height: 60, right: 720, bottom: 160 })
  });
  winEl.closest = () => null;
  winEl.contains = () => true;
  winEl.querySelector = selector => selector === '[data-window-content-root]' ? pane :
    selector === '[data-window-content-variant]' ? { querySelector: () => heading } : null;
  const page = new AbortController();
  const detail = { appId: 'reader', scope: 'content', signal: page.signal,
    fromUrl: 'https://example.com/archives', toUrl: 'https://example.com/posts/entry' };
  const postTitle = { key: 'entry', text: '共享标题', rect: { left: 170, top: 300, width: 100, height: 18 } };
  const enter = (feedback, extra = {}, appId = 'reader') =>
    presentWindowVisit(manager, { ...detail, appId }, { animate: true, signal: feedback.signal, postTitle, ...extra });
  const earlier = new AbortController();
  enter(earlier);
  assert.equal(animations.length, 1, 'the content pane should not animate under the shared heading');
  assert.equal(animations[0].element, heading);
  assert.equal(animations[0].keyframes[0].transform, 'translate3d(-350px, 179px, 0) scale(0.3)');
  earlier.abort();
  assert.equal(animations[0].cancelled, true);
  assert.equal(page.signal.aborted, false);
  enter(earlier);
  assert.equal(animations.length, 1, 'a cancelled visit cannot replay animation');
  const next = new AbortController();
  enter(next);
  animations[0].onfinish?.();
  await settle();
  assert.equal(animations[1].cancelled, false);
  next.abort();
  assert.equal(animations[1].cancelled, true);
  const last = new AbortController();
  for (const appId of ['photos', 'docsme']) enter(last, {}, appId);
  enter(last, { animate: false });
  window.matchMedia = () => ({ matches: true });
  enter(last);
  window.matchMedia = () => ({ matches: false });
  assert.equal(animations.length, 2);
  for (const extra of [
    { postTitle: { ...postTitle, key: 'another' } }, { postTitle: { ...postTitle, text: '旧标题' } },
    { postTitle: null }, { backwards: true }
  ]) {
    enter(last, extra);
    assert.equal(animations.at(-1).element, pane);
  }
  heading.checkVisibility = () => false;
  enter(last);
  assert.equal(animations.length, 7);
  assert.equal(animations.at(-1).element, pane);
  page.abort();
  assert.equal(animations.at(-1).cancelled, true);
});

test('arrow navigation follows the visible grid and leaves editing and modified keys alone', () => {
  const moved = [];
  const icon = (left, top, width = 60) => ({
    getBoundingClientRect: () => ({ left, top, width, height: 60 }),
    focus() { moved.push([left, top]); }
  });
  const current = icon(20, 40);
  const group = { querySelectorAll: () => [icon(80, 200), icon(70, 40, 0), current, icon(150, 40)] };
  let editing = false;
  current.closest = selector => selector.includes('[inert]') ? editing : group;
  current.classList = { contains: () => false };
  let prevented = 0;
  const event = { target: { closest: () => current }, key: 'ArrowRight', preventDefault() { prevented++; } };
  moveLauncherFocus(event);
  moveLauncherFocus({ ...event, shiftKey: true });
  moveLauncherFocus({ ...event, key: 'Tab' });
  editing = true;
  moveLauncherFocus(event);
  assert.deepEqual(moved, [[150, 40]]);
  assert.equal(prevented, 1);
});

function desktopWindow({ reducedMotion = false, waapi = true } = {}) {
  const { winEl, animations, persisted } = fixture({ reducedMotion });
  const timers = new Map();
  const mode = new EventTarget();
  const { matchMedia } = window;
  globalThis.window = Object.assign(new EventTarget(), window, {
    innerHeight: 900,
    matchMedia: (query) => query.includes('min-width') ? mode : matchMedia(query),
    setTimeout(callback) { timers.set(callback, callback); return callback; },
    clearTimeout(callback) { timers.delete(callback); }
  });
  document.body.style = { userSelect: 'text', cursor: 'auto' };
  winEl.dataset = { windowMetricsKey: 'test' };
  winEl.style.transition = 'opacity 100ms ease';
  localStorage.getItem = () => JSON.stringify({ x: 120, y: 80, width: 800, height: 500 });
  const reads = { offsets: 0 };
  Object.defineProperties(winEl, {
    offsetWidth: { get() { reads.offsets++; return parseFloat(winEl.style.width); } },
    offsetHeight: { get() { reads.offsets++; return parseFloat(winEl.style.height); } }
  });
  const layout = () => {
    const tMatch = String(winEl.style.transform || '').match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/);
    const tx = tMatch ? parseFloat(tMatch[1]) : 0;
    const ty = tMatch ? parseFloat(tMatch[2]) : 0;
    return {
      left: parseFloat(winEl.style.left) + tx, top: parseFloat(winEl.style.top) + ty,
      width: parseFloat(winEl.style.width), height: parseFloat(winEl.style.height)
    };
  };
  winEl.getBoundingClientRect = () => {
    const active = animations.at(-1);
    return active?.visibleRect && !active.cancelled ? active.visibleRect : layout();
  };
  if (waapi)
    winEl.animate = document.createElement().animate;
  let component;
  registerWindowComponents({ data(name, create) { if (name === 'draggableWindow') component = create(); } });
  component.$el = winEl;
  component.$store = { windowManager: { open() {} } };
  component.init();
  return { component, winEl, layout, persisted, animations, timers, mode, reads };
}

function pointer(clientX, clientY, overrides = {}) {
  return {
    clientX, clientY, pointerId: 1, button: 0, buttons: 1, pointerType: 'mouse',
    target: { closest: (selector) => selector === '[data-window-titlebar]' },
    ...overrides
  };
}

// Instrument browser APIs only. Keep the real window placement, style writes and storage path.
function framedWindow() {
  const f = desktopWindow();
  const { reads, winEl } = f;
  const frames = new Map();
  let nextFrame = 0;
  window.requestAnimationFrame = callback => { frames.set(nextFrame, callback); return nextFrame++; };
  window.cancelAnimationFrame = id => frames.delete(id);
  const paint = () => {
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback();
    }
  };
  Object.assign(reads, { offsets: 0, viewport: 0, styles: 0, rects: 0 });
  for (const key of ['innerWidth', 'innerHeight']) {
    let value = window[key];
    Object.defineProperty(window, key, {
      get() { reads.viewport++; return value; },
      set(next) { value = next; }
    });
  }
  const dock = { top: 800, getBoundingClientRect() { reads.rects++; return { top: this.top, height: 64 }; } };
  const query = document.querySelector;
  document.querySelector = selector => selector === '.dock-container' ? dock : query(selector);
  const computed = window.getComputedStyle;
  window.getComputedStyle = el => { reads.styles++; return computed(el); };
  const rect = winEl.getBoundingClientRect;
  winEl.getBoundingClientRect = () => { reads.rects++; return rect(); };
  const writes = [];
  winEl.style = new Proxy(winEl.style, {
    set(style, key, value) {
      if (['left', 'top', 'width', 'height', 'transform'].includes(key)) writes.push(key);
      return Reflect.set(style, key, value);
    }
  });
  return { ...f, frames, paint, writes, dock };
}

test('dense drag and resize input uses one geometry update per paint and no repeated layout reads', () => {
  for (const resize of [false, true]) {
    const { component, frames, paint, writes, reads, layout, persisted } = framedWindow();
    const [x, y] = resize ? [920, 580] : [300, 90];
    if (resize) component.startResize('se', pointer(x, y));
    else component.onDragStart(pointer(x, y));
    const initialReads = { ...reads };
    assert.ok(reads.viewport <= (resize ? 3 : 2) && reads.offsets <= (resize ? 2 : 0));
    assert.ok(reads.styles <= (resize ? 2 : 0) && reads.rects <= (resize ? 1 : 0));
    for (let frame = 0; frame < 2; frame++) {
      for (let i = 1; i <= 100; i++) {
        const delta = frame * 100 + i;
        component.onPointerMove(pointer(x + delta, y + delta / 2));
      }
      assert.deepEqual(writes, [], 'pointer events must not write geometry ahead of paint');
      assert.equal(frames.size, 1);
      paint();
      assert.equal(frames.size, 0);
      const delta = (frame + 1) * 100;
      assert.deepEqual(layout(), resize
        ? { left: 120, top: 80, width: 800 + delta, height: 500 + delta / 2 }
        : { left: 120 + delta, top: 80 + delta / 2, width: 800, height: 500 });
      assert.equal(new Set(writes).size, writes.length, 'each geometry property is written at most once');
      assert.ok(writes.length <= (resize ? 5 : 1));
      assert.deepEqual(reads, initialReads);
      assert.equal(persisted.length, 0);
      writes.length = 0;
    }
    component.onPointerEnd(pointer(x + 200, y + 100, { type: 'pointerup', buttons: 0 }));
    assert.deepEqual(writes, resize ? [] : ['left', 'top', 'transform'], resize
      ? 'release must not replay a painted resize'
      : 'release commits GPU-composited drag transform to left/top once');
    assert.equal(persisted.length, 1);
    component.destroy();
  }
});

test('pointerup flushes the last owned sample before saving and each resize measures fresh constraints', () => {
  const { component, winEl, frames, writes, layout, persisted, dock } = framedWindow();
  winEl.style.minWidth = '480px';
  winEl.style.minHeight = '420px';
  component.startResize('nw', pointer(120, 80));
  component.onPointerMove(pointer(180, 110));
  component.onPointerMove(pointer(700, 500));
  component.onPointerMove(pointer(0, 0, { pointerId: 2 }));
  component.onPointerEnd(pointer(0, 0, { pointerId: 2, type: 'pointerup' }));
  assert.equal(frames.size, 1);
  const [stale] = frames.values();
  component.onPointerEnd(pointer(700, 500, { type: 'pointerup', buttons: 0 }));
  assert.equal(frames.size, 0);
  assert.deepEqual(layout(), { left: 440, top: 160, width: 480, height: 420 });
  assert.deepEqual([persisted[0].x, persisted[0].y, persisted[0].width, persisted[0].height], [440, 160, 480, 420]);
  dock.top = 730;
  winEl.dataset.windowResizable = 'y';
  component.startResize('se', pointer(920, 580));
  component.onPointerMove(pointer(1200, 960));
  writes.length = 0;
  stale();
  assert.deepEqual(writes, []);
  component.onPointerEnd({ type: 'pointerup', pointerId: 1 });
  assert.deepEqual(layout(), { left: 440, top: 160, width: 480, height: 558 });
  assert.equal(persisted.at(-1).height, 558);
  component.destroy();
});

test('a released pointer lands where pointerup says, ahead of a queued or painted move', () => {
  const expected = {
    n: { left: 120, top: 140, width: 800, height: 440 },
    s: { left: 120, top: 80, width: 800, height: 560 },
    e: { left: 120, top: 80, width: 880, height: 500 },
    w: { left: 200, top: 80, width: 720, height: 500 },
    ne: { left: 120, top: 140, width: 880, height: 440 },
    nw: { left: 200, top: 140, width: 720, height: 440 },
    se: { left: 120, top: 80, width: 880, height: 560 },
    sw: { left: 200, top: 80, width: 720, height: 560 }
  };
  for (const direction of Object.keys(expected)) {
    for (const painted of [false, true]) {
      const { component, frames, paint, writes, layout, persisted } = framedWindow();
      component.startResize(direction, pointer(920, 580));
      component.onPointerMove(pointer(940, 590));
      if (painted) paint();
      writes.length = 0;
      const [stale] = frames.values();
      component.onPointerEnd(pointer(1000, 640, { type: 'pointerup', buttons: 0 }));
      assert.equal(frames.size, 0, `${direction} keeps no frame`);
      const released = writes.length;
      stale?.();
      assert.equal(writes.length, released, `${direction} stale frame must not write`);
      assert.deepEqual(layout(), expected[direction], direction);
      assert.equal(writes.length, 5, `${direction} writes the released rect once`);
      assert.equal(new Set(writes).size, writes.length, `${direction} writes each property once`);
      assert.deepEqual([persisted.at(-1).x, persisted.at(-1).y, persisted.at(-1).width, persisted.at(-1).height],
        [expected[direction].left, expected[direction].top, expected[direction].width, expected[direction].height], direction);
      component.destroy();
    }
  }
  for (const painted of [false, true]) {
    const { component, frames, paint, writes, layout, persisted } = framedWindow();
    component.onDragStart(pointer(300, 90));
    component.onPointerMove(pointer(400, 190));
    if (painted) paint();
    writes.length = 0;
    const [stale] = frames.values();
    component.onPointerEnd(pointer(500, 240, { type: 'pointerup', buttons: 0 }));
    assert.equal(frames.size, 0);
    const released = writes.length;
    stale?.();
    assert.equal(writes.length, released, 'stale frame must not write after release');
    assert.deepEqual(layout(), { left: 320, top: 230, width: 800, height: 500 });
    assert.deepEqual(writes, ['transform', 'left', 'top', 'transform']);
    assert.deepEqual([persisted.at(-1).x, persisted.at(-1).y], [320, 230]);
    component.destroy();
  }
});

test('an unchanged release writes nothing and a release without coordinates keeps the last valid sample', () => {
  const still = framedWindow();
  const cancellations = [];
  window.cancelAnimationFrame = id => cancellations.push(id);
  still.component.onDragStart(pointer(300, 90));
  still.component.onPointerMove(pointer(400, 190));
  still.paint();
  const applications = [];
  const apply = still.component.applyPointerMove;
  still.component.applyPointerMove = function (event, limits) {
    applications.push(event.clientX);
    return apply.call(this, event, limits);
  };
  still.writes.length = 0;
  still.component.onPointerEnd(pointer(400, 190, { type: 'pointerup', buttons: 0 }));
  assert.deepEqual(cancellations, [], 'a painted frame is no longer pending');
  assert.deepEqual(applications, [], 'the same point in a new event needs no geometry calculation');
  assert.deepEqual(still.writes, ['left', 'top', 'transform'], 'releasing a GPU-composited drag commits final left/top and clears transform once');
  assert.deepEqual(still.layout(), { left: 220, top: 180, width: 800, height: 500 });
  assert.equal(still.persisted.length, 1);
  still.component.destroy();

  const invalid = framedWindow();
  invalid.component.onDragStart(pointer(300, 90));
  for (const sample of [pointer(NaN, 190), pointer(400, undefined), pointer(Infinity, 90), { pointerId: 1, type: 'pointermove', buttons: 1 }])
    invalid.component.onPointerMove(sample);
  assert.equal(invalid.frames.size, 0, 'a non-finite sample must not schedule a paint');
  assert.deepEqual(invalid.writes, []);
  assert.deepEqual(invalid.layout(), { left: 120, top: 80, width: 800, height: 500 });
  invalid.component.onPointerMove(pointer(400, 190));
  invalid.paint();
  invalid.component.onPointerEnd({ type: 'pointerup', pointerId: 1, buttons: 0 });
  assert.deepEqual(invalid.layout(), { left: 220, top: 180, width: 800, height: 500 });
  assert.deepEqual([invalid.persisted.at(-1).x, invalid.persisted.at(-1).y], [220, 180]);
  assert.equal(invalid.persisted.length, 1);
  invalid.component.destroy();

  const unpainted = framedWindow();
  unpainted.component.onDragStart(pointer(300, 90));
  unpainted.component.onPointerMove(pointer(400, 190));
  unpainted.component.onPointerEnd({ type: 'pointerup', pointerId: 1, buttons: 0 });
  assert.equal(unpainted.frames.size, 0);
  assert.deepEqual(unpainted.layout(), { left: 220, top: 180, width: 800, height: 500 });
  assert.equal(unpainted.persisted.length, 1);
  unpainted.component.destroy();

  const sync = framedWindow();
  delete window.requestAnimationFrame;
  sync.component.onDragStart(pointer(300, 90));
  sync.component.onPointerMove(pointer(400, 190));
  assert.deepEqual(sync.layout(), { left: 220, top: 180, width: 800, height: 500 }, 'without RAF a sample paints immediately');
  sync.writes.length = 0;
  sync.component.onPointerEnd(pointer(500, 240, { type: 'pointerup', buttons: 0 }));
  assert.deepEqual(sync.layout(), { left: 320, top: 230, width: 800, height: 500 });
  assert.deepEqual(sync.writes, ['transform', 'left', 'top', 'transform']);
  assert.equal(sync.persisted.length, 1);
  sync.component.destroy();
});

test('clicks stay still and crossing 6px restores immediately even before the next paint', () => {
  const { component, frames, writes, layout, persisted } = framedWindow();
  component.onDragStart(pointer(300, 90));
  component.onPointerEnd(pointer(300, 90, { type: 'pointerup', buttons: 0 }));
  assert.deepEqual(writes, []);
  component.toggleMaximize();
  component.onDragStart(pointer(720, 44));
  component.onPointerMove(pointer(Infinity, 44));
  assert.equal(component.isMaximized, true, 'an invalid point cannot cross the restore threshold');
  component.onPointerMove(pointer(725, 44));
  assert.equal(component.isMaximized, true);
  assert.equal(frames.size, 0);
  component.onPointerMove(pointer(726, 44));
  assert.deepEqual(layout(), { left: 326, top: 25, width: 800, height: 500 });
  component.onPointerMove(pointer(740, 64));
  component.onPointerMove(pointer(780, 104));
  component.onPointerEnd(pointer(780, 104, { type: 'pointerup', buttons: 0 }));
  assert.equal(frames.size, 0);
  assert.deepEqual(layout(), { left: 380, top: 85, width: 800, height: 500 });
  assert.deepEqual([persisted.at(-1).x, persisted.at(-1).y], [380, 85]);
  component.destroy();
});

test('interrupted pointer frames cannot write to the window or a replacement gesture', () => {
  for (const reason of ['blur', 'pointercancel', 'destroy', 'resize', 'mobile', 'buttons']) {
    const { component, frames, paint, mode, writes, winEl, persisted } = framedWindow();
    component.startResize('se', pointer(920, 580));
    component.onPointerMove(pointer(940, 590));
    paint();
    component.onPointerMove(pointer(1030, 630));
    const [stale] = frames.values();
    if (reason === 'destroy') component.destroy();
    else if (reason === 'mobile') mode.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
    else if (reason === 'pointercancel') component.onPointerEnd(pointer(1030, 630, { type: reason }));
    else if (reason === 'buttons') component.onPointerMove(pointer(1040, 640, { type: 'pointermove', buttons: 0 }));
    else window.dispatchEvent(new Event(reason));
    assert.equal(frames.size, 0, reason);
    assert.equal(winEl.style.width, reason === 'mobile' ? '100%' : '820px', reason);
    assert.deepEqual(persisted.map(entry => entry.width), reason === 'destroy' ? [] : [820], reason);
    assert.equal(component.isResizing, false);
    assert.deepEqual(document.body.style, { userSelect: 'text', cursor: 'auto' });
    if (reason === 'blur') {
      component.onDragStart(pointer(300, 90));
      component.onPointerMove(pointer(320, 100));
    }
    const saved = persisted.length;
    writes.length = 0;
    stale();
    assert.deepEqual(writes, [], reason);
    assert.equal(persisted.length, saved);
    component.destroy();
    assert.equal(frames.size, 0);
  }
});

test('maximize commits layout immediately and reverses from the visible frame with only a transform', () => {
  const { component, winEl, layout, persisted, animations, timers } = desktopWindow();
  const initial = layout();
  component.toggleMaximize();
  assert.deepEqual(layout(), { left: 0, top: 24, width: 1440, height: 860 });
  assert.equal(winEl.style.borderRadius, '0');
  assert.equal(persisted.at(-1).isMaximized, true);
  assert.equal(persisted.at(-1).preMaxWidth, 800);
  const [opening] = animations;
  assert.deepEqual(opening.keyframes.map(Object.keys), [['transform'], ['transform']]);
  assert.equal(opening.options.fill, 'none');
  opening.visibleRect = { left: 60, top: 52, width: 1120, height: 680 };
  component.toggleMaximize();
  assert.equal(opening.cancelled, true);
  const restoring = animations.at(-1);
  assert.equal(restoring.keyframes[0].transform, 'translate3d(100px, 62px, 0) scale(1.4, 1.36)');
  assert.deepEqual(layout(), initial);
  assert.equal(persisted.at(-1).isMaximized, false);
  assert.equal(winEl.style.borderRadius, '');
  opening.onfinish();
  component.toggleMaximize();
  assert.equal(restoring.cancelled, true);
  assert.equal(persisted.at(-1).preMaxWidth, 800);
  const finished = animations.at(-1);
  finished.onfinish();
  component.destroy();
  assert.equal(finished.cancelled, false);
  assert.equal(winEl.style.transform, 'none');
  assert.equal(winEl.style.transition, 'opacity 100ms ease');
  assert.equal(timers.size, 0);
});

test('reduced motion and missing WAAPI restore immediately within current minimums and bounds', () => {
  for (const options of [{ reducedMotion: true }, { waapi: false }]) {
    const { component, layout, animations, timers } = desktopWindow(options);
    component.toggleMaximize();
    component.preMaxWidth = 1;
    component.preMaxX = 1200;
    window.innerWidth = 900;
    window.innerHeight = 420;
    component.toggleMaximize();
    assert.deepEqual(layout(), { left: 484, top: 24, width: 400, height: 380 });
    assert.equal(animations.length, 0);
    assert.equal(timers.size, 0);
  }
});

test('an unsupported effect leaves the target usable and motion can resume on the next toggle', () => {
  const { component, winEl, layout, animations } = desktopWindow();
  const animate = winEl.animate;
  winEl.animate = () => { throw new Error('unsupported effect'); };
  component.toggleMaximize();
  assert.equal(layout().width, 1440);
  winEl.animate = animate;
  component.toggleMaximize();
  assert.equal(animations.length, 1);
  animations[0].cancel();
  assert.equal(layout().width, 800);
  assert.equal(component.isMaximized, false);
});

test('maximize, drag and resize each interrupt the opening morph and release its interaction state', async () => {
  for (const takeOver of [
    (component) => component.toggleMaximize(),
    (component) => component.onDragStart(pointer(300, 90)),
    (component) => component.startResize('e', pointer(920, 140))
  ]) {
    const { component, winEl, animations } = desktopWindow();
    const changes = [];
    const morph = morphRectToWindow({
      sourceRect: { left: 40, top: 600, width: 48, height: 48 },
      windowEl: winEl, direction: 'open', onInteractingChange: (active) => changes.push(active)
    });
    takeOver(component);
    assert.equal(animations[0].cancelled, true);
    assert.deepEqual(changes, [true, false]);
    assert.equal(await morph.done, false);
    component.destroy();
  }
});

test('only a deliberate primary titlebar drag restores a maximized window', () => {
  const { component, animations, persisted } = desktopWindow();
  component.toggleMaximize();
  for (const overrides of [
    { button: 2 }, { pointerType: 'touch' }, { isPrimary: false },
    { target: { closest: () => true } }, { target: { closest: () => null } }
  ]) {
    component.onDragStart(pointer(720, 44, overrides));
    component.onPointerMove(pointer(760, 120, overrides));
    assert.equal(component.isMaximized, true);
    component.onPointerEnd();
  }
  component.onDragStart(pointer(720, 44));
  component.onPointerMove(pointer(723, 46));
  component.onPointerEnd(pointer(723, 46));
  component.onPointerMove(pointer(780, 120));
  assert.equal(animations[0].cancelled, false);
  assert.equal(persisted.length, 1);
  assert.equal(component.isDragging, false);
  assert.deepEqual(document.body.style, { userSelect: 'text', cursor: 'auto' });
});

test('drag restore keeps the titlebar grab point under the same pointer and saves the final position', () => {
  const { component, animations, layout, persisted, winEl } = desktopWindow();
  component.toggleMaximize();
  component.onDragStart(pointer(1080, 44));
  component.onPointerMove(pointer(100, 120, { pointerId: 2 }));
  component.onPointerEnd(pointer(100, 120, { pointerId: 2 }));
  assert.equal(component.isMaximized, true);
  component.onPointerMove(pointer(1100, 90));
  assert.equal(animations[0].cancelled, true);
  assert.equal(animations.length, 1);
  assert.equal(component.isDragging, true);
  assert.equal(component.isMaximized, false);
  assert.deepEqual(layout(), { left: 500, top: 70, width: 800, height: 500 });
  component.onPointerMove(pointer(1110, 115));
  assert.deepEqual(layout(), { left: 510, top: 95, width: 800, height: 500 });
  component.onPointerEnd(pointer(1110, 115, { type: 'pointercancel' }));
  assert.equal(persisted.at(-1).isMaximized, false);
  assert.equal(persisted.at(-1).x, 510);
  assert.equal(component.isDragging, false);
  assert.equal(winEl.style.transition, 'opacity 100ms ease');
  assert.deepEqual(document.body.style, { userSelect: 'text', cursor: 'auto' });
});

test('ordinary drag and resize take over restoration and release styles on blur and destroy', () => {
  const { component, layout, animations, winEl } = desktopWindow();
  component.toggleMaximize();
  component.toggleMaximize();
  component.onDragStart(pointer(300, 90, { pointerType: 'touch', target: { closest: () => null } }));
  assert.equal(animations.at(-1).cancelled, true);
  component.onPointerMove(pointer(330, 140, { pointerType: 'touch' }));
  assert.deepEqual(layout(), { left: 150, top: 130, width: 800, height: 500 });
  window.dispatchEvent(new Event('blur'));
  assert.equal(component.isDragging, false);
  component.toggleMaximize();
  component.toggleMaximize();
  component.startResize('e', pointer(950, 140));
  assert.equal(animations.at(-1).cancelled, true);
  component.onPointerMove(pointer(990, 140));
  assert.equal(layout().width, 840);
  assert.equal(document.body.style.cursor, 'ew-resize');
  component.destroy();
  assert.equal(component.isResizing, false);
  assert.deepEqual(document.body.style, { userSelect: 'text', cursor: 'auto' });
  assert.equal(winEl.style.transition, 'opacity 100ms ease');
});

test('viewport resize and teardown cancel both pending drags and animation ownership', () => {
  const { component, animations, timers, layout } = desktopWindow();
  component.toggleMaximize();
  component.onDragStart(pointer(720, 44));
  window.innerWidth = 1000;
  window.dispatchEvent(new Event('resize'));
  assert.equal(animations[0].cancelled, true);
  component.onPointerMove(pointer(700, 120));
  assert.equal(component.isMaximized, true);
  for (const callback of timers.keys()) {
    timers.delete(callback);
    callback();
  }
  assert.equal(layout().width, 1000);
  component.toggleMaximize();
  component.destroy();
  assert.equal(animations.at(-1).cancelled, true);
  window.dispatchEvent(new Event('resize'));
  assert.equal(timers.size, 0);
});

test('switching to mobile cancels the drag and prevents later moves from writing desktop geometry', () => {
  const { component, mode, winEl } = desktopWindow();
  component.toggleMaximize();
  component.onDragStart(pointer(720, 44));
  component.onPointerMove(pointer(730, 64));
  mode.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
  component.onPointerMove(pointer(770, 90));
  component.toggleMaximize();
  assert.equal(component.isDragging, false);
  assert.equal(component.isMaximized, false);
  assert.equal(winEl.style.left, '');
  assert.equal(winEl.style.width, '100%');
  assert.deepEqual(document.body.style, { userSelect: 'text', cursor: 'auto' });
});

test('restore before the first minimize paint immediately restores the usable window', async () => {
  const f = fixture();
  const pending = f.manager.minimize();
  await f.manager.restore('最新窗口');
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  f.paint();
  await pending;
  assert.equal(f.ghosts.size, 0);
  assert.equal(f.animations.length, 0);
});

test('restore during minimize takes over immediately from the displayed Genie frame', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  f.sampleMotion();
  const staleFinish = f.animations[1].onfinish;
  const restoring = f.manager.restore('最新窗口');
  assert.equal(f.animations.length, 4, 'restore must start before the old minimize finishes');
  assert.equal(f.animations[0].cancelled, true);
  assert.equal(f.animations[1].cancelled, true);
  assert.equal(f.ghosts.size, 1);
  assert.equal(f.animations[2].keyframes[0].transform, 'matrix(1, 0, 0, 1, 0, 160)');
  assert.equal(f.animations[3].keyframes[0].transform, 'matrix(0.8, 0, 0, 0.8, 40, 0)');
  staleFinish();
  await pending;
  assert.equal(f.manager.isAnimating, true, 'the superseded task cannot finish the new animation');
  f.finish();
  await restoring;
  assert.equal(f.manager.title, '最新窗口');
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.titlebar.style.opacity, '');
  assert.equal(f.ghosts.size, 0);
  assert.deepEqual(f.persisted.at(-1), { show: true, minimized: false });
});

test('repeated Dock opens retain the latest title without restarting restoration', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  f.manager.open('第一次');
  f.manager.open('第二次');
  f.manager.open('最后一次');
  assert.equal(f.animations.length, 4);
  f.finish();
  await pending;
  await settle();
  assert.equal(f.manager.title, '最后一次');
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.ghosts.size, 0);
});

test('minimize can retarget an in-progress restore and make its Dock thumbnail visible', async () => {
  const f = fixture();
  f.manager.minimized = true;
  const restoring = f.manager.restore();
  f.sampleMotion();
  const minimizing = f.manager.minimize();
  f.paint();
  await settle();
  assert.equal(f.animations.length, 4);
  assert.equal(f.dockIcon.style.opacity, '');
  assert.equal(f.animations[2].keyframes[0].transform, 'matrix(1, 0, 0, 1, 0, 160)');
  f.finish();
  await Promise.all([restoring, minimizing]);
  assert.equal(f.manager.minimized, true);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'hidden');
  assert.equal(f.winEl.style.pointerEvents, 'none');
  assert.equal(f.ghosts.size, 0);
});

test('several alternating intents leave only the latest restore in charge', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  f.sampleMotion();
  const firstRestore = f.manager.restore('中间标题');
  f.sampleMotion();
  const secondMinimize = f.manager.minimize();
  f.sampleMotion();
  const finalRestore = f.manager.restore('最终标题');
  const staleFinishes = f.animations.slice(0, -2).map((animation) => animation.onfinish).filter(Boolean);
  staleFinishes.forEach((finish) => finish());
  await settle();
  assert.equal(f.animations.length, 8);
  assert.equal(f.ghosts.size, 1);
  assert.equal(f.manager.isAnimating, true);
  f.finish();
  await Promise.all([pending, firstRestore, secondMinimize, finalRestore]);
  assert.equal(f.manager.title, '最终标题');
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.ghosts.size, 0);
});

test('closing a redirected animation cancels every ghost and rejects stale finish callbacks', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  const restoring = f.manager.restore();
  const staleFinishes = f.animations.map((animation) => animation.onfinish).filter(Boolean);
  f.manager.hide();
  staleFinishes.forEach((finish) => finish());
  await Promise.all([pending, restoring]);
  assert.equal(f.manager.show, false);
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.ghosts.size, 0);
  assert.equal(f.animations.every((animation) => animation.cancelled), true);
  assert.deepEqual(f.persisted.at(-1), { show: false, minimized: false });
});

test('navigation during restoration rejects the old finish and preserves the new window', async () => {
  const f = fixture();
  f.manager.minimized = true;
  const restoring = f.manager.restore('旧页面');
  const staleFinish = f.animations[1].onfinish;
  f.manager.revealAfterNavigation('新页面');
  staleFinish();
  await restoring;
  assert.equal(f.manager.title, '新页面');
  assert.equal(f.manager.show, true);
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.ghosts.size, 0);
});

test('cancelling either Genie axis settles minimize instead of leaving the window busy', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  f.animations[0].cancel();
  await settle();
  assert.equal(f.manager.isAnimating, false);
  await pending;
  assert.equal(f.manager.minimized, true);
  assert.equal(f.winEl.style.visibility, 'hidden');
  assert.equal(f.winEl.style.pointerEvents, 'none');
  assert.equal(f.ghosts.size, 0);
});

test('cancelling restoration reveals the usable window and cleans the hidden Dock thumbnail', async () => {
  const f = fixture();
  f.manager.minimized = true;
  f.winEl.style.visibility = 'hidden';
  f.winEl.style.pointerEvents = 'none';
  const restoring = f.manager.restore();
  f.animations[1].cancel();
  await restoring;
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.dockIcon.style.opacity, '');
  assert.equal(f.ghosts.size, 0);
});

test('reduced motion reaches both requested terminal states without creating a Genie ghost', async () => {
  const f = fixture({ reducedMotion: true });
  const { pending } = await startMinimize(f);
  await pending;
  assert.equal(f.manager.minimized, true);
  assert.equal(f.winEl.style.pointerEvents, 'none');
  await f.manager.restore();
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.ghosts.size, 0);
  assert.equal(f.animations.length, 0);
});

test('enabling reduced motion during minimize cancels its ghost before restoring', async () => {
  const f = fixture();
  const { pending } = await startMinimize(f);
  window.matchMedia = () => ({ matches: true });
  await f.manager.restore();
  assert.equal(f.ghosts.size, 0);
  await pending;
  assert.equal(f.animations.length, 2);
  assert.equal(f.animations.every((animation) => animation.cancelled), true);
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
});

test('a missing Dock target still settles minimize and restores the surface', async () => {
  const f = fixture({ dockPresent: false });
  const { pending } = await startMinimize(f);
  await pending;
  assert.equal(f.manager.minimized, true);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.pointerEvents, 'none');
  await f.manager.restore();
  assert.equal(f.manager.minimized, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
});

test('changing the system motion preference settles both Genie directions without another input', async () => {
  for (const restoring of [false, true]) {
    const f = fixture();
    const query = new EventTarget();
    query.matches = false;
    window.matchMedia = () => query;
    f.manager.minimized = restoring;
    const pending = restoring ? f.manager.restore() : (await startMinimize(f)).pending;
    assert.equal(f.ghosts.size, 1);
    query.matches = true;
    query.dispatchEvent(new Event('change'));
    await settle();
    assert.equal(f.ghosts.size, 0);
    await pending;
    assert.equal(f.manager.isAnimating, false);
    assert.equal(f.manager.minimized, !restoring);
    assert.equal(f.winEl.style.visibility, restoring ? 'visible' : 'hidden');
    assert.equal(f.winEl.style.pointerEvents, restoring ? 'auto' : 'none');
    assert.ok(f.animations.every(animation => animation.cancelled));
  }
});

// A hidden Dock thumbnail has no measurable target and a missing or half-broken WAAPI
// cannot be animated. Both are a normal interface state rather than an error: the motion
// must complete as immediately as reduced motion does, with no ghost, timer or busy flag.
for (const mode of ['zero geometry', 'missing WAAPI', 'second axis unsupported']) {
  test(`a hidden Dock target and broken WAAPI settle both directions (${mode})`, async () => {
    for (const direction of ['minimize', 'restore']) {
      const f = fixture();
      if (mode === 'zero geometry') {
        f.dockIcon.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
      }
      else {
        const createElement = document.createElement;
        let created = 0;
        document.createElement = (tag) => {
          const element = createElement(tag);
          created += 1;
          if (mode === 'missing WAAPI')
            delete element.animate;
          else if (created === 2)
            element.animate = () => { throw new DOMException('effect unavailable', 'NotSupportedError'); };
          return element;
        };
      }
      f.manager.minimized = direction === 'restore';
      const pending = f.manager[direction]();
      f.paint();
      await settle();
      assert.equal(f.ghosts.size, 0, `${mode} ${direction} must not leave a ghost`);
      await pending;
      assert.equal(f.manager.isAnimating, false, `${mode} ${direction} must release the busy state`);
      assert.equal(f.manager.minimized, direction === 'minimize');
      assert.equal(f.winEl.style.visibility, direction === 'minimize' ? 'hidden' : 'visible');
      assert.equal(f.winEl.style.pointerEvents, direction === 'minimize' ? 'none' : 'auto');
      assert.ok(f.animations.every(animation => animation.cancelled));
      assert.equal(f.manager.animationAction, '');
    }
  });
}

test('a throwing completion callback still cleans up and rejects instead of hanging', async () => {
  const f = fixture();
  const failure = new Error('surface restore failed');
  const motion = runGenieAnimation({
    windowEl: f.winEl, dockEl: f.dockIcon, action: 'restore', onBeforeFinish: () => { throw failure; }
  });
  f.finish();
  await assert.rejects(motion, failure);
  assert.equal(f.ghosts.size, 0);
  assert.ok(f.animations.every(animation => animation.cancelled));
});

// An opening or maximize morph keeps the layout at its destination and only moves the
// transform. Minimizing mid-flight must take over the frame that is on screen instead of
// cancelling first and exposing that destination during the two-frame Dock preparation.
test('minimize during an unfinished morph takes over from the visible frame without exposing the layout', async () => {
  const f = fixture();
  const layout = { left: 120, top: 80, width: 900, height: 600 };
  const visible = { left: 300, top: 180, width: 480, height: 340 };
  let cancelled = false;
  f.winEl.animate = () => ({ cancel() { cancelled = true; } });
  f.winEl.getBoundingClientRect = () => cancelled ? layout : visible;
  playWindowMotion(f.winEl, [{ transform: 'scale(0.5)' }, { transform: 'scale(1)' }], { duration: 300 });
  const pending = f.manager.minimize();
  assert.equal(cancelled, false, 'the prep frames must keep the on-screen frame, not the layout');
  f.paint();
  await settle();
  assert.equal(cancelled, true, 'the morph is released once the ghost owns the visible frame');
  const ghost = [...f.ghosts][0];
  assert.deepEqual(
    [ghost.style.left, ghost.style.top, ghost.style.width, ghost.style.height],
    ['300px', '180px', '480px', '340px']
  );
  f.finish();
  await pending;
  assert.equal(f.manager.minimized, true);
  assert.equal(f.winEl.style.visibility, 'hidden');
});

test('reversing a minimize that started mid-morph grows back to the real layout without a jump', async () => {
  const f = fixture();
  const layout = { left: 120, top: 80, width: 900, height: 600 };
  const visible = { left: 300, top: 180, width: 480, height: 340 };
  let cancelled = false;
  f.winEl.animate = () => ({ cancel() { cancelled = true; } });
  f.winEl.getBoundingClientRect = () => cancelled ? layout : visible;
  playWindowMotion(f.winEl, [{ transform: 'scale(0.5)' }, { transform: 'scale(1)' }], { duration: 300 });
  const { pending } = await startMinimize(f);
  f.sampleMotion();
  [...f.ghosts][0].querySelector('.genie-ghost-window').getBoundingClientRect =
    () => ({ left: 350, top: 260, width: 120, height: 90 });
  const restoring = f.manager.restore();
  assert.equal(f.animations.length, 4, 'restore starts before the interrupted minimize finishes');
  const inner = f.animations.at(-1);
  // The old ghost was built on the mid-morph frame while the window layout is the real
  // destination, so the new ghost maps its start back onto that still-visible frame.
  assert.equal(inner.keyframes[0].transform, 'translate(-160px, -75px) scale(0.1333, 0.15)');
  assert.equal(inner.keyframes.at(-1).transform, 'translateX(0px) scale(1, 1)');
  f.finish();
  await restoring;
  await pending;
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
  assert.equal(f.ghosts.size, 0);
});
