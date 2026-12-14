import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { bindCopyMorphFeedback, bindInlineUpvoteFeedback } from '../src/core/motion/inline-feedback.ts';
import { SPRING_PRESETS } from '../src/core/motion/springs.ts';

function feedbackNode() {
  return Object.assign(new EventTarget(), {
    dataset: {}, animations: [],
    animate(frames, timing) {
      const animation = {
        frames, timing, cancelled: false,
        cancel() { this.cancelled = true; this.oncancel?.(); }
      };
      this.animations.push(animation);
      return animation;
    }
  });
}

test('reader pulses preserve hover transforms, resume from the visible scale and stop on reduced motion or teardown', t => {
  const media = Object.assign(new EventTarget(), { matches: false });
  const previous = globalThis.window;
  globalThis.window = { matchMedia: () => media, getComputedStyle: node => ({ scale: node.scale }) };
  t.after(() => { globalThis.window = previous; });
  const heart = feedbackNode();
  const button = feedbackNode();
  const controller = new AbortController();
  button.querySelector = () => heart;
  bindInlineUpvoteFeedback(button, controller.signal);
  const click = () => button.dispatchEvent(new Event('click'));
  click();
  const first = heart.animations[0];
  assert.ok(first.frames.every(frame => !('transform' in frame)));
  assert.equal(first.frames.at(-1).scale, '1');
  assert.equal(first.timing.duration, SPRING_PRESETS.snappy.duration);
  assert.equal(button.animations[0].timing.duration, SPRING_PRESETS.popover.duration);
  heart.scale = '1.12';
  click();
  assert.equal(first.cancelled, true);
  assert.equal(heart.animations[1].frames[0].scale, '1.12');
  first.onfinish();
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(button.animations[1].cancelled, true);
  assert.equal(heart.animations[1].cancelled, true);
  click();
  assert.equal(heart.animations.length, 2);
  media.matches = false;
  click();
  controller.abort();
  assert.equal(button.animations[2].cancelled, true);
  assert.equal(heart.animations[2].cancelled, true);
  assert.equal(getEventListeners(media, 'change').length, 0);
});

test('late clipboard results cannot replay feedback or run a fallback copy after navigation', async t => {
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const oldDocument = globalThis.document;
  let attempts = 0;
  globalThis.document = { get body() { attempts++; return null; } };
  const writes = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    clipboard: { writeText: () => new Promise((resolve, reject) => writes.push({ resolve, reject })) }
  } });
  t.after(() => {
    globalThis.document = oldDocument;
    if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator);
    else delete globalThis.navigator;
  });
  const button = feedbackNode();
  const controller = new AbortController();
  t.after(() => controller.abort());
  const copied = [];
  bindCopyMorphFeedback(button, () => String(writes.length), controller.signal, { onCopied: text => copied.push(text) });
  button.dispatchEvent(new Event('click'));
  button.dispatchEvent(new Event('click'));
  writes[1].resolve();
  writes[0].resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(copied, ['1']);
  assert.equal(button.dataset.copyState, 'copied');
  assert.equal(button.animations.length, 1);
  button.dispatchEvent(new Event('click'));
  controller.abort();
  writes[2].reject(new Error('copy unavailable'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(attempts, 0);
  assert.deepEqual(copied, ['1']);
  assert.equal(button.animations[0].cancelled, true);
  assert.equal(button.dataset.copyState, 'idle');
  assert.equal(button.dataset.copied, undefined);
});

test('computes Dock magnification via cached Float64Array rest centers and GPU translate3d/scale with zero getBoundingClientRect calls during pointermove', async () => {
  const { computeGaussianDockFrame } = await import('../src/shell/desktop-shell/runtime/desktop/dock-geometry.js');
  const { mountDock } = await import('../src/shell/desktop-shell/runtime/desktop/dock-runtime.js');
  const { createHoverDelayGroup } = await import('../src/core/overlay/hover-group.ts');
  const centers = new Float64Array([100, 152, 204, 256, 308]);
  const outScales = new Float64Array(5);
  const outShifts = new Float64Array(5);
  const outLifts = new Float64Array(5);
  const nearest = computeGaussianDockFrame({
    mouseX: 204,
    restCenters: centers, fitScale: 1, baseSize: 48, range: 140, maxScale: 1.5, maxLift: 6, outScales, outShifts, outLifts
  });
  assert.equal(nearest.index, 2);
  assert.ok(outScales[2] > outScales[1] && outScales[1] > outScales[0], 'monotonic Gaussian decay from hovered center');
  assert.ok(Math.abs(outShifts[2]) < 1e-6, 'hovered center icon has zero lateral shift');
  assert.ok(outShifts[1] < 0 && outShifts[3] > 0, 'neighboring icons push apart symmetrically');
  assert.ok(Math.abs(outShifts[1] + outShifts[3]) < 1e-6, 'antisymmetric lateral push preserves balance');
  let rectReads = 0;
  let rafQueue = [];
  const listeners = new Map();
  const makeIcon = (left) => ({
    hidden: false,
    dataset: { dockLabel: `App-${left}` },
    classList: { contains: () => false, add() { }, remove() { } }, style: { transform: '', width: '', height: '', zIndex: '' }, querySelector: () => null, getBoundingClientRect() {
      rectReads += 1;
      return { left, width: 48, top: 800, height: 48 };
    }
  });
  const icons = [makeIcon(100), makeIcon(152), makeIcon(204)];
  const fakeWin = {
    innerWidth: 1440,
    getComputedStyle: () => ({ display: 'flex', width: '1px', marginLeft: '0px', marginRight: '0px', bottom: '12px' }), matchMedia: () => ({ matches: false, addEventListener() { } }), requestAnimationFrame(cb) {
      rafQueue.push(cb);
      return rafQueue.length;
    }, cancelAnimationFrame() { }, addEventListener() { }, MutationObserver: class {
      observe() { }
      disconnect() { }
    }
  };
  const fakeDoc = {
    defaultView: fakeWin, documentElement: {
      style: {
        getPropertyValue: () => '',
        getPropertyPriority: () => '', setProperty() { }, removeProperty() { }
      }
    }
  };
  const dockEl = {
    ownerDocument: fakeDoc, dataset: { showLabels: 'true', magnification: 'true', dockIconSize: '48', dockMagScale: '1.5' }, style: {
      props: new Map(), setProperty(k, v) { this.props.set(k, String(v)); }, getPropertyValue(k) { return this.props.get(k) || ''; }
    }, querySelectorAll: () => [], addEventListener(type, fn) { listeners.set(type, fn); }
  };
  const dockBar = {
    querySelectorAll: (sel) => (sel === '.dock-icon' ? icons : [])
  };
  const cleanup = mountDock({ $el: dockEl, $refs: { dockBar } }, createHoverDelayGroup());
  while (rafQueue.length)
    rafQueue.shift()();
  rectReads = 0;
  for (let frame = 0; frame < 20; frame += 1) {
    listeners.get('mousemove')({ clientX: 120 + frame * 5 });
    while (rafQueue.length)
      rafQueue.shift()();
  }
  assert.equal(rectReads, 0, 'pointermove frames must read 0 layout rects (zero layout thrashing)');
  assert.match(icons[1].style.transform, /translate3d\(/, 'Dock icons must animate exclusively via GPU translate3d + scale');
  cleanup();
});
test('supports 0ms horizontal MenuBar roaming when armed and holds parent menu during diagonal safe-triangle submenu traversal', async () => {
  const { createRoamingMenuController } = await import('../src/core/overlay/index.ts');
  const controller = createRoamingMenuController({ graceMs: 180 });
  controller.openRoot('file');
  assert.equal(controller.getActiveRoot(), 'file');
  assert.equal(controller.isArmed(), true);
  controller.hoverRoot('view');
  assert.equal(controller.getActiveRoot(), 'view');
  controller.openSubmenu('view:appearance', { left: 220, top: 80, right: 380, bottom: 240 }, { x: 140, y: 100 }, 1000);
  const switchedDuringDiagonal = controller.tryHoverSiblingSubmenu('view:sort', { x: 180, y: 140 }, 1080);
  assert.equal(switchedDuringDiagonal, false, 'safe triangle must hold open submenu during diagonal trajectory');
  assert.equal(controller.getActiveSubmenu(), 'view:appearance');
  const switchedAfterGrace = controller.tryHoverSiblingSubmenu('view:sort', { x: 180, y: 140 }, 1300);
  assert.equal(switchedAfterGrace, true);
  assert.equal(controller.getActiveSubmenu(), 'view:sort');
});

function mockCopy(t, writeText, document) {
  for (const [key, value] of Object.entries({ navigator: { clipboard: { writeText } }, document })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
}

async function clickCopy(button) {
  button.dispatchEvent(new Event('click'));
  await new Promise(resolve => setImmediate(resolve));
}

test('pending clipboard permission cannot keep an earlier success visible or replay a detached copy', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const button = feedbackNode();
  button.isConnected = true;
  const writes = [];
  let fallbacks = 0;
  mockCopy(t, () => {
    const job = Promise.withResolvers();
    writes.push(job);
    return job.promise;
  }, { get body() { fallbacks++; return null; } });
  const controller = new AbortController();
  t.after(() => controller.abort());
  bindCopyMorphFeedback(button, () => 'current', controller.signal, { resetMs: 600 });
  await clickCopy(button);
  writes[0].resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.dataset.copyState, 'copied');
  await clickCopy(button);
  t.mock.timers.tick(600);
  assert.equal(button.dataset.copyState, 'idle');
  button.isConnected = false;
  writes[1].reject(new Error('denied after removal'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fallbacks, 0);
  assert.equal(button.dataset.copyState, 'idle');
});

test('rebinding copy retires old clicks, timers, abort hooks and pending writes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const button = feedbackNode();
  const old = new AbortController();
  const writes = [];
  const copied = [];
  let attempts = 0;
  mockCopy(t, text => {
    const pending = Promise.withResolvers();
    writes.push({ text, ...pending });
    return pending.promise;
  }, { get body() { attempts++; return null; } });
  const onCopied = text => copied.push(text);
  bindCopyMorphFeedback(button, () => 'old', old.signal, { resetMs: 600, onCopied });
  await clickCopy(button);
  writes[0].resolve();
  await new Promise(resolve => setImmediate(resolve));
  bindCopyMorphFeedback(button, () => 'pending', undefined, { onCopied });
  await clickCopy(button);
  bindCopyMorphFeedback(button, () => 'late', undefined, { onCopied });
  await clickCopy(button);
  bindCopyMorphFeedback(button, () => 'current', undefined, { resetMs: 900, onCopied });
  await clickCopy(button);
  assert.deepEqual(writes.map(w => w.text), ['old', 'pending', 'late', 'current']);
  assert.equal(getEventListeners(button, 'click').length, 1);
  assert.equal(getEventListeners(old.signal, 'abort').length, 0);
  writes[3].resolve();
  writes[1].reject();
  writes[2].resolve();
  await new Promise(resolve => setImmediate(resolve));
  old.abort();
  t.mock.timers.tick(600);
  assert.equal(button.dataset.copyState, 'copied');
  assert.deepEqual(copied, ['old', 'current']);
  assert.equal(attempts, 0);
  t.mock.timers.tick(300);
  assert.equal(button.dataset.copyState, 'idle');
});

for (const mode of ['input', 'document', 'redirect', 'select throws']) {
  test(`copy fallback cleans up and respects focus and selection (${mode})`, async t => {
    const button = feedbackNode();
    const controller = new AbortController();
    t.after(() => controller.abort());
    const range = { endContainer: {}, endOffset: 4, startOffset: 1, cloneRange() { return this; } };
    let ranges = [range];
    const selection = {
      anchorNode: range.endContainer, anchorOffset: 4,
      setBaseAndExtent(node, anchor, end, focus) {
        this.anchorOffset = anchor;
        this.focusOffset = focus;
        ranges.push(range);
      },
      get rangeCount() { return ranges.length; },
      getRangeAt: i => ranges[i],
      removeAllRanges() { ranges = []; },
      addRange(r) { ranges.push(r); }
    };
    const original = { focus() { doc.activeElement = this; } };
    if (mode === 'input') Object.assign(original, {
      selectionStart: 1, selectionEnd: 4, selectionDirection: 'backward',
      setSelectionRange(start, end, direction) {
        Object.assign(this, { selectionStart: start, selectionEnd: end, selectionDirection: direction });
      }
    });
    const other = {};
    let mounted = false;
    const field = {
      style: {}, setAttribute() {},
      select() {
        doc.activeElement = this;
        original.selectionStart = 0;
        ranges = [];
        if (mode === 'select throws') throw new Error('selection blocked');
      },
      remove() {
        mounted = false;
        if (doc.activeElement === this) doc.activeElement = doc.body;
      }
    };
    const doc = {
      activeElement: original, getSelection: () => selection,
      body: { appendChild() { mounted = true; } },
      createElement: () => field,
      execCommand() {
        if (mode === 'redirect') doc.activeElement = other;
        if (mode === 'document') throw new Error('copy blocked');
        return true;
      }
    };
    mockCopy(t, () => Promise.reject(), doc);
    bindCopyMorphFeedback(button, () => 'link', controller.signal);
    await clickCopy(button);
    assert.equal(mounted, false);
    assert.equal(doc.activeElement, mode === 'redirect' ? other : original);
    if (mode === 'input') assert.equal(original.selectionStart, 1);
    else assert.deepEqual(ranges, mode === 'redirect' ? [] : [range]);
    if (mode === 'document') assert.deepEqual([selection.anchorOffset, selection.focusOffset], [4, 1]);
    assert.equal(button.dataset.copyState, ['document', 'select throws'].includes(mode) ? 'error' : 'copied');
  });
}
