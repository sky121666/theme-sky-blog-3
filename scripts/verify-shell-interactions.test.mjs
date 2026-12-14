import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, test } from 'node:test';
import { chromium } from 'playwright';
import { registerWindowManager } from '../src/shell/desktop-shell/runtime/desktop/window-manager.js';
import { registerWindowComponents } from '../src/shell/desktop-shell/runtime/desktop/window.js';
import './verify-window-motion.test.mjs';

const globals = {
  window: globalThis.window,
  document: globalThis.document,
  localStorage: globalThis.localStorage,
  requestAnimationFrame: globalThis.requestAnimationFrame
};
afterEach(() => Object.assign(globalThis, globals));

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function fixture() {
  const frames = [];
  const titlebar = { style: {} };
  const winEl = {
    isConnected: true,
    style: { visibility: 'visible', opacity: '1', pointerEvents: 'auto' },
    querySelector: () => titlebar
  };
  const dockIcon = { style: {} };
  globalThis.document = {
    title: '测试页面',
    head: { querySelector() { return null; } },
    body: { dataset: {}, classList: { remove() {} } },
    activeElement: null,
    querySelector(selector) { return selector === '[data-window-surface]' ? winEl : null; },
    getElementById() { return dockIcon; }
  };
  globalThis.window = {
    innerWidth: 1440,
    location: { pathname: '/archives', href: 'https://example.com/archives', origin: 'https://example.com' },
    matchMedia() { return { matches: true }; },
    setTimeout,
    clearTimeout
  };
  globalThis.localStorage = { getItem() { return null; }, setItem() {} };
  globalThis.requestAnimationFrame = (callback) => { frames.push(callback); return frames.length; };
  const stores = new Map();
  const components = new Map();
  registerWindowManager({
    data(name, factory) { components.set(name, factory); },
    store(name, value) { if (value) stores.set(name, value); return stores.get(name); },
    $data(element) { return element.component; },
    nextTick(callback) { callback?.(); }
  });
  const manager = stores.get('windowManager');
  manager.show = true;
  return {
    manager, components, winEl, dockIcon,
    paint() { while (frames.length) frames.shift()(); }
  };
}

test('navigation accepted before minimize paints cannot be hidden by the stale minimize task', async () => {
  const f = fixture();
  const pending = f.manager.minimize();
  f.manager.revealAfterNavigation('新的页面');
  f.paint();
  await pending;
  assert.equal(f.manager.show, true);
  assert.equal(f.manager.minimized, false);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.winEl.style.pointerEvents, 'auto');
});

test('an immediate restore request is retained while the minimize animation prepares', async () => {
  const f = fixture();
  const pending = f.manager.minimize();
  await f.manager.restore();
  f.paint();
  await pending;
  await Promise.resolve();
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
});

function notificationFixture() {
  const f = fixture();
  const component = f.components.get('menuBar')();
  const closeAnimation = deferred();
  const closeButton = {};
  const trigger = {
    isConnected: true,
    focus() { document.activeElement = this; }
  };
  component.$refs = {
    notificationCenterPanel: { contains: (element) => element === closeButton }
  };
  component.$nextTick = () => Promise.resolve();
  component.notificationMotion = { close: () => closeAnimation.promise };
  component.notificationCenterOpen = true;
  component.notificationCenterVisible = true;
  component.notificationCenterRestoreFocusEl = trigger;
  document.activeElement = closeButton;
  return { component, closeAnimation, trigger };
}

test('a closed notification panel keeps the newest layout without loading its renderers or weather', async () => {
  const f = fixture();
  const menu = f.components.get('menuBar')();
  const loads = [];
  const weather = { key: 'weather', widget: 'system.weather', surface: 'notification-center' };
  const clock = { key: 'clock', widget: 'system.clock', surface: 'notification-center' };
  menu.ensureNotificationWidgetRenderer = (type) => loads.push(type);
  menu.loadNotificationWeather = () => loads.push('weather-data');
  menu.$nextTick = () => Promise.resolve();
  menu.$refs = {};
  menu.notificationCenterAuthResolved = true;
  document.body.classList.add = () => {};
  menu.syncNotificationWidgets([clock]);
  menu.syncNotificationWidgets([weather]);
  assert.deepEqual(loads, []);
  assert.deepEqual(menu.notificationWidgets, []);
  await menu.openNotificationCenter();
  assert.deepEqual(menu.notificationWidgets.map((item) => item.key), ['weather']);
  assert.deepEqual(loads, ['system.weather', 'weather-data']);
});

test('notification open places keyboard focus inside after an animated entry declines early focus', async () => {
  const f = fixture();
  const menu = f.components.get('menuBar')();
  const started = deferred();
  const settled = deferred();
  const trigger = {};
  let canFocus = false;
  const closeButton = { focus() { if (canFocus) document.activeElement = this; } };
  menu.$refs = {
    notificationCenterPanel: { contains: (element) => element === closeButton },
    notificationCenterClose: closeButton
  };
  menu.$nextTick = () => Promise.resolve();
  menu.notificationCenterAuthResolved = true;
  menu.notificationMotion = { open() { started.resolve(); return settled.promise; } };
  document.body.classList.add = () => {};
  document.activeElement = trigger;

  const opening = menu.openNotificationCenter();
  await started.promise;
  assert.equal(document.activeElement, trigger);
  settled.resolve();
  await opening;
  canFocus = true;
  f.paint();
  assert.equal(document.activeElement, closeButton);
});

test('notification exit preserves a new focus selected while the panel is closing', async () => {
  const f = notificationFixture();
  const pending = f.component.closeNotificationCenter();
  await Promise.resolve();
  const searchInput = {};
  document.activeElement = searchInput;
  f.closeAnimation.resolve();
  await pending;
  assert.equal(document.activeElement, searchInput);
  assert.equal(f.component.notificationCenterVisible, false);
});

test('notification close still returns keyboard focus to its trigger when the panel owns focus', async () => {
  const f = notificationFixture();
  const pending = f.component.closeNotificationCenter();
  f.closeAnimation.resolve();
  await pending;
  assert.equal(document.activeElement, f.trigger);
});

test('notification handoff can explicitly suppress focus restoration', async () => {
  const f = notificationFixture();
  const previousFocus = document.activeElement;
  const pending = f.component.closeNotificationCenter({ restoreFocus: false });
  f.closeAnimation.resolve();
  await pending;
  assert.equal(document.activeElement, previousFocus);
});

test('opening search hands off an open notification panel without reclaiming search focus on exit', async () => {
  const f = notificationFixture();
  const searchInput = focusable('搜索');
  // A fully mounted plugin root avoids unrelated shadow-root observation work.
  document.querySelectorAll = () => [{
    shadowRoot: { addEventListener() {}, getElementById: () => ({}), querySelector: (selector) => selector === 'form' ? {} : null }
  }];
  window.requestAnimationFrame = () => 1;
  const searchOpened = deferred();
  for (const target of [window, document]) {
    const events = new EventTarget();
    target.addEventListener = events.addEventListener.bind(events);
    target.removeEventListener = events.removeEventListener.bind(events);
  }
  window.SearchWidget = { open() { searchInput.focus(); searchOpened.resolve(); } };
  assert.equal(f.component.openSearch(), true);
  assert.equal(f.component.notificationCenterOpen, false);
  f.closeAnimation.resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(f.component.notificationCenterVisible, false);
  await searchOpened.promise;
  assert.equal(document.activeElement, searchInput);
});

function animatedFixture() {
  const f = fixture();
  const ghosts = new Set();
  const animations = [];
  const rect = { left: 120, top: 80, width: 900, height: 600 };
  f.winEl.getBoundingClientRect = () => rect;
  f.dockIcon.querySelector = () => null;
  f.dockIcon.getBoundingClientRect = () => ({ left: 700, top: 850, width: 48, height: 48 });
  window.matchMedia = () => ({ matches: false });
  window.getComputedStyle = () => ({});
  document.body.appendChild = (element) => ghosts.add(element);
  document.createElement = () => ({
    style: {},
    appendChild() {},
    remove() { ghosts.delete(this); },
    animate() {
      const animation = {
        cancelled: false,
        cancel() { this.cancelled = true; this.oncancel?.(); }
      };
      animations.push(animation);
      return animation;
    }
  });
  return { ...f, ghosts, animations };
}

test('navigation interrupts the running genie and removes its ghost without hiding the new page', async () => {
  const f = animatedFixture();
  const pending = f.manager.minimize();
  f.paint();
  await Promise.resolve();
  assert.equal(f.ghosts.size, 1);
  f.manager.revealAfterNavigation('新页面');
  await pending;
  assert.equal(f.ghosts.size, 0);
  assert.equal(f.animations.every((animation) => animation.cancelled), true);
  assert.equal(f.winEl.style.visibility, 'visible');
  assert.equal(f.manager.minimized, false);
});

test('a restore clicked during the running genie immediately replaces it without a second click', async () => {
  const f = animatedFixture();
  const pending = f.manager.minimize();
  f.paint();
  await Promise.resolve();
  const restoring = f.manager.restore();
  await pending;
  assert.equal(f.animations.length, 4);
  assert.equal(f.animations[1].cancelled, true);
  f.animations[3].onfinish();
  await restoring;
  assert.equal(f.ghosts.size, 0);
  assert.equal(f.manager.minimized, false);
  assert.equal(f.manager.isAnimating, false);
  assert.equal(f.winEl.style.visibility, 'visible');
});

function focusable(label = '') {
  return {
    textContent: label,
    getAttribute() { return null; },
    getClientRects() { return [{}]; },
    focus() { document.activeElement = this; },
    blur() { if (document.activeElement === this) document.activeElement = null; }
  };
}

function key(keyName) {
  return {
    key: keyName,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; }
  };
}

function menuFixture(f = fixture()) {
  const menu = f.components.get('desktopMenu')();
  const trigger = focusable('菜单');
  const items = ['文章', '相册', '链接'].map(focusable);
  const ticks = [];
  menu.$refs = { trigger };
  menu.$el = {
    querySelectorAll() { return items; },
    contains(element) { return element === trigger || items.includes(element); }
  };
  menu.$root = menu.$el;
  menu.$nextTick = (callback) => ticks.push(callback);
  return { menu, trigger, items, tick() { for (const callback of ticks.splice(0)) callback(); } };
}

function trackedEnvironment() {
  const events = new EventTarget();
  const active = [];
  for (const target of [window, document]) {
    target.addEventListener = (type, listener) => {
      active.push([type, listener]);
      events.addEventListener(type, listener);
    };
    target.removeEventListener = (type, listener) => {
      const index = active.findIndex(([activeType, activeListener]) => activeType === type && activeListener === listener);
      if (index >= 0) active.splice(index, 1);
      events.removeEventListener(type, listener);
    };
  }
  return { events, types: () => active.map(([type]) => type).sort() };
}

function menuLayout() {
  return {
    offsetWidth: 200, offsetHeight: 120, offsetTop: 22, offsetLeft: 0,
    offsetParent: { getBoundingClientRect: () => ({ left: 1370.5, top: 1 }) },
    scrollTop: 96,
    style: { setProperty(name, value) { this[name] = value; } },
    getBoundingClientRect() { assert.fail('a running scale must not affect the next anchor'); }
  };
}

test('native menu exit releases hit testing, reverses in place and stops on a handoff or reduced motion', async () => {
  const [header, tokens, css, alpine] = await Promise.all([
    '../templates/modules/shell/header.html', '../src/design-system/tokens/geometry-motion.css',
    '../src/shell/desktop-shell/styles/desktop/menubar.css', import.meta.resolve('alpinejs/dist/cdn.min.js')
  ].map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  const [panel] = header.match(/<div\b[^>]*class="menubar-dropdown [^>]*>/);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: 'no-preference' });
    await page.setContent(`<style>${tokens}\n${css}</style><button id="behind" style="position:fixed;inset:0"></button>
      <div class="menubar" x-data="{ open: false, instantMenu: false, positionMenu() {} }">
        ${panel}<a id="action" href="#action" class="menubar-dropdown-item">文章</a></div>
      </div>`);
    await page.addScriptTag({ content: alpine });
    const states = await page.evaluate(async () => {
      const panel = document.querySelector('.menubar-dropdown');
      const menu = Alpine.$data(panel);
      const setOpen = async open => {
        menu.open = open;
        await Promise.resolve();
        return panel.getAnimations();
      };
      const sample = () => ({
        opacity: Number(getComputedStyle(panel).opacity), hidden: panel.hidden,
        inert: panel.inert, aria: panel.getAttribute('aria-hidden'),
        hit: document.elementFromPoint(25, 40).id
      });
      (await setOpen(true)).forEach(animation => animation.finish());
      const exit = await setOpen(false);
      exit.forEach(animation => { animation.currentTime = animation.effect.getTiming().duration / 2; });
      const closing = sample();
      const reopening = await setOpen(true);
      const reversed = sample();
      reopening.forEach(animation => animation.finish());
      await setOpen(false);
      menu.instantMenu = true;
      await Promise.resolve();
      const stopped = getComputedStyle(panel).display;
      menu.instantMenu = false;
      (await setOpen(true)).forEach(animation => animation.finish());
      (await setOpen(false)).forEach(animation => animation.pause());
      return { closing, reversed, stopped };
    });
    assert.ok(states.closing.opacity > 0 && states.closing.opacity < 1);
    assert.deepEqual(states.closing, { opacity: states.reversed.opacity, hidden: true, inert: true, aria: 'true', hit: 'behind' });
    assert.deepEqual(states.reversed, { opacity: states.closing.opacity, hidden: false, inert: false, aria: 'false', hit: 'action' });
    assert.equal(states.stopped, 'none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.menubar-dropdown').evaluate(panel => getComputedStyle(panel).display), 'none');
  } finally {
    await browser.close();
  }
});

test('a right-aligned menu opens at the press point and keyboard reentry uses the trigger center', () => {
  const f = menuFixture();
  const panel = menuLayout();
  f.trigger.getBoundingClientRect = () => ({ left: 1371, right: 1431, top: 1, bottom: 23, width: 60, height: 22 });
  f.menu.toggleMenu({ detail: 1, clientX: 1383, clientY: 7 });
  f.menu.positionMenu(panel);
  assert.equal(panel.style.left, '-139.5px');
  assert.equal(panel.style['--popover-origin'], '152px -16px');
  assert.equal(panel.scrollTop, 0);
  f.menu.toggleMenu({ detail: 1 });
  assert.equal(f.menu.open, false);
  assert.equal(f.menu.instantMenu, false);
  assert.equal(document.activeElement, f.trigger);
  f.menu.toggleMenu({ detail: 0, clientX: 0, clientY: 0 });
  f.menu.$el = f.trigger;
  f.menu.positionMenu(panel);
  f.tick();
  assert.equal(panel.style['--popover-origin'], '170px -11px');
  assert.equal(document.activeElement, f.items[0]);
  f.menu.$el = f.items[0];
  f.menu.closeMenu();
  assert.equal(document.activeElement, null);
  f.menu.destroy();
});

test('mobile touch reentry anchors the fixed panel and revokes a previous keyboard focus request', () => {
  const bar = fixture().components.get('menuBar')();
  const trigger = focusable('菜单');
  const item = focusable('文章');
  trigger.getBoundingClientRect = () => ({ left: 230, right: 262, top: 4, bottom: 40, width: 32, height: 36 });
  const panel = { ...menuLayout(), offsetParent: null, offsetLeft: 10, offsetTop: 48, offsetWidth: 370,
    querySelector: () => item, contains: el => el === item };
  const ticks = [];
  bar.$refs = { mobileMenuTrigger: trigger, mobileMenuPanel: panel };
  bar.$nextTick = callback => ticks.push(callback);
  trigger.focus();
  bar.toggleMobileMenu({ detail: 0 });
  bar.toggleMobileMenu({ detail: 1 });
  assert.equal(bar.instantMobileMenu, false);
  bar.toggleMobileMenu({ detail: 1, clientX: 256, clientY: 32 });
  bar.positionMobileMenu(panel);
  for (const callback of ticks) callback();
  assert.equal(panel.style['--popover-origin'], '246px -16px');
  assert.equal(document.activeElement, trigger);
  assert.equal(bar.mobileMenuOpen, true);
});

test('visit start cancels pending hover and both menu exits without stealing focus or keeping the bar warm', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  const { menu, tick } = menuFixture(f);
  const bar = f.components.get('menuBar')();
  const events = new EventTarget();
  for (const target of [window, document]) {
    target.addEventListener = events.addEventListener.bind(events);
    target.removeEventListener = events.removeEventListener.bind(events);
  }
  window.setInterval = () => 0;
  document.body.style = { getPropertyValue() {}, setProperty() {} };
  menu.$el.component = menu;
  bar.$el = { querySelectorAll: () => [menu.$el] };
  bar.$root = bar.$el;
  bar.$refs = {};
  bar.$nextTick = callback => callback?.();
  bar.syncNotificationWidgets = () => {};
  bar.init();
  const visit = () => events.dispatchEvent(new Event('sky:visit:start'));
  const mouse = { pointerType: 'mouse', clientX: 18, clientY: 12 };
  menu.openOnHover(mouse);
  visit();
  t.mock.timers.tick(100);
  assert.equal(menu.open, false);
  menu.openMenu({ focus: 'first' });
  menu.closeMenu();
  bar.toggleMobileMenu({ detail: 1 });
  bar.closeMobileMenu();
  const outside = focusable();
  outside.focus();
  visit();
  tick();
  assert.equal(menu.instantMenu, true);
  assert.equal(bar.instantMobileMenu, true);
  assert.equal(document.activeElement, outside);
  menu.openOnHover(mouse);
  assert.equal(menu.open, false);
  t.mock.timers.tick(90);
  assert.equal(menu.open, true);
  assert.equal(menu.instantMenu, false);
  assert.deepEqual(menu.menuPoint, { x: 18, y: 12 });
  visit();
  assert.equal(menu.open, false);
  bar.destroy();
  menu.openMenu();
  visit();
  assert.equal(menu.open, true, 'destroy must unregister the visit listener');
  menu.destroy();
});

test('holding the primary button while dragging across the bar never opens a hover menu', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = menuFixture();
  f.menu.openOnHover({ pointerType: 'mouse', buttons: 1, clientX: 40, clientY: 8 });
  t.mock.timers.tick(500);
  assert.equal(f.menu.open, false);
  assert.equal(f.menu.menuPoint, null);
  f.menu.openOnHover({ pointerType: 'mouse', buttons: 0, clientX: 42, clientY: 9 });
  t.mock.timers.tick(90);
  assert.equal(f.menu.open, true);
  assert.deepEqual(f.menu.menuPoint, { x: 42, y: 9 });
  f.menu.destroy();
});

test('a held drag over a sibling trigger leaves the open menu where it is', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bar = fixture();
  const first = menuFixture(bar);
  const second = menuFixture(bar);
  const groups = [first.menu.$el, second.menu.$el];
  for (const f of [first, second]) {
    f.menu.$el.component = f.menu;
    f.menu.$el.parentElement = { querySelectorAll: () => groups };
  }
  first.menu.openOnHover({ pointerType: 'mouse', buttons: 0 });
  t.mock.timers.tick(90);
  assert.equal(first.menu.open, true);
  second.menu.openOnHover({ pointerType: 'mouse', buttons: 1 });
  t.mock.timers.tick(200);
  assert.equal(second.menu.open, false);
  assert.equal(first.menu.open, true);
  first.menu.destroy();
  second.menu.destroy();
});

test('window blur and pagehide cancel a pending hover open and drop their temporary listeners', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = menuFixture();
  const environment = trackedEnvironment();
  f.menu.openOnHover({ pointerType: 'mouse', clientX: 12, clientY: 6 });
  assert.deepEqual(environment.types(), ['blur', 'pagehide', 'pointercancel']);
  environment.events.dispatchEvent(new Event('blur'));
  t.mock.timers.tick(500);
  assert.equal(f.menu.open, false);
  assert.deepEqual(environment.types(), []);
  f.menu.openOnHover({ pointerType: 'mouse' });
  environment.events.dispatchEvent(new Event('pagehide'));
  t.mock.timers.tick(500);
  assert.equal(f.menu.open, false);
  assert.deepEqual(environment.types(), []);
  f.menu.destroy();
});

test('pagehide releases an open menu focus, hit testing and overlay without reclaiming focus', () => {
  const f = menuFixture();
  const environment = trackedEnvironment();
  f.trigger.focus();
  f.menu.toggleMenu({ detail: 0 });
  f.tick();
  assert.equal(document.activeElement, f.items[0]);
  const handle = f.menu._overlayHandle;
  assert.equal(handle.isOpen(), true);
  environment.events.dispatchEvent(new Event('pagehide'));
  assert.equal(f.menu.open, false);
  assert.equal(f.menu.instantMenu, true);
  assert.equal(handle.isOpen(), false);
  assert.equal(f.menu._overlayHandle, null);
  assert.equal(f.menu.hoverOpened, false);
  assert.equal(document.activeElement, null, 'focus must leave the panel instead of returning to the trigger');
  assert.deepEqual(environment.types(), []);
});

test('pagehide before the queued keyboard focus tick never focuses the menu', () => {
  const f = menuFixture();
  const environment = trackedEnvironment();
  f.trigger.focus();
  f.menu.openMenu({ focus: 'first' });
  const handle = f.menu._overlayHandle;
  environment.events.dispatchEvent(new Event('pagehide'));
  f.tick();
  assert.equal(document.activeElement, f.trigger);
  assert.equal(handle.isOpen(), false);
  assert.deepEqual(environment.types(), []);
  f.menu.destroy();
});

test('pointercancel clears a delayed safe-leave close without pulling focus into the bar', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = menuFixture();
  const environment = trackedEnvironment();
  const panel = { getBoundingClientRect: () => ({ left: 300, top: 22, right: 500, bottom: 142 }) };
  f.menu.$el.querySelector = selector => selector === '.menubar-dropdown' ? panel : null;
  f.menu.openOnHover({ pointerType: 'mouse', buttons: 0, clientX: 18, clientY: 12 });
  t.mock.timers.tick(90);
  assert.equal(f.menu.open, true);
  f.menu.closeOnLeave({ clientX: 250, clientY: 80 });
  assert.equal(f.menu.open, true, 'the safe triangle delays the close');
  environment.events.dispatchEvent(new Event('pointercancel'));
  assert.equal(f.menu.open, false);
  assert.equal(f.menu._safeLeaveTimer, null);
  t.mock.timers.tick(300);
  assert.equal(f.menu.open, false);
  assert.equal(document.activeElement, null);
  assert.deepEqual(environment.types(), []);
  f.menu.destroy();
});

test('an abort that already closed a menu cannot cancel the next hover open', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = menuFixture();
  const environment = trackedEnvironment();
  f.menu.openOnHover({ pointerType: 'mouse' });
  environment.events.dispatchEvent(new Event('blur'));
  t.mock.timers.tick(500);
  assert.equal(f.menu.open, false);
  f.menu.openOnHover({ pointerType: 'mouse' });
  t.mock.timers.tick(90);
  assert.equal(f.menu.open, true);
  t.mock.timers.tick(1000);
  assert.equal(f.menu.open, true);
  f.menu.destroy();
  assert.deepEqual(environment.types(), []);
});

test('destroy unregisters the temporary environment listeners while the menu is open', () => {
  const f = menuFixture();
  const environment = trackedEnvironment();
  f.menu.openMenu();
  assert.deepEqual(environment.types(), ['blur', 'pagehide', 'pointercancel']);
  f.menu.destroy();
  assert.equal(f.menu.open, false);
  assert.deepEqual(environment.types(), []);
});

function sliceMenuRuntime(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `missing desktopMenu runtime slice: ${start}`);
  return source.slice(from, to);
}

test('a replaced Alpine proxy still balances the menu environment guard across elements', async () => {
  const [source, alpine] = await Promise.all([
    readFile(new URL('../src/shell/desktop-shell/runtime/desktop/window-manager.js', import.meta.url), 'utf8'),
    readFile(new URL(import.meta.resolve('alpinejs/dist/cdn.min.js')), 'utf8')
  ]);
  // Alpine gives every event handler and Alpine.$data() call a fresh merged proxy,
  // so the guard must key on something the menu keeps for its whole element life.
  const runtime = [
    'const createHoverDelayGroup = () => ({ notifyOpened() {}, notifyClosed() {}, resolveDelay() { return 90; } });',
    'const openOverlay = () => ({ isOpen() { return true; }, close() {} });',
    'const isPointerInsideSafeTriangle = () => false;',
    'const computeAnchoredPosition = () => ({ x: 0, y: 0 });',
    sliceMenuRuntime(source, 'function focusMenuItem(', 'function createMenubarEnvironmentGuard('),
    sliceMenuRuntime(source, 'function createMenubarEnvironmentGuard(', 'export function registerWindowManager('),
    'function registerDesktopMenu(Alpine) {\n  const menubarHoverGroup = createHoverDelayGroup();\n  const menubarEnvironmentGuard = createMenubarEnvironmentGuard();\n  window.__menuGuard = menubarEnvironmentGuard;',
    sliceMenuRuntime(source, "  Alpine.data('desktopMenu'", "  Alpine.data('menuBar'"),
    "}\ndocument.addEventListener('alpine:init', () => registerDesktopMenu(Alpine));"
  ].join('\n');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ offline: true });
    await page.setContent(`<nav>
      <div class="menubar-menu-group" x-data="desktopMenu" @pointerenter="openOnHover($event)" @pointerleave="closeOnLeave($event)">
        <button x-ref="trigger" @click="toggleMenu($event)">One</button>
        <div class="menubar-dropdown" x-show="open"><button class="menubar-dropdown-item" @click="closeMenu()">item</button></div>
      </div>
      <div class="menubar-menu-group" x-data="desktopMenu" @pointerenter="openOnHover($event)" @pointerleave="closeOnLeave($event)">
        <button x-ref="trigger" @click="toggleMenu($event)">Two</button>
        <div class="menubar-dropdown" x-show="open"><button class="menubar-dropdown-item" @click="closeMenu()">item</button></div>
      </div>
    </nav>`);
    await page.addScriptTag({ content: runtime });
    await page.addScriptTag({ content: alpine });
    await page.waitForFunction(() => document.querySelectorAll('.menubar-menu-group').length === 2
      && document.querySelector('.menubar-menu-group')?._x_dataStack);
    const counts = await page.evaluate(() => {
      const guarded = new Set(['blur', 'pagehide', 'pointercancel']);
      const live = new Map();
      for (const target of [window, document]) {
        const add = target.addEventListener.bind(target);
        const remove = target.removeEventListener.bind(target);
        target.addEventListener = (type, listener, options) => {
          if (guarded.has(type)) live.set(listener, (live.get(listener) || 0) + 1);
          return add(type, listener, options);
        };
        target.removeEventListener = (type, listener, options) => {
          if (guarded.has(type)) live.set(listener, (live.get(listener) || 0) - 1);
          return remove(type, listener, options);
        };
      }
      const active = () => [...live.values()].reduce((total, count) => total + count, 0);
      const [first, second] = document.querySelectorAll('.menubar-menu-group');
      const data = element => Alpine.$data(element);
      const pointer = (element, type) => element.dispatchEvent(new PointerEvent(type, {
        pointerType: 'mouse', buttons: 0, clientX: 4, clientY: 7
      }));
      const distinct = data(first) !== data(first);
      pointer(first, 'pointerenter');
      const pending = active();
      pointer(first, 'pointerleave');
      const left = active();
      for (let index = 0; index < 25; index += 1) {
        data(first).openMenu();
        data(first).closeMenu();
      }
      const cycled = active();
      first.querySelector('button').click();
      const clicked = active();
      first.querySelector('.menubar-dropdown-item').click();
      const dismissed = active();
      pointer(first, 'pointerenter');
      pointer(second, 'pointerenter');
      data(first).destroy();
      const siblingKept = active();
      pointer(second, 'pointerleave');
      const siblingClosed = active();
      data(second).destroy();
      const destroyed = active();
      // A stale instance disarming after a newer one armed must keep the newer listeners.
      const guard = window.__menuGuard;
      const staleToken = {}, currentToken = {};
      let aborted = 0;
      guard.arm(staleToken, { abortMenubarInteraction() { aborted += 1; } });
      guard.arm(currentToken, { abortMenubarInteraction() { aborted += 1; } });
      guard.disarm(staleToken);
      const replaced = active();
      document.dispatchEvent(new Event('pointercancel'));
      guard.disarm(currentToken);
      return { distinct, pending, left, cycled, clicked, dismissed, siblingKept, siblingClosed, destroyed, replaced, aborted, released: active() };
    });
    assert.equal(counts.distinct, true, 'Alpine must hand out a new proxy per read');
    assert.ok(counts.pending > 0);
    assert.equal(counts.left, 0, 'pointerleave must detach the temporary listeners');
    assert.equal(counts.cycled, 0, 'repeated proxy reads must not accumulate listeners');
    assert.ok(counts.clicked > 0);
    assert.equal(counts.dismissed, 0);
    assert.ok(counts.siblingKept > 0, 'one destroyed menu must not release another menu');
    assert.equal(counts.siblingClosed, 0);
    assert.equal(counts.destroyed, 0);
    assert.ok(counts.replaced > 0, 'a stale disarm must not release the newer menu');
    assert.equal(counts.aborted, 1, 'only the current instance answers an environment abort');
    assert.equal(counts.released, 0);
  } finally {
    await browser.close();
  }
});

test('click confirms a hovered menu instead of reversing its open state', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = menuFixture();
  f.menu.openOnHover({ pointerType: 'mouse' });
  t.mock.timers.tick(89);
  assert.equal(f.menu.open, false);
  t.mock.timers.tick(1);
  assert.equal(f.menu.open, true);
  f.menu.toggleMenu({ detail: 1 });
  assert.equal(f.menu.open, true);
  f.menu.toggleMenu({ detail: 1 });
  assert.equal(f.menu.open, false);
});

test('passing through, cancelling and pressing before hover settles never open a stale menu', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { menu } = menuFixture();
  const mouse = { pointerType: 'mouse' };
  menu.openOnHover(mouse);
  menu.closeOnLeave();
  t.mock.timers.tick(100);
  assert.equal(menu.open, false);
  menu.openOnHover(mouse);
  menu.destroy();
  t.mock.timers.tick(100);
  assert.equal(menu.open, false);
  menu.openOnHover(mouse);
  menu.toggleMenu({ detail: 1 });
  assert.equal(menu.open, true);
  assert.equal(menu.hoverOpened, false);
  menu.closeMenu();
  t.mock.timers.tick(100);
  assert.equal(menu.open, false);
});

test('menu arrows wrap, Home and End choose endpoints, and Escape returns focus to the trigger', () => {
  const f = menuFixture();
  f.trigger.focus();
  f.menu.handleMenuKeydown(key('ArrowDown'));
  f.tick();
  assert.equal(document.activeElement, f.items[0]);
  f.menu.handleMenuKeydown(key('ArrowUp'));
  assert.equal(document.activeElement, f.items[2]);
  f.menu.handleMenuKeydown(key('Home'));
  assert.equal(document.activeElement, f.items[0]);
  f.menu.handleMenuKeydown(key('End'));
  assert.equal(document.activeElement, f.items[2]);
  f.menu.closeOnLeave();
  assert.equal(f.menu.open, true);
  const escape = key('Escape');
  f.menu.handleMenuKeydown(escape);
  assert.equal(escape.stopped, true);
  assert.equal(f.menu.open, false);
  assert.equal(document.activeElement, f.trigger);
});

test('a closed menu cannot steal focus from a queued keyboard-open callback', () => {
  const f = menuFixture();
  f.menu.openMenu({ focus: 'first' });
  f.menu.closeMenu();
  const otherInput = focusable();
  otherInput.focus();
  f.tick();
  assert.equal(document.activeElement, otherInput);
});

test('horizontal menu navigation opens the adjacent dropdown and Tab leaves without trapping focus', () => {
  const first = menuFixture();
  const second = menuFixture();
  const groups = [first.menu.$el, second.menu.$el];
  for (const f of [first, second]) {
    f.menu.$el.component = f.menu;
    f.menu.$el.querySelector = () => f.trigger;
    f.menu.$el.parentElement = { querySelectorAll: () => groups };
  }
  first.menu.openMenu({ focus: 'first' });
  first.tick();
  first.menu.handleMenuKeydown(key('ArrowRight'));
  second.tick();
  assert.equal(first.menu.open, false);
  assert.equal(first.menu.instantMenu, true);
  assert.equal(second.menu.open, true);
  assert.equal(second.menu.instantMenu, true);
  assert.equal(document.activeElement, second.items[0]);
  const tab = key('Tab');
  second.menu.handleMenuKeydown(tab);
  assert.equal(second.menu.open, false);
  assert.equal(second.menu.instantMenu, false);
  assert.equal(tab.prevented, false);
  assert.equal(document.activeElement, second.trigger);
});

test('hovering a sibling closes the clicked dropdown even while its trigger retains focus', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bar = fixture();
  const first = menuFixture(bar);
  const second = menuFixture(bar);
  const groups = [first.menu.$el, second.menu.$el];
  for (const f of [first, second]) {
    f.menu.$el.component = f.menu;
    f.menu.$el.parentElement = { querySelectorAll: () => groups };
  }
  first.trigger.focus();
  first.menu.openOnHover({ pointerType: 'mouse' });
  t.mock.timers.tick(90);
  assert.equal(first.menu.open, true);
  first.menu.toggleMenu({ detail: 1 });
  first.menu.closeOnLeave();
  second.menu.openOnHover({ pointerType: 'mouse' });
  assert.equal(first.menu.open, false);
  assert.equal(second.menu.open, true);
  second.menu.destroy();
});

test('the time preset switches at the same 640px breakpoint as the compact menu', () => {
  const bar = fixture().components.get('menuBar')();
  window.innerWidth = 640;
  assert.equal(bar.currentTimePreset(), bar.timeMobilePreset);
  window.innerWidth = 641;
  assert.equal(bar.currentTimePreset(), bar.timeDesktopPreset);
});

test('keyboard navigation keeps the chosen row visible inside long desktop and touch menus', () => {
  const bar = fixture();
  const { menu, items, tick } = menuFixture(bar);
  const reveals = [];
  items.forEach((item, i) => { item.scrollIntoView = opts => reveals.push([i, opts.block]); });
  menu.handleMenuKeydown(key('End'));
  tick();
  menu.handleMenuKeydown(key('Home'));
  menu.destroy();
  const touch = bar.components.get('menuBar')();
  touch.$refs = { mobileMenuPanel: { querySelectorAll: () => items } };
  touch.handleMobileMenuKeydown(key('End'));
  touch.handleMobileMenuKeydown(key('ArrowDown'));
  assert.deepEqual(reveals, [[2, 'nearest'], [0, 'nearest'], [2, 'nearest'], [0, 'nearest']]);
});

test('mobile menu keyboard opening and Escape return focus through the trigger', () => {
  const f = fixture();
  const menu = f.components.get('menuBar')();
  const trigger = focusable('菜单');
  const item = focusable('文章');
  const ticks = [];
  menu.$refs = {
    mobileMenuTrigger: trigger,
    mobileMenuPanel: { querySelector: () => item, contains: (element) => element === item }
  };
  menu.$nextTick = (callback) => ticks.push(callback);
  trigger.focus();
  menu.toggleMobileMenu({ detail: 0 });
  ticks.shift()();
  assert.equal(document.activeElement, item);
  menu.handleMobileMenuKeydown(key('Escape'));
  assert.equal(menu.mobileMenuOpen, false);
  assert.equal(document.activeElement, trigger);
});

function shareFixture() {
  fixture();
  let factory;
  registerWindowComponents({ data(name, create) { if (name === 'windowTitlebar') factory = create; } });
  const share = factory();
  const trigger = focusable('分享');
  const firstAction = focusable('复制链接');
  const ticks = [];
  share.$refs = {
    shareTrigger: trigger,
    sharePanel: {
      querySelectorAll() { return [firstAction]; },
      contains(element) { return element === firstAction; }
    }
  };
  share.$nextTick = (callback) => ticks.push(callback);
  return { share, trigger, firstAction, tick() { for (const callback of ticks.splice(0)) callback(); } };
}

test('share popover focuses its action and Escape restores its trigger without bubbling', () => {
  const f = shareFixture();
  f.trigger.focus();
  f.share.openSharePanel();
  f.tick();
  assert.equal(document.activeElement, f.firstAction);
  const escape = key('Escape');
  f.share.handleShareEscape(escape);
  assert.equal(f.share.shareOpen, false);
  assert.equal(document.activeElement, f.trigger);
  assert.equal(escape.stopped, true);
});

test('closing a share popover revokes queued focus and respects a new outside focus', () => {
  const f = shareFixture();
  f.share.openSharePanel();
  const outside = focusable();
  outside.focus();
  f.share.closeSharePanel({ restoreFocus: false });
  f.tick();
  assert.equal(document.activeElement, outside);
});

function lazyNotificationFixture(defaultOpen = false) {
  const f = fixture();
  const menu = f.components.get('menuBar')();
  const calls = [];
  const styles = deferred();
  const motion = deferred();
  const engine = {
    open() { calls.push('enter'); },
    close() { calls.push('exit'); },
    destroy() { calls.push('destroy'); }
  };
  const module = { createNotificationCenterMotion() { calls.push('create'); return engine; } };
  window.addEventListener = window.removeEventListener = () => {};
  document.addEventListener = document.removeEventListener = () => {};
  window.setInterval = () => 0;
  document.body.style = { getPropertyValue() { return ''; }, setProperty() {} };
  document.body.classList.add = () => calls.push('visible');
  menu.$el = { dataset: { notificationCenterDefaultOpen: String(defaultOpen) } };
  menu.$refs = { notificationCenterClose: { focus() { calls.push('focus'); } } };
  menu.$nextTick = (callback) => Promise.resolve().then(callback);
  menu.loadNotificationPanel = () => { calls.push('styles'); return styles.promise; };
  menu.loadNotificationMotion = () => { calls.push('motion'); return motion.promise; };
  menu.ensureNotificationWidgetData = () => calls.push('widgets');
  menu.init();
  return { menu, calls, styles, motion, engine, module, paint: f.paint };
}

test('lazy notification starts cold and shares motion through concurrent opens and reopen', async () => {
  const { menu, calls, styles, motion, engine, module } = lazyNotificationFixture();
  await Promise.resolve();
  assert.equal(menu.notificationMotion, null);
  assert.deepEqual(calls, []);
  const first = menu.openNotificationCenter();
  await menu.closeNotificationCenter();
  const second = menu.openNotificationCenter();
  const third = menu.openNotificationCenter();
  assert.equal(calls.filter((call) => call === 'motion').length, 1);
  assert.ok(calls.includes('styles'));
  motion.resolve(module);
  styles.resolve();
  await Promise.all([first, second, third]);
  assert.equal(menu.notificationMotion, engine);
  assert.equal(calls.filter((call) => call === 'enter').length, 1);
  await menu.closeNotificationCenter();
  await menu.openNotificationCenter();
  assert.equal(calls.filter((call) => call === 'create').length, 1);
  menu.destroy();
  assert.equal(menu.notificationMotion, null);
  assert.equal(menu._notificationOverlayHandle, null);
});

for (const action of ['closeNotificationCenter', 'destroy']) {
  test(`lazy notification ignores pending default open after ${action}`, async () => {
    const { menu, calls, styles, motion, module, paint } = lazyNotificationFixture(true);
    await Promise.resolve();
    assert.ok(calls.includes('styles') && calls.includes('motion'));
    await menu[action]();
    motion.resolve(module);
    styles.resolve();
    await new Promise(setImmediate);
    paint();
    assert.deepEqual(calls.sort(), ['motion', 'styles']);
    assert.equal(menu.notificationCenterOpen, false);
    assert.equal(menu.notificationCenterVisible, false);
    assert.equal(menu.notificationMotion, null);
    assert.ok(!menu._notificationOverlayHandle);
  });
}

test('lazy notification resets a failed panel and opens without motion on retry', async () => {
  const { menu, calls, styles, motion } = lazyNotificationFixture();
  menu.loadNotificationPanel = async () => { throw new Error('styles unavailable'); };
  await menu.openNotificationCenter();
  assert.equal(menu.notificationCenterOpen, false);
  assert.equal(menu.notificationCenterRestoreFocusEl, null);
  assert.equal(menu.notificationCenterMotionPhase, 'idle');
  assert.deepEqual(calls, ['motion']);
  menu.loadNotificationPanel = () => styles.promise;
  styles.resolve();
  motion.resolve(Promise.reject(new Error('motion unavailable')));
  await menu.openNotificationCenter();
  assert.equal(menu.notificationCenterVisible, true);
  assert.ok(calls.includes('focus'));
  await menu.closeNotificationCenter();
  menu.destroy();
});

test('lazy notification shows a usable panel while motion stalls and ignores late motion after close', { timeout: 1500 }, async () => {
  const { menu, calls, styles, motion, module } = lazyNotificationFixture();
  styles.resolve();
  await menu.openNotificationCenter();
  assert.equal(menu.notificationCenterVisible, true);
  assert.ok(calls.includes('focus'));
  assert.equal(menu.notificationMotion, null);
  await menu.closeNotificationCenter();
  motion.resolve(module);
  await new Promise(setImmediate);
  assert.equal(menu.notificationMotion, null);
  assert.ok(!calls.includes('create'));
  menu.destroy();
});

test('lazy notification preserves injected motion and cancels queued focus on destroy', async () => {
  const { menu, calls, styles, engine, paint } = lazyNotificationFixture();
  menu.notificationMotion = engine;
  menu.$refs.notificationCenterPanel = { contains: () => false };
  styles.resolve();
  await menu.openNotificationCenter();
  assert.ok(!calls.includes('motion'));
  assert.equal(menu.notificationMotion, engine);
  menu.destroy();
  paint();
  assert.equal(calls.filter((call) => call === 'focus').length, 1);
  assert.equal(calls.at(-1), 'destroy');
});

function menubarClock(t, dataset = {}, visibility = 'visible') {
  const menu = fixture().components.get('menuBar')();
  t.mock.timers.enable({ apis: ['Date'], now: +new Date(2026, 2, 8, 0, 4, 17, 250) });
  const timers = new Map();
  let id = 0;
  window.setTimeout = window.setInterval = (callback, delay) => {
    const key = ++id;
    timers.set(key, { delay, run() { timers.delete(key); callback(); } });
    return key;
  };
  window.clearTimeout = window.clearInterval = key => timers.delete(key);
  for (const target of [window, document]) {
    const events = new EventTarget();
    for (const method of ['addEventListener', 'removeEventListener', 'dispatchEvent'])
      target[method] = events[method].bind(events);
  }
  document.visibilityState = visibility;
  document.body.style = { getPropertyValue() {}, setProperty() {} };
  menu.$el = { dataset: { timeHourCycle: '24', ...dataset } };
  menu.$refs = {};
  menu.$nextTick = callback => callback();
  menu.syncNotificationWidgets = () => {};
  menu.init();
  return {
    menu, timers,
    next(delay) {
      assert.equal(timers.size, 1);
      const timer = timers.values().next().value;
      assert.equal(timer.delay, delay);
      return timer.run;
    },
    visible(state) {
      document.visibilityState = state;
      document.dispatchEvent(new Event('visibilitychange'));
    }
  };
}

test('menubar clock aligns the active preset and ignores replaced callbacks during resize and navigation', t => {
  const { menu, next } = menubarClock(t, { timeMobilePreset: 'time-seconds' });
  assert.match(menu.timeStr, /00:04$/);
  const old = next(42750);
  window.dispatchEvent(new Event('resize'));
  assert.equal(next(42750), old, 'unchanged deadline should reuse the timer');
  window.innerWidth = 640;
  window.dispatchEvent(new Event('resize'));
  assert.equal(menu.timeStr, '00:04:17');
  const second = next(750);
  t.mock.timers.tick(830);
  old();
  assert.equal(menu.timeStr, '00:04:17');
  second();
  assert.equal(menu.timeStr, '00:04:18');
  next(920);
  for (let i = 0; i < 3; i++) {
    window.dispatchEvent(new CustomEvent('theme:menubar-settings-change', {
      detail: { timeMobilePreset: 'time-only', timeHourCycle: '12' }
    }));
    document.dispatchEvent(new Event('sky:visit:ready'));
    window.dispatchEvent(new Event('resize'));
    next(41920);
  }
  assert.equal(menu.timeStr, '上午 12:04');
  menu.destroy();
});

test('menubar clock pauses across visibility and page lifecycle and cannot restart after destroy', t => {
  const { menu, timers, next, visible } = menubarClock(t, { timeDesktopPreset: 'time-only' }, 'hidden');
  assert.equal(timers.size, 0);
  visible('visible');
  const stale = next(42750);
  visible('hidden');
  assert.equal(timers.size, 0);
  t.mock.timers.tick(60000);
  visible('visible');
  assert.equal(menu.timeStr, '00:05');
  const active = next(42750);
  stale();
  assert.equal(next(42750), active);
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('resize'));
  document.dispatchEvent(new Event('sky:visit:ready'));
  assert.equal(timers.size, 0);
  t.mock.timers.tick(60000);
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(menu.timeStr, '00:06');
  const last = next(42750);
  menu.destroy();
  t.mock.timers.tick(60000);
  last();
  visible('visible');
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(menu.timeStr, '00:06');
  assert.equal(timers.size, 0);
});

test('menubar clock when disabled wakes at local midnight and refreshes only daily widgets', t => {
  const { menu, next } = menubarClock(t);
  window.dispatchEvent(new CustomEvent('theme:menubar-settings-change', { detail: { timeEnabled: false } }));
  assert.equal(menu.timeStr, '');
  for (const widget of ['system.calendar', 'halo.random_tags', 'halo.categories']) {
    menu.notificationWidgets.push({ widget });
    menu.notificationWidgetHtmlCache.set(widget + ':small', 'cached');
  }
  const before = menu.notificationWidgetRenderTick;
  const delay = +new Date(2026, 2, 9) - Date.now();
  const midnight = next(delay);
  t.mock.timers.tick(delay);
  midnight();
  next(+new Date(2026, 2, 10) - Date.now());
  assert.deepEqual([...menu.notificationWidgetHtmlCache.keys()], ['halo.categories:small']);
  assert.equal(menu.notificationWidgetRenderTick, before + 1);
  window.dispatchEvent(new Event('resize'));
  assert.equal(menu.notificationWidgetRenderTick, before + 1);
  menu.destroy();
});

test('menubar clock skips unchanged reactive writes on resize and visit ready', t => {
  const { menu } = menubarClock(t);
  const writes = [];
  for (const key of ['timeStr', 'notificationCalendarDayKey']) {
    const value = menu[key];
    Object.defineProperty(menu, key, { get: () => value, set: () => writes.push(key) });
  }
  window.dispatchEvent(new Event('resize'));
  document.dispatchEvent(new Event('sky:visit:ready'));
  assert.deepEqual(writes, []);
  menu.destroy();
});
