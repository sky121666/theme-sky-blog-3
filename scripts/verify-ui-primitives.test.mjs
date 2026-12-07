import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('defines all 10 shared macOS 27 UI primitives with zero-CLS single-cell grid button stack and >=44px coarse-pointer targets', () => {
  assert.equal(fs.existsSync('src/design-system/primitives/primitives.css'), true);
  assert.equal(fs.existsSync('src/design-system/primitives/index.ts'), true);
  const css = fs.readFileSync('src/design-system/primitives/primitives.css', 'utf8');
  for (const cls of ['.sky-split-layout', '.sky-sidebar-nav',
    '.sky-window-subheader', '.sky-segmented', '.sky-btn', '.sky-btn__stack', '.sky-popover-menu', '.sky-toast-capsule', '.sky-state-placeholder', '.sky-media-frame', '.sky-filter-toolbar']) {
    assert.ok(css.includes(cls), `primitives.css missing primitive selector: ${cls}`);
  }
  assert.match(css, /grid-area:\s*1\s*\/\s*1/, 'TactileButton must overlay idle/loading/done in single-cell grid for 0px width shift');
  assert.match(css, /@media\s*\(\s*pointer:\s*coarse\s*\)[\s\S]*?min-height:\s*44px/);
});
test('marks already-cached MediaFrame images instant without flash and reveals async decoded images cleanly', async () => {
  const { bindOpticalMediaReveal } = await import('../src/design-system/primitives/index.ts');
  const cachedImg = {
    complete: true, naturalWidth: 800, dataset: {}
  };
  let decodeResolve;
  const asyncImg = { complete: false, naturalWidth: 0, dataset: {}, decode: () => new Promise((resolve) => { decodeResolve = resolve; }), addEventListener() { } };
  const fakeRoot = { querySelectorAll: () => [cachedImg, asyncImg] };
  const ac = new AbortController();
  bindOpticalMediaReveal(fakeRoot, ac.signal);
  assert.equal(cachedImg.dataset.mediaReady, 'instant', 'cached image must reveal synchronously in 0ms without blur flash');
  assert.equal(asyncImg.dataset.mediaReady, 'loading');
  decodeResolve();
  await new Promise((r) => setImmediate(r));
  assert.equal(asyncImg.dataset.mediaReady, 'revealed');
});
