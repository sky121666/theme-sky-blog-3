import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getEventListeners } from 'node:events';
import { morphRectToWindow, playWindowMotion } from '../src/core/motion/continuity.ts';
import { createFlipReorderController } from '../src/core/motion/flip-reorder.ts';
import { SPRING_PRESETS } from '../src/core/motion/springs.ts';

function motionEnvironment(t) {
  const media = Object.assign(new EventTarget(), { matches: false });
  const previous = globalThis.window;
  globalThis.window = { matchMedia: () => media, getComputedStyle: el => el.computed };
  t.after(() => {
    globalThis.window = previous;
    assert.equal(getEventListeners(media, 'change').length, 0);
  });
  return (matches) => {
    media.matches = matches;
    media.dispatchEvent(new Event('change'));
  };
}

function surface() {
  return {
    left: 0, offset: 0, animations: [],
    getBoundingClientRect() {
      return { left: this.left + this.offset, top: 0, width: 800, height: 600 };
    },
    animate(frames, timing) {
      const animation = {
        frames, timing, cancelled: false,
        cancel: () => {
          animation.cancelled = true;
          this.offset = 0;
          this.computed = { transform: 'none', opacity: '1' };
          animation.oncancel?.();
        }
      };
      this.animations.push(animation);
      return animation;
    }
  };
}

test('reversing a launch captures the displayed transform and opacity before relinquishing the old animation', async t => {
  motionEnvironment(t);
  const windowEl = surface();
  const changes = [];
  const sourceRect = { left: 6, top: 700, width: 48, height: 48 };
  const launch = direction => morphRectToWindow({
    windowEl, sourceRect, direction, onInteractingChange: value => changes.push(value)
  });
  const open = launch('open');
  const first = windowEl.animations[0];
  assert.equal(first.timing.duration, 300);
  const visible = { transform: 'matrix(0.6, 0, 0, 0.6, -115, 170)', opacity: '0.55' };
  windowEl.computed = visible;
  const closing = launch('close');
  const second = windowEl.animations[1];
  assert.equal(await open.done, false);
  assert.equal(first.cancelled, true);
  assert.equal(second.frames[0].transform, visible.transform);
  assert.equal(Number(second.frames[0].opacity), 0.55);
  assert.deepEqual(second.frames[1], first.frames[0]);
  first.onfinish();
  open.cancel();
  assert.deepEqual(changes, [true, false, true]);
  second.onfinish();
  assert.equal(await closing.done, true);
  assert.deepEqual(changes, [true, false, true, false]);
});

test('runtime motion preference cancels window and content animations, then permits only a short fade', async t => {
  const reduce = motionEnvironment(t);
  const windowEl = surface();
  const pane = surface();
  const sourceRect = { left: 0, top: 800, width: 48, height: 48 };
  const launch = () => morphRectToWindow({ windowEl, sourceRect, direction: 'open' });
  const open = launch();
  const enter = playWindowMotion(pane, [{ translate: '10px 0px' }, { translate: '0px 0px' }], { duration: 160 });
  reduce(true);
  assert.equal(windowEl.animations[0].cancelled, true);
  assert.equal(pane.animations[0].cancelled, true);
  assert.deepEqual(await Promise.all([open.done, enter.done]), [false, false]);
  const skipped = playWindowMotion(pane, [{ translate: '0px 5px' }, { translate: '0px 0px' }], { duration: 160 });
  assert.equal(pane.animations.length, 1);
  assert.equal(await skipped.done, true);
  const fade = launch();
  const effect = windowEl.animations.at(-1);
  assert.deepEqual(effect.frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(effect.timing.duration, 100);
  effect.onfinish();
  assert.equal(await fade.done, true);
  reduce(false);
  const next = launch();
  assert.equal(windowEl.animations.at(-1).timing.duration, 300);
  next.cancel();
});

test('FLIP retargets from visible subpixels to untransformed layout and leaves drag scale alone', t => {
  const reduce = motionEnvironment(t);
  const flip = createFlipReorderController({ durationMs: 220 });
  const card = surface();
  const removed = surface();
  flip.capturePositions([card, removed]);
  card.left = removed.left = 100;
  flip.playReflow([card, removed]);
  const first = card.animations[0];
  card.offset = -20.25;
  flip.capturePositions([card, removed]);
  card.left = 0;
  flip.playReflow([card]);
  const second = card.animations[1];
  assert.equal(first.cancelled, true);
  assert.equal(removed.animations[0].cancelled, true);
  assert.deepEqual(second.frames, [{ translate: '79.75px 0px' }, { translate: '0px 0px' }]);
  assert.equal(second.timing.duration, 220);
  assert.equal(second.timing.easing, SPRING_PRESETS.snappy.easing);
  first.onfinish();
  flip.playReflow([card]);
  assert.equal(second.cancelled, false);
  reduce(true);
  assert.equal(second.cancelled, true);
  flip.capturePositions([card]);
  card.left = 100;
  reduce(false);
  flip.playReflow([card]);
  assert.equal(card.animations.length, 2, 'reduced-motion capture must not leak into a later reflow');
});

test('FLIP reads all targets before playback and one unsupported effect cannot block its neighbors', () => {
  const flip = createFlipReorderController();
  const a = surface();
  const b = surface();
  const bad = { ...surface(), animate() { throw new Error('unsupported effect'); } };
  const items = [bad, a, b];
  flip.capturePositions(items);
  for (const card of items) card.left = 40;
  const read = b.getBoundingClientRect.bind(b);
  b.getBoundingClientRect = () => {
    assert.equal(a.animations.length, 0);
    return read();
  };
  flip.playReflow(items);
  assert.equal(a.animations.length, 1);
  assert.equal(b.animations.length, 1);
  assert.equal(a.animations[0].timing.duration, 240);
  a.animations[0].onfinish();
  b.animations[0].onfinish();
});

test('interrupts open spatial continuity morph cleanly on mid-flight close/retarget and always resets interaction state', async () => {
  const interactingLog = [];
  let cancelCalled = 0;
  const fakeWindowEl = {
    style: { transform: '', opacity: '', pointerEvents: '', setProperty() { }, removeProperty() { } }, dataset: {},
    getBoundingClientRect: () => ({ left: 200, top: 100, width: 900, height: 620 }), animate() {
      let finishReject;
      const finished = new Promise((_res, rej) => { finishReject = rej; });
      finished.catch(() => { });
      return {
        finished, cancel() {
          cancelCalled += 1;
          finishReject?.(new Error('AbortError'));
        }
      };
    }
  };
  const openMorph = morphRectToWindow({
    sourceRect: { left: 680, top: 840, width: 48, height: 48 }, windowEl: fakeWindowEl, direction: 'open',
    onInteractingChange: (active) => interactingLog.push(active)
  });
  openMorph.cancel();
  await openMorph.done;
  assert.equal(cancelCalled, 1);
  assert.equal(fakeWindowEl.style.pointerEvents, '');
  assert.equal(interactingLog.at(-1), false, 'interaction flag must deterministically reset on mid-flight cancel');
});
test('cancels destructive commit and invokes undo callback when Toast Undo is clicked within 5s window', async () => {
  const { createToastManager } = await import('../src/core/motion/toast.ts');
  let undone = 0;
  let committed = 0;
  const timers = [];
  const manager = createToastManager({
    setTimeoutFn: (fn, ms) => {
      const item = { fn, ms, cleared: false };
      timers.push(item);
      return item;
    }, clearTimeoutFn: (item) => {
      if (item)
        item.cleared = true;
    }
  });
  const handle = manager.show({
    message: '已移除小组件', undoLabel: '撤销', durationMs: 5000, onUndo: () => { undone += 1; },
    onCommit: () => { committed += 1; }
  });
  assert.equal(manager.activeCount(), 1);
  handle.undo();
  for (const t of timers) {
    if (!t.cleared)
      t.fn();
  }
  assert.equal(undone, 1);
  assert.equal(committed, 0);
  assert.equal(manager.activeCount(), 0);
});
test('keeps dev-tuning-panel out of shell-core static bundle closure', () => {
  const shellPath = 'templates/assets/js/shell-core/index.js';
  const lazyChunkPath = 'templates/assets/js/chunks/motion/dev-tuning-panel.js';
  if (fs.existsSync(shellPath)) {
    const code = fs.readFileSync(shellPath, 'utf8');
    assert.equal(fs.existsSync(lazyChunkPath), true, 'dev-tuning-panel must be emitted as an isolated dynamic chunk');
    assert.equal(code.includes('sky-dev-motion-panel'), false, 'dev-tuning-panel DOM implementation must remain outside shell-core static bundle');
  }
});
