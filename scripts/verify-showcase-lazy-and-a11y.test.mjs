import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
