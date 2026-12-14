import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getEventListeners } from 'node:events';
test('supports keyboard Enter/Space card-back flip on holo-card, freezes tilt on prefers-reduced-motion, and detaches listeners on AbortSignal', async () => {
  const { mountHoloCards } = await import('../src/core/showcase/holo-card.ts');
  const listeners = new Map();
  const card = {
    dataset: { cardFinish: 'holo-iridescent', cardBackSpecs: 'Apple M4 Max\n128GB Unified Memory' }, attrs: new Map(),
    style: { props: new Map(), setProperty(k, v) { this.props.set(k, String(v)); } }, setAttribute(k, v) { this.attrs.set(k, String(v)); }, getAttribute(k) { return this.attrs.get(k) ?? null; },
    hasAttribute(k) { return this.attrs.has(k); }, getBoundingClientRect: () => ({ left: 100, top: 100, width: 300, height: 420 }), addEventListener(type, fn, opts) {
      listeners.set(type, fn);
      opts?.signal?.addEventListener('abort', () => listeners.delete(type));
    }
  };
  const ac = new AbortController();
  mountHoloCards({ querySelectorAll: () => [card] }, { signal: ac.signal, reducedMotion: false });
  assert.equal(card.getAttribute('tabindex'), '0');
  assert.equal(card.dataset.flipped, 'false');
  listeners.get('pointermove')?.({ clientX: 280, clientY: 160 });
  assert.ok(card.style.props.has('--holo-rx'), 'pointermove updates --holo-rx tilt property');
  let prevented = false;
  listeners.get('keydown')?.({ key: 'Enter', preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(card.dataset.flipped, 'true');
  assert.equal(card.getAttribute('aria-pressed'), 'true');
  ac.abort();
  assert.equal(listeners.size, 0, 'AbortSignal must detach every showcase event listener');
});
async function holoFixture(t) {
  const { mountHoloCards } = await import('../src/core/showcase/holo-card.ts');
  const media = Object.assign(new EventTarget(), { matches: false });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const frames = new Map();
  let id = 0;
  const win = Object.assign(new EventTarget(), {
    matchMedia: () => media,
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); }
  });
  const cards = [];
  const root = { querySelectorAll: () => cards };
  function add() {
    const values = new Map([['--holo-rx', '2deg'], ['--holo-accent-glow', 'red']]);
    const priorities = new Map([['--holo-rx', 'important']]);
    const card = Object.assign(new EventTarget(), {
      ownerDocument: doc, dataset: {}, writes: 0, reads: 0,
      rect: { left: 0, top: 0, width: 100, height: 100 },
      getBoundingClientRect() { this.reads++; return this.rect; },
      style: {
        getPropertyValue: k => values.get(k) ?? '',
        getPropertyPriority: k => priorities.get(k) ?? '',
        setProperty(k, v, priority = '') { card.writes++; values.set(k, v); priorities.set(k, priority); },
        removeProperty(k) { values.delete(k); priorities.delete(k); }
      },
      emit(type, props) {
        const event = Object.assign(new Event(type, { cancelable: true }), props);
        this.dispatchEvent(event);
        return event.defaultPrevented;
      },
      move(clientX, clientY) { this.emit('pointermove', { clientX, clientY }); }
    });
    cards.push(card);
    return card;
  }
  doc.defaultView = win;
  const card = add();
  const mount = (ac = new AbortController()) => {
    t.after(() => ac.abort());
    mountHoloCards(root, { signal: ac.signal });
    return ac;
  };
  const flush = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(fn => fn());
  };
  return { card, add, mount, ac: mount(), frames, flush, win, doc, media };
}

test('holo samples the latest finite point once per frame using current geometry', async t => {
  const { card, frames, flush } = await holoFixture(t);
  card.emit('pointerenter');
  for (let i = 0; i < 100; i++) card.move(i, 25);
  card.move(Infinity, 0);
  assert.equal(card.writes, 0);
  assert.equal(frames.size, 1);
  card.rect.left = 24;
  flush();
  assert.equal(card.reads, 1);
  assert.equal(card.writes, 4);
  assert.deepEqual(['rx', 'ry', 'px', 'py'].map(k => card.style.getPropertyValue('--holo-' + k)),
    ['3.00deg', '3.50deg', '75.0%', '25.0%']);
  card.move(99, 25);
  flush();
  assert.equal(card.writes, 4);
  card.rect.left = 99;
  card.move(99, 25);
  flush();
  assert.equal(card.style.getPropertyValue('--holo-ry'), '-7.00deg');
  assert.equal(card.writes, 6);
  t.diagnostic('100 moves → 4 writes, repeated point → 0, horizontal relocation → 2');
});

test('holo clears active and queued tilt on interruption and ignores stale callbacks', async t => {
  const { card, ac, frames, flush, win, doc, media } = await holoFixture(t);
  for (const interrupt of [
    () => card.emit('pointerleave'), () => card.emit('pointercancel'), () => card.emit('blur'),
    () => win.dispatchEvent(new Event('blur')),
    () => { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); },
    () => { media.matches = true; media.dispatchEvent(new Event('change')); },
    () => ac.abort()
  ]) {
    card.move(25, 25);
    flush();
    assert.equal(card.style.getPropertyValue('--holo-px'), '25.0%');
    card.move(50, 50);
    const [stale] = frames.values();
    interrupt();
    assert.equal(frames.size, 0);
    assert.equal(card.style.getPropertyValue('--holo-rx'), '2deg');
    assert.equal(card.style.getPropertyPriority('--holo-rx'), 'important');
    assert.equal(card.style.getPropertyValue('--holo-accent-glow'), 'red');
    if (media.matches || doc.hidden || ac.signal.aborted) {
      card.move(5, 5);
      assert.equal(frames.size, 0);
    }
    media.matches = doc.hidden = false;
    if (!ac.signal.aborted) card.move(10, 10);
    stale();
    assert.equal(card.style.getPropertyValue('--holo-px'), '');
  }
});

test('holo rescans appended cards without resetting existing cards and replaces old signals', async t => {
  const { card, ac, add, mount, frames, flush } = await holoFixture(t);
  card.move(30, 20);
  flush();
  card.move(60, 20);
  const [stale] = frames.values();
  const next = add();
  mount(ac);
  assert.equal(card.style.getPropertyValue('--holo-px'), '30.0%');
  assert.equal(frames.size, 1);
  for (const item of [card, next]) {
    assert.equal(item.emit('keydown', { key: ' ' }), true);
    assert.equal(item.dataset.flipped, 'true');
  }
  mount();
  assert.equal(frames.size, 0);
  assert.equal(card.style.getPropertyValue('--holo-px'), '');
  card.emit('keydown', { key: 'Enter' });
  assert.equal(card.dataset.flipped, 'false');
  ac.abort();
  card.move(40, 40);
  flush();
  stale();
  assert.equal(card.style.getPropertyValue('--holo-px'), '40.0%');
});

test('holo only listens globally during active tilt and respects external style changes', async t => {
  const { card, add, mount, ac, win, media, doc } = await holoFixture(t);
  for (let i = 0; i < 20; i++) add();
  mount(ac);
  const counts = () => [getEventListeners(win, 'blur').length,
    getEventListeners(doc, 'visibilitychange').length, getEventListeners(media, 'change').length];
  assert.deepEqual(counts(), [0, 0, 0]);
  assert.equal(getEventListeners(card, 'keydown').length, 1);
  assert.equal(getEventListeners(card, 'pointermove').length, 1);
  delete win.requestAnimationFrame;
  media.matches = true;
  card.move(120, -5);
  assert.equal(card.writes, 0);
  media.matches = false;
  card.move(120, -5);
  assert.deepEqual(counts(), [1, 1, 1]);
  assert.equal(card.style.getPropertyValue('--holo-px'), '100.0%');
  assert.equal(card.style.getPropertyValue('--holo-py'), '0.0%');
  card.style.setProperty('--holo-py', '12%');
  card.emit('pointerleave');
  assert.equal(card.style.getPropertyValue('--holo-py'), '12%');
  assert.deepEqual(counts(), [0, 0, 0]);
});

test('holo ignores edited, interactive, repeated, modified and consumed keystrokes', async t => {
  const { card } = await holoFixture(t);
  for (const prop of ['repeat', 'altKey', 'metaKey', 'shiftKey', 'ctrlKey', 'isComposing']) {
    assert.equal(card.emit('keydown', { key: 'Enter', [prop]: true }), false);
  }
  for (const target of [{ tagName: 'A' }, { isContentEditable: true }, { closest: () => ({}) }]) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: ' ' });
    Object.defineProperty(event, 'target', { value: target });
    card.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  }
  const consumed = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' });
  consumed.preventDefault();
  card.dispatchEvent(consumed);
  assert.equal(card.dataset.flipped, 'false');
});
test('supports wheel and Up/Down keyboard year traversal in time-machine and Left/Right keyboard traversal in coverflow', async () => {
  const { mountTimeMachineArchive } = await import('../src/core/showcase/time-machine.ts');
  const { mountCoverFlowStage } = await import('../src/core/showcase/coverflow.ts');
  const makeLayer = (year) => ({ dataset: { year }, style: { props: new Map(), setProperty(k, v) { this.props.set(k, String(v)); } }, setAttribute() { } });
  const layers = [makeLayer('2026'), makeLayer('2025'), makeLayer('2024')];
  const tmListeners = new Map();
  const tmRoot = {
    dataset: {}, querySelectorAll: () => layers, addEventListener(type, fn, opts) {
      tmListeners.set(type, fn);
      opts?.signal?.addEventListener('abort', () => tmListeners.delete(type));
    }
  };
  const ac = new AbortController();
  const tm = mountTimeMachineArchive(tmRoot, { signal: ac.signal });
  assert.equal(tm.getActiveIndex(), 0);
  tmListeners.get('keydown')?.({ key: 'ArrowDown', preventDefault() { } });
  assert.equal(tm.getActiveIndex(), 1);
  assert.equal(layers[1].dataset.depthState, 'active');
  const slides = [makeLayer('s1'), makeLayer('s2'), makeLayer('s3')];
  const cfListeners = new Map();
  const cfRoot = { dataset: {}, querySelectorAll: () => slides, addEventListener(type, fn, opts) { cfListeners.set(type, fn); opts?.signal?.addEventListener('abort', () => cfListeners.delete(type)); } };
  const cf = mountCoverFlowStage(cfRoot, { signal: ac.signal });
  assert.equal(cf.getActiveIndex(), 0);
  cfListeners.get('keydown')?.({ key: 'ArrowRight', preventDefault() { } });
  assert.equal(cf.getActiveIndex(), 1);
  ac.abort();
  assert.equal(tmListeners.size, 0);
  assert.equal(cfListeners.size, 0);
});
test('keeps all 4 showcase modules strictly out of shell-core and reader static import closures', () => {
  const manifestPath = 'templates/assets/asset-manifest.json';
  if (!fs.existsSync(manifestPath))
    return;
  for (const staticBundle of ['templates/assets/js/shell-core/index.js', 'templates/assets/js/apps/reader/index.js']) {
    if (!fs.existsSync(staticBundle))
      continue;
    const code = fs.readFileSync(staticBundle, 'utf8');
    for (const marker of ['--holo-rx', '--book-open-angle', 'data-time-machine-active', 'data-coverflow-offset']) {
      assert.equal(code.includes(marker), false, `${staticBundle} must not statically inline showcase code (${marker})`);
    }
  }
});
