import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { afterEach, test } from 'node:test';
import { computeAlignedIconPlacements, measureDesktopGrid, projectDesktopLayout } from '../src/shell/desktop-shell/runtime/desktop/surface/layout-projection.js';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
// The default toast manager captures document on import. Exercise its real undo button.
const toastDocument = {};
globalThis.document = toastDocument;
await import('../src/core/motion/toast.ts');
globalThis.document = originalDocument;
const { registerDesktopSurface } = await import('../src/shell/desktop-shell/runtime/desktop/surface/index.js');
const { editModeMethods } = await import('../src/shell/desktop-shell/runtime/desktop/surface/edit-mode.js');
const { dragMethods } = await import('../src/shell/desktop-shell/runtime/desktop/surface/drag.js');
afterEach(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
});

function fixture({ width = 1344, height = 600, hideOnMobile = false } = {}) {
  let factory;
  registerDesktopSurface({ data(_name, create) { factory = create; } });
  const surface = factory();
  const shell = { clientWidth: width };
  const layer = { clientHeight: height };
  surface.$refs = { gridShell: shell, layer };
  surface.columns = 16;
  surface.gap = 16;
  surface.serverLayoutPayload = { columns: 16 };
  surface.hideOnMobile = hideOnMobile;
  surface.isEditing = true;
  surface.serverLayoutMutationVersion = 7;
  surface.serverLayoutSavedMutationVersion = 6;
  surface.serverLayoutSaveState = 'dirty';
  globalThis.window = {
    innerWidth: width,
    innerHeight: height,
    getComputedStyle: () => ({ paddingTop: '0px' }),
    setTimeout: () => 1,
    clearTimeout() {}
  };
  globalThis.document = { body: { dataset: {} } };
  return { surface, shell, layer };
}

function placement(node) {
  return { x: node.x, y: node.y, baseX: node.baseX, baseY: node.baseY };
}

function gestureFixture() {
  const { surface } = fixture();
  const frames = new Map();
  let sequence = 0;
  globalThis.window = Object.assign(new EventTarget(), window, {
    requestAnimationFrame(callback) { frames.set(++sequence, callback); return sequence; },
    cancelAnimationFrame(id) { frames.delete(id); }
  });
  document.body.style = { userSelect: 'text' };
  const paint = () => {
    for (const [id, callback] of frames) {
      frames.delete(id);
      callback();
    }
  };
  Object.assign(surface, editModeMethods, dragMethods, {
    isHome: true, enabled: true, editEnabled: true, canManageDefaultDesktopLayout: true,
    editStage: 'decorate', cellSize: 64, currentColumns: 6, maxVisibleRows: 4, gridWidth: 464,
    serverLayoutSavedMutationVersion: 7, serverLayoutSaveState: 'idle',
    $nextTick() {}, syncDesktopBodyState() {}, endCenterSheetDrag() {},
    icons: [[1, 1], [2, 2], [4, 1]].map(([x, y], i) => ({
      key: ['a', 'b', 'c'][i], kind: 'icon', x, y, baseX: x + 6, baseY: y, w: 1, h: 1
    })),
    widgets: [
      { key: 'clock', kind: 'widget', x: 3, y: 2, baseX: 9, baseY: 2, w: 2, h: 2 },
      { key: 'hidden', kind: 'widget', x: 6, y: 4, w: 1, h: 1, hidden: true },
      { key: 'panel', kind: 'widget', x: 5, y: 3, w: 2, h: 2, surface: 'notification-center' }
    ]
  });
  surface.syncResponsiveVisibility();
  let reads = 0;
  let captured = null;
  function target(rect) {
    return Object.assign(new EventTarget(), {
      innerHTML: '<span></span>',
      closest() { return null; },
      getBoundingClientRect() { reads++; return rect; },
      setPointerCapture(id) { captured = id; },
      hasPointerCapture(id) { return captured === id; },
      releasePointerCapture() { captured = null; }
    });
  }
  const grid = target({ left: 40, top: 20, width: 464, height: 304 });
  const gridShell = Object.assign(target({ left: 40, top: 20 }), { clientWidth: 480, clientHeight: 320 });
  Object.assign(surface.$refs, { grid, gridShell });
  const event = (x, y, extra = {}) => ({
    clientX: 40 + x, clientY: 20 + y, pointerId: 7, button: 0, pointerType: 'mouse',
    preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra
  });
  const click = (key, extra = {}) => surface.handleDesktopIconClick(event(0, 0, extra), key);
  const blank = (x, y, extra) => surface.handleDesktopGridPointerDown(event(x, y, {
    currentTarget: gridShell, target: gridShell, ...extra
  }));
  const press = (key, extra) => {
    const icon = surface.findIconByKey(key);
    const x = (icon.x - 1) * 80;
    const y = (icon.y - 1) * 80;
    const anchor = target({ left: 40 + x, top: 20 + y, width: 64, height: 80 });
    const down = event(x + 12, y + 12, { currentTarget: anchor, target: anchor, ...extra });
    surface.handleDesktopGridPointerDown(down);
    surface.beginIconDrag(key, down);
    return anchor;
  };
  // Exercise the window listeners, including events that arrive after cancellation.
  const dispatchPointer = (type, point) => window.dispatchEvent(Object.assign(new Event(type), point));
  const move = (x, y, pointerId = 7) => dispatchPointer('pointermove', event(x, y, { pointerId }));
  const release = (pointerId = 7, at = null) =>
    dispatchPointer('pointerup', at ? event(at[0], at[1], { pointerId }) : { pointerId });
  const followup = () => {
    const click = event(0, 0, { detail: 1 });
    surface.handleDesktopGridClick(click);
    assert.ok(click.prevented && click.stopped, 'generated click cannot collapse the group');
  };
  function assertReleased() {
    assert.equal(captured, null);
    assert.equal(frames.size, 0);
    assert.equal(document.body.style.userSelect, 'text');
    assert.equal(surface.dragState.active, false);
    assert.equal(surface.previewPlacement, null);
    assert.equal(surface.dragMoveHandler, null);
    assert.equal(surface.dragEndHandler, null);
    assert.equal(surface.dragCancelHandler, null);
    assert.deepEqual(surface.snapGuides, []);
    for (const type of ['pointermove', 'pointerup', 'pointercancel', 'blur', 'pagehide']) {
      assert.equal(getEventListeners(window, type).length, 0, type);
    }
    assert.equal(getEventListeners(gridShell, 'scroll').length, 0);
  }
  return { surface, gridShell, target, event, click, press, blank, move, release, paint, followup, assertReleased,
    frames, reads: () => reads };
}

test('modifier clicks toggle or extend only in decorate mode and Escape clears before exiting', () => {
  const { surface, click, press, release } = gestureFixture();
  click('a');
  press('b', { metaKey: true });
  release();
  click('b', { metaKey: true });
  click('c', { shiftKey: true });
  click('b', { shiftKey: true });
  click('a', { ctrlKey: true });
  assert.deepEqual([...surface.selectedIconKeys], ['b', 'c']);
  assert.match(surface.desktopNodeSlotClassName(surface.icons[1]), /is-selected/);
  assert.doesNotMatch(surface.desktopNodeSlotClassName(surface.icons[0]), /is-selected/);
  let exits = 0;
  surface.exitEditMode = () => exits++;
  const escape = () => surface.handleDesktopKeydown({ key: 'Escape', preventDefault() {} });
  escape();
  assert.equal(exits, 0);
  assert.equal(surface.selectedIconKeys.size, 0);
  assert.equal(surface.selectedDesktopKey, null);
  escape();
  assert.equal(exits, 1);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
});

test('blank marquee uses a 6px threshold, reverse rectangles and initial selection, without layout reads on move', () => {
  const { surface, blank, move, paint, click, release, followup, reads, assertReleased } = gestureFixture();
  click('c');
  blank(155, 170, { shiftKey: true });
  const geometryReads = reads();
  move(152, 166);
  paint();
  assert.equal(surface.dragState.hasMoved, false);
  assert.deepEqual([...surface.selectedIconKeys], ['c']);
  move(10, 10, 9);
  paint();
  release(9);
  assert.equal(surface.dragState.active, true);
  move(10, 10);
  paint();
  assert.deepEqual([...surface.selectedIconKeys], ['c', 'a', 'b']);
  assert.match(surface.dragState.marqueeStyle, /left:10px;top:10px;width:145px;height:160px/);
  move(129, 142);
  paint();
  assert.deepEqual([...surface.selectedIconKeys], ['c', 'b']);
  assert.equal(reads(), geometryReads);
  release();
  followup();
  assertReleased();
  blank(155, 170, { ctrlKey: true });
  move(10, 10);
  release();
  followup();
  assert.deepEqual([...surface.selectedIconKeys], ['c', 'a']);
  surface.handleDesktopSurfaceOutsideClick({ target: { closest() { return null; } } });
  assert.equal(surface.selectedIconKeys.size, 0);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
});

test('group drag snaps around widgets and other icons, then commits exactly the preview in one mutation', () => {
  const { surface, click, press, move, paint, release, followup, reads, frames, assertReleased } = gestureFixture();
  click('a');
  click('b', { shiftKey: true });
  const fixed = structuredClone([surface.icons[2], ...surface.widgets]);
  const cancelled = [];
  surface.cancelIconArrangement = key => cancelled.push(key);
  press('b');
  const geometryReads = reads();
  move(230, 92);
  move(252, 92);
  assert.equal(frames.size, 1);
  paint();
  assert.deepEqual(cancelled, ['b', 'a']);
  assert.match(surface.desktopNodeClassName(surface.icons[0]), /is-drag-source/);
  assert.doesNotMatch(surface.desktopNodeSlotClassName(surface.icons[2]), /is-drag-source/);
  assert.equal(surface.dragState.iconDrop.adjusted, true, 'the clock blocks the anchor');
  move(332, 92);
  paint();
  assert.equal(surface.dragState.iconDrop.adjusted, true, 'icon c blocks the other member');
  assert.deepEqual(surface.dragState.iconDrop.placements.map(({ x, y }) => [x, y]), [[6, 2], [5, 1]]);
  move(940, 700);
  paint();
  assert.deepEqual(surface.snapGuides.filter(g => g.axis.includes('is-edge')).map(g => g.key), ['right', 'bottom']);
  const preview = structuredClone(surface.dragState.iconDrop.placements);
  assert.deepEqual(preview.map(({ x, y }) => [x, y]), [[6, 4], [5, 3]]);
  assert.equal(reads(), geometryReads);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  release();
  followup();
  for (const { key, x, y } of preview) {
    assert.deepEqual(placement(surface.findIconByKey(key)), { x, y, baseX: x, baseY: y });
  }
  assert.deepEqual([surface.icons[2], ...surface.widgets], fixed);
  assert.equal(surface.selectedIconKeys.size, 2);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('selection leaves holes free, rejects a group too tall for the grid and never dirties a no-op', () => {
  const { surface, click, press, move, paint, release, assertReleased } = gestureFixture();
  Object.assign(surface.icons[1], { x: 3, y: 1 });
  Object.assign(surface.icons[2], { x: 2, y: 2 });
  surface.widgets = [];
  click('a');
  click('b', { metaKey: true });
  press('a');
  move(12, 92);
  paint();
  assert.deepEqual(surface.dragState.iconDrop.placements.map(({ x, y }) => [x, y]), [[1, 2], [3, 2]]);
  move(-300, -300);
  release();
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  assert.equal(surface.icons[0].baseX, 7);
  surface.icons[1].y = 5;
  press('b');
  move(332, 92);
  paint();
  assert.equal(surface.previewPlacement, null);
  release();
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  assertReleased();
});

test('touch keeps blank scrolling and single drag, and permission or stage changes cannot commit a preview', () => {
  const { surface, blank, press, click, move, release, paint, assertReleased } = gestureFixture();
  for (const [field, value] of Object.entries({ isHome: false, enabled: false, editEnabled: false,
    canManageDefaultDesktopLayout: false, isEditing: false, editStage: 'add', widgetsDisposed: true })) {
    const initial = surface[field];
    surface[field] = value;
    press('a');
    blank(155, 170);
    assert.equal(surface.dragState.active, false, field);
    surface[field] = initial;
  }
  blank(155, 170, { pointerType: 'touch' });
  blank(155, 170, { button: 2 });
  blank(155, 170, { target: {} });
  assert.equal(surface.dragState.active, false);
  click('a');
  click('b', { shiftKey: true });
  press('a', { pointerType: 'touch' });
  move(12, 252);
  release();
  assert.equal(surface.icons[0].y, 4);
  assert.equal(surface.icons[1].y, 2);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  press('b');
  move(412, 92);
  paint();
  surface.canManageDefaultDesktopLayout = false;
  release();
  assert.equal(surface.icons[1].x, 2);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('a stale target rejects the entire group instead of moving a subset or displacing a new obstacle', () => {
  const { surface, click, press, move, release, paint, assertReleased } = gestureFixture();
  const before = structuredClone(surface.icons);
  click('a');
  click('b', { shiftKey: true });
  press('b');
  move(412, 252);
  paint();
  assert.equal(surface.previewPlacement.x, 6);
  surface.widgets.find(widget => widget.key === 'hidden').hidden = false;
  release();
  assert.deepEqual(surface.icons, before);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  assertReleased();
});

test('notification-to-desktop drag clears selection, keeps pointer ownership and emits one layout change', () => {
  const { surface, click, move, release, assertReleased } = gestureFixture();
  document.getElementById = () => null;
  const before = structuredClone(surface.icons);
  const widget = surface.widgets.find(widget => widget.key === 'panel');
  const changes = [];
  window.addEventListener('theme-notification-widgets-change', event => changes.push(event.detail.widgets));
  click('a');
  click('b', { metaKey: true });
  surface.beginWidgetDragFromNotification(widget, {
    pointerId: 7, markup: '', clientX: 600, clientY: 120,
    rect: { left: 588, top: 108, width: 144, height: 144 }
  });
  assert.equal(surface.selectedIconKeys.size, 0);
  move(332, 92);
  release(8);
  assert.equal(widget.surface, 'notification-center');
  release();
  assert.equal(widget.surface, 'desktop');
  assert.deepEqual(placement(widget), { x: 5, y: 2, baseX: 5, baseY: 2 });
  assert.deepEqual(surface.icons, before);
  assert.equal(changes.length, 1);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

function widgetDragFixture() {
  const fixture = gestureFixture();
  const { surface, target, event } = fixture;
  document.getElementById = () => null;
  const clock = surface.widgets.find(widget => widget.key === 'clock');
  const anchor = target({ left: 200, top: 100, width: 144, height: 144 });
  const down = event(180, 110, { currentTarget: anchor, target: anchor });
  const start = extra => surface.beginWidgetDrag(clock, { ...down, ...extra });
  // Drive the notification center as a real target: its cards are empty and its
  // two-column list keeps the desktop's grid metrics out of the drop resolution.
  const panel = () => {
    let panelReads = 0;
    const list = {
      getBoundingClientRect: () => ({ left: 716, top: 80, width: 248, height: 400 }),
      querySelectorAll: () => []
    };
    const node = {
      getBoundingClientRect() { panelReads++; return { left: 700, top: 40, right: 980, bottom: 600 }; },
      querySelector: selector => selector === '.notification-center-widget-list' ? list : null
    };
    document.getElementById = id => id === 'notification-center-panel' ? node : null;
    return { reads: () => panelReads };
  };
  return { ...fixture, clock, anchor, start, panel };
}

test('widget moves coalesce into one measurement per frame and pointerup commits its newer cell', () => {
  const { surface, clock, start, move, release, paint, reads, frames, assertReleased } = widgetDragFixture();
  const changes = [];
  window.addEventListener('theme-notification-widgets-change', event => changes.push(event.detail.widgets));
  start();
  const before = reads();
  move(260, 110);
  move(200, 190);
  move(340, 150);
  assert.equal(frames.size, 1);
  assert.equal(reads(), before, 'three widget moves in one frame never measure the grid');
  paint();
  assert.equal(frames.size, 0);
  assert.equal(reads(), before + 1, 'the frame measures the final widget position once');
  assert.deepEqual({ x: surface.previewPlacement.x, y: surface.previewPlacement.y }, { x: 5, y: 3 });
  assert.equal(surface.serverLayoutMutationVersion, 7);
  release(7, [20, 270]);
  assert.deepEqual(placement(clock), { x: 1, y: 3, baseX: 1, baseY: 3 },
    'a pointerup newer than the last move cannot land back on the painted cell');
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assert.equal(changes.length, 1);
  assertReleased();
});

test('crossing desktop and notification center in one frame measures only the final position and commits it', () => {
  const { surface, clock, start, panel, move, release, paint, reads, frames, assertReleased } = widgetDragFixture();
  const panelProbe = panel();
  const changes = [];
  window.addEventListener('theme-notification-widgets-change', event => changes.push(event.detail.widgets));
  start();
  const gridReads = reads();
  move(700, 100);
  move(200, 190);
  move(720, 140);
  assert.equal(frames.size, 1);
  assert.equal(reads(), gridReads, 'the desktop grid is not measured before the frame');
  assert.equal(panelProbe.reads(), 0, 'the notification panel is not measured before the frame');
  paint();
  assert.equal(reads(), gridReads, 'the panel-to-desktop trip never measures the grid');
  assert.equal(panelProbe.reads(), 1, 'only the final panel position is measured once');
  assert.equal(surface.previewPlacement, null);
  assert.equal(surface.dragState.notificationDropActive, true);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  release(7, [20, 270]);
  assert.equal(clock.surface, 'desktop');
  assert.deepEqual(placement(clock), { x: 1, y: 3, baseX: 1, baseY: 3 });
  assert.equal(surface.dragState.notificationDropActive, false);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assert.equal(changes.length, 1);
  assertReleased();
});

test('a widget drag ignores foreign pointers without losing its queued frame', () => {
  const { surface, clock, start, panel, move, release, paint, reads, frames, assertReleased } = widgetDragFixture();
  panel();
  start();
  const gridReads = reads();
  move(260, 110);
  move(400, 300, 9);
  assert.equal(frames.size, 1);
  assert.equal(reads(), gridReads, 'a foreign move never triggers a measurement');
  paint();
  assert.deepEqual({ x: surface.previewPlacement.x, y: surface.previewPlacement.y }, { x: 4, y: 2 });
  release(9, [20, 270]);
  assert.equal(surface.dragState.active, true, 'a foreign pointerup cannot end the drag');
  assert.equal(surface.serverLayoutMutationVersion, 7);
  release();
  assert.deepEqual(placement(clock), { x: 4, y: 2, baseX: 4, baseY: 2 });
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('plain clicks, invalid coordinates and revoked editing never commit a widget move', () => {
  const { surface, clock, start, move, release, paint, frames, assertReleased } = widgetDragFixture();
  const before = placement(clock);
  start();
  move(181, 111);
  paint();
  assert.equal(surface.dragState.hasMoved, false, 'moves inside the 6px threshold are not drags');
  surface.dragMoveHandler({ pointerId: 7 });
  surface.dragMoveHandler({ pointerId: 7, clientX: Number.NaN, clientY: 40 });
  assert.equal(frames.size, 0, 'coordinate-less moves never queue a frame');
  assert.equal(surface.dragState.hasMoved, false);
  release();
  assert.deepEqual(placement(clock), before);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  assertReleased();

  start();
  move(260, 110);
  release(7, [Number.NaN, 40]);
  assert.deepEqual(placement(clock), { x: 4, y: 2, baseX: 4, baseY: 2 },
    'an invalid pointerup falls back to the last valid move');
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();

  surface.isEditing = false;
  start();
  assert.equal(surface.dragState.active, false, 'editing permission still gates widget drags');
  surface.isEditing = true;
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('widget cancellations discard queued frames without committing', () => {
  for (const reason of ['blur', 'pointercancel', 'lostpointercapture', 'destroy']) {
    const { surface, clock, anchor, start, move, paint, frames, assertReleased } = widgetDragFixture();
    const changes = [];
    window.addEventListener('theme-notification-widgets-change', event => changes.push(event.detail));
    start();
    const before = placement(clock);
    move(260, 110);
    move(340, 150);
    assert.equal(frames.size, 1, reason);
    if (reason === 'lostpointercapture') anchor.dispatchEvent(new Event(reason));
    else if (reason === 'destroy') surface.destroy();
    else window.dispatchEvent(new Event(reason));
    paint();
    assert.equal(frames.size, 0, reason);
    assert.equal(surface.dragState.active, false, reason);
    assert.deepEqual(placement(clock), before, reason);
    assert.equal(surface.serverLayoutMutationVersion, 7, reason);
    assert.equal(changes.length, 0, reason);
    assertReleased();
  }
});

test('without requestAnimationFrame widget moves still apply synchronously', () => {
  const { surface, clock, start, move, release, reads, frames, assertReleased } = widgetDragFixture();
  window.requestAnimationFrame = undefined;
  start();
  const gridReads = reads();
  move(260, 110);
  assert.equal(frames.size, 0);
  assert.equal(reads(), gridReads + 1, 'each move measures immediately when no frame scheduler exists');
  assert.deepEqual({ x: surface.previewPlacement.x, y: surface.previewPlacement.y }, { x: 4, y: 2 });
  move(340, 150);
  assert.equal(reads(), gridReads + 2);
  release();
  assert.deepEqual(placement(clock), { x: 5, y: 3, baseX: 5, baseY: 3 });
  assertReleased();
});

test('a notification-sourced widget drag batches frames without a currentTarget', () => {
  const { surface, panel, move, release, paint, reads, frames, assertReleased } = widgetDragFixture();
  panel();
  const widget = surface.widgets.find(item => item.key === 'panel');
  const before = placement(widget);
  surface.beginWidgetDragFromNotification(widget, {
    pointerId: 7, markup: '', clientX: 600, clientY: 120,
    rect: { left: 588, top: 108, width: 144, height: 144 }
  });
  assert.equal(getEventListeners(window, 'pointermove').length, 1);
  assert.equal(surface.dragGhostStyle, '');
  assert.equal(surface.previewPlacement, null);
  const gridReads = reads();
  move(200, 190);
  move(260, 110);
  assert.equal(frames.size, 1);
  assert.equal(reads(), gridReads);
  paint();
  assert.equal(reads(), gridReads + 1);
  assert.deepEqual({ x: surface.previewPlacement.x, y: surface.previewPlacement.y }, { x: 5, y: 2 });
  release();
  assert.equal(widget.surface, 'desktop');
  assert.notDeepEqual(placement(widget), before);
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('cancel, capture loss, scroll, resize, blur, editing exit and destruction release gestures and queued frames', () => {
  for (const reason of ['pointercancel', 'lostpointercapture', 'scroll', 'resize', 'blur', 'exit', 'destroy', 'Escape']) {
    const { surface, gridShell, click, press, move, paint, assertReleased } = gestureFixture();
    click('a');
    click('b', { shiftKey: true });
    const anchor = press('a');
    move(172, 252);
    paint();
    move(92, 252);
    surface.onDragCancel({ pointerId: 8 });
    assert.equal(surface.dragState.active, true);
    if (reason === 'exit') surface.finishDesktopEditingSync();
    else if (reason === 'destroy') surface.destroy();
    else if (reason === 'resize') surface.syncGridMetrics();
    else if (reason === 'Escape') surface.handleDesktopKeydown({ key: reason, preventDefault() {} });
    else if (reason === 'lostpointercapture') anchor.dispatchEvent(new Event(reason));
    else if (reason === 'scroll') gridShell.dispatchEvent(new Event(reason));
    else window.dispatchEvent(new Event(reason));
    paint();
    assertReleased();
    assert.equal(getEventListeners(anchor, 'lostpointercapture').length, 0);
    assert.equal(surface.selectedIconKeys.size, 0, reason);
    assert.equal(surface.hasUnsavedDesktopChanges(), false, reason);
  }
});

function installMotionSlots(surface, left = 0, top = 0) {
  const operations = [];
  const animations = [];
  const slots = surface.icons.map((icon) => ({
    dataset: { desktopKey: icon.key }, isConnected: true,
    getBoundingClientRect() {
      operations.push('read');
      return { left: this.left, top: this.top };
    },
    animate(frames, options) {
      operations.push('play');
      const animation = { key: icon.key, frames, options, cancel() { operations.push('cancel'); } };
      animations.push(animation);
      return animation;
    }
  }));
  surface.$refs.grid ??= {};
  surface.$refs.grid.querySelectorAll = selector => {
    assert.match(selector, /desktop-node-slot--icon/);
    return slots;
  };
  // Keyed slots keep their old screen positions until Alpine flushes the bindings.
  const render = () => slots.forEach((slot, i) => {
    const { x, y } = surface.icons[i];
    slot.left = left + (x - 1) * 80;
    slot.top = top + (y - 1) * 80;
  });
  render();
  const sync = surface.syncResponsiveVisibility.bind(surface);
  surface.syncResponsiveVisibility = () => { sync(); queueMicrotask(render); };
  return { slots, operations, animations };
}

function dropFixture() {
  const gesture = gestureFixture();
  const media = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = () => media;
  return { ...gesture, media, ...installMotionSlots(gesture.surface, 40, 20) };
}

test('icon release aligns the lifted graphic with its final graphic even with a pending last move', async () => {
  const { surface, slots, operations, animations, press, move, paint, release, reads, assertReleased } = dropFixture();
  // The lifted icon is rotated/scaled, and the real slot includes the label.
  // Its last painted wrapper is still at the previous pointer position.
  const ghost = {
    getBoundingClientRect() { operations.push('ghost'); return { left: 200, top: 20 }; },
    querySelector() {
      return { getBoundingClientRect() {
        operations.push('lifted');
        return { left: 203.5, top: 19, width: 50, height: 50 };
      } };
    }
  };
  surface.$refs.layer.querySelector = () => ghost;
  const slot = slots[0];
  slot.querySelector = () => ({ getBoundingClientRect() {
    operations.push('landed');
    return { left: slot.left + 6, top: slot.top + 4, width: 46, height: 46 };
  } });
  press('a', { clientX: 65, clientY: 56 });
  const geometryReads = reads();
  move(185, 36);
  paint();
  move(404, 131);
  assert.deepEqual(operations, []);
  assert.equal(reads(), geometryReads);
  release();
  assertReleased();
  const committed = structuredClone(surface.icons);
  assert.deepEqual(placement(committed[0]), { x: 6, y: 2, baseX: 6, baseY: 2 });
  await Promise.resolve();
  assert.equal(animations.length, 1);
  const [snap] = animations;
  assert.equal(snap.key, 'a');
  // Ghost center (40+404-25+28.5, 20+131-36+24) to (440+29, 100+27).
  assert.deepEqual(snap.frames, [{ translate: '-21.5px 12px' }, { translate: '0px 0px' }]);
  assert.ok(snap.options.duration > 0 && snap.options.duration <= 180);
  assert.equal(snap.options.delay ?? 0, 0);
  assert.deepEqual(operations, ['lifted', 'ghost', 'landed', 'play']);
  snap.onfinish();
  surface.cancelIconArrangement();
  assert.ok(!operations.includes('cancel'));
  assert.deepEqual(surface.icons, committed);
  assert.equal(surface.serverLayoutMutationVersion, 8);
});

test('group release uses a single anchor offset for all preview slots, including before the first paint', async () => {
  const { surface, click, press, move, release, slots, operations, animations } = dropFixture();
  click('a');
  click('b', { shiftKey: true });
  press('b');
  move(391, 265);
  release();
  await Promise.resolve();
  assert.deepEqual(animations.map(a => a.key).sort(), ['a', 'b']);
  assert.deepEqual(operations, ['read', 'play', 'play'], 'only the final anchor needs measuring');
  assert.deepEqual(slots.map(slot => [slot.left, slot.top]), [[360, 180], [440, 260], [280, 20]]);
  for (const animation of animations) {
    assert.deepEqual(animation.frames, [{ translate: '-21px 13px' }, { translate: '0px 0px' }]);
    assert.equal(animation.options.duration, animations[0].options.duration);
    animation.onfinish();
  }
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assert.deepEqual([...surface.selectedIconKeys], ['b', 'a']);
});

test('re-grabbing a group after an adjusted drop retires both motions before the next snap', async () => {
  const { surface, click, press, move, paint, release, media, animations, operations } = dropFixture();
  click('a');
  click('b', { shiftKey: true });
  press('b');
  move(332, 92);
  paint();
  assert.equal(surface.dragState.iconDrop.adjusted, true);
  release();
  await Promise.resolve();
  assert.deepEqual(animations.map(a => a.frames[0].translate), ['-80px 0px', '-80px 0px']);
  const first = animations.slice();
  // Grab b while it is still 20px left of the committed slot.
  press('b', { clientX: 432, clientY: 112, currentTarget: {
    innerHTML: '', getBoundingClientRect: () => ({ left: 420, top: 100, width: 64, height: 80 })
  } });
  move(394, 246);
  release();
  await Promise.resolve();
  assert.deepEqual(operations, ['read', 'play', 'play', 'cancel', 'cancel', 'read', 'play', 'play']);
  assert.deepEqual(animations.slice(2).map(a => a.frames[0].translate), ['-18px -6px', '-18px -6px']);
  first[0].onfinish();
  first[1].oncancel();
  surface.cancelIconArrangement();
  assert.equal(operations.filter(op => op === 'cancel').length, 4);
  assert.equal(getEventListeners(media, 'change').length, 0);
  assert.equal(surface.serverLayoutMutationVersion, 9);
});

test('icon snapping caps edge travel and skips tiny offsets, cancelled, stale and stationary drops', async () => {
  for (const reason of ['edge', 'tiny', 'cancel', 'stale', 'stationary']) {
    const { surface, press, move, release, paint, animations, assertReleased } = dropFixture();
    press('a');
    if (reason === 'edge') move(1800, 1500);
    else if (reason === 'stationary') move(30, 20);
    else move(reason === 'tiny' ? 413 : 430, 252);
    paint();
    if (reason === 'stale') surface.widgets.find(widget => widget.key === 'hidden').hidden = false;
    if (reason === 'cancel') surface.onDragCancel({ pointerId: 7 });
    else release();
    await Promise.resolve();
    assertReleased();
    assert.equal(surface.serverLayoutMutationVersion, ['tiny', 'edge'].includes(reason) ? 8 : 7, reason);
    if (reason !== 'edge') {
      assert.deepEqual(animations, [], reason);
      continue;
    }
    assert.equal(animations.length, 1);
    const [dx, dy] = animations[0].frames[0].translate.split(' ').map(Number.parseFloat);
    assert.ok(dx > 0 && dy > 0 && Math.hypot(dx, dy) <= surface.cellSize + surface.gap + 0.001);
    assert.deepEqual(animations[0].frames[1], { translate: '0px 0px' });
    animations[0].onfinish();
  }
});

test('pending and active icon snaps respect motion changes, re-drag, and teardown without extra edits', async () => {
  for (const reason of ['reduced', 'before-play', 'during', 're-drag', 'exit', 'destroy', 'destroy-pending']) {
    const { surface, media, press, move, release, paint, animations, operations } = dropFixture();
    media.matches = reason === 'reduced';
    press('a');
    move(430, 252);
    release();
    if (reason === 'before-play') media.matches = true;
    if (reason === 'destroy-pending') surface.destroy();
    await Promise.resolve();
    const playing = ['during', 're-drag', 'exit', 'destroy'].includes(reason);
    assert.equal(animations.length, Number(playing), reason);
    if (reason === 'during') {
      media.matches = true;
      media.dispatchEvent(new Event('change'));
    } else if (reason === 're-drag') {
      press('a');
      move(290, 252);
      paint();
      surface.onDragCancel({ pointerId: 7 });
    } else if (reason === 'exit') surface.finishDesktopEditingSync();
    else if (reason === 'destroy') surface.destroy();
    assert.equal(operations.filter(op => op === 'cancel').length, Number(playing), reason);
    assert.equal(getEventListeners(media, 'change').length, 0, reason);
    assert.equal(surface.serverLayoutMutationVersion, 8, reason);
    assert.equal(surface.serverLayoutSavedMutationVersion, 7, reason);
    assert.deepEqual(placement(surface.icons[0]), { x: 6, y: 4, baseX: 6, baseY: 4 });
  }
});

function arrangementFixture() {
  const { surface } = fixture();
  Object.assign(surface, editModeMethods);
  let undo;
  Object.assign(toastDocument, {
    body: document.body,
    getElementById: () => ({ appendChild() {} }),
    createElement: () => ({
      dataset: {}, style: {}, appendChild() {},
      addEventListener(type, handler) { if (type === 'click') undo = handler; }
    })
  });
  globalThis.document = toastDocument;
  surface.serverLayoutSavedMutationVersion = surface.serverLayoutMutationVersion;
  surface.currentColumns = 16;
  surface.maxVisibleRows = 7;
  surface.iconArrangeDirection = 'right';
  surface.icons = [[15, 1], [1, 4], [16, 3]].map(([x, y], i) => ({
    key: `icon:${i}`, kind: 'icon', w: 1, h: 1, x, y, baseX: x, baseY: y
  }));
  return { surface, ...installMotionSlots(surface), undo: () => undo() };
}

test('Cmd+A still arranges every icon after a group selection and undo restores the clean edit', async () => {
  const { surface, undo } = arrangementFixture();
  const before = structuredClone(surface.icons);
  surface.setDesktopIconSelection(new Set(['icon:0', 'icon:1']));
  let prevented = false;
  surface.handleDesktopKeydown({ key: 'a', metaKey: true, preventDefault() { prevented = true; } });
  await Promise.resolve();
  assert.equal(prevented, true);
  assert.equal(surface.selectedIconKeys.size, 0);
  assert.deepEqual(surface.icons.map(icon => [icon.x, icon.y]), [[16, 1], [16, 2], [16, 3]]);
  undo();
  await Promise.resolve();
  assert.deepEqual(surface.icons, before);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
});

test('arrange batches moved slots before paint and reverses from their visible positions on undo', async () => {
  const { surface, slots, operations, animations, undo } = arrangementFixture();
  const before = structuredClone(surface.icons);
  surface.reArrangeIcons();
  await Promise.resolve();
  assert.deepEqual(operations, ['read', 'read', 'read', 'read', 'play', 'play']);
  const [near, far] = animations;
  assert.deepEqual(near.frames, [{ translate: '-80px 0px' }, { translate: '0px 0px' }]);
  assert.deepEqual(far.frames[0], { translate: '-1200px 160px' });
  assert.ok(near.options.duration >= 180 && near.options.duration < far.options.duration && far.options.duration <= 300);
  for (const animation of animations) assert.equal(animation.options.delay ?? 0, 0);

  operations.length = 0;
  slots[0].left = 1156.5;
  Object.assign(slots[1], { left: 450, top: 180 });
  undo();
  await Promise.resolve();
  assert.deepEqual(operations, ['read', 'read', 'cancel', 'cancel', 'read', 'read', 'play', 'play']);
  assert.deepEqual(animations[2].frames[0], { translate: '36.5px 0px' });
  assert.deepEqual(animations[3].frames[0], { translate: '450px -60px' });
  assert.ok(animations[2].options.duration < animations[3].options.duration);
  assert.deepEqual(surface.icons, before);
  assert.equal(surface.serverLayoutMutationVersion, surface.serverLayoutSavedMutationVersion);
  assert.equal(surface.serverLayoutSaveState, 'idle');

  // A delayed cancel from the outgoing animation must not clear its replacement.
  near.oncancel();
  animations[3].onfinish();
  operations.length = 0;
  surface.reArrangeIcons();
  await Promise.resolve();
  assert.equal(operations.filter(op => op === 'cancel').length, 1);
  undo();
  await Promise.resolve();
});

test('same-turn undo, reduced motion, and anchor-only changes do not play animations', async () => {
  const { surface, operations, animations, undo } = arrangementFixture();
  surface.reArrangeIcons();
  undo();
  await Promise.resolve();
  assert.equal(animations.length, 0);

  operations.length = 0;
  window.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' });
  surface.reArrangeIcons();
  await Promise.resolve();
  assert.deepEqual(surface.icons.map(icon => icon.x), [16, 16, 16]);
  undo();
  await Promise.resolve();
  assert.deepEqual(operations, []);

  window.matchMedia = () => ({ matches: false });
  surface.icons.forEach((icon, index) => Object.assign(icon, { x: 16, y: index + 1 }));
  surface.syncResponsiveVisibility();
  await Promise.resolve();
  surface.reArrangeIcons();
  await Promise.resolve();
  assert.equal(surface.icons[0].baseX, 16);
  undo();
  await Promise.resolve();
  assert.equal(surface.icons[0].baseX, 15);
  assert.deepEqual(operations, []);
});

test('undo after a resize restores the saved anchors on the current grid', async () => {
  for (const hideOnMobile of [false, true]) {
    const { surface, undo } = arrangementFixture();
    surface.hideOnMobile = hideOnMobile;
    surface.iconArrangeDirection = 'left';
    surface.widgets = [{ key: 'clock', kind: 'widget', x: 3, y: 1, baseX: 3, baseY: 1, w: 2, h: 2 }];
    surface.icons.forEach((icon, i) => Object.assign(icon, { x: 16, y: i + 1, baseX: 16, baseY: i + 1 }));
    surface.syncGridMetrics();
    const original = surface.icons.map(placement);
    surface.reArrangeIcons();
    await Promise.resolve();
    surface.$refs.gridShell.clientWidth = 544;
    surface.syncGridMetrics();
    surface.cancelIconArrangement();
    const widgets = structuredClone(surface.widgets);
    assert.equal(surface.currentColumns, 7);
    assert.equal(surface.icons[0].x, 1);
    undo();
    await Promise.resolve();
    assert.deepEqual(surface.icons.map(placement), original.map(icon => ({ ...icon, x: 7 })));
    assert.deepEqual(surface.widgets, widgets);
    assert.equal(surface.gridWidth, surface.measureGridWidth());
    assert.equal(surface.serverLayoutMutationVersion, surface.serverLayoutSavedMutationVersion);
    surface.$refs.gridShell.clientWidth = 1344;
    surface.syncGridMetrics();
    assert.deepEqual(surface.icons.map(placement), original);
  }
});

test('a drag takes over just its moving icon and discarding cancels the rest before replacing coordinates', async () => {
  const { surface, operations, animations, undo } = arrangementFixture();
  const before = structuredClone(surface.icons);
  Object.assign(surface, {
    defaultIcons: before, syncGridMetrics() {}, invalidateWidgetCache() {},
    syncWidgetRuntimes() {}, dispatchNotificationWidgetsChange() {}, updatePreviewForPointer() {}
  });
  surface.reArrangeIcons();
  await Promise.resolve();
  assert.equal(animations.length, 2);
  operations.length = 0;
  surface.dragState = { active: true, kind: 'icon', pointerId: 1, node: surface.icons[0],
    key: surface.icons[0].key, startX: 12, startY: 12, hasMoved: false };
  const move = clientX => dragMethods.onDragMove.call(surface, { pointerId: 1, clientX, clientY: 12 });
  move(15);
  assert.deepEqual(operations, []);
  move(20);
  move(40);
  assert.deepEqual(operations, ['cancel']);
  surface.dragState.active = false;
  surface.discardDesktopEditingChanges();
  assert.deepEqual(operations, ['cancel', 'cancel']);
  assert.deepEqual(surface.icons, before);
  undo();
  assert.equal(surface.serverLayoutSaveState, 'idle', 'a discarded arrangement cannot be undone later');

  surface.reArrangeIcons();
  surface.discardDesktopEditingChanges();
  await Promise.resolve();
  assert.equal(animations.length, 2, 'no stale animation after discarding during the Alpine flush');
  undo();
});

test('the arrangement undo button expires when editing ends and cannot modify a later edit', async () => {
  const { surface, undo } = arrangementFixture();
  Object.assign(surface, { closeDesktopContextMenu() {}, endCenterSheetDrag() {}, endDrag() {}, syncDesktopBodyState() {} });
  surface.reArrangeIcons();
  await Promise.resolve();
  const arranged = surface.icons.map(placement);
  surface.serverLayoutSavedMutationVersion = surface.serverLayoutMutationVersion;
  surface.finishDesktopEditingSync();
  surface.isEditing = true;
  undo();
  assert.deepEqual(surface.icons.map(placement), arranged);
  assert.equal(surface.serverLayoutMutationVersion, surface.serverLayoutSavedMutationVersion);
});

test('height-only metrics preserve an editing placement while refreshing rows and grid height', () => {
  const { surface, layer } = fixture();
  const widget = { key: 'widget:1', kind: 'widget', widget: 'system.clock', x: 3, y: 4, baseX: 10, baseY: 1, w: 2, h: 2, hidden: false };
  surface.widgets = [widget];
  surface.cellSize = 68;
  surface.currentColumns = 16;
  surface.gridWidth = 1328;
  surface.maxVisibleRows = 7;
  const before = { placement: placement(widget), rows: surface.maxVisibleRows, gridStyle: surface.gridStyle };
  layer.clientHeight = 330;
  surface.syncGridMetrics({ normalizeLayout: false });
  assert.deepEqual(placement(widget), before.placement);
  assert.ok(surface.maxVisibleRows < before.rows);
  assert.notEqual(surface.gridStyle, before.gridStyle);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  assert.equal(surface.serverLayoutSaveState, 'dirty');
});

test('default metrics still normalize placement when width changes', () => {
  const { surface, shell } = fixture();
  const widget = { key: 'widget:1', kind: 'widget', widget: 'system.clock', x: 3, y: 4, baseX: 10, baseY: 1, w: 2, h: 2, hidden: false };
  surface.widgets = [widget];
  surface.syncGridMetrics({ normalizeLayout: false });
  shell.clientWidth = 1100;
  surface.syncGridMetrics();
  assert.equal(surface.currentColumns, 13);
  assert.notDeepEqual({ x: widget.x, y: widget.y }, { x: 3, y: 4 });
  assert.equal(widget.baseX, 10);
  assert.equal(widget.baseY, 1);
});

test('mobile height-only metrics do not repack hidden-widget desktop icons', () => {
  const { surface, layer } = fixture({ width: 390, height: 520, hideOnMobile: true });
  surface.icons = Array.from({ length: 4 }, (_, index) => ({
    key: `icon:${index}`, kind: 'icon', x: 2, y: index + 2, baseX: 2, baseY: index + 2, w: 1, h: 1
  }));
  const before = surface.icons.map(placement);
  surface.syncGridMetrics({ normalizeLayout: false });
  layer.clientHeight = 180;
  surface.syncGridMetrics({ normalizeLayout: false });
  assert.deepEqual(surface.icons.map(placement), before);
  assert.equal(surface.maxVisibleRows, 2);
});

test('repeated height measurement does not mutate layout data or save state', () => {
  const { surface } = fixture();
  surface.widgets = [{ key: 'widget:1', kind: 'widget', widget: 'system.clock', x: 3, y: 4, baseX: 10, baseY: 1, w: 2, h: 2, hidden: false }];
  const before = structuredClone({ widgets: surface.widgets, icons: surface.icons });
  surface.syncGridMetrics({ normalizeLayout: false });
  surface.syncGridMetrics({ normalizeLayout: false });
  assert.deepEqual({ widgets: surface.widgets, icons: surface.icons }, before);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  assert.equal(surface.serverLayoutSaveState, 'dirty');
});

test('narrow viewport keeps an explicitly arranged right rail on the right without squeezing widgets', () => {
  const { surface, shell, layer } = fixture({ width: 1344, height: 520 });
  const widget = { key: 'widget:clock', kind: 'widget', widget: 'system.clock', x: 3, y: 1, baseX: 3, baseY: 1, w: 2, h: 2, hidden: false, surface: 'desktop' };
  surface.widgets = [widget];
  surface.icons = Array.from({ length: 4 }, (_, index) => ({
    key: `icon:${index}`, kind: 'icon', x: 16, y: index + 1, baseX: 16, baseY: index + 1, w: 1, h: 1
  }));
  surface.syncGridMetrics();
  assert.equal(surface.currentColumns, 16);
  assert.deepEqual(surface.icons.map((icon) => [icon.x, icon.y]), [[16, 1], [16, 2], [16, 3], [16, 4]]);
  shell.clientWidth = 544;
  surface.syncGridMetrics();
  assert.equal(surface.currentColumns, 7);
  // The saved base columns keep a right rail on the right instead of collapsing icons into column 1.
  assert.deepEqual(surface.icons.map((icon) => [icon.x, icon.y]), [[7, 1], [7, 2], [7, 3], [7, 4]],
    'a right-anchored icon rail must stay on the right after narrowing to 7 columns');
  assert.deepEqual(placement(widget), { x: 3, y: 1, baseX: 3, baseY: 1 },
    'a right icon rail must never squeeze the saved widget placement or its base anchor');
  const narrowed = {
    icons: surface.icons.map(placement),
    widget: placement(widget),
    version: surface.serverLayoutMutationVersion,
    saveState: surface.serverLayoutSaveState
  };
  surface.syncGridMetrics();
  assert.deepEqual({
    icons: surface.icons.map(placement),
    widget: placement(widget),
    version: surface.serverLayoutMutationVersion,
    saveState: surface.serverLayoutSaveState
  }, narrowed, 'repeating the same projection must be idempotent and must not mark a new layout change');
  surface.iconArrangeDirection = 'left';
  surface.syncGridMetrics();
  assert.deepEqual(surface.icons.map(placement), narrowed.icons,
    'changing the arrange direction setting alone must never reflow the existing desktop');
  assert.deepEqual(placement(widget), narrowed.widget);
  surface.iconArrangeDirection = 'right';
  layer.clientHeight = 420;
  surface.syncGridMetrics({ normalizeLayout: false });
  assert.deepEqual(surface.icons.map(placement), narrowed.icons, 'height-only changes must keep the right rail');
  shell.clientWidth = 704;
  surface.syncGridMetrics();
  assert.equal(surface.currentColumns, 9);
  assert.deepEqual(surface.icons.map((icon) => icon.x), [9, 9, 9, 9],
    'above the narrow rail threshold the right icons must follow the current right edge');
  assert.deepEqual(placement(widget), { x: 3, y: 1, baseX: 3, baseY: 1 });
});

test('narrow viewport keeps legacy left rails on the left and widgets independent of icons', () => {
  const { surface, shell } = fixture({ width: 1344, height: 520 });
  const widget = { key: 'widget:clock', kind: 'widget', widget: 'system.clock', x: 13, y: 1, baseX: 13, baseY: 1, w: 2, h: 2, hidden: false, surface: 'desktop' };
  surface.widgets = [widget];
  surface.icons = Array.from({ length: 3 }, (_, index) => ({
    key: `icon:${index}`, kind: 'icon', x: 1, y: index + 1, baseX: 1, baseY: index + 1, w: 1, h: 1
  }));
  surface.syncGridMetrics();
  shell.clientWidth = 544;
  surface.syncGridMetrics();
  assert.equal(surface.currentColumns, 7);
  assert.deepEqual(surface.icons.map((icon) => icon.x), [1, 1, 1],
    'legacy left-anchored icons must keep the left rail');
  assert.deepEqual(placement(widget), { x: 4, y: 1, baseX: 13, baseY: 1 },
    'a right-anchored widget keeps its saved right margin while the left rail is reserved');
  const withIcons = placement(widget);
  surface.icons = [];
  surface.syncGridMetrics();
  assert.deepEqual(placement(widget), withIcons,
    'removing every icon must not move a widget: icon projection never squeezes widgets');
});

test('viewport synchronization distinguishes actual width from height changes', () => {
  const { surface, shell, layer } = fixture();
  const widget = { key: 'widget:1', kind: 'widget', widget: 'system.clock', x: 3, y: 4, baseX: 10, baseY: 1, w: 2, h: 2, hidden: false };
  surface.widgets = [widget];
  surface.syncGridMetrics({ normalizeLayout: false });
  layer.clientHeight = 330;
  assert.deepEqual(surface.syncDesktopViewportMetrics(), { widthChanged: false, heightChanged: true });
  assert.deepEqual(placement(widget), { x: 3, y: 4, baseX: 10, baseY: 1 });
  assert.equal(surface.syncDesktopViewportMetrics(), null, 'unchanged dimensions need no second update');
  shell.clientWidth = 1100;
  assert.deepEqual(surface.syncDesktopViewportMetrics(), { widthChanged: true, heightChanged: false });
  assert.equal(surface.currentColumns, 13);
  assert.notDeepEqual({ x: widget.x, y: widget.y }, { x: 3, y: 4 });
  assert.equal(surface.serverLayoutMutationVersion, 7);
});

function mediumDesktopLayout() {
  const widgets = [
    [17, 1, 2, 2], [19, 1, 2, 2], [1, 1, 2, 2], [3, 1, 2, 2], [5, 1, 2, 2],
    [7, 1, 2, 2], [9, 1, 2, 2], [11, 1, 2, 2], [13, 1, 2, 2], [15, 1, 2, 2],
    [1, 4, 3, 2], [5, 4, 3, 2], [9, 4, 3, 2], [13, 4, 3, 2], [17, 4, 3, 2],
    [1, 7, 2, 2], [4, 7, 2, 2], [7, 7, 2, 2], [10, 7, 2, 2], [13, 7, 2, 2], [16, 7, 2, 2]
  ].map(([baseX, baseY, w, h], index) => ({
    key: `widget:${index}`, kind: 'widget', widget: 'system.clock', w, h,
    x: baseX, y: baseY, baseX, baseY, hidden: false, surface: 'desktop'
  }));
  const icons = Array.from({ length: 10 }, (_, index) => ({
    key: `icon:${index}`, kind: 'icon', w: 1, h: 1,
    x: 21, y: index + 1, baseX: 21, baseY: index + 1
  }));
  return { widgets, icons };
}
function assertExplicitArrangementReopensInPlace(direction) {
  const { surface } = fixture({ width: 1344, height: 600 });
  surface.serverLayoutPayload = { columns: 21 };
  surface.iconArrangeDirection = direction;
  const layout = mediumDesktopLayout();
  surface.widgets = layout.widgets.map((widget) => ({ ...widget }));
  surface.icons = layout.icons.map((icon) => ({ ...icon }));
  surface.syncGridMetrics();
  const widgetsBefore = surface.widgets.map(placement);
  surface.reArrangeIcons();
  const arranged = surface.icons.map((icon) => ({ key: icon.key, ...placement(icon) }));
  const byKey = (nodes) => nodes
    .map((icon) => ({ key: icon.key, ...placement(icon) }))
    .sort((left, right) => left.key.localeCompare(right.key));
  assert.deepEqual(surface.widgets.map(placement), widgetsBefore, 'arranging icons must not move widgets');

  // 保存后重开：服务端只保留锚点，显示坐标重新投影；故意打乱数组顺序，验证归属只依赖锚点。
  const reopened = fixture({ width: 1344, height: 600 }).surface;
  reopened.serverLayoutPayload = { columns: 21 };
  reopened.iconArrangeDirection = direction;
  reopened.widgets = layout.widgets.map((widget) => ({ ...widget }));
  reopened.icons = arranged.slice().reverse().map(({ key, baseX, baseY }) => ({
    key, kind: 'icon', w: 1, h: 1, x: baseX, y: baseY, baseX, baseY
  }));
  reopened.syncGridMetrics();
  const reopenedIcons = () => byKey(reopened.icons);
  assert.deepEqual(reopenedIcons(), byKey(arranged),
    `explicit ${direction} arrangement must reopen at the same display coordinates`);
  assert.deepEqual(reopened.widgets.map(placement), widgetsBefore,
    'reopening an arranged medium layout must not move widgets');

  reopened.iconArrangeDirection = direction === 'right' ? 'left' : 'right';
  reopened.syncGridMetrics();
  assert.deepEqual(reopenedIcons(), byKey(arranged),
    'changing the arrange direction setting alone must not reflow an arranged medium layout');
}

test('explicit right arrangement survives save and reopen at a medium width', () => {
  assertExplicitArrangementReopensInPlace('right');
});
test('explicit left arrangement survives save and reopen at a medium width', () => {
  assertExplicitArrangementReopensInPlace('left');
});

test('a full saved grid keeps the rightward order when icon rows overflow at 16 columns', () => {
  const savedColumns = 21;
  const currentColumns = 16;
  const rows = 2;
  const widgets = [2, 18].map((x, index) => ({ key: `widget:${index}`, kind: 'widget', x, y: 1, w: 4, h: 2 }));
  const icons = Array.from({ length: 26 }, (_, index) => ({ key: `icon:${index}`, kind: 'icon', w: 1, h: 1 }));
  const anchors = computeAlignedIconPlacements({ icons, widgets, columns: savedColumns, rows, direction: 'right' });
  const saved = icons.map((icon, index) => ({ ...icon, ...anchors[index] }));
  const viewport = { savedColumns, currentColumns, maxVisibleRows: rows };
  const currentWidgets = projectDesktopLayout({ ...viewport, widgets });
  const arranged = computeAlignedIconPlacements({ icons, widgets: currentWidgets, columns: currentColumns, rows, direction: 'right' });
  const reopened = projectDesktopLayout({ ...viewport, icons: saved, widgets });
  const reopenedByKey = new Map(reopened.map(({ key, x, y }) => [key, [x, y]]));

  assert.ok(arranged.some(({ y }) => y > rows));
  assert.deepEqual(icons.map(({ key }) => reopenedByKey.get(key)), arranged.map(({ x, y }) => [x, y]));
});

test('medium layouts with scattered icon anchors are not compacted into a rail', () => {
  const { surface } = fixture({ width: 1344, height: 600 });
  surface.serverLayoutPayload = { columns: 21 };
  surface.widgets = [];
  surface.icons = [
    { key: 'icon:a', kind: 'icon', w: 1, h: 1, x: 21, y: 1, baseX: 21, baseY: 1 },
    { key: 'icon:b', kind: 'icon', w: 1, h: 1, x: 21, y: 3, baseX: 21, baseY: 3 }
  ];
  surface.syncGridMetrics();
  assert.deepEqual(surface.icons.map((icon) => [icon.x, icon.y]), [[16, 1], [16, 3]],
    'a gap in the saved anchors is a hand layout, not an aligned rail');
  assert.deepEqual(surface.icons.map((icon) => [icon.baseX, icon.baseY]), [[21, 1], [21, 3]]);
});

for (const [key, value] of [
  ['isHome', false],
  ['isEditing', false],
  ['canManageDefaultDesktopLayout', false],
  ['widgetsDisposed', true]
]) {
  test(`a widget drag stays cancelled once ${key} is revoked mid-gesture`, () => {
    for (const previewed of [false, true]) {
      const { surface, clock, start, move, release, paint, assertReleased } = widgetDragFixture();
      const before = placement(clock);
      start();
      move(260, 110);
      if (previewed) paint();
      surface[key] = value;
      paint();
      release(7, [265, 114]);
      assert.deepEqual(placement(clock), before, `${key} must not land a coordinate`);
      assert.equal(surface.serverLayoutMutationVersion, 7, `${key} must not dirty the layout`);
      assertReleased();
    }
  });
}

test('a revoked widget gesture cancels its painted preview immediately instead of waiting for pointerup', () => {
  const { surface, clock, start, move, paint, frames, assertReleased } = widgetDragFixture();
  const before = placement(clock);
  start();
  move(260, 110);
  paint();
  assert.ok(surface.previewPlacement, 'the preview exists before permission is lost');
  surface.canManageDefaultDesktopLayout = false;
  move(265, 114);
  paint();
  assert.equal(surface.dragState.active, false, 'the revoked gesture ends on the move frame');
  assert.equal(surface.previewPlacement, null);
  assert.equal(frames.size, 0);
  assert.deepEqual(placement(clock), before);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  assertReleased();
});

for (const [label, at] of [
  ['coordinate-less', undefined],
  ['non-finite', [Number.NaN, Number.NaN]]
]) {
  test(`a revoked widget gesture never commits its painted preview on a ${label} release`, () => {
    const { surface, clock, start, move, release, paint, assertReleased } = widgetDragFixture();
    const before = placement(clock);
    start();
    move(260, 110);
    paint();
    surface.canManageDefaultDesktopLayout = false;
    release(7, at);
    assert.equal(surface.dragState.active, false, 'the owned release cancels the revoked gesture');
    assert.deepEqual(placement(clock), before);
    assert.equal(surface.serverLayoutMutationVersion, 7);
    assertReleased();
  });
}

test('a foreign pointer cannot cancel a revoked widget gesture before its own pointer arrives', () => {
  const { surface, clock, start, move, release, paint, assertReleased } = widgetDragFixture();
  const before = placement(clock);
  start();
  move(260, 110);
  paint();
  surface.canManageDefaultDesktopLayout = false;
  move(999, 999, 9);
  assert.equal(surface.dragState.active, true, 'a foreign move never ends the gesture');
  release(9, [265, 114]);
  assert.equal(surface.dragState.active, true, 'a foreign pointer never ends the gesture');
  release(7);
  assert.equal(surface.dragState.active, false, 'its own pointer still cancels it');
  assert.deepEqual(placement(clock), before);
  assert.equal(surface.serverLayoutMutationVersion, 7);
  assertReleased();
});

test('a widget release on the already painted cell does not resolve the grid twice', () => {
  const { surface, clock, start, move, release, paint, reads, assertReleased } = widgetDragFixture();
  start();
  move(260, 110);
  paint();
  const painted = reads();
  release(7, [260, 110]);
  assert.equal(reads(), painted, 'the pointerup reuses the painted preview instead of measuring again');
  assert.deepEqual(placement(clock), { x: 4, y: 2, baseX: 4, baseY: 2 });
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

test('notification-center widget drags do not require the icon decorate stage', () => {
  const { surface, panel, move, release, paint, assertReleased } = widgetDragFixture();
  panel();
  const widget = surface.widgets.find((item) => item.key === 'panel');
  surface.editStage = 'add';
  surface.beginWidgetDragFromNotification(widget, {
    pointerId: 7, markup: '', clientX: 600, clientY: 120,
    rect: { left: 588, top: 108, width: 144, height: 144 }
  });
  move(200, 190);
  paint();
  assert.equal(surface.dragState.active, true);
  assert.ok(surface.previewPlacement, 'the add stage can still preview a widget drop');
  release(7, [265, 114]);
  assert.equal(widget.surface, 'desktop');
  assert.equal(surface.serverLayoutMutationVersion, 8);
  assertReleased();
});

for (const kind of ['icon', 'marquee']) {
  for (const phase of ['move', 'frame', 'painted release', 'coordinate-less release', 'cancel', 'pagehide']) {
    test(`${kind} discards the gesture immediately on invalidation at ${phase}`, () => {
      const { surface, press, blank, gridShell, move, paint, release, assertReleased } = gestureFixture();
      const anchor = kind === 'icon' ? press('a') : gridShell;
      if (kind === 'marquee') blank(10, 10);
      move(245, 155);
      paint();
      assert.ok(surface.selectedIconKeys.size);
      if (!phase.endsWith('release')) move(260, 170);
      if (phase !== 'pagehide') surface.editStage = 'add';
      if (phase === 'frame') paint();
      else if (phase === 'move') move(280, 180);
      else if (phase === 'painted release') release(7, [245, 155]);
      else if (phase === 'coordinate-less release') release();
      else if (phase === 'cancel') window.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 7 }));
      else window.dispatchEvent(new Event('pagehide'));
      assertReleased();
      assert.equal(getEventListeners(anchor, 'lostpointercapture').length, 0);
      surface.editStage = 'decorate';
      paint();
      release(7, [260, 170]);
      assert.equal(surface.selectedIconKeys.size, 0);
      assert.equal(surface.serverLayoutMutationVersion, 7);
    });
  }

  test(`${kind} ignores foreign pointers during revocation and stale callbacks after restart`, () => {
    const { surface, press, blank, move, frames, release, event, assertReleased } = gestureFixture();
    if (kind === 'icon') press('a');
    else blank(10, 10);
    move(245, 155);
    const [flush] = frames.values();
    const { dragMoveHandler, dragEndHandler, dragCancelHandler } = surface;
    surface.canManageDefaultDesktopLayout = false;
    move(300, 150, 8);
    release(8);
    dragCancelHandler({ pointerId: 8 });
    assert.equal(surface.dragState.active, true);
    assert.equal(frames.size, 1);
    move(300, 150);
    assertReleased();

    surface.canManageDefaultDesktopLayout = true;
    press('b');
    const next = surface.dragState;
    flush();
    dragMoveHandler(event(300, 150));
    assert.equal(frames.size, 0);
    dragEndHandler(event(300, 150));
    dragCancelHandler({ pointerId: 7 });
    assert.equal(surface.dragState, next);
    release();
    assert.equal(surface.serverLayoutMutationVersion, 7);
    assertReleased();
  });
}

test('pagehide cancels a widget with a queued move during the add stage', () => {
  const { surface, start, move, paint, release, assertReleased } = widgetDragFixture();
  surface.editStage = 'add';
  start();
  move(260, 110);
  paint();
  move(280, 110);
  window.dispatchEvent(new Event('pagehide'));
  assertReleased();
  paint();
  release();
  assert.equal(surface.serverLayoutMutationVersion, 7);
});

test('phone projection fills four tracks inside the canvas without storing a wider layout', () => {
  for (const width of [296, 336, 366, 406]) {
    for (const gap of [12, 16, 18]) {
      const { cellSize, currentColumns } = measureDesktopGrid({ width, height: 740, gap });
      assert.equal(currentColumns, 4);
      const unused = width - cellSize * currentColumns - gap * (currentColumns - 1);
      assert.ok(unused >= 0 && unused < currentColumns, String(unused));
    }
  }
  assert.equal(measureDesktopGrid({ width: 1100, height: 810 }).cellSize, 68);
});

test('widget press waits for movement and a click selects until a genuine outside click', () => {
  const { surface, start, move, paint, release, assertReleased } = widgetDragFixture();
  for (const extra of [{ ctrlKey: true }, { isPrimary: false }]) {
    start(extra);
    assert.equal(surface.dragState.active, false);
  }
  start();
  move(185, 110);
  paint();
  assert.equal(surface.dragState.hasMoved, false);
  assert.equal(surface.dragGhostStyle, '');
  assert.equal(surface.previewPlacement, null);
  assert.equal(surface.previewStyle, '');
  release();
  assertReleased();
  const outside = { target: { closest: () => null } };
  surface.handleDesktopSurfaceOutsideClick(outside);
  assert.equal(surface.suppressDesktopDragClick, false);
  surface.handleDesktopSurfaceOutsideClick({ target: { closest: selector => selector.includes('.desktop-node-slot--widget') } });
  assert.equal(surface.selectedDesktopKey, 'clock');
  surface.handleDesktopSurfaceOutsideClick(outside);
  assert.equal(surface.selectedDesktopKey, null);
});

test('window click following a widget drop or marquee preserves selection exactly once', () => {
  for (const marquee of [false, true]) {
    const { surface, start, blank, move, paint, release, assertReleased } = widgetDragFixture();
    if (marquee) blank(150, 150);
    else start();
    move(10, 10);
    paint();
    assert.equal(surface.dragGhostStyle, marquee ? '' : 'left:30px;top:0px;width:144px;height:144px;');
    release();
    assertReleased();
    const outside = { target: { closest: () => null } };
    surface.handleDesktopSurfaceOutsideClick(outside);
    if (marquee) assert.ok(surface.selectedIconKeys.has('a'));
    else assert.equal(surface.selectedDesktopKey, 'clock');
    surface.handleDesktopSurfaceOutsideClick(outside);
    assert.equal(surface.selectedDesktopKey, null);
  }
});

test('Escape and both context menus release widget capture and pending movement', () => {
  for (const reason of ['Escape', 'node', 'surface']) {
    const { surface, start, move, paint, assertReleased } = widgetDragFixture();
    start();
    move(260, 110);
    paint();
    move(270, 110);
    surface._openDesktopContextMenu = surface.openWidgetEditorContextMenu = () => assertReleased();
    const event = { key: 'Escape', preventDefault() {}, target: { closest: () => null } };
    if (reason === 'Escape') surface.handleDesktopKeydown(event);
    else if (reason === 'node') surface.openDesktopNodeContextMenu(surface.widgets[0], event);
    else surface.handleDesktopSurfaceContextMenu(event);
    assertReleased();
    assert.equal(surface.isEditing, true);
  }
});
