import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { getEventListeners } from 'node:events';
import { globalOverlayStack } from '../src/core/overlay/index.ts';
import { registerDesktopSurface } from '../src/shell/desktop-shell/runtime/desktop/surface/index.js';
import { editModeMethods } from '../src/shell/desktop-shell/runtime/desktop/surface/edit-mode.js';
import { registerWindowManager } from '../src/shell/desktop-shell/runtime/desktop/window-manager.js';
import { selectDailyRandomTags } from '../src/widgets/shared/data.js';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
afterEach(() => {
  globalOverlayStack.closeAll();
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function desktopFixture() {
  let factory;
  registerDesktopSurface({ data(_name, value) { factory = value; }, store() { return {}; } });
  const surface = factory();
  Object.assign(surface, editModeMethods, {
    isEditing: true,
    editStage: 'add',
    widgets: [],
    defaultWidgets: [],
    defaultIcons: [],
    defaultIconTombstones: [],
    findNearestAvailablePlacement: () => ({ x: 0, y: 0, w: 2, h: 2 }),
    invalidateWidgetCache() {},
    syncResponsiveVisibility() {},
    syncWidgetRuntimes() {},
    syncDesktopBodyState() {},
    syncGridMetrics() {},
    dispatchNotificationWidgetsChange() {},
    endCenterSheetDrag() {},
    endDrag() {}
  });
  globalThis.window = { confirm: () => true };
  return surface;
}

function contextMenuFixture() {
  const surface = desktopFixture();
  globalThis.document = Object.assign(new EventTarget(), { body: { dataset: {} } });
  globalThis.window = Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 500 });
  const focusable = () => ({
    isConnected: true,
    focus() { document.activeElement = this; },
    blur() { document.activeElement = document.body; },
    getClientRects() { return this.hidden ? [] : [{}]; },
    scrollIntoView() { this.scrolled = true; }
  });
  const gridShell = {
    ...focusable(), contains: (el) => el === gridShell || el === trigger, closest: () => null,
    getBoundingClientRect: () => ({ left: 40, top: 60, width: 720, height: 340 })
  };
  const trigger = {
    ...focusable(), dataset: { desktopKey: 'app' },
    closest(selector) { return /desktop-node-slot|a\[href\]/.test(selector) ? this : null; },
    getBoundingClientRect: () => ({ left: 700, top: 360, width: 60, height: 80 })
  };
  const items = Array.from({ length: 5 }, focusable);
  items[1].hidden = true;
  items[4].disabled = true;
  const menu = {
    ...focusable(), hidden: true, inert: true,
    style: { setProperty(name, value) { this[name] = value; } },
    offsetWidth: 204, offsetHeight: 86,
    contains: (el) => el === menu || items.includes(el),
    querySelectorAll: () => items
  };
  Object.assign(surface, {
    enabled: true, isHome: true, editEnabled: true, editStage: 'decorate',
    serverLayoutAccessReady: true, canManageDefaultDesktopLayout: true,
    icons: [{ key: 'app', kind: 'icon' }], widgets: [{ key: 'clock', widget: 'system.clock' }],
    visibleDesktopNodeKeys: ['app', 'clock'], editingRuntime: editModeMethods,
    $refs: { contextMenu: menu, gridShell }, $nextTick: async () => {}
  });
  trigger.focus();
  const event = (key, target = document.activeElement) => ({
    key, target, shiftKey: key === 'F10', preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; }
  });
  return { surface, trigger, menu, items, event };
}

test('anonymous or denied visitors retain native context actions without loading the editor', async () => {
  const { surface, event, trigger } = contextMenuFixture();
  surface.isEditing = surface.canManageDefaultDesktopLayout = false;
  surface.ensureEditingRuntime = () => assert.fail('the visitor does not need the editor');
  for (const knownDenial of [false, true]) {
    surface.serverLayoutAccessReady = knownDenial;
    surface.sources.currentUser = { authenticated: knownDenial };
    assert.equal(surface.canOpenDesktopContextMenu, false);
    const keyboard = event('F10', trigger);
    const pointer = event('', trigger);
    await surface.handleDesktopKeydown(keyboard);
    await surface.openDesktopNodeContextMenu(surface.icons[0], pointer);
    assert.ok(!keyboard.defaultPrevented && !pointer.defaultPrevented);
  }
  surface.serverLayoutAccessReady = false;
  assert.equal(surface.canOpenDesktopContextMenu, true, 'an authenticated user can still request access');
});

test('desktop, icon and widget menus use the rendered size and preserve a zero pointer coordinate', async () => {
  const { surface, trigger, menu, event } = contextMenuFixture();
  await surface.handleDesktopSurfaceContextMenu({ ...event('', surface.$refs.gridShell), clientX: 770, clientY: 470 });
  assert.deepEqual([menu.style.left, menu.style.top], ['566px', '384px']);
  assert.equal(menu.style['--popover-origin'], '204px 86px');
  await surface.openDesktopNodeContextMenu(surface.icons[0], { ...event('', trigger), clientX: 0, clientY: 0 });
  assert.deepEqual([menu.style.left, menu.style.top], ['16px', '44px']);
  assert.equal(menu.style['--popover-origin'], '0px 0px');
  assert.equal(surface.desktopContextMenu.targetKind, 'icon');
  assert.equal(globalOverlayStack.size(), 1);
  menu.scrollTop = 48;
  menu.offsetHeight = 219;
  await surface.openDesktopNodeContextMenu(surface.widgets[0], { ...event('', trigger), clientX: 70, clientY: 450 });
  assert.equal(surface.desktopContextMenu.targetKind, 'widget');
  assert.deepEqual([menu.style.left, menu.style.top], ['70px', '231px']);
  assert.equal(menu.scrollTop, 0);
  window.innerHeight = 180;
  menu.offsetHeight = 120;
  window.dispatchEvent(new Event('resize'));
  assert.equal(menu.style.top, '44px');
  assert.equal(menu.hidden, false);
  assert.equal(menu.inert, false);
  window.innerHeight = 500;
  window.dispatchEvent(new Event('resize'));
  await surface.openWidgetContextMenuFromEvent({ key: 'clock', source: 'notification-center', x: 780, y: 12 });
  assert.deepEqual([menu.style.left, menu.style.top], ['576px', '44px']);
  assert.equal(surface.desktopContextMenu.sourceSurface, 'notification-center');
});

test('Shift+F10 anchors to focus, skips hidden and disabled actions, wraps and returns focus without exiting edit mode', async () => {
  const { surface, trigger, menu, items, event } = contextMenuFixture();
  const open = event('F10');
  await surface.handleDesktopKeydown(open);
  assert.ok(open.defaultPrevented);
  assert.equal(surface.desktopContextMenu.targetKey, 'app');
  assert.deepEqual([menu.style.left, menu.style.top], ['526px', '314px']);
  assert.equal(document.activeElement, items[0]);
  for (const [key, index] of [['ArrowDown', 2], ['End', 3], ['ArrowDown', 0], ['ArrowUp', 3], ['Home', 0]]) {
    const press = event(key);
    surface.handleDesktopContextMenuKeydown(press);
    assert.ok(press.defaultPrevented && press.stopped);
    assert.equal(document.activeElement, items[index]);
    assert.ok(items[index].scrolled);
  }
  const escape = event('Escape');
  surface.handleDesktopContextMenuKeydown(escape);
  assert.ok(escape.defaultPrevented && escape.stopped);
  assert.equal(document.activeElement, trigger);
  assert.ok(menu.hidden && menu.inert);
  assert.equal(surface.isEditing, true);
  assert.equal(globalOverlayStack.size(), 0);

  await surface.handleDesktopKeydown(event('ContextMenu', document.body));
  assert.equal(surface.desktopContextMenu.targetKind, 'desktop');
  globalOverlayStack.handleEscape();
  assert.equal(document.activeElement, surface.$refs.gridShell);
  assert.ok(menu.hidden && menu.inert);

  trigger.dataset.desktopKey = 'clock';
  items[0].hidden = true;
  await surface.handleDesktopKeydown(event('F10', trigger));
  assert.equal(surface.desktopContextMenu.targetKind, 'widget');
  assert.equal(document.activeElement, items[2]);
  const tab = event('Tab');
  surface.handleDesktopContextMenuKeydown(tab);
  assert.ok(!tab.defaultPrevented && menu.hidden && menu.inert);
  assert.equal(document.activeElement, trigger);
});

test('a replaced render and navigation cannot refocus or reopen the menu', async () => {
  const { surface, menu, event } = contextMenuFixture();
  const tick = deferred();
  surface.$nextTick = () => tick.promise;
  const old = surface.handleDesktopKeydown(event('F10'));
  await new Promise((resolve) => setImmediate(resolve));
  surface.$nextTick = async () => {};
  await surface.openWidgetEditorContextMenu(100, 140);
  tick.resolve();
  await old;
  assert.equal(document.activeElement, menu);
  assert.deepEqual([menu.style.left, menu.style.top], ['100px', '140px']);
  document.dispatchEvent(new Event('sky:visit:start'));
  assert.ok(menu.hidden && menu.inert);
  assert.equal(document.activeElement, document.body);
  assert.equal(globalOverlayStack.size(), 0);
  assert.equal(getEventListeners(window, 'resize').length, 0);
  assert.equal(getEventListeners(document, 'sky:visit:start').length, 0);
  assert.equal(getEventListeners(document, 'pointerdown').length, 0);
  assert.equal(getEventListeners(document, 'focusin').length, 0);
});

test('escape, outside press, navigation and destruction invalidate a still-loading editor', async () => {
  for (const reason of ['Escape', 'pointerdown', 'sky:visit:start', 'destroy']) {
    const { surface, menu, event } = contextMenuFixture();
    const runtime = deferred();
    surface.ensureEditingRuntime = () => runtime.promise;
    surface.setDesktopIconSelection(new Set(['app']));
    const pending = surface.handleDesktopKeydown(event('F10'));
    if (reason === 'destroy') surface.destroy();
    else if (reason === 'Escape') surface.handleDesktopKeydown(event(reason));
    else document.dispatchEvent(new Event(reason));
    runtime.resolve();
    await pending;
    assert.ok(menu.hidden && menu.inert, reason);
    assert.equal(globalOverlayStack.size(), 0, reason);
    assert.equal(getEventListeners(document, 'sky:visit:start').length, 0, reason);
    if (reason !== 'destroy') assert.deepEqual([...surface.selectedIconKeys], ['app'], reason);
  }
});

test('cancelled permission reads cannot overwrite a newer denial or resurrect a dismissed menu', async (t) => {
  const { surface, menu } = contextMenuFixture();
  surface.themeJsonConfigEndpoint = '/mock-config';
  surface.serverLayoutAccessReady = surface.canManageDefaultDesktopLayout = false;
  const started = deferred();
  const oldResponse = deferred();
  let firstSignal;
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    if (firstSignal) return new Response(null, { status: 403 });
    firstSignal = signal;
    started.resolve();
    return oldResponse.promise;
  });
  const old = surface.openWidgetEditorContextMenu(20, 30);
  await started.promise;
  await surface.openWidgetEditorContextMenu(50, 60);
  oldResponse.resolve(Response.json({}));
  await old;
  assert.ok(firstSignal.aborted);
  assert.equal(surface.canManageDefaultDesktopLayout, false);
  assert.equal(surface.serverLayoutAccessReady, true);
  assert.equal(surface.desktopContextMenu.open, false);
  assert.ok(menu.hidden && menu.inert);
  assert.equal(globalOverlayStack.size(), 0);
});

test('desktop feedback can render before the editor runtime loads', () => {
  let factory;
  registerDesktopSurface({ data(_name, value) { factory = value; }, store() { return {}; } });
  const surface = factory();
  const liveRegion = { textContent: '' };

  surface.syncDesktopEditAnnouncement(liveRegion);
  assert.equal(liveRegion.textContent, '');
  assert.equal(surface.desktopEditStatusText, '');
  assert.equal(surface.desktopEditStatusVisible, false);
});

test('a pending weather request leaves the added widget immediately saveable', async () => {
  const surface = desktopFixture();
  const request = deferred();
  surface.loadWeather = () => request.promise;
  const pending = surface._doAddWidget('system.weather', 'small');
  assert.equal(surface.widgets.length, 1);
  assert.equal(surface.hasUnsavedDesktopChanges(), true);
  assert.equal(surface.serverLayoutSaveState, 'dirty');
  assert.equal(surface.editStage, 'decorate');
  surface.canManageDefaultDesktopLayout = true;
  let savedWidgets;
  surface.saveDefaultLayoutToServer = async () => {
    savedWidgets = structuredClone(surface.widgets);
    surface.serverLayoutSavedMutationVersion = surface.serverLayoutMutationVersion;
    surface.serverLayoutSaveState = 'saved';
    return true;
  };
  assert.equal(await surface.saveDesktopEditing(), true);
  assert.equal(savedWidgets[0].widget, 'system.weather');
  request.resolve();
  await pending;
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  assert.equal(surface.isEditing, false);
});

test('discarding a weather draft during its request is not reversed on completion', async () => {
  const surface = desktopFixture();
  const request = deferred();
  surface.loadWeather = () => request.promise;
  const pending = surface._doAddWidget('system.weather', 'small');
  assert.equal(await surface.exitEditMode(), true);
  request.resolve();
  await pending;
  assert.deepEqual(surface.widgets, []);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  assert.equal(surface.selectedDesktopKey, null);
});

test('weather loading failure retains the added layout draft and its dirty state', async () => {
  const surface = desktopFixture();
  surface.loadWeather = async () => { throw new Error('weather runtime unavailable'); };
  await assert.rejects(surface._doAddWidget('system.weather', 'small'), /weather runtime unavailable/);
  assert.equal(surface.widgets[0].widget, 'system.weather');
  assert.equal(surface.hasUnsavedDesktopChanges(), true);
  assert.equal(surface.serverLayoutSaveState, 'dirty');
  assert.equal(surface.editStage, 'decorate');
});

test('edit status collapses dirty, saving and failed states without re-announcing every change', () => {
  const surface = desktopFixture();
  surface.isEditing = true;
  surface.editStage = 'decorate';
  surface.canManageDefaultDesktopLayout = true;
  surface.serverLayoutMutationVersion = 0;
  surface.serverLayoutSavedMutationVersion = 0;
  surface.serverLayoutSaveState = 'idle';
  surface.serverLayoutSaveMessage = '';
  assert.equal(surface.desktopEditStatusVisible, false, 'a clean edit session must not show persistent status');
  assert.equal(surface.desktopEditStatusAnnouncement, '');
  assert.equal(surface.desktopEditStatusAction, '');

  surface.serverLayoutMutationVersion = 1;
  assert.equal(surface.desktopEditStatusVisible, true);
  assert.equal(surface.desktopEditStatusText, '未保存');
  assert.equal(surface.desktopEditStatusClass, 'desktop-edit-feedback is-dirty');
  assert.equal(surface.desktopEditStatusAnnouncement, '桌面布局有未保存更改');
  assert.equal(surface.desktopEditStatusAction, '保存');

  surface.serverLayoutSaveMessage = '图标已按右侧整理，保存后生效';
  assert.equal(surface.desktopEditStatusText, '未保存');
  assert.equal(surface.desktopEditStatusAnnouncement, '桌面布局有未保存更改', 'detail changes in dirty state must not re-announce');

  surface.serverLayoutSaving = true;
  surface.serverLayoutSaveState = 'saving';
  assert.equal(surface.desktopEditStatusText, '保存中…');
  assert.equal(surface.desktopEditStatusAnnouncement, '正在保存桌面布局');
  assert.equal(surface.desktopEditStatusAction, '保存');

  surface.serverLayoutSaving = false;
  surface.serverLayoutSaveState = 'failed';
  surface.serverLayoutSaveMessage = '配置已在其他窗口更新，请重新打开编辑模式后再保存';
  assert.equal(surface.desktopEditStatusText, '其他窗口已更新，请重新编辑');
  assert.equal(surface.desktopEditStatusAnnouncement, '保存失败：配置已在其他窗口更新，请重新打开编辑模式后再保存');
  assert.equal(surface.desktopEditStatusAction, '');

  surface.editStage = 'add';
  assert.equal(surface.desktopEditStatusVisible, false, 'the widget center keeps its own header feedback');
});

test('live region only rewrites when the announcement changes', () => {
  const surface = desktopFixture();
  surface.isEditing = true;
  surface.editStage = 'decorate';
  surface.canManageDefaultDesktopLayout = true;
  surface.serverLayoutMutationVersion = 1;
  surface.serverLayoutSavedMutationVersion = 0;
  surface.serverLayoutSaveState = 'dirty';
  const element = { _text: '', writes: 0 };
  Object.defineProperty(element, 'textContent', {
    get() { return this._text; },
    set(value) { this.writes += 1; this._text = value; }
  });

  surface.syncDesktopEditAnnouncement(element);
  surface.syncDesktopEditAnnouncement(element);
  assert.equal(element.writes, 1, 'repeated dirty updates must not re-announce');
  assert.equal(element.textContent, '桌面布局有未保存更改');

  surface.serverLayoutSaving = true;
  surface.serverLayoutSaveState = 'saving';
  surface.syncDesktopEditAnnouncement(element);
  surface.syncDesktopEditAnnouncement(element);
  assert.equal(element.writes, 2, 'a real state change announces once');
  assert.equal(element.textContent, '正在保存桌面布局');
});

test('only actionable failures offer retry', () => {
  const surface = desktopFixture();
  surface.serverLayoutSaveState = 'failed';
  surface.serverLayoutSaveMessage = '保存失败，请检查登录状态或后台权限';
  assert.equal(surface.desktopEditStatusText, '请检查登录或权限');
  assert.equal(surface.desktopEditStatusAction, '重试');

  surface.serverLayoutSaveMessage = '配置已在其他窗口更新，请重新打开编辑模式后再保存';
  assert.equal(surface.desktopEditStatusAction, '');

  surface.serverLayoutSaveMessage = '桌面图标设置已更新，当前编辑内容已保留。请刷新页面后重新编辑再保存。';
  assert.equal(surface.desktopEditStatusAction, '');

  surface.serverLayoutSaveMessage = '保存主题配置失败（HTTP 503）';
  assert.equal(surface.desktopEditStatusText, '保存失败');
  assert.equal(surface.desktopEditStatusAction, '重试');
});

// Uses the production recommendation loop, _doAddWidget, discard and exit.
// Only the external weather read remains pending; no add operation is mocked.
test('discarding recommendations during a real weather add cannot resume adding into the restored layout', async () => {
  const surface = desktopFixture();
  surface.isHome = true;
  const weather = deferred();
  surface.loadWeather = () => weather.promise;
  const applying = surface.applyRecommendedWidgetLayout();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(surface.widgets.map(({ widget }) => widget), ['system.clock', 'system.calendar', 'system.weather']);
  assert.equal(await surface.exitEditMode(), true);
  assert.deepEqual(surface.widgets, []);
  assert.equal(surface.hasUnsavedDesktopChanges(), false);
  weather.resolve();
  await applying;
  assert.deepEqual(surface.widgets, [], 'the old batch must not add latest posts or site statistics after discard');
  assert.equal(surface.hasUnsavedDesktopChanges(), false, 'the old batch must not mark the restored layout dirty');
  assert.equal(surface.selectedDesktopKey, null);
});

test('an old recommendation waiting for weather cannot modify a newly entered editing session', async () => {
  const surface = desktopFixture();
  surface.isHome = true;
  const weather = deferred();
  surface.loadWeather = () => weather.promise;
  const applying = surface.applyRecommendedWidgetLayout();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(await surface.exitEditMode(), true);
  surface.enterEditMode('decorate');
  await surface._doAddWidget('system.clock', 'small');
  const newDraft = structuredClone(surface.widgets);
  const newMutationVersion = surface.serverLayoutMutationVersion;
  const newSelection = surface.selectedDesktopKey;
  weather.resolve();
  await applying;
  assert.deepEqual(surface.widgets, newDraft, 'a new active edit session must not inherit the previous batch');
  assert.equal(surface.serverLayoutMutationVersion, newMutationVersion);
  assert.equal(surface.selectedDesktopKey, newSelection);
});

test('weather as the last missing recommendation cannot mark the discarded layout dirty on completion', async () => {
  const surface = desktopFixture();
  surface.isHome = true;
  surface.widgets = ['system.clock', 'system.calendar', 'halo.latest_posts', 'halo.site_stats']
    .map((widget, index) => ({ key: `saved-${index}`, widget, size: 'small', meta: {} }));
  surface.defaultWidgets = structuredClone(surface.widgets);
  const savedLayout = structuredClone(surface.defaultWidgets);
  const weather = deferred();
  surface.loadWeather = () => weather.promise;
  const applying = surface.applyRecommendedWidgetLayout();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(surface.widgets.at(-1).widget, 'system.weather');
  assert.equal(await surface.exitEditMode(), true);
  weather.resolve();
  await applying;
  assert.deepEqual(surface.widgets, savedLayout);
  assert.equal(surface.hasUnsavedDesktopChanges(), false, 'final batch status must not overwrite the discard state');
  assert.equal(surface.serverLayoutSaveState, 'idle');
  assert.equal(surface.serverLayoutSaveMessage, '已放弃未保存更改');
});

test('an active recommendation still completes after weather and retains its saveable draft', async () => {
  const surface = desktopFixture();
  surface.isHome = true;
  surface.loadWeather = async () => {};
  await surface.applyRecommendedWidgetLayout();
  assert.deepEqual(surface.widgets.map(({ widget }) => widget), [
    'system.clock', 'system.calendar', 'system.weather', 'halo.latest_posts', 'halo.site_stats'
  ]);
  assert.equal(surface.hasUnsavedDesktopChanges(), true);
  assert.equal(surface.serverLayoutSaveState, 'dirty');
  assert.equal(surface.serverLayoutSaveMessage, '推荐布局已应用，保存后生效');
});

test('a stale batch owner cannot append through the internal add entry in a new editor', async () => {
  const surface = desktopFixture();
  surface.isHome = true;
  const oldGeneration = surface.widgetConfigAddGeneration || 0;
  surface.finishDesktopEditingSync();
  surface.enterEditMode('decorate');
  const mutationVersion = surface.serverLayoutMutationVersion;
  await surface._doAddWidget('halo.site_stats', 'small', null, {}, oldGeneration);
  assert.deepEqual(surface.widgets, []);
  assert.equal(surface.serverLayoutMutationVersion, mutationVersion);
  assert.equal(surface.selectedDesktopKey, null);
});

function tagStage() {
  const items = [true, false].map((focused) => ({
    matches(selector) { return selector === ':focus-visible' && this === document.activeElement && this.keyboard; },
    classList: {
      contains() { return focused; },
      toggle(_name, value) { focused = value; }
    }
  }));
  return {
    visible: true,
    items,
    matches(selector) { return selector === ':hover' && this.hovered; },
    focusItem(index, keyboard) {
      const item = items[index];
      item.parentElement = this;
      document.activeElement = item;
      item.keyboard = keyboard;
      item.onfocus?.({ target: item });
    },
    checkVisibility() { return this.visible; },
    querySelector(selector) {
      if (selector === '.wg-tag-focus-item:focus-visible') return items.find((item) => item.matches(':focus-visible'));
    },
    querySelectorAll() { return items; }
  };
}

async function rotationFixture() {
  const timers = [];
  const stages = [];
  globalThis.window = { setTimeout(callback) { timers.push(callback); return timers.length; } };
  globalThis.document = {
    hidden: false,
    querySelector() { return stages[0]; },
    querySelectorAll() { return stages; }
  };
  const url = new URL('../src/widgets/halo/random-tags/render.js', import.meta.url);
  url.searchParams.set('test', Math.random().toString(36));
  return { timers, stages, ...await import(url.href) };
}

const tags = Array.from({ length: 40 }, (_, index) => ({
  metadata: { name: `tag-${index}` },
  spec: { displayName: `标签${index}` },
  status: { permalink: `/tags/tag-${index}`, visiblePostCount: 1 }
}));

test('random tag previews never start a rotation timer', async () => {
  const f = await rotationFixture();
  f.renderWidget({ sources: { randomTags: tags }, escapeHtml: String, mode: 'preview' }, { size: 'small' });
  assert.equal(f.timers.length, 0);
});

test('a hidden random tag stage stops rotating and can restart when visible', async () => {
  const f = await rotationFixture();
  const stage = tagStage();
  f.stages.push(stage);
  assert.equal(f.ensureTagFocusRotation(document), true);
  stage.visible = false;
  f.timers.shift()();
  assert.equal(stage.items[0].classList.contains('is-focus'), true);
  assert.equal(f.timers.length, 0);
  stage.visible = true;
  assert.equal(f.ensureTagFocusRotation(document), true);
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
});

test('background documents stop random tag rotation', async () => {
  const f = await rotationFixture();
  f.stages.push(tagStage());
  f.ensureTagFocusRotation(document);
  document.hidden = true;
  f.timers.shift()();
  assert.equal(f.timers.length, 0);
});

test('a hidden first random tag stage does not block another visible stage', async () => {
  const f = await rotationFixture();
  const hidden = tagStage();
  hidden.visible = false;
  const visible = tagStage();
  f.stages.push(hidden, visible);
  assert.equal(f.ensureTagFocusRotation(document), true);
  f.timers.shift()();
  assert.equal(hidden.items[0].classList.contains('is-focus'), true);
  assert.equal(visible.items[1].classList.contains('is-focus'), true);
});

test('hover pauses only that stage and pointer focus never relocates the pressed link', async () => {
  const f = await rotationFixture();
  const stage = tagStage();
  const other = tagStage();
  f.stages.push(stage, other);
  f.ensureTagFocusRotation(document);
  stage.hovered = true;
  stage.focusItem(1, false);
  assert.equal(stage.items[0].classList.contains('is-focus'), true);
  f.timers.shift()();
  assert.equal(stage.items[0].classList.contains('is-focus'), true);
  assert.equal(other.items[1].classList.contains('is-focus'), true);
  stage.hovered = false;
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  assert.equal(f.timers.length, 1);
});

test('keyboard focus takes immediate precedence even on a later stage sharing the timer', async () => {
  const f = await rotationFixture();
  const first = tagStage();
  f.stages.push(first);
  f.ensureTagFocusRotation(document);
  const stage = tagStage();
  f.stages.push(stage);
  f.ensureTagFocusRotation(document);
  assert.equal(f.timers.length, 1);
  stage.focusItem(1, true);
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  assert.equal(stage.items[0].classList.contains('is-focus'), false);
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  assert.equal(first.items[1].classList.contains('is-focus'), true);
  assert.equal(document.activeElement, stage.items[1]);
  stage.focusItem(0, true);
  assert.equal(stage.items[0].classList.contains('is-focus'), true);
  document.activeElement = null;
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
});

test('reduced motion stops automatic rotation but preserves keyboard highlighting', async () => {
  const f = await rotationFixture();
  const stage = tagStage();
  f.stages.push(stage);
  window.matchMedia = (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' });
  f.renderWidget({ sources: { randomTags: tags }, escapeHtml: String }, { size: 'small' });
  f.ensureTagFocusRotation(document);
  assert.equal(f.timers.length, 0);
  stage.focusItem(1, true);
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  document.activeElement = null;
  delete window.matchMedia;
  assert.equal(f.ensureTagFocusRotation(document), true);
  window.matchMedia = () => ({ matches: true });
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  assert.equal(f.timers.length, 0);
});

test('switching motion back on restarts only visible tags without remounting the widget', async () => {
  const f = await rotationFixture();
  const preference = { matches: true, onchange: null };
  window.matchMedia = () => preference;
  const stage = tagStage();
  f.stages.push(stage);
  f.ensureTagFocusRotation(document);
  f.ensureTagFocusRotation(document);
  assert.equal(f.timers.length, 0);
  preference.matches = false;
  preference.onchange?.();
  assert.equal(f.timers.length, 1);
  assert.equal(preference.onchange, null);
  f.timers.shift()();
  assert.equal(stage.items[1].classList.contains('is-focus'), true);
  preference.matches = true;
  f.timers.shift()();
  assert.equal(f.timers.length, 0);
  f.stages.length = 0;
  preference.matches = false;
  preference.onchange?.();
  assert.equal(preference.onchange, null);
  assert.equal(f.timers.length, 0);
});

test('daily tags stay stable within the local day and change after local midnight', () => {
  const evening = new Date(2026, 8, 29, 23, 59);
  const morning = new Date(2026, 8, 29, 0, 1);
  const nextDay = new Date(2026, 8, 30, 0, 1);
  assert.deepEqual(selectDailyRandomTags(tags, 8, evening), selectDailyRandomTags(tags, 8, morning));
  assert.notDeepEqual(selectDailyRandomTags(tags, 8, evening), selectDailyRandomTags(tags, 8, nextDay));
});

test('desktop day rollover invalidates cached random tags as well as the calendar', () => {
  const surface = desktopFixture();
  surface.now = new Date(2026, 8, 29, 23, 59);
  const invalidated = [];
  surface.invalidateWidgetCache = (type) => invalidated.push(type);
  assert.equal(surface.syncCalendarDate(new Date(2026, 8, 30, 0, 1)), true);
  assert.deepEqual(invalidated, ['system.calendar', 'halo.random_tags']);
});

test('notification day rollover refreshes random tags even without a calendar widget', () => {
  globalThis.document = { title: '' };
  let factory;
  registerWindowManager({ store() {}, data(name, value) { if (name === 'menuBar') factory = value; } });
  const host = factory();
  host.timeEnabled = false;
  host.notificationWidgets = [{ widget: 'halo.random_tags' }];
  host.notificationCalendarDayKey = '2000-0-1';
  host.notificationWidgetHtmlCache.set('halo.random_tags:small:tags', 'yesterday');
  host.notificationWidgetHtmlCache.set('halo.categories:small:categories', 'keep');
  const renderTick = host.notificationWidgetRenderTick;
  host.tick();
  assert.equal(host.notificationWidgetHtmlCache.has('halo.random_tags:small:tags'), false);
  assert.equal(host.notificationWidgetHtmlCache.get('halo.categories:small:categories'), 'keep');
  assert.equal(host.notificationWidgetRenderTick, renderTick + 1);
});

test('desktop drag markup gates all ghost children and drop indicators on movement', () => {
  const html = readFileSync(new URL('../templates/modules/shell/desktop-widgets.html', import.meta.url), 'utf8');
  assert.ok(html.includes(`x-show="dragState.active && dragState.hasMoved && dragState.kind !== 'marquee'"`));
  assert.ok(html.includes('x-show="Boolean(previewPlacement) && dragState.active && dragState.hasMoved"'));
  assert.ok(html.includes('spot in (dragState.active && dragState.hasMoved ?'));
  const ghost = html.split('class="desktop-widget-drag-ghost"')[1].split('class="desktop-edit-feedback"')[0];
  assert.equal(ghost.match(/x-if="dragState.active && dragState.hasMoved &&/g)?.length, 3);
});

test('Escape dismisses the center, then widget selection, then editing', () => {
  const surface = desktopFixture();
  surface.selectedDesktopKey = 'clock';
  surface.setEditStage = stage => { surface.editStage = stage; };
  surface.exitEditMode = () => { surface.isEditing = false; };
  const escape = () => surface.handleDesktopKeydown({ key: 'Escape', preventDefault() {} });
  escape();
  assert.equal(surface.editStage, 'decorate');
  assert.equal(surface.selectedDesktopKey, 'clock');
  escape();
  assert.equal(surface.selectedDesktopKey, null);
  assert.equal(surface.isEditing, true);
  escape();
  assert.equal(surface.isEditing, false);
});
