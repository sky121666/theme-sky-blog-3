import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { registerDesktopSurface } from '../src/shell/desktop-shell/runtime/desktop/surface/index.js';
import { computeAlignedIconPlacements, projectDesktopLayout } from '../src/shell/desktop-shell/runtime/desktop/surface/layout-projection.js';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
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
