import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const previousGlobals = { window: globalThis.window, document: globalThis.document, navigator: globalThis.navigator, localStorage: globalThis.localStorage };
const windowListeners = new Map();
const documentListeners = new Map();
const mediaListeners = new Set();
let activeObservers = 0;
function addTrackedListener(type, handler) {
  if (!windowListeners.has(type))
    windowListeners.set(type, new Set()); windowListeners.get(type).add(handler);
}
function removeTrackedListener(type, handler) { windowListeners.get(type)?.delete(handler); }
class FakeResizeObserver {
  active = false;
  constructor(callback) { this.deliver = callback; }
  observe() {
    if (this.active)
      return; this.active = true; activeObservers += 1;
  }
  disconnect() {
    if (!this.active)
      return; this.active = false; activeObservers -= 1;
  }
}
const storage = new Map();
const frames = new Map();
let nextFrame = 0;
const fakeWindow = {
  innerWidth: 1440, innerHeight: 960, location: {
    pathname: '/categories',
    href: 'https://example.com/categories',
    origin: 'https://example.com',
    host: 'example.com'
  }, ResizeObserver: FakeResizeObserver, requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; }, cancelAnimationFrame(id) { frames.delete(id); },
  addEventListener: addTrackedListener, removeEventListener: removeTrackedListener, dispatchEvent(event) {
    for (const handler of windowListeners.get(event.type) || [])
      handler(event); return true;
  }, setTimeout, clearTimeout,
  getComputedStyle() { return { minWidth: '400px', minHeight: '400px' }; }, matchMedia() {
    return {
      matches: true, addEventListener(type, handler) {
        if (type === 'change')
          mediaListeners.add(handler);
      }, removeEventListener(type, handler) {
        if (type === 'change')
          mediaListeners.delete(handler);
      }
    };
  }
};
const fakeDocument = {
  title: '分类', querySelector() { return null; }, body: { style: {} }, head: { querySelector() { return null; } },
  addEventListener(type, handler) {
    if (!documentListeners.has(type))
      documentListeners.set(type, new Set()); documentListeners.get(type).add(handler);
  }, removeEventListener(type, handler) { documentListeners.get(type)?.delete(handler); },
  dispatchEvent(event) {
    for (const handler of documentListeners.get(event.type) || [])
      handler(event); return true;
  }, createElement() { return { style: {}, setAttribute() { }, select() { }, remove() { } }; }, execCommand() { return false; }
};
try {
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  globalThis.localStorage = { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, String(value)); } };
  const { registerWindowComponents } = await import('../src/shell/desktop-shell/runtime/desktop/window.js');
  const require = createRequire(import.meta.url);
  assert.equal(Boolean(require.cache[require.resolve('qrcode')]), false, '二维码库应在微信分享打开时才加载');
  const factories = new Map();
  registerWindowComponents({ data(name, factory) { factories.set(name, factory); } });
  const draggable = factories.get('draggableWindow')();
  draggable.$el = {
    isConnected: true, dataset: { windowMetricsKey: 'contract-test', windowResizable: 'true', windowMaximizable: 'true', windowWidth: '', windowHeight: '' }, style: {},
    offsetWidth: 1200, offsetHeight: 800
  };
  draggable.$store = { windowManager: { minimized: false, open() { }, showDesktop() { }, hide() { } } };
  draggable.init();
  assert.equal(windowListeners.get('resize')?.size, 1, '首次 init 应注册一个 resize listener');
  assert.equal(mediaListeners.size, 1, '首次 init 应注册一个 viewport media listener');
  assert.equal(activeObservers, 1, '首次 init 应注册一个 ResizeObserver');
  draggable.init();
  assert.equal(windowListeners.get('resize')?.size, 1, '重复 init 不得累积 resize listener');
  assert.equal(mediaListeners.size, 1, '重复 init 不得累积 media listener');
  assert.equal(activeObservers, 1, '重复 init 不得累积 ResizeObserver');
  const previousWidth = draggable.width;
  draggable.$el.offsetWidth = previousWidth - 90;
  draggable._resizeObserver.deliver();
  draggable._resizeObserver.deliver();
  assert.equal(draggable.width, previousWidth, 'defer reactive layout writes outside observer delivery');
  assert.equal(frames.size, 1, 'coalesce notifications before the next paint');
  const [id, frame] = [...frames][0];
  frames.delete(id);
  frame();
  assert.equal(draggable.width, previousWidth - 90);
  draggable._resizeObserver.deliver();
  fakeDocument.body.style.userSelect = '';
  fakeDocument.body.style.cursor = '';
  draggable.startResize('se', { pointerId: 1, button: 0, clientX: 800, clientY: 500 });
  assert.equal(fakeDocument.body.style.userSelect, 'none');
  assert.equal(fakeDocument.body.style.cursor, 'nwse-resize');
  draggable.destroy();
  draggable.destroy();
  assert.equal(windowListeners.get('resize')?.size || 0, 0, 'destroy 必须移除 resize listener');
  assert.equal(windowListeners.get('blur')?.size || 0, 0, 'destroy 必须移除拖动的失焦监听');
  assert.equal(mediaListeners.size, 0, 'destroy 必须移除 media listener');
  assert.equal(activeObservers, 0, 'destroy 必须断开 ResizeObserver');
  assert.equal(frames.size, 0, 'a closed window cannot resize its replacement on the next frame');
  assert.equal(fakeDocument.body.style.userSelect, '', 'destroy 必须恢复 user-select');
  assert.equal(fakeDocument.body.style.cursor, '', 'destroy 必须恢复 cursor');
  assert.equal(draggable._resizeSyncTimer, 0);
  assert.equal(draggable._viewportResizeTimer, 0);
  const titlebar = factories.get('windowTitlebar')();
  const originalShareUrl = fakeWindow.location.href;
  fakeWindow.location.href = `https://example.com/${'a'.repeat(10000)}`;
  await titlebar.openWeChatShare();
  assert.equal(titlebar.wechatQrError, '二维码生成失败');
  assert.equal(titlebar.wechatQrLoading, false, '失败后必须释放加载状态以允许重试');
  fakeWindow.location.href = originalShareUrl;
  const qrReady = titlebar.openWeChatShare();
  assert.equal(titlebar.wechatQrLoading, true);
  await titlebar.openWeChatShare();
  await qrReady;
  assert.match(titlebar.wechatQrDataUrl, /^data:image\/png;base64,/);
  assert.equal(titlebar.wechatQrError, '');
  assert.equal(titlebar.wechatQrLoading, false);
  titlebar.shareFeedbackTimer = setTimeout(() => { }, 10000);
  titlebar.destroy();
  assert.equal(titlebar.shareFeedbackTimer, null, 'windowTitlebar destroy 必须清理反馈 timer');
  const share = factories.get('windowTitlebar')();
  let restoredFocus = 0;
  share.$refs = { sharePanel: { contains: () => true }, shareTrigger: { focus() { restoredFocus++; } } };
  share.$nextTick = () => {};
  const writes = [];
  const fakeNavigator = { clipboard: { writeText(url) {
    const write = Promise.withResolvers();
    writes.push({ url, ...write });
    return write.promise;
  } } };
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const qr = require('qrcode');
  const originalToDataURL = qr.toDataURL;
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: fakeNavigator });
    share.openSharePanel();
    const stale = share.copyLink();
    share.closeSharePanel({ restoreFocus: false });
    share.openSharePanel();
    writes[0].resolve();
    await stale;
    assert.equal(share.shareOpen, true);
    assert.equal(share.shareFeedbackTimer, null);
    assert.equal(restoredFocus, 0);

    const firstCopy = share.copyLink();
    const latestCopy = share.copyLink('复制成功');
    assert.equal(writes[2].url, originalShareUrl, '在用户操作中立即调用剪贴板');
    writes[2].resolve();
    await latestCopy;
    const feedbackTimer = share.shareFeedbackTimer;
    assert.ok(feedbackTimer);
    writes[1].reject(new Error('late'));
    await firstCopy;
    assert.equal(share.shareFeedback, '复制成功');
    assert.equal(share.shareFeedbackTimer, feedbackTimer);
    assert.equal(share.shareOpen, false);
    assert.equal(restoredFocus, 1);

    share.openSharePanel();
    fakeNavigator.share = async () => { throw new DOMException('取消', 'AbortError'); };
    await share.shareCurrent();
    assert.equal(writes.length, 3, '取消系统分享不应补复制');
    const native = Promise.withResolvers();
    fakeNavigator.share = () => native.promise;
    const oldShare = share.shareCurrent();
    fakeWindow.location.href += '/new';
    share.sync();
    native.reject(new Error('late'));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes.length, 3, '过期系统分享不能复制新页面');
    await oldShare;

    const success = Promise.withResolvers();
    fakeNavigator.share = () => success.promise;
    const oldSuccess = share.shareCurrent();
    const requests = [];
    qr.toDataURL = url => {
      const request = Promise.withResolvers();
      requests.push({ url, ...request });
      return request.promise;
    };
    const oldSave = share.saveWeChatQr();
    success.resolve();
    await oldSuccess;
    assert.equal(share.shareOpen, true, '旧系统分享成功不能关闭新操作的面板');
    assert.equal(share.shareFeedbackTimer, null);
    await new Promise(resolve => setImmediate(resolve));
    share.backToShareActions();
    fakeWindow.location.href = originalShareUrl;
    const currentQr = share.openWeChatShare();
    const sameQr = share.openWeChatShare();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(requests.map(item => item.url), [originalShareUrl + '/new', originalShareUrl]);
    requests[0].resolve('old');
    await oldSave;
    assert.equal(share.wechatQrLoading, true, '旧保存操作不能释放新二维码的加载状态');
    assert.equal(share.wechatQrDataUrl, '');
    assert.equal(share.shareFeedbackTimer, null);
    requests[1].resolve('current');
    await Promise.all([currentQr, sameQr]);
    share.backToShareActions();
    await share.openWeChatShare();
    assert.equal(requests.length, 2);
    assert.equal(share.wechatQrDataUrl, 'current');

    const destroyedCopy = share.copyLink();
    share.destroy();
    writes[3].resolve();
    await destroyedCopy;
    assert.equal(share.shareFeedbackTimer, null);
    assert.equal(restoredFocus, 1);
  }
  finally {
    share.destroy();
    qr.toDataURL = originalToDataURL;
    fakeWindow.location.href = originalShareUrl;
    if (navigatorDescriptor)
      Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    else
      delete globalThis.navigator;
  }
  const closeTimers = new Map();
  let nextCloseTimer = 0;
  fakeWindow.setTimeout = (callback, delay) => {
    assert.equal(delay, 180, 'close-to-home navigation keeps its short transition delay');
    const id = ++nextCloseTimer;
    closeTimers.set(id, () => { closeTimers.delete(id); callback(); });
    return id;
  };
  fakeWindow.clearTimeout = (id) => closeTimers.delete(id);
  const navigations = [];
  let allowNavigation = true;
  fakeWindow.__SKY_NAVIGATE__ = (url) => {
    if (allowNavigation) {
      fakeDocument.dispatchEvent({ type: 'sky:visit:start', detail: { toUrl: new URL(url, 'https://example.com').href, trigger: 'programmatic' } });
    }
    navigations.push(url);
    return Promise.resolve(allowNavigation);
  };
  const closingWindow = factories.get('draggableWindow')();
  const closeManager = { show: true, pendingOpenRequested: false, hide() { this.show = false; } };
  closingWindow.$store = { windowManager: closeManager };
  closingWindow.closeWindow();
  const staleHomeCallback = [...closeTimers.values()][0];
  assert.equal(fakeWindow.preventAutoOpen, true);
  fakeWindow.__SKY_NAVIGATE__('/photos');
  assert.equal(closeTimers.size, 0, 'a new Swup visit cancels the pending home navigation');
  assert.equal(fakeWindow.preventAutoOpen, false, 'new navigation can open its window');
  staleHomeCallback();
  assert.deepEqual(navigations, ['/photos'], 'a queued old close callback cannot overwrite new navigation');
  fakeWindow.location.pathname = '/photos';
  closeManager.show = true;
  closingWindow.closeWindow();
  const homeCallback = [...closeTimers.values()][0];
  homeCallback();
  assert.deepEqual(navigations, ['/photos', '/'], 'ordinary close still navigates home');
  assert.equal(closeTimers.size, 0);
  assert.equal(documentListeners.get('sky:visit:start')?.size || 0, 0);
  fakeDocument.dispatchEvent({
    type: 'sky:visit:abort',
    detail: { toUrl: 'https://example.com/', abortedToNative: false }
  });
  assert.equal(fakeWindow.preventAutoOpen, false, 'an aborted home navigation must restore auto-open');
  assert.equal(documentListeners.get('sky:visit:abort')?.size || 0, 0);
  allowNavigation = false;
  fakeWindow.location.pathname = '/photos';
  closeManager.show = true;
  closeManager.revealAfterNavigation = function () { this.show = true; };
  closingWindow.windowEl = { isConnected: true, contains: el => el === closeButton };
  const closeButton = { isConnected: true, focus() { fakeDocument.activeElement = this; } };
  fakeDocument.activeElement = closeButton;
  closingWindow.closeWindow();
  assert.equal(closeManager.show, false);
  fakeDocument.activeElement = fakeDocument.body;
  [...closeTimers.values()][0]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(closeManager.show, true, 'a rejected close must reveal the original window');
  const [focusId, restoreFocus] = [...frames].at(-1);
  frames.delete(focusId);
  restoreFocus();
  assert.equal(fakeDocument.activeElement, closeButton);
  delete fakeDocument.activeElement;
  assert.equal(fakeWindow.preventAutoOpen, false, 'a vetoed delayed home navigation must not leave auto-open suppressed');
  assert.equal(documentListeners.get('sky:visit:start')?.size || 0, 0);
  allowNavigation = true;
  const { registerDesktopSurface } = await import('../src/shell/desktop-shell/runtime/desktop/surface/index.js');
  const { editModeMethods } = await import('../src/shell/desktop-shell/runtime/desktop/surface/edit-mode.js');
  const { registerThemeSettings } = await import('../src/shell/desktop-shell/runtime/desktop/theme-settings.js');
  const { createLeaveGuardRegistry } = await import('../src/core/navigation/leave-guard.ts');
  const { bindNavigationEngine, markNativeBeforeUnloadCovered } = await import('../src/core/navigation/client.js');
  const leaveRegistry = createLeaveGuardRegistry();
  bindNavigationEngine({
    isReady: () => true,
    registerLeaveGuard: (guard) => leaveRegistry.register(guard), updateLocalHistory: () => { }, navigate: (url) => fakeWindow.__SKY_NAVIGATE__(url), submitFormVisit: async () => false
  });
  let desktopFactory;
  registerDesktopSurface({ data(_name, factory) { desktopFactory = factory; } });
  let settingsStore;
  const settingsStores = new Map();
  registerThemeSettings({
    store(name, store) {
      if (arguments.length > 1)
        settingsStores.set(name, store);
      if (name === 'themeSettings' && store)
        settingsStore = store;
      return settingsStores.get(name);
    }
  });
  fakeDocument.body.classList = { remove() { } };
  const surface = desktopFactory();
  Object.assign(surface, editModeMethods);
  surface.serverLayoutMutationVersion = 2;
  surface.serverLayoutSavedMutationVersion = 1;
  surface.isEditing = true;
  surface.widgets = [{ key: 'draft' }];
  surface.defaultWidgets = [{ key: 'saved' }];
  surface.icons = [];
  surface.defaultIcons = [];
  surface.iconTombstones = [];
  surface.defaultIconTombstones = [];
  surface.invalidateWidgetCache = () => { };
  surface.syncGridMetrics = () => { };
  surface.syncWidgetRuntimes = () => { };
  surface.dispatchNotificationWidgetsChange = () => { };
  surface.closeDesktopContextMenu = () => { };
  surface.endCenterSheetDrag = () => { };
  surface.endDrag = () => { };
  surface.syncDesktopBodyState = () => { };
  settingsStore.visible = true;
  settingsStore.open = true;
  settingsStore.dirtyPaths = ['desktop.appearance.mode'];
  settingsStore.draftMutationVersion = 3;
  assert.equal(typeof surface.installNavigationGuard, 'function', 'desktop surface must register its real navigation guard');
  assert.equal(typeof settingsStore.installNavigationGuard, 'function', 'settings must register its real navigation guard');
  surface.installNavigationGuard();
  settingsStore.installNavigationGuard();
  let answers = [true, false];
  fakeWindow.confirm = () => answers.shift();
  const vetoed = await leaveRegistry.evaluate({
    fromUrl: new URL('https://example.com/'),
    toUrl: new URL('https://example.com/photos'),
    trigger: 'click'
  });
  assert.equal(vetoed, false, 'a later settings veto must reject the whole navigation');
  assert.equal(surface.widgets[0].key, 'draft', 'an earlier desktop approval must not discard its draft');
  assert.equal(surface.isEditing, true, 'an earlier desktop approval must not exit edit mode');
  assert.deepEqual(settingsStore.dirtyPaths, ['desktop.appearance.mode']);
  answers = [true, true];
  const approved = await leaveRegistry.evaluate({
    fromUrl: new URL('https://example.com/'),
    toUrl: new URL('https://example.com/photos'),
    trigger: 'click'
  });
  assert.equal(approved, true);
  assert.equal(surface.widgets[0].key, 'saved', 'approved guard commit restores the saved desktop layout');
  assert.equal(surface.isEditing, false, 'approved guard commit exits desktop edit mode');
  assert.equal(settingsStore.visible, false, 'approved guard commit closes dirty settings');
  assert.deepEqual(settingsStore.dirtyPaths, []);
  surface.serverLayoutMutationVersion = 3;
  surface.isEditing = true;
  const coveredUnload = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  markNativeBeforeUnloadCovered(coveredUnload, 'desktop-layout');
  surface.handleDesktopBeforeUnload(coveredUnload);
  assert.equal(coveredUnload.defaultPrevented, false, 'covered native handoff must not ask the desktop guard twice');
  const ordinaryUnload = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  surface.handleDesktopBeforeUnload(ordinaryUnload);
  assert.equal(ordinaryUnload.defaultPrevented, true, 'ordinary unload still protects unsaved desktop changes');
  surface.destroy();
  settingsStore.destroy();
  bindNavigationEngine(null);
  console.log('window lifecycle contract passed');
}
finally {
  globalThis.window = previousGlobals.window;
  globalThis.document = previousGlobals.document;
  globalThis.localStorage = previousGlobals.localStorage;
}
