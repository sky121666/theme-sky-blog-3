import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('interrupts open spatial continuity morph cleanly on mid-flight close/retarget and always resets interaction state', async () => {
  const { morphRectToWindow } = await import('../src/core/motion/continuity.ts');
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
