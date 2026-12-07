import test from 'node:test';
import assert from 'node:assert/strict';
test('computes Dock magnification via cached Float64Array rest centers and GPU translate3d/scale with zero getBoundingClientRect calls during pointermove', async () => {
  const { computeGaussianDockFrame } = await import('../src/shell/desktop-shell/runtime/desktop/dock-geometry.js');
  const { mountDock } = await import('../src/shell/desktop-shell/runtime/desktop/dock-runtime.js');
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
  const cleanup = mountDock({ $el: dockEl, $refs: { dockBar } });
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
