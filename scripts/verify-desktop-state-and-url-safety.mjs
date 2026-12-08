import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeDesktopIconLayout, normalizeDesktopIconHref, serializeDesktopIconInstance } from '../src/shell/desktop-shell/runtime/icons/bootstrap.js';
import { registerDesktopSurface } from '../src/shell/desktop-shell/runtime/desktop/surface/index.js';
import { computeRightAlignedIconPlacements, projectDesktopLayout } from '../src/shell/desktop-shell/runtime/desktop/surface/layout-projection.js';
import { dragMethods } from '../src/shell/desktop-shell/runtime/desktop/surface/drag.js';
import { editModeMethods } from '../src/shell/desktop-shell/runtime/desktop/surface/edit-mode.js';
import { desktopLayoutNeedsDataReload, serverLoadedWidgetTypes } from '../src/shell/desktop-shell/runtime/desktop/surface/data-reload.js';
import { DESKTOP_SHELL_VERSION } from '../src/shell/desktop-shell/runtime/widgets/debug-core.js';
import { buildUserNotificationUrl, formatNotificationTime, isNotificationPjaxHref, normalizeNotificationHref, registerWindowManager } from '../src/shell/desktop-shell/runtime/desktop/window-manager.js';
import { normalizeUrl } from '../src/apps/links/runtime.js';
import * as persistenceWrite from '../src/shell/desktop-shell/runtime/widgets/persistence-write.js';
const origin = 'https://blog.example.test';
const desktopTemplate = readFileSync(new URL('../templates/modules/shell/desktop-widgets.html', import.meta.url), 'utf8');
const desktopSurfaceSource = readFileSync(new URL('../src/shell/desktop-shell/runtime/desktop/surface/index.js', import.meta.url), 'utf8');
assert.match(desktopTemplate, /:rel="node\.external \? 'noopener noreferrer' : null"/);
assert.match(desktopSurfaceSource, /const \{ widget, clientX, clientY, pointerId, rect, markup \} = event\.detail;[\s\S]*?beginWidgetDragFromNotification\(widget, \{ clientX, clientY, pointerId, rect, markup \}\);/, 'notification widget drag relay must preserve the originating pointerId');
let widgetConfigFocusCount = 0;
const widgetConfigFixture = {
  widgetConfigForm: { meta: { count: 1 } }, refreshWidgetConfigPreview() { },
  focusDesktopModal() { widgetConfigFocusCount += 1; }
};
editModeMethods.updateWidgetConfigMeta.call(widgetConfigFixture, 'count', 2);
assert.deepEqual(widgetConfigFixture.widgetConfigForm.meta, { count: 2 });
assert.equal(widgetConfigFocusCount, 0, 'editing a widget field must not move focus back to the modal entry control');
assert.deepEqual(normalizeDesktopIconHref('/posts/example?from=desktop#top', origin), {
  valid: true,
  href: '/posts/example?from=desktop#top', external: false, pjax: true
});
assert.deepEqual(normalizeDesktopIconHref('https://outside.example.test/path', origin), {
  valid: true,
  href: 'https://outside.example.test/path',
  external: true, pjax: false
});
for (const unsafeHref of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>',
  'file:///etc/passwd',
  'ftp://outside.example.test/file'
]) {
  assert.equal(normalizeDesktopIconHref(unsafeHref, origin).valid, false, `${unsafeHref} must be rejected for desktop icons`);
  assert.equal(normalizeNotificationHref(unsafeHref, origin), '', `${unsafeHref} must be rejected for notifications`);
  assert.equal(normalizeUrl(unsafeHref), '', `${unsafeHref} must be rejected for link submissions`);
}
assert.equal(normalizeNotificationHref('/moments/example', origin), '/moments/example');
assert.equal(normalizeNotificationHref('https://outside.example.test/notice', origin), 'https://outside.example.test/notice');
assert.equal(normalizeNotificationHref('https://www.5ee.net/archives/example', 'http://localhost:8090', 'https://www.5ee.net'), '/archives/example', 'configured-site absolute links must stay on the active Halo instance');
assert.equal(normalizeNotificationHref('http://www.5ee.net/console/backup?tab=synchronization', 'http://localhost:8090', 'https://www.5ee.net'), '/console/backup?tab=synchronization', 'historic protocol variants of the configured site must stay on the active Halo instance');
assert.equal(isNotificationPjaxHref('/archives/example', origin), true);
assert.equal(isNotificationPjaxHref('/console/backup', origin), false);
assert.equal(isNotificationPjaxHref('/challenges/totp', origin), false);
assert.equal(isNotificationPjaxHref('/signup', origin), false);
assert.equal(isNotificationPjaxHref('/password-reset/email', origin), false);
assert.equal(isNotificationPjaxHref('/system/health', origin), false);
assert.equal(isNotificationPjaxHref('https://outside.example.test/notice', origin), false);
const desktopStageTemplate = readFileSync(new URL('../templates/modules/shell/desktop-stage.html', import.meta.url), 'utf8');
const stageShellVersion = desktopStageTemplate.match(/data-desktop-shell-version="([^"]+)"/)?.[1] || '';
assert.equal(stageShellVersion, DESKTOP_SHELL_VERSION, 'desktop-stage.html data-desktop-shell-version must match DESKTOP_SHELL_VERSION in debug-core.js');
const notificationNow = Date.parse('2026-07-23T10:00:00+08:00');
assert.equal(formatNotificationTime('2026-07-23T09:55:00+08:00', notificationNow), '5分钟前');
assert.equal(formatNotificationTime('2025-12-30T10:00:00+08:00', notificationNow), '2025年12月30日', 'notifications from another year must keep the year visible');
assert.deepEqual(serverLoadedWidgetTypes({
  instances: [{ widget: 'halo.latest_posts' },
  { realNode: { widget: 'plugin-photos.gallery' } }, { widget: 'halo.latest_posts' }]
}), ['halo.latest_posts', 'plugin-photos.gallery']);
assert.equal(desktopLayoutNeedsDataReload([{ widget: 'system.clock' }], []), false);
assert.equal(desktopLayoutNeedsDataReload([{ widget: 'halo.latest_posts' }], []), true);
assert.equal(desktopLayoutNeedsDataReload([{ widget: 'halo.latest_posts' }], ['halo.latest_posts']), false);
assert.equal(desktopLayoutNeedsDataReload([{ widget: 'plugin-photos.gallery', hidden: true }], []), false);
const serializedUnsafeIcon = serializeDesktopIconInstance({
  key: 'unsafe', title: 'Unsafe', href: 'javascript:alert(1)', x: 1, y: 1
});
assert.equal(serializedUnsafeIcon.href, '#');
assert.equal(serializedUnsafeIcon.pjax, false);
const mergedCustomIcons = mergeDesktopIconLayout([], {
  hasFullIconDefs: true,
  icons: [{ key: 'icon-custom-docs', title: 'Docs', href: '/docs', x: 1, y: 1 }]
});
assert.equal(mergedCustomIcons[0]?.href, '/docs', 'saved custom icon definitions must retain their safe href');
let desktopFactory = null;
registerDesktopSurface({ data(name, factory) { assert.equal(name, 'desktopWidgets'); desktopFactory = factory; } });
assert.equal(typeof desktopFactory, 'function');
let menuBarFactory = null;
function response(payload = {}, status = 200) {
  return {
    ok: status >= 200 && status < 300, status, redirected: false, headers: {
      get(name) {
        return String(name || '').toLowerCase() === 'content-type'
          ? 'application/json'
          : null;
      }
    }, async json() { return payload; }, async text() { return ''; }
  };
}
function deferred() { let resolve; const promise = new Promise((resolvePromise) => { resolve = resolvePromise; }); return { promise, resolve }; }
const previousGlobals = new Map(['window', 'document', 'fetch'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
let reloadCount = 0;
const notificationNavigations = [];
try {
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: {
      location: { origin, reload() { reloadCount += 1; }, assign(href) { notificationNavigations.push(href); } }, __SKY_NAVIGATE__(href) {
        notificationNavigations.push(href);
        document.dispatchEvent(new CustomEvent('sky:visit:start', { detail: { toUrl: new URL(href, origin).href, trigger: 'programmatic' } }));
      }, dispatchEvent() { }
    }
  });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: Object.assign(new EventTarget(), { title: 'Test', cookie: '', body: { dataset: {}, style: {} } }) });
  const makeClick = (target) => {
    let prevented = 0;
    let stopped = 0;
    return {
      target,
      currentTarget: { href: `${origin}/docs` },
      get defaultPrevented() { return prevented > 0; }, get prevented() { return prevented; }, get stopped() { return stopped; }, preventDefault() { prevented += 1; }, stopPropagation() { stopped += 1; }
    };
  };
  const iconClicks = desktopFactory();
  iconClicks.icons = [{ key: 'docs-icon', href: '/docs', pjax: true }];
  const normalIconClick = makeClick({ tagName: 'A' });
  const navigationCountBeforeIcon = notificationNavigations.length;
  iconClicks.handleDesktopIconClick(normalIconClick, 'docs-icon');
  assert.equal(normalIconClick.prevented, 0, 'normal desktop icon clicks must remain available to the document router or browser');
  assert.equal(normalIconClick.stopped, 0);
  assert.equal(notificationNavigations.length, navigationCountBeforeIcon, 'surface must not call pjax.loadUrl for a normal icon click');
  iconClicks.isEditing = true;
  const editingIconClick = makeClick({ tagName: 'A' });
  iconClicks.handleDesktopIconClick(editingIconClick, 'docs-icon');
  assert.equal(editingIconClick.prevented, 1, 'editing must block icon navigation');
  assert.equal(editingIconClick.stopped, 1);
  assert.equal(iconClicks.selectedDesktopKey, 'docs-icon', 'editing an icon should select it');
  const widgetClicks = desktopFactory();
  const gridListeners = [];
  widgetClicks.$refs = {
    grid: {
      addEventListener(type, listener, capture) { gridListeners.push({ type, listener, capture }); }
    }
  };
  widgetClicks.installWidgetClickDelegate();
  assert.equal(gridListeners.length, 1);
  assert.equal(gridListeners[0].type, 'click');
  assert.equal(gridListeners[0].capture, true, 'editing must block widget clicks before document bubbling');
  const widgetLink = {
    href: `${origin}/docs`,
    target: '', classList: { contains(name) { return name === 'pjax-link'; } }, closest() { return null; }, hasAttribute() { return false; }, getAttribute(name) { return name === 'href' ? '/docs' : null; }
  };
  const widgetTarget = {
    closest(selector) {
      if (selector === '.desktop-widget-card')
        return {}; if (selector === '.desktop-widget-body a[href]')
        return widgetLink; return null;
    }
  };
  const normalWidgetClick = makeClick(widgetTarget);
  const navigationCountBeforeWidget = notificationNavigations.length;
  gridListeners[0].listener(normalWidgetClick);
  assert.equal(normalWidgetClick.prevented, 0, 'normal widget links must reach the document router or browser');
  assert.equal(normalWidgetClick.stopped, 0);
  assert.equal(notificationNavigations.length, navigationCountBeforeWidget, 'surface must not call pjax.loadUrl for a normal widget link');
  widgetClicks.isEditing = true;
  const editingWidgetClick = makeClick(widgetTarget);
  gridListeners[0].listener(editingWidgetClick);
  assert.equal(editingWidgetClick.prevented, 1, 'editing must block widget links');
  assert.equal(editingWidgetClick.stopped, 1);
  const notificationPageUrl = buildUserNotificationUrl('sky user', { unreadOnly: true, page: 3, pageSize: 25 });
  assert.equal(notificationPageUrl.searchParams.get('page'), '3');
  assert.equal(notificationPageUrl.searchParams.get('size'), '25');
  assert.equal(notificationPageUrl.searchParams.get('fieldSelector'), 'spec.unread=true');
  registerWindowManager({
    store() { }, data(name, factory) {
      if (name === 'menuBar')
        menuBarFactory = factory;
    }
  });
  assert.equal(typeof menuBarFactory, 'function');
  const firstMark = deferred();
  const secondMark = deferred();
  let notificationCloseCount = 0;
  const menuBar = menuBarFactory();
  const groupItems = Array.from({ length: 13 }, (_, index) => ({
    key: `group-item-${index}`,
    unread: index < 3, dismissed: false
  }));
  const notificationGroup = { key: 'comments', items: groupItems };
  menuBar.notificationShowRead = true;
  assert.equal(menuBar.notificationExpandedItems(notificationGroup).length, 10);
  assert.equal(menuBar.notificationGroupRemainingCount(notificationGroup), 3);
  menuBar.showMoreNotificationGroupItems(notificationGroup);
  assert.equal(menuBar.notificationExpandedItems(notificationGroup).length, 13);
  assert.equal(menuBar.notificationItemActionLabel(groupItems[0]), '标为已读');
  assert.equal(menuBar.notificationItemActionLabel(groupItems[4]), '删除此通知');
  menuBar.notificationShowRead = true;
  menuBar.markNotificationAsRead = (item) => (item.id === 'first' ? firstMark.promise : secondMark.promise);
  menuBar.closeNotificationCenter = () => { notificationCloseCount += 1; };
  const firstOpen = menuBar.openNotificationItem({ id: 'first', href: '/old', unread: true });
  const secondOpen = menuBar.openNotificationItem({ id: 'second', href: '/new', unread: true });
  secondMark.resolve(true);
  await secondOpen;
  assert.deepEqual(notificationNavigations, ['/old', '/new'], 'each accepted notification starts immediately while mark-as-read remains pending');
  assert.equal(notificationCloseCount, 1);
  firstMark.resolve(true);
  await firstOpen;
  assert.deepEqual(notificationNavigations, ['/old', '/new'], 'a late mark-as-read response must not initiate another navigation');
  assert.equal(notificationCloseCount, 1, 'a stale notification click must not close the center again');
  menuBar.markNotificationAsRead = async () => true;
  await menuBar.openNotificationItem({ id: 'console', href: '/console/backup', unread: false });
  assert.deepEqual(notificationNavigations, ['/old', '/new', `${origin}/console/backup`], 'Halo console notifications must use a full navigation instead of PJAX');
  const navigationCountBeforeNoHref = notificationNavigations.length;
  await menuBar.openNotificationItem({ id: 'account', href: '', unread: true });
  assert.equal(notificationNavigations.length, navigationCountBeforeNoHref, 'notifications without a real target must remain non-actionable');
  const missingContentIcons = [
    { key: 'icon-category-deleted', title: 'Deleted category', href: '#', pjaxApp: 'explorer-categories' }, { key: 'icon-tag-deleted', title: 'Deleted tag', href: '#', pjaxApp: 'explorer-tags' },
    { key: 'icon-post-deleted', title: 'Deleted post', href: '#', pjaxApp: 'reader' }, { key: 'icon-page-deleted', title: 'Deleted page', href: '#', pjaxApp: 'reader' }
  ];
  const retainedIcons = [
    { key: 'icon-custom-docs', title: 'Docs', href: '/docs', pjaxApp: '', x: 5, y: 2 }, { key: 'icon-post-live', title: 'Live post', href: '/archives/live', pjaxApp: 'reader', x: 6, y: 2 }
  ];
  window.__THEME_DESKTOP_PROTOCOL__ = { icons: [...missingContentIcons, ...retainedIcons] };
  const savedIconLayout = {
    hasFullIconDefs: true, icons: [...missingContentIcons, ...retainedIcons].map((icon, index) => ({
      ...icon,
      href: icon.key === 'icon-post-deleted' ? '/archives/deleted' : icon.href, x: icon.x || index + 1, y: icon.y || 1
    }))
  };
  const originalSavedLayout = structuredClone(savedIconLayout);
  const iconDesktop = desktopFactory();
  iconDesktop.widgets = [];
  iconDesktop.currentColumns = 12;
  iconDesktop.maxVisibleRows = 8;
  iconDesktop.bootstrapDesktopIcons(savedIconLayout);
  assert.deepEqual(iconDesktop.icons.map((icon) => [icon.key, icon.href, icon.x, icon.y]), [
    ['icon-custom-docs', '/docs', 5, 2], ['icon-post-live', '/archives/live', 6, 2]
  ], 'deleted categories, tags, posts and pages must not remain as clickable # desktop icons');
  assert.deepEqual(savedIconLayout, originalSavedLayout, 'bootstrap must not rewrite the persisted layout');
  const defaultIconDesktop = desktopFactory();
  defaultIconDesktop.widgets = [];
  defaultIconDesktop.bootstrapDesktopIcons();
  assert.deepEqual(defaultIconDesktop.icons.map((icon) => icon.key), ['icon-custom-docs', 'icon-post-live'], 'a fresh desktop must omit deleted content without a saved layout');
  const legacyIconLayout = { icons: [{ key: 'icon-custom-docs', x: 7, y: 3 }, { key: 'icon-post-live', x: 8, y: 3 }] };
  const legacyIconDesktop = desktopFactory();
  legacyIconDesktop.widgets = [];
  legacyIconDesktop.bootstrapDesktopIcons(legacyIconLayout);
  assert.deepEqual(legacyIconDesktop.icons.map((icon) => [icon.key, icon.x, icon.y]), [['icon-custom-docs', 7, 3], ['icon-post-live', 8, 3]
  ], 'legacy saved positions for valid icons must remain intact');
  delete window.__THEME_DESKTOP_PROTOCOL__;
  const desktop = desktopFactory();
  desktop.themeJsonConfigEndpoint = '/apis/theme/config';
  desktop.canManageDefaultDesktopLayout = true;
  desktop.currentColumns = 12;
  desktop.layoutVersion = 'v1';
  desktop.widgets = [{
    key: 'clock', title: '保存前', widget: 'system.clock', size: 'small', appearance: 'follow', x: 1, y: 1, baseX: 1,
    baseY: 1, w: 2, h: 2, surface: 'desktop', meta: {}
  }];
  desktop.icons = [];
  desktop.ensurePersistenceWriteRuntime = async () => persistenceWrite;
  const slowPut = deferred();
  let serverConfig = { spec: { value: { default_layout: {} } } };
  let requestCount = 0;
  globalThis.fetch = async (_url, options = {}) => {
    requestCount += 1;
    if (options.method === 'PUT') {
      const result = await slowPut.promise;
      serverConfig = JSON.parse(options.body);
      return result;
    }
    return response(serverConfig);
  };
  const firstSave = desktop.saveDefaultLayoutToServer();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requestCount, 2, 'save should reach the PUT request');
  const concurrentSave = await desktop.saveDefaultLayoutToServer();
  assert.equal(concurrentSave, false, 'a concurrent save must be rejected');
  assert.equal(requestCount, 2, 'a rejected concurrent save must not send another request');
  desktop.widgets[0].title = '保存期间的新修改';
  desktop.markDesktopLayoutDirty();
  slowPut.resolve(response());
  assert.equal(await firstSave, false, 'a completed snapshot must not claim newer edits were saved');
  assert.equal(desktop.defaultWidgets[0].title, '保存前', 'saved defaults must come from the submitted snapshot');
  assert.equal(desktop.widgets[0].title, '保存期间的新修改', 'newer live edits must remain intact');
  assert.equal(desktop.serverLayoutSaveState, 'dirty');
  globalThis.fetch = async (_url, options = {}) => {
    if (options.method === 'PUT') {
      serverConfig = JSON.parse(options.body);
      return response();
    }
    return response(serverConfig);
  };
  assert.equal(await desktop.saveDefaultLayoutToServer(), true, 'a follow-up save should persist the newer snapshot');
  assert.equal(desktop.defaultWidgets[0].title, '保存期间的新修改');
  assert.equal(desktop.serverLayoutSaveState, 'saved');
  desktop.widgets.push({ ...desktop.widgets[0], key: 'latest-posts', title: '最新文章', widget: 'halo.latest_posts' });
  desktop.markDesktopLayoutDirty();
  assert.equal(await desktop.saveDefaultLayoutToServer(), true, 'a newly added Finder-backed widget should save successfully');
  assert.equal(desktop.serverLayoutReloadRequired, true, 'a newly added Finder-backed widget should request one post-save reload');
  let exitedEditMode = 0;
  const saveEditingContext = {
    serverLayoutSaving: false,
    serverLayoutSaveState: 'dirty', serverLayoutSaveMessage: '', serverLayoutReloadRequired: false, canManageDefaultDesktopLayout: true, async saveDefaultLayoutToServer() { this.serverLayoutReloadRequired = true; return true; },
    async exitEditMode() { exitedEditMode += 1; }
  };
  assert.equal(await editModeMethods.saveDesktopEditing.call(saveEditingContext), true);
  assert.equal(exitedEditMode, 1, 'successful desktop save should exit edit mode');
  assert.equal(reloadCount, 1, 'successful save should reload when newly added Finder data is missing');
  assert.equal(saveEditingContext.serverLayoutReloadRequired, false, 'the reload request should be consumed exactly once');
  let dragEnded = 0;
  let reordered = 0;
  const clickOnlyDrag = { dragState: { active: true, pointerId: 7, hasMoved: false }, endDrag() { dragEnded += 1; }, applyNotificationWidgetOrder() { reordered += 1; } };
  dragMethods.onDragEnd.call(clickOnlyDrag, { pointerId: 8 });
  assert.equal(dragEnded, 0, 'a different pointer must not finish the active drag');
  dragMethods.onDragEnd.call(clickOnlyDrag, { pointerId: 7 });
  assert.equal(dragEnded, 1, 'a pointerup without movement should end the gesture');
  assert.equal(reordered, 0, 'a pointerup without movement must not reorder notification widgets');

  // --- macOS right-column reArrangeIcons, widget anchor priority, no base-coord pollution & Cmd+A guard ---
  let surfaceFactory;
  registerDesktopSurface({ data(_name, create) { surfaceFactory = create; } });
  const arrangeSurface = surfaceFactory();
  arrangeSurface.isHome = true;
  arrangeSurface.isEditing = false;
  arrangeSurface.canManageDefaultDesktopLayout = true;
  arrangeSurface.columns = 21;
  arrangeSurface.currentColumns = 16;
  arrangeSurface.maxVisibleRows = 4;
  arrangeSurface.serverLayoutPayload = { columns: 21 };
  arrangeSurface.syncDesktopBodyState = () => {};
  arrangeSurface.closeDesktopContextMenu = () => {};
  arrangeSurface.endCenterSheetDrag = () => {};
  arrangeSurface.ensureWidgetCenterSelections = () => {};
  arrangeSurface.widgets = [
    { key: 'w-desktop-right', kind: 'widget', x: 15, y: 1, baseX: 19, baseY: 1, w: 2, h: 2, hidden: false, surface: 'desktop' },
    { key: 'w-desktop-left', kind: 'widget', x: 3, y: 1, baseX: 3, baseY: 1, w: 2, h: 2, hidden: false, surface: 'desktop' },
    // Notification-center & hidden widgets occupy col 16/21 stale coords and MUST NOT act as ghost desktop obstacles
    { key: 'w-notif-ghost', kind: 'widget', x: 16, y: 3, baseX: 21, baseY: 1, w: 1, h: 2, hidden: false, surface: 'notification-center' },
    { key: 'w-hidden-ghost', kind: 'widget', x: 16, y: 4, baseX: 21, baseY: 3, w: 1, h: 1, hidden: true, surface: 'desktop' }
  ];
  arrangeSurface.icons = [
    { key: 'i-1', kind: 'icon', x: 1, y: 1, baseX: 1, baseY: 1, w: 1, h: 1 },
    { key: 'i-2', kind: 'icon', x: 1, y: 2, baseX: 1, baseY: 2, w: 1, h: 1 },
    { key: 'i-3', kind: 'icon', x: 2, y: 1, baseX: 2, baseY: 1, w: 1, h: 1 }
  ];
  const widgetsBeforeArrange = structuredClone(arrangeSurface.widgets);
  arrangeSurface.reArrangeIcons();
  assert.equal(arrangeSurface.isEditing, true, 'non-editing reArrangeIcons must auto-enter decorate edit mode');
  assert.equal(arrangeSurface.editStage, 'decorate');
  assert.deepEqual(arrangeSurface.widgets, widgetsBeforeArrange, 'reArrangeIcons must never mutate any widget position or base anchor');
  // On 16 cols with w-desktop-right occupying (15..16, 1..2), icons fill (16,3), (16,4), (15,3) — ignoring ghost notif/hidden widgets!
  assert.deepEqual(
    arrangeSurface.icons.map((i) => [i.x, i.y]),
    [[16, 3], [16, 4], [15, 3]],
    'icons must pack right-to-left column-first around desktop-only visible widgets'
  );
  // Wide-screen base slots avoid baseX=19..20,1..2 on 21 cols -> col 21 is completely free!
  assert.deepEqual(
    arrangeSurface.icons.map((i) => [i.baseX, i.baseY]),
    [[21, 1], [21, 2], [21, 3]],
    'wide-screen icon base coords must align to right edge of savedColumns without hitting widget base coords'
  );

  // Wide-screen _restoreBaseCoordinates locks widgets ahead of colliding icons
  const wideRestored = projectDesktopLayout({
    savedColumns: 16,
    currentColumns: 16,
    maxVisibleRows: 6,
    icons: [{ key: 'ic-collide', kind: 'icon', x: 3, y: 1, baseX: 3, baseY: 1, w: 1, h: 1 }],
    widgets: [{ key: 'wg-anchor', kind: 'widget', x: 3, y: 1, baseX: 3, baseY: 1, w: 2, h: 2, hidden: false, surface: 'desktop' }]
  });
  const anchoredWidget = wideRestored.find((n) => n.key === 'wg-anchor');
  const yieldedIcon = wideRestored.find((n) => n.key === 'ic-collide');
  assert.deepEqual([anchoredWidget.x, anchoredWidget.y], [3, 1], 'widget must keep its saved base slot when sharing coords with an icon');
  assert.ok(yieldedIcon.x < 3 || yieldedIcon.x > 4 || yieldedIcon.y > 2, 'icon must yield to colliding widget');

  // Dragging an icon onto a widget snaps the icon around the widget and NEVER moves or pollutes unmoved widget base coords
  const dropPrev = new Map([...arrangeSurface.widgets, ...arrangeSurface.icons].map((n) => [n.key, { x: n.x, y: n.y }]));
  const dropResult = arrangeSurface.resolvePlacementsForDrop('i-1', { x: 15, y: 1, w: 1, h: 1 });
  const movedRightWidget = dropResult.find((n) => n.key === 'w-desktop-right');
  const droppedIcon = dropResult.find((n) => n.key === 'i-1');
  assert.deepEqual([movedRightWidget.x, movedRightWidget.y], [15, 1], 'dropping an icon onto a widget must never displace the widget');
  assert.ok(droppedIcon.x < 15 || droppedIcon.y > 2, 'dropped icon must snap to a free slot outside the widget');
  arrangeSurface.applyResolvedPlacements(dropResult);
  arrangeSurface.syncBasePlacements(dropResult, dropPrev);
  assert.equal(arrangeSurface.widgets.find((w) => w.key === 'w-desktop-right').baseX, 19, 'unmoved widget must keep its wide-screen baseX=19');

  // Cmd+A / Ctrl+A inside editable inputs must NOT trigger reArrangeIcons
  let arrangedCount = 0;
  arrangeSurface.reArrangeIcons = () => { arrangedCount += 1; };
  let prevented = false;
  arrangeSurface.handleDesktopKeydown({ metaKey: true, shiftKey: false, key: 'a', target: { tagName: 'INPUT' }, preventDefault() { prevented = true; } });
  assert.equal(arrangedCount, 0, 'Cmd+A inside INPUT must not rearrange icons');
  assert.equal(prevented, false);
  arrangeSurface.handleDesktopKeydown({ metaKey: true, shiftKey: false, key: 'a', target: { tagName: 'DIV', isContentEditable: false }, preventDefault() { prevented = true; } });
  assert.equal(arrangedCount, 1, 'Cmd+A on non-editable desktop surface triggers reArrangeIcons');
  assert.equal(prevented, true);

  // Property-based test: 50 random grids — strict bounds, pairwise disjoint icons, zero overlap with visible desktop widgets
  let rng = 0x51a7f3;
  const nextRand = (max) => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return rng % max; };
  for (let trial = 0; trial < 50; trial += 1) {
    const cols = 6 + nextRand(19);
    const rows = 4 + nextRand(7);
    const widgetCount = nextRand(7);
    const iconCount = 1 + nextRand(28);
    const randWidgets = Array.from({ length: widgetCount }, (_, idx) => ({
      key: `rw-${idx}`,
      w: Math.min(cols, 1 + nextRand(4)),
      h: 1 + nextRand(3),
      x: 1 + nextRand(cols),
      y: 1 + nextRand(rows),
      hidden: nextRand(5) === 0,
      surface: nextRand(3) === 0 ? 'notification-center' : 'desktop'
    }));
    const randIcons = Array.from({ length: iconCount }, (_, idx) => ({ key: `ri-${idx}` }));
    const widgetsSnap = structuredClone(randWidgets);
    const slots = computeRightAlignedIconPlacements({ icons: randIcons, widgets: randWidgets, columns: cols, rows });
    assert.deepEqual(randWidgets, widgetsSnap);
    assert.equal(slots.length, iconCount);
    const seen = new Set();
    for (const slot of slots) {
      assert.ok(slot.x >= 1 && slot.x <= cols, `trial ${trial}: x=${slot.x} out of 1..${cols}`);
      assert.ok(slot.y >= 1, `trial ${trial}: y=${slot.y} < 1`);
      const cell = `${slot.x},${slot.y}`;
      assert.equal(seen.has(cell), false, `trial ${trial}: duplicate icon cell ${cell}`);
      seen.add(cell);
      for (const w of randWidgets) {
        if (w.hidden || w.surface === 'notification-center') continue;
        const wx = Math.min(w.x, Math.max(1, cols - w.w + 1));
        const overlaps = slot.x >= wx && slot.x <= wx + w.w - 1 && slot.y >= w.y && slot.y <= w.y + w.h - 1;
        assert.equal(overlaps, false, `trial ${trial}: icon (${slot.x},${slot.y}) overlaps visible widget ${w.key}`);
      }
    }
  }
}
finally {
  previousGlobals.forEach((descriptor, key) => {
    if (descriptor)
      Object.defineProperty(globalThis, key, descriptor);
    else
      delete globalThis[key];
  });
}
console.log('desktop state and URL safety contracts passed');
