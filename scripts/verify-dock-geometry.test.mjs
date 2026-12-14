import assert from 'node:assert/strict';
import test from 'node:test';
import { readDockSettings, calculateDockGeometry, applyDockAppearance } from '../src/shell/desktop-shell/runtime/desktop/dock-geometry.js';
import { registerDock } from '../src/shell/desktop-shell/runtime/desktop/dock.js';
const currentDataset = { dockIconSize: '46', dockPadding: '10', dockMagScale: '1.4', showLabels: 'true' };
test('current Dock leaves 24px above glass without inheriting the old 140px inset', () => {
  const settings = readDockSettings(currentDataset);
  assert.deepEqual(calculateDockGeometry(settings, { viewportWidth: 1440, iconCount: 4 }), { naturalWidth: 216, fitScale: 1, desktopReserve: 102 });
});
test('maximum icon extent raises the reserve when 24px above glass is insufficient', () => {
  assert.equal(calculateDockGeometry(readDockSettings({}), { viewportWidth: 1440, iconCount: 4 }).desktopReserve, 98);
  const large = readDockSettings({ dockIconSize: '64', dockPadding: '16', dockMagScale: '2' });
  assert.equal(calculateDockGeometry(large, { viewportWidth: 1440, iconCount: 4 }).desktopReserve, 170);
});
test('disabled, unit-scale and reduced-motion settings reserve no magnified overhang', () => {
  const dataset = { dockIconSize: '64', dockPadding: '4', dockMagScale: '2' };
  for (const settings of [
    readDockSettings({ ...dataset, magnification: 'false' }), readDockSettings({ ...dataset, dockMagScale: '1' }), readDockSettings(dataset, { reduceMotion: true })
  ]) {
    assert.equal(settings.maxLift, 0);
    assert.equal(settings.maxScale, 1);
    assert.equal(calculateDockGeometry(settings, { viewportWidth: 1440, iconCount: 4 }).desktopReserve, 108);
  }
});
test('width fitting scales glass and overhang while keeping the viewport inset unscaled', () => {
  const settings = readDockSettings({ ...currentDataset, dockMagScale: '1.5' });
  const geometry = calculateDockGeometry(settings, { viewportWidth: 360, iconCount: 8, bottomInset: 30 });
  assert.equal(geometry.naturalWidth, 416);
  assert.ok(Math.abs(geometry.fitScale - 0.7196652719665272) < 1e-12);
  assert.ok(Math.abs(geometry.desktopReserve - 101.4979079497908) < 1e-10);
});
test('a minimized icon and divider contribute their base widths and both new gaps', () => {
  const settings = readDockSettings(currentDataset);
  assert.equal(calculateDockGeometry(settings, { viewportWidth: 1440, iconCount: 5, separatorWidths: [7] }).naturalWidth, 277);
  assert.equal(calculateDockGeometry(settings, {
    viewportWidth: 260, iconCount: 5, separatorWidths: [7]
  }).fitScale, 244 / 329);
});
test('an extremely narrow viewport fits the Dock inside its actual width', () => {
  const geometry = calculateDockGeometry(readDockSettings(currentDataset), { viewportWidth: 200, iconCount: 4 });
  assert.equal(geometry.naturalWidth, 216);
  assert.ok(geometry.fitScale <= 184 / geometry.naturalWidth);
  assert.ok(geometry.fitScale > 0);
});
test('invalid settings and measurements cannot publish NaN or negative geometry', () => {
  const settings = readDockSettings({
    dockIconSize: 'Infinity', dockIconGap: '-9', dockPadding: '999', dockMagScale: 'NaN', dockGlassBlur: 'bad', dockGlassOpacity: '-1'
  });
  assert.equal(settings.baseSize, 48);
  assert.equal(settings.iconGap, 2);
  assert.equal(settings.dockPadding, 16);
  assert.equal(settings.maxScale, 67 / 48);
  assert.equal(settings.glassBlur, 60);
  assert.equal(settings.glassOpacity, 10);
  for (const options of [
    { viewportWidth: NaN, iconCount: -1, separatorWidths: [NaN, -8, Infinity], bottomInset: Infinity }, { viewportWidth: -1, iconCount: Infinity, separatorWidths: null, bottomInset: -10 }, { viewportWidth: 0, iconCount: 0 }
  ]) {
    const geometry = calculateDockGeometry(settings, options);
    assert.ok(Object.values(geometry).every(Number.isFinite));
    assert.ok(geometry.naturalWidth > 0);
    assert.ok(geometry.fitScale > 0 && geometry.fitScale <= 1);
    assert.ok(geometry.desktopReserve >= 24);
  }
});
test('shared appearance applies the effective bar height and label visibility', () => {
  const properties = new Map();
  const removed = [];
  const label = { hidden: false, style: { removeProperty: (name) => removed.push(name) } };
  const element = { style: { setProperty: (name, value) => properties.set(name, value) }, querySelectorAll: () => [label] };
  applyDockAppearance(element, readDockSettings(currentDataset, { reduceMotion: true }));
  assert.equal(properties.get('--dock-glass-height'), '66px');
  assert.equal(properties.get('--dock-blur'), '12px');
  assert.equal(properties.get('--dock-bar-height'), '66px');
  assert.equal(properties.get('--dock-icon-radius'), '12px');
  assert.equal(label.hidden, false);
  assert.deepEqual(removed, ['display']);
  applyDockAppearance(element, readDockSettings({ ...currentDataset, showLabels: 'false' }));
  assert.equal(label.hidden, true);
  for (const [amount, radius] of [[20, '4px'], [100, '20px']]) {
    applyDockAppearance(element, readDockSettings({ ...currentDataset, dockGlassBlur: amount }));
    assert.equal(properties.get('--dock-blur'), radius);
  }
});
function createStyle() {
  const values = new Map();
  const style = {
    writes: [], setProperty(name, value, priority = '') { values.set(name, { value, priority }); this.writes.push([name, value]); },
    getPropertyValue: (name) => values.get(name)?.value || '', getPropertyPriority: (name) => values.get(name)?.priority || '', removeProperty(name) { values.delete(name); this.writes.push([name, '']); }
  };
  for (const name of ['width', 'height', 'transform', 'zIndex'])
    Object.defineProperty(style, name, {
      get: () => values.get(name)?.value || '',
      set(value) { values.set(name, { value, priority: '' }); style.writes.push([name, value]); }
    });
  return style;
}
function createElement() {
  const classes = new Set();
  return Object.assign(new EventTarget(), {
    style: createStyle(), dataset: {}, classList: {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)), contains: (name) => classes.has(name)
    }
  });
}
function createRuntime(t, { viewportWidth = 1440, bottomInset = 12 } = {}) {
  const frames = new Map();
  let nextFrame = 1;
  let cancels = 0;
  const observers = [];
  const root = createElement();
  const dock = createElement();
  const glass = createElement();
  dock.querySelector = (selector) => selector === '.dock-glass' ? glass : null;
  dock.dataset = { ...currentDataset, dockReady: 'false' };
  const animations = [];
  const labels = Array.from({ length: 4 }, (_, index) => Object.assign(createElement(), {
    hidden: false, textContent: `App ${index}`,
    animate(keyframes, timing) {
      const animation = {
        index, keyframes, timing, cancelled: false, progress: 0,
        effect: { getComputedTiming: () => ({ progress: animation.progress }) },
        cancel() { this.cancelled = true; }
      };
      animations.push(animation);
      return animation;
    }
  }));
  const icons = Array.from({ length: 4 }, (_, index) => Object.assign(createElement(), {
    querySelector: (selector) => selector === '.dock-tooltip' ? labels[index] : null,
    getBoundingClientRect: () => ({ left: 100 + index * 50, width: 46 })
  }));
  const separators = [];
  const select = (selector) => {
    if (selector === '.dock-icon')
      return icons;
    if (selector === '.dock-separator')
      return separators;
    if (selector === '.dock-tooltip')
      return labels;
    throw new Error(`Unexpected selector ${selector}`);
  };
  const bar = { querySelectorAll: select };
  Object.defineProperty(bar, 'scrollWidth', { get() { throw new Error('Animated widths must not be measured'); } });
  dock.querySelectorAll = select;
  const media = Object.assign(new EventTarget(), { matches: false });
  const win = Object.assign(new EventTarget(), {
    innerWidth: viewportWidth, matchMedia: (query) => query.includes('prefers-reduced-motion') ? media : new EventTarget(),
    requestAnimationFrame(callback) { const id = nextFrame++; frames.set(id, callback); return id; }, cancelAnimationFrame(id) { cancels += 1; frames.delete(id); }, getComputedStyle: (element) => element === dock
      ? { bottom: `${bottomInset}px` }
      : { width: '1px', marginLeft: '3px', marginRight: '3px' }, MutationObserver: class {
        constructor(callback) { this.callback = callback; this.connected = false; observers.push(this); }
        observe(target, options) { this.target = target; this.options = options; this.connected = true; }
        disconnect() { this.connected = false; }
      }
  });
  const doc = {
    documentElement: root, defaultView: win, createElement(tagName) {
      return {
        tagName, className: '', textContent: '', attributes: {}, children: [],
        setAttribute(name, value) { this.attributes[name] = value; }, appendChild(child) { this.children.push(child); }
      };
    }
  };
  dock.ownerDocument = doc;
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = win;
  globalThis.document = doc;
  let factory;
  registerDock({ data(name, value) { assert.equal(name, 'dock'); factory = value; } });
  const instance = Object.assign(factory(), { $el: dock, $refs: { dockBar: bar } });
  t.after(() => {
    instance.destroy();
    if (previousWindow === undefined)
      delete globalThis.window;
    else
      globalThis.window = previousWindow;
    if (previousDocument === undefined)
      delete globalThis.document;
    else
      globalThis.document = previousDocument;
  });
  return {
    instance, dock, glass, root, win, media, observers, icons, separators, frames, animations, labels,
    get cancels() { return cancels; },
    visibleLabels() {
      return icons.filter((icon) => icon.classList.contains('dock-tooltip-visible'))
        .map((icon) => icon.querySelector('.dock-tooltip').textContent);
    },
    visual(icon, { image = null, label = '相册' } = {}) {
      const face = { children: [], appendChild(child) { this.children.push(child); } };
      if (image)
        face.children.push(image);
      icon.dataset.dockLabel = label;
      icon.querySelector = (selector) => selector === '.dock-icon-face' ? face
        : selector === '.dock-icon-img' ? image : null;
      return face;
    }, flush() {
      let batches = 0;
      while (frames.size > 0) {
        assert.ok(++batches <= 10, 'Dock must not schedule a perpetual animation loop');
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach((callback) => callback());
      }
    }, mouse(type, clientX = 123, pointerType) {
      const event = new Event(type);
      Object.defineProperty(event, 'clientX', { value: clientX });
      if (pointerType)
        Object.defineProperty(event, 'pointerType', { value: pointerType });
      dock.dispatchEvent(event);
    }, focus(type, icon) { const event = new Event(type); Object.defineProperty(event, 'target', { value: icon }); dock.dispatchEvent(event); }
  };
}
test('Dock names remain visible without magnification and with reduced motion, including keyboard focus', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  fixture.dock.dataset.magnification = 'false';
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(140);
  assert.equal(fixture.icons[0].classList.contains('dock-tooltip-visible'), true);
  fixture.mouse('mouseleave');
  fixture.flush();
  fixture.focus('focusin', fixture.icons[1]);
  fixture.flush();
  assert.equal(fixture.icons[1].classList.contains('dock-tooltip-visible'), true);
  fixture.focus('focusout', fixture.icons[1]);
  fixture.flush();
  assert.equal(fixture.icons[1].classList.contains('dock-tooltip-visible'), false);
  fixture.dock.dataset.magnification = 'true';
  fixture.media.matches = true;
  fixture.media.dispatchEvent(new Event('change'));
  fixture.flush();
  t.mock.timers.tick(321);
  const animationsBefore = fixture.animations.length;
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(140);
  assert.equal(fixture.icons[0].classList.contains('dock-tooltip-visible'), true);
  fixture.mouse('mousemove', 173);
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['App 1']);
  assert.equal(fixture.animations.length, animationsBefore);
});
test('Dock waits for one target to dwell and checks a queued move before opening', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  for (const x of [123, 173, 223]) {
    fixture.mouse('mousemove', x);
    fixture.flush();
    t.mock.timers.tick(90);
    assert.deepEqual(fixture.visibleLabels(), []);
  }
  fixture.mouse('mousemove', 273);
  t.mock.timers.tick(50);
  assert.deepEqual(fixture.visibleLabels(), []);
  fixture.flush();
  t.mock.timers.tick(139);
  assert.equal(fixture.animations.length, 0);
  fixture.mouse('mousemove', 274);
  fixture.flush();
  t.mock.timers.tick(1);
  assert.deepEqual(fixture.visibleLabels(), ['App 3']);
  fixture.mouse('mouseleave');
  assert.deepEqual(fixture.visibleLabels(), []);
  assert.equal(fixture.animations[0].cancelled, true);
  t.mock.timers.tick(320);
  fixture.mouse('mousemove');
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  fixture.mouse('mouseleave');
  t.mock.timers.tick(321);
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(139);
  assert.deepEqual(fixture.visibleLabels(), []);
  fixture.mouse('mouseleave');
  t.mock.timers.tick(500);
  assert.deepEqual(fixture.visibleLabels(), []);
});
test('activating a Dock item dismisses pending and visible tooltips without moving the launch origin', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const f = createRuntime(t);
  await f.instance.init();
  f.flush();
  for (const wait of [70, 150]) {
    f.mouse('mousemove');
    f.flush();
    t.mock.timers.tick(wait);
    assert.equal(f.visibleLabels().length, wait < 140 ? 0 : 1);
    const transform = f.icons[0].style.transform;
    f.mouse('click');
    assert.deepEqual(f.visibleLabels(), []);
    f.flush();
    t.mock.timers.tick(300);
    assert.deepEqual(f.visibleLabels(), []);
    assert.equal(f.icons[0].style.transform, transform);
  }
});

test('Dock hands off a single live label, reverses in flight and skips distant slides without layout reads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  fixture.dock.dataset.magnification = 'false';
  await fixture.instance.init();
  fixture.flush();
  for (const icon of fixture.icons)
    icon.getBoundingClientRect = () => assert.fail('label movement must use cached geometry');
  fixture.win.getComputedStyle = () => assert.fail('label movement must not force style resolution');
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(140);
  fixture.labels[1].textContent = '正在恢复的窗口';
  fixture.mouse('mousemove', 173);
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['正在恢复的窗口']);
  const slide = fixture.animations.at(-1);
  assert.equal(slide.index, 1);
  assert.equal(slide.timing.duration, 110);
  assert.match(slide.keyframes[0].transform, /-50px/);
  assert.equal(slide.keyframes[0].opacity, 1);
  assert.equal(fixture.animations[0].cancelled, true);
  slide.progress = 0.5;
  fixture.mouse('mousemove', 123);
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  assert.equal(slide.cancelled, true);
  const reverse = fixture.animations.at(-1);
  assert.match(reverse.keyframes[0].transform, / 25px/);
  fixture.mouse('mousemove', 273);
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['App 3']);
  assert.equal(reverse.cancelled, true);
  assert.equal(fixture.animations.at(-1), reverse);
  fixture.instance.destroy();
  assert.deepEqual(fixture.visibleLabels(), []);
});
test('Dock reversal uses the previous magnified scale and disabling labels cancels the slide', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  t.mock.timers.tick(140);
  fixture.mouse('mousemove', 223);
  fixture.flush();
  const distance = (animation) => Number(animation.keyframes[0].transform.match(/(-?[\d.]+)px/)[1]);
  const slide = fixture.animations.at(-1);
  slide.progress = 0.5;
  fixture.mouse('mousemove', 173);
  fixture.flush();
  const reverse = fixture.animations.at(-1);
  assert.ok(distance(slide) < 0);
  assert.ok(Math.abs(distance(reverse) + distance(slide) / 2) < 0.01);
  fixture.dock.dataset.showLabels = 'false';
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  assert.equal(reverse.cancelled, true);
  assert.deepEqual(fixture.visibleLabels(), []);
});
test('Dock keyboard focus wins immediately over queued and pending hover without a stale second label', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(100);
  fixture.mouse('mousemove', 173);
  fixture.focus('focusin', fixture.icons[2]);
  assert.deepEqual(fixture.visibleLabels(), ['App 2']);
  fixture.flush();
  t.mock.timers.tick(500);
  assert.deepEqual(fixture.visibleLabels(), ['App 2']);
  fixture.mouse('mousemove');
  fixture.flush();
  t.mock.timers.tick(140);
  fixture.focus('focusout', fixture.icons[2]);
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  fixture.focus('focusin', fixture.icons[1]);
  assert.deepEqual(fixture.visibleLabels(), ['App 1']);
  fixture.focus('focusout', fixture.icons[1]);
  assert.deepEqual(fixture.visibleLabels(), []);
});
test('Dock ignores touch and compatibility mouse events and clears animation on touch or disabled labels', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  fixture.win.PointerEvent = Event;
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('pointermove', 123, 'mouse');
  fixture.flush();
  t.mock.timers.tick(140);
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  fixture.mouse('pointerdown', 173, 'touch');
  fixture.mouse('pointermove', 173, 'touch');
  fixture.mouse('mousemove', 173);
  fixture.icons[1].matches = () => false;
  fixture.focus('focusin', fixture.icons[1]);
  fixture.flush();
  t.mock.timers.tick(500);
  assert.equal(fixture.animations[0].cancelled, true);
  assert.deepEqual(fixture.visibleLabels(), []);
  fixture.mouse('pointermove', 123, 'mouse');
  fixture.flush();
  fixture.dock.dataset.showLabels = 'false';
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.flush();
  t.mock.timers.tick(500);
  fixture.focus('focusin', fixture.icons[0]);
  assert.deepEqual(fixture.visibleLabels(), []);
  fixture.dock.dataset.showLabels = 'true';
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.flush();
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  fixture.focus('focusout', fixture.icons[0]);
  fixture.mouse('pointermove', 123, 'mouse');
  fixture.flush();
  t.mock.timers.tick(100);
  fixture.instance.destroy();
  t.mock.timers.tick(500);
  assert.deepEqual(fixture.visibleLabels(), []);
  assert.equal(fixture.animations.length, 1);
});
test('Dock becomes ready only after initial icon reset and geometry publication', async (t) => {
  const fixture = createRuntime(t);
  const ready = [];
  fixture.win.__THEME_STARTUP__ = { ready: (part) => ready.push(part) };
  await fixture.instance.init();
  assert.deepEqual(ready, [], 'Shell must wait for the lazy Dock runtime and its first geometry');
  assert.equal(fixture.dock.dataset.dockReady, 'false');
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '');
  fixture.flush();
  assert.equal(fixture.dock.dataset.dockReady, 'true');
  assert.equal(fixture.icons[0].style.width, '46px');
  assert.equal(Number(fixture.dock.style.getPropertyValue('--dock-fit-scale')), 1);
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '102px');
  assert.deepEqual(ready, ['shell']);
});
test('Dock mount failure releases startup immediately', async (t) => {
  const fixture = createRuntime(t);
  const finished = [];
  fixture.win.__THEME_STARTUP__ = { finish: (reason) => finished.push(reason) };
  Object.defineProperty(fixture.instance, '$refs', { get() { throw new Error('mount failed'); } });
  await assert.rejects(fixture.instance.init(), /mount failed/);
  assert.deepEqual(finished, ['failed']);
});
test('an image already failed before mounting gets a safe named icon without losing its link', async (t) => {
  const fixture = createRuntime(t);
  const icon = fixture.icons[0];
  icon.href = '/photos';
  const image = Object.assign(new EventTarget(), { complete: true, naturalWidth: 0, hidden: false });
  const face = fixture.visual(icon, { image, label: '<相册>' });
  await fixture.instance.init();
  assert.equal(image.hidden, true);
  assert.equal(face.children[1].children[0].textContent, '<');
  assert.equal(icon.href, '/photos');
  assert.equal(icon.classList.contains('dock-icon-image-failed'), true);
});
test('an image failing after mount gets a fallback and its listener is removed on destroy', async (t) => {
  const fixture = createRuntime(t);
  const icon = fixture.icons[0];
  const image = Object.assign(new EventTarget(), { complete: false, naturalWidth: 0, hidden: false });
  const face = fixture.visual(icon, { image, label: '照片' });
  await fixture.instance.init();
  assert.equal(face.children.length, 1);
  image.dispatchEvent(new Event('error'));
  assert.equal(face.children[1].children[0].textContent, '照');
  fixture.instance.destroy();
  assert.equal(face.children.length, 2);
});
test('an entry without image or SVG receives a named fallback', async (t) => {
  const fixture = createRuntime(t);
  const face = fixture.visual(fixture.icons[0], { label: '空图标' });
  await fixture.instance.init();
  assert.equal(face.children[0].children[0].textContent, '空');
});
test('settings toggle changes visible Dock geometry and restores it without observer loops', async (t) => {
  const fixture = createRuntime(t, { viewportWidth: 260 });
  const settingsIcon = Object.assign(createElement(), { getBoundingClientRect: () => ({ left: 300, width: 46 }) });
  settingsIcon.classList.add('dock-settings-icon');
  fixture.icons.push(settingsIcon);
  fixture.dock.dataset.settingsEnabled = 'true';
  await fixture.instance.init();
  fixture.flush();
  const withSettings = fixture.dock.style.getPropertyValue('--dock-fit-scale');
  fixture.dock.dataset.settingsEnabled = 'false';
  fixture.observers[0].callback([{ type: 'attributes', attributeName: 'data-settings-enabled' }]);
  fixture.flush();
  const withoutSettings = fixture.dock.style.getPropertyValue('--dock-fit-scale');
  assert.ok(Number(withoutSettings) > Number(withSettings));
  assert.equal(fixture.frames.size, 0);
  fixture.dock.dataset.settingsEnabled = 'true';
  fixture.observers[0].callback([{ type: 'attributes', attributeName: 'data-settings-enabled' }]);
  fixture.flush();
  assert.equal(fixture.dock.style.getPropertyValue('--dock-fit-scale'), withSettings);
});
test('hidden Dock items leave geometry and return when shown', async (t) => {
  const fixture = createRuntime(t, { viewportWidth: 260 });
  await fixture.instance.init();
  fixture.flush();
  assert.deepEqual(fixture.observers[0].options, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['hidden']
  });
  const visibleFit = Number(fixture.dock.style.getPropertyValue('--dock-fit-scale'));
  fixture.icons[3].hidden = true;
  fixture.observers[0].callback([{ type: 'attributes', attributeName: 'hidden' }]);
  fixture.flush();
  assert.ok(Number(fixture.dock.style.getPropertyValue('--dock-fit-scale')) > visibleFit);
  fixture.icons[3].hidden = false;
  fixture.observers[0].callback([{ type: 'attributes', attributeName: 'hidden' }]);
  fixture.flush();
  assert.equal(Number(fixture.dock.style.getPropertyValue('--dock-fit-scale')), visibleFit);
});
test('hover and mouseleave animate icons via GPU transform without mutating layout width or republishing desktop geometry', async (t) => {
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '102px');
  const initialWrites = fixture.root.style.writes.length;
  fixture.mouse('mousemove');
  fixture.flush();
  assert.equal(fixture.icons[0].style.width, '46px');
  assert.match(fixture.icons[0].style.transform, /scale\(1\.3913\)/);
  fixture.mouse('mouseleave');
  fixture.flush();
  assert.equal(fixture.icons[0].style.width, '46px');
  assert.match(fixture.icons[0].style.transform, /scale\(1\)/);
  assert.equal(fixture.root.style.writes.length, initialWrites);
});
test('glass spans the spread icons and labels keep their optical size without layout reads', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const f = createRuntime(t);
  await f.instance.init();
  f.flush();
  for (const icon of f.icons)
    icon.getBoundingClientRect = () => assert.fail('must reuse rest geometry');
  const stretch = () => f.glass.style.getPropertyValue('--dock-stretch');
  const scale = icon => Number(icon.style.transform.match(/scale\(([\d.]+)\)/)[1]);
  for (const x of [123, 133, 173, 273]) {
    f.mouse('mousemove', x);
    f.flush();
    t.mock.timers.tick(150);
    const extra = f.icons.reduce((width, icon) => width + (scale(icon) - 1) * 46, 0);
    assert.ok(Math.abs((Number(stretch()) - 1) * 216 - extra) < 0.03);
    const i = f.icons.findIndex(icon => icon.classList.contains('dock-tooltip-visible'));
    assert.ok(Math.abs(Number(f.labels[i].style.scale) * scale(f.icons[i]) - 1) < .001);
  }
  const writes = f.glass.style.writes.length;
  f.mouse('mousemove', 273);
  f.flush();
  assert.equal(f.glass.style.writes.length, writes);
  f.mouse('pointercancel');
  assert.equal(stretch(), '');
  f.focus('focusin', f.icons[3]);
  assert.deepEqual(f.visibleLabels(), ['App 3']);
  assert.equal(f.labels[3].style.scale, '');
  f.mouse('mousemove');
  f.flush();
  f.instance.destroy();
  assert.equal(stretch(), '');
});
test('glass and icons fit the available width at maximum zoom and stop expanding on reduced motion', async t => {
  const f = createRuntime(t, { viewportWidth: 290 });
  Object.assign(f.dock.dataset, { dockMagScale: '2', dockIconGap: '2' });
  await f.instance.init();
  f.flush();
  f.mouse('mousemove', 198);
  f.flush();
  const fit = Number(f.dock.style.getPropertyValue('--dock-fit-scale'));
  const stretch = Number(f.glass.style.getPropertyValue('--dock-stretch'));
  const extra = f.icons.reduce((sum, icon) => sum + (Number(icon.style.transform.match(/scale\(([\d.]+)\)/)[1]) - 1) * 46, 0);
  assert.ok(stretch > 1 && 210 * stretch * fit <= 274.01);
  assert.ok(Math.abs((stretch - 1) * 210 - extra) < .03);
  f.media.matches = true;
  f.media.dispatchEvent(new Event('change'));
  f.flush();
  f.mouse('mousemove', 198);
  f.flush();
  assert.equal(f.glass.style.getPropertyValue('--dock-stretch'), '');
});
test('compacted Dock measures pointer influence in its unscaled coordinates', async (t) => {
  const fixture = createRuntime(t, { viewportWidth: 260 });
  await fixture.instance.init();
  fixture.flush();
  const fitScale = Number(fixture.dock.style.getPropertyValue('--dock-fit-scale'));
  fixture.mouse('mousemove', 173);
  fixture.flush();
  const settings = readDockSettings(currentDataset);
  const sigma = settings.range * 0.42;
  const ratio = 50 / fitScale / sigma;
  const expectedScale = 1 + (settings.maxScale - 1) * Math.exp(-0.5 * ratio * ratio);
  const actualScale = Number(fixture.icons[0].style.transform.match(/scale\(([0-9.]+)\)/)?.[1]);
  assert.ok(Math.abs(actualScale - expectedScale) < 1e-3);
});
test('preview and cancel recompute reserve from restored settings and the actual bottom inset', async (t) => {
  const fixture = createRuntime(t, { bottomInset: 30 });
  await fixture.instance.init();
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '120px');
  fixture.dock.dataset.dockIconSize = '64';
  fixture.dock.dataset.dockPadding = '16';
  fixture.dock.dataset.dockMagScale = '2';
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '188px');
  Object.assign(fixture.dock.dataset, currentDataset);
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '120px');
});
test('only Dock item count mutations update fit, including display-contents minimized items', async (t) => {
  const fixture = createRuntime(t, { viewportWidth: 260 });
  await fixture.instance.init();
  fixture.flush();
  const observer = fixture.observers[0];
  assert.deepEqual(observer.options, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  observer.callback([{ type: 'childList' }]);
  assert.equal(fixture.frames.size, 0, 'tooltip text changes must not schedule geometry');
  fixture.icons.push(Object.assign(createElement(), { getBoundingClientRect: () => ({ left: 300, width: 46 }) }));
  fixture.separators.push(createElement());
  observer.callback([{ type: 'childList' }]);
  fixture.flush();
  assert.ok(Math.abs(Number(fixture.dock.style.getPropertyValue('--dock-fit-scale')) - 244 / 329) < 1e-12);
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '85px');
  fixture.icons.pop();
  fixture.separators.pop();
  observer.callback([{ type: 'childList' }]);
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '97px');
});
test('resize and live reduced-motion changes recompute effective geometry', async (t) => {
  const fixture = createRuntime(t);
  Object.assign(fixture.dock.dataset, { dockIconSize: '64', dockPadding: '16', dockMagScale: '2' });
  await fixture.instance.init();
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '170px');
  fixture.media.matches = true;
  fixture.media.dispatchEvent(new Event('change'));
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '132px');
  fixture.win.innerWidth = 260;
  fixture.win.dispatchEvent(new Event('resize'));
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '115px');
});
test('destroy cancels pending frames and detaches mutation, viewport, media and settings work', async (t) => {
  const fixture = createRuntime(t);
  fixture.root.style.setProperty('--desktop-dock-reserve', '140px');
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove');
  fixture.win.dispatchEvent(new Event('resize'));
  fixture.mouse('mouseleave');
  assert.ok(fixture.frames.size > 0);
  fixture.instance.destroy();
  assert.equal(fixture.frames.size, 0);
  assert.equal(fixture.observers[0].connected, false);
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '140px');
  const writesAfterDestroy = fixture.root.style.writes.length;
  fixture.win.dispatchEvent(new Event('resize'));
  fixture.media.dispatchEvent(new Event('change'));
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.observers[0].callback([{ type: 'childList' }]);
  fixture.mouse('mousemove');
  fixture.flush();
  assert.equal(fixture.root.style.writes.length, writesAfterDestroy);
});
test('destroy before the first frame prevents an initial geometry publication', async (t) => {
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.instance.destroy();
  assert.equal(fixture.frames.size, 0);
  fixture.flush();
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '');
  assert.equal(fixture.dock.dataset.dockReady, 'false');
});
test('destroy during module loading prevents mounting a stale Dock', async (t) => {
  const fixture = createRuntime(t);
  const loading = fixture.instance.init();
  fixture.instance.destroy();
  await loading;
  fixture.flush();
  assert.equal(fixture.observers.length, 0);
  assert.equal(fixture.root.style.getPropertyValue('--desktop-dock-reserve'), '');
});
test('Dock coalesces a pointer burst into one frame at the final coordinate without cancelling it', async (t) => {
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  const cancels = fixture.cancels;
  fixture.mouse('mousemove', 123);
  fixture.mouse('mousemove', 173);
  fixture.mouse('mousemove', 223);
  assert.equal(fixture.frames.size, 1);
  assert.equal(fixture.cancels, cancels);
  fixture.flush();
  assert.match(fixture.icons[2].style.transform, /scale\(1\.3913\)/);
});
test('Dock does not rewrite icon styles while the pointer stays at one coordinate', async (t) => {
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  const writes = fixture.icons.map((icon) => icon.style.writes.length);
  fixture.mouse('mousemove', 173);
  fixture.flush();
  assert.deepEqual(fixture.icons.map((icon) => icon.style.writes.length), writes);
});
test('Dock keyboard focus clears stale pointer magnification and queued hover work', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  assert.doesNotMatch(fixture.icons[1].style.transform, /scale\(1\)/);
  fixture.mouse('mousemove', 223);
  fixture.focus('focusin', fixture.icons[3]);
  assert.deepEqual(fixture.visibleLabels(), ['App 3']);
  fixture.flush();
  t.mock.timers.tick(500);
  assert.deepEqual(fixture.visibleLabels(), ['App 3']);
  assert.match(fixture.icons[1].style.transform, /scale\(1\)/);
  assert.match(fixture.icons[2].style.transform, /scale\(1\)/);
});
test('Dock collapses pointer magnification and tooltips on blur and pagehide, then reactivates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  t.mock.timers.tick(140);
  assert.deepEqual(fixture.visibleLabels(), ['App 1']);
  fixture.mouse('mousemove', 223);
  fixture.win.dispatchEvent(new Event('blur'));
  assert.deepEqual(fixture.visibleLabels(), []);
  assert.equal(fixture.frames.size, 0);
  assert.match(fixture.icons[1].style.transform, /scale\(1\)/);
  assert.match(fixture.icons[2].style.transform, /scale\(1\)/);
  fixture.focus('focusin', fixture.icons[0]);
  assert.deepEqual(fixture.visibleLabels(), ['App 0']);
  fixture.win.dispatchEvent(new Event('blur'));
  assert.deepEqual(fixture.visibleLabels(), []);
  fixture.mouse('mousemove', 223);
  fixture.flush();
  t.mock.timers.tick(140);
  assert.deepEqual(fixture.visibleLabels(), ['App 2']);
  fixture.mouse('mousemove', 123);
  fixture.win.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(fixture.visibleLabels(), []);
  assert.equal(fixture.frames.size, 0);
});
test('Dock reapplies magnification at the same coordinate after geometry settings change', async (t) => {
  const fixture = createRuntime(t);
  await fixture.instance.init();
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  const before = fixture.icons[1].style.transform;
  fixture.dock.dataset.dockMagScale = '2';
  fixture.dock.dispatchEvent(new Event('theme:dock-settings-change'));
  fixture.flush();
  fixture.mouse('mousemove', 173);
  fixture.flush();
  assert.notEqual(fixture.icons[1].style.transform, before);
  assert.match(fixture.icons[1].style.transform, /scale\(2\.0000\)/);
});

test('six touch targets fit a narrow phone without reserving space for mouse magnification', () => {
  const config = { ...currentDataset, dockIconGap: '12' };
  for (const size of ['36', '46', '64']) {
    const settings = readDockSettings({ ...config, dockIconSize: size }, { touch: true });
    assert.equal(settings.enableMagnification, false);
    const { fitScale, naturalWidth } = calculateDockGeometry(settings, { viewportWidth: 320, iconCount: 6 });
    assert.ok(fitScale * settings.baseSize >= 44);
    assert.ok(fitScale * naturalWidth <= 304);
  }
  assert.equal(readDockSettings(config).iconGap, 12);
});
