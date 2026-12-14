import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createNotificationCenterMotion } from '../src/shell/desktop-shell/runtime/desktop/notification-center-motion.js';

const originalWindow = globalThis.window;
afterEach(() => {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
});

// Exercise the production motion API. The fixture exposes WAAPI boundaries so
// a reversal can be sampled at a deterministic in-between visual state.
function fixture({ reduced = false, drop = false, throwAnimate = false } = {}) {
  const animations = [];
  const timers = new Map();
  const order = [];
  const windowListeners = {};
  let timerId = 0;
  let reads = 0;
  const element = (selector, initial = {}) => ({
    selector,
    style: { opacity: '1', transform: 'none', ...initial },
    active: [],
    height: 48,
    getBoundingClientRect() {
      order.push(`read:${selector}`);
      return { height: this.height };
    },
    animate(keyframes, timing) {
      order.push(`write:${selector}`);
      if (throwAnimate) throw new Error('WAAPI unavailable');
      const target = this;
      const animation = {
        keyframes, timing, cancelled: false, playState: 'running',
        visualState: { ...keyframes[0] },
        effect: { target, getTiming: () => timing },
        cancel() {
          if (this.cancelled) return;
          this.cancelled = true;
          this.playState = 'idle';
          target.active = target.active.filter((entry) => entry !== this);
          this.oncancel?.();
        },
        finish() {
          if (this.cancelled) return;
          this.playState = 'finished';
          this.visualState = { ...keyframes.at(-1) };
          this.onfinish?.();
        }
      };
      target.active.push(animation);
      animations.push(animation);
      return animation;
    }
  });
  const backdrop = element('.notification-center-backdrop', { opacity: '0' });
  const items = [
    '.notification-center-header', '.notification-center-status',
    '.notification-center-group', '[data-notification-widget-card]',
    '.notification-center-widget-toolbar'
  ].map((selector) => element(selector));
  const widgets = element('.notification-center-widgets', { transform: '' });
  const dropzone = element('.notification-center-widget-dropzone', { transform: '' });
  if (drop) items.push(dropzone);
  const panel = element('.notification-center', {
    opacity: '0', transform: 'translateX(38px) translateY(-2px) scale(0.986)'
  });
  panel.ownerDocument = { querySelector: () => backdrop };
  panel.querySelectorAll = (selector) => items.filter((item) => selector.split(', ').includes(item.selector));
  panel.querySelector = (selector) => [widgets, dropzone].find((item) => item.selector === selector) || null;
  const media = {
    matches: reduced,
    listeners: new Set(),
    addEventListener(_type, listener) { media.listeners.add(listener); },
    removeEventListener(_type, listener) { media.listeners.delete(listener); },
    update(matches) {
      media.matches = matches;
      media.listeners.forEach((listener) => listener({ matches }));
    }
  };
  globalThis.window = {
    matchMedia: () => media,
    getComputedStyle: (target) => {
      reads += 1;
      const state = { ...target.style, ...target.active.at(-1)?.visualState };
      // Browsers resolve the held identity keyframe to a matrix, rather than
      // returning the authored transform functions from effect.getKeyframes().
      if (state.transform === 'translateX(0px) scale(1)') state.transform = 'matrix(1, 0, 0, 1, 0, 0)';
      return state;
    },
    addEventListener(type, listener) { (windowListeners[type] ||= new Set()).add(listener); },
    removeEventListener(type, listener) { windowListeners[type]?.delete(listener); },
    setTimeout(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); }
  };
  const motion = createNotificationCenterMotion();
  const finish = () => animations.filter((animation) => !animation.cancelled).forEach((animation) => animation.finish());
  const sample = (target, state) => { target.active.at(-1).visualState = { ...state }; };
  const readCount = () => reads;
  const blur = () => (windowListeners.blur || new Set()).forEach((listener) => listener());
  return {
    motion, panel, backdrop, items, animations, timers, finish, sample,
    widgets, dropzone, media, element, order, readCount, blur
  };
}

const wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

test('reopening keeps settled content stable and uses the shorter panel entry', async () => {
  const f = fixture();
  const first = f.motion.open(f.panel);
  const firstDuration = f.animations.find((animation) => animation.effect.target === f.panel).timing.duration;
  assert.ok(f.animations.some((animation) => f.items.includes(animation.effect.target) && animation.timing.delay > 0));
  f.finish();
  await first;
  const close = f.motion.close(f.panel);
  f.finish();
  await close;
  const count = f.animations.length;
  const second = f.motion.open(f.panel);
  const next = f.animations.slice(count);
  assert.equal(next.filter((animation) => f.items.includes(animation.effect.target)).length, 0);
  assert.ok(next.find((animation) => animation.effect.target === f.panel).timing.duration < firstDuration);
  f.finish();
  await second;
  assert.equal(f.panel.style.opacity, '1');
  assert.equal(f.timers.size, 0);
});

test('a newly mounted card moves toward its final pose throughout the first entry, including the stagger delay', async () => {
  const base = new URL('../src/shell/desktop-shell/', import.meta.url);
  const [source, cardCss, panelCss] = await Promise.all([
    'runtime/desktop/notification-center-motion.js', 'styles/widgets/base.css', 'styles/desktop/notification-center.css'
  ].map(path => readFile(new URL(path, base), 'utf8')));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<aside class="notification-center is-opening"><div class="notification-center-widget-list"><article class="desktop-widget-card is-small notification-widget-card" data-notification-widget-card></article></div></aside>');
    await page.addStyleTag({ content: cardCss + '\n' + panelCss });
    const states = await page.evaluate(async (source) => {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const { createNotificationCenterMotion } = await import(url);
      URL.revokeObjectURL(url);
      const panel = document.querySelector('aside'), card = panel.querySelector('article');
      const motion = createNotificationCenterMotion();
      void motion.open(panel);
      // The visible result includes both CSS transitions and WAAPI. Seek them
      // together to make the before/after comparison independent of frame rate.
      getComputedStyle(card).opacity;
      const animations = card.getAnimations();
      animations.forEach(animation => animation.pause());
      const entry = animations.find(animation => !(animation instanceof CSSTransition));
      const { delay, duration } = entry.effect.getTiming();
      const samples = [0, delay / 2, delay, delay + duration / 2, delay + duration].map(time => {
        animations.forEach(animation => { animation.currentTime = time; });
        const style = getComputedStyle(card);
        const matrix = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
        return { x: matrix.e, scale: matrix.a, opacity: Number(style.opacity) };
      });
      motion.destroy();
      return samples;
    }, source);
    for (let i = 1; i < states.length; i++) {
      assert.ok(states[i].x <= states[i - 1].x + 0.05
        && states[i].scale >= states[i - 1].scale - 0.0001
        && states[i].opacity >= states[i - 1].opacity - 0.002, JSON.stringify(states));
    }
    assert.deepEqual(states.at(-1), { x: 0, scale: 1, opacity: 1 });
  } finally { await browser.close(); }
});

test('an opening panel reverses from its sampled panel and content state', async () => {
  const f = fixture();
  const first = f.motion.open(f.panel);
  const panelState = { opacity: '0.63', transform: 'matrix(0.994, 0, 0, 0.994, 15, -1)' };
  const itemState = { opacity: '0.72', transform: 'matrix(0.997, 0, 0, 0.997, 4, 0)' };
  f.sample(f.panel, panelState);
  f.sample(f.items[2], itemState);
  const count = f.animations.length;
  const close = f.motion.close(f.panel);
  const next = f.animations.slice(count);
  assert.deepEqual(next.find((animation) => animation.effect.target === f.panel).keyframes[0], panelState);
  assert.deepEqual(next.find((animation) => animation.effect.target === f.items[2]).keyframes[0], itemState);
  await first;
  f.finish();
  await close;
  assert.equal(f.panel.style.opacity, '0');
});

test('notification panel uses the solid light or dark surface when transparency is reduced', async () => {
  const [tokens, panelCss] = await Promise.all([
    readFile(new URL('../src/design-system/tokens/properties.css', import.meta.url), 'utf8'),
    readFile(new URL('../src/shell/desktop-shell/styles/desktop/notification-center.css', import.meta.url), 'utf8')
  ]);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);
    await page.setContent('<aside class="notification-center"><button class="notification-center-close">关闭</button></aside>');
    await page.addStyleTag({ content: tokens + '\n' + panelCss });
    const normal = await page.locator('aside').evaluate((panel) => getComputedStyle(panel, '::before').backdropFilter);
    assert.match(normal, /blur/);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    for (const [dark, expected] of [[false, 'rgb(244, 245, 248)'], [true, 'rgb(31, 32, 38)']]) {
      const styles = await page.locator('aside').evaluate((panel, dark) => {
        document.documentElement.classList.toggle('dark', dark);
        const backdrop = getComputedStyle(panel, '::before');
        return [backdrop.backgroundColor, backdrop.backdropFilter, getComputedStyle(panel.querySelector('button')).backdropFilter];
      }, dark);
      assert.deepEqual(styles, [expected, 'none', 'none']);
    }
  } finally { await browser.close(); }
});

test('an open retarget after content settles leaves cards stable while the panel is still moving', async () => {
  const f = fixture();
  const first = f.motion.open(f.panel);
  f.animations.filter((animation) => f.items.includes(animation.effect.target)).forEach((animation) => animation.finish());
  const count = f.animations.length;
  const second = f.motion.open(f.panel);
  assert.equal(f.animations.slice(count).filter((animation) => f.items.includes(animation.effect.target)).length, 0);
  await first;
  f.finish();
  await second;
  assert.equal(f.panel.style.opacity, '1');
});

test('reversing a close has no content delay and stale close cleanup preserves its starting state', async () => {
  const f = fixture();
  const first = f.motion.open(f.panel);
  f.finish();
  await first;
  const close = f.motion.close(f.panel);
  const panelState = { opacity: '0.43', transform: 'matrix(0.992, 0, 0, 0.992, 19, -1)' };
  const itemState = { opacity: '0.57', transform: 'matrix(0.997, 0, 0, 0.997, 3, 0)' };
  f.sample(f.panel, panelState);
  f.sample(f.items[2], itemState);
  const count = f.animations.length;
  const reopen = f.motion.open(f.panel);
  const next = f.animations.slice(count);
  assert.deepEqual(next.find((animation) => animation.effect.target === f.panel).keyframes[0], panelState);
  const group = next.find((animation) => animation.effect.target === f.items[2]);
  assert.deepEqual(group.keyframes[0], itemState);
  assert.equal(group.timing.delay, 0);
  await close;
  assert.equal(f.items[2].style.opacity, itemState.opacity, 'cancelled close must not clear the current inline baseline');
  f.finish();
  await reopen;
  assert.equal(f.panel.style.opacity, '1');
  assert.equal(f.items[2].style.opacity, '1');
  assert.equal(f.timers.size, 0);
});

test('reopening after cards finish closing resumes their held end state while the panel is still closing', async () => {
  const f = fixture();
  const opened = f.motion.open(f.panel);
  f.finish();
  await opened;
  const close = f.motion.close(f.panel);
  const held = { opacity: 0.18, transform: 'translateX(7px) scale(0.996)' };
  f.animations.filter((animation) => !animation.cancelled && f.items.includes(animation.effect.target))
    .forEach((animation) => animation.finish());
  f.sample(f.panel, { opacity: '0.2', transform: 'matrix(0.99, 0, 0, 0.99, 28, -1)' });
  const count = f.animations.length;
  const reopened = f.motion.open(f.panel);
  const resumed = f.animations.slice(count).filter((animation) => f.items.includes(animation.effect.target));
  assert.equal(resumed.length, f.items.length, 'held close frames must not jump to fully visible');
  for (const animation of resumed) {
    assert.deepEqual(animation.keyframes[0], held);
    assert.equal(animation.timing.delay, 0);
  }
  await close;
  f.finish();
  await reopened;
  assert.equal(f.panel.style.opacity, '1');
  assert.ok(f.items.every((item) => item.style.opacity === '1'));
  assert.equal(f.timers.size, 0);
});

test('native WAAPI preserves the last close frame when reopening before the panel finishes', async () => {
  const base = new URL('../src/shell/desktop-shell/', import.meta.url);
  const [source, cardCss, panelCss] = await Promise.all([
    'runtime/desktop/notification-center-motion.js', 'styles/widgets/base.css', 'styles/desktop/notification-center.css'
  ].map(path => readFile(new URL(path, base), 'utf8')));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<aside class="notification-center"><article class="desktop-widget-card notification-widget-card" data-notification-widget-card></article></aside>');
    await page.addStyleTag({ content: cardCss + '\n' + panelCss });
    const result = await page.evaluate(async (source) => {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const { createNotificationCenterMotion } = await import(url);
      URL.revokeObjectURL(url);
      const panel = document.querySelector('aside'), card = panel.querySelector('article');
      const motion = createNotificationCenterMotion();
      const state = () => {
        const style = getComputedStyle(card);
        return { opacity: Number(style.opacity), transform: style.transform };
      };
      const open = motion.open(panel);
      panel.getAnimations({ subtree: true }).forEach(animation => animation.finish());
      await open;
      const close = motion.close(panel);
      card.getAnimations().forEach(animation => animation.finish());
      panel.getAnimations().forEach(animation => { animation.pause(); animation.currentTime = 220; });
      await new Promise(requestAnimationFrame);
      const before = state();
      const reopen = motion.open(panel);
      const after = state();
      const resumed = card.getAnimations().filter(animation => !(animation instanceof CSSTransition)).length;
      panel.getAnimations({ subtree: true }).forEach(animation => animation.finish());
      await Promise.all([close, reopen]);
      const final = state();
      motion.destroy();
      return { before, after, final, resumed };
    }, source);
    assert.equal(result.before.opacity, 0.18);
    assert.deepEqual(result.after, result.before, 'no instantaneous opacity/position jump at reopen');
    assert.equal(result.resumed, 1);
    assert.equal(result.final.opacity, 1);
  } finally { await browser.close(); }
});

test('a reversed drop continues from the painted pose and settles to the original inline transform', async () => {
  const f = fixture({ drop: true });
  f.widgets.style.transform = 'translateY(3px)';
  f.dropzone.style.transform = '';
  const enter = f.motion.setDropActive(f.panel, true);
  assert.equal(f.animations.length, 2);
  const pose = { transform: 'matrix(0.998, 0, 0, 0.998, 0, -1.4)' };
  f.sample(f.widgets, pose);
  const count = f.animations.length;
  const leave = f.motion.setDropActive(f.panel, false);
  const widget = f.animations.slice(count).find((animation) => animation.effect.target === f.widgets);
  assert.deepEqual(widget.keyframes[0], pose);
  assert.deepEqual(widget.keyframes[1], { transform: 'translateY(3px)' });
  assert.equal(widget.timing.duration, 180);
  f.finish();
  await Promise.all([enter, leave]);
  assert.equal(f.widgets.style.transform, 'translateY(3px)');
  assert.equal(f.dropzone.style.transform, '');
  assert.equal(f.timers.size, 0);
});

test('drop ignores duplicate states and reads each target once per handoff', async () => {
  const f = fixture({ drop: true });
  const enter = f.motion.setDropActive(f.panel, true);
  const baselineReads = f.readCount();
  f.motion.setDropActive(f.panel, true);
  assert.equal(f.animations.length, 2);
  assert.equal(f.readCount(), baselineReads);
  const leave = f.motion.setDropActive(f.panel, false);
  assert.ok(f.readCount() - baselineReads <= 2);
  f.finish();
  await Promise.all([enter, leave]);
  assert.equal(f.timers.size, 0);
});

test('drop interruptions restore inline transforms and cancel motion on destroy, close, reduced motion and panel switches', async () => {
  for (const mode of ['destroy', 'close', 'reduced', 'switch', 'blur']) {
    const f = fixture({ drop: true });
    f.widgets.style.transform = 'translateY(4px)';
    const entered = f.motion.setDropActive(f.panel, true);
    f.sample(f.widgets, { transform: 'matrix(0.999, 0, 0, 0.999, 0, -1)' });
    if (mode === 'destroy') {
      f.motion.destroy();
      assert.equal(f.media.listeners.size, 0);
    } else if (mode === 'close') {
      const closing = f.motion.close(f.panel);
      assert.equal(f.widgets.style.transform, 'translateY(4px)');
      f.finish();
      await closing;
    } else if (mode === 'reduced') {
      f.media.update(true);
    } else if (mode === 'blur') {
      f.blur();
    } else {
      const nextWidgets = f.element('.notification-center-widgets', { transform: '' });
      const next = f.element('.notification-center.second-panel');
      next.ownerDocument = { querySelector: () => null };
      next.querySelectorAll = () => [];
      next.querySelector = (selector) => (selector === '.notification-center-widgets' ? nextWidgets : null);
      const switched = f.motion.setDropActive(next, true);
      f.finish();
      await switched;
      assert.equal(nextWidgets.style.transform, 'scale(1.012) translateY(-2px)');
      f.motion.destroy();
    }
    await entered;
    assert.equal(f.widgets.style.transform, 'translateY(4px)', mode);
    assert.equal(f.widgets.active.filter((animation) => !animation.cancelled).length, 0, mode);
  }
});

test('drop state changes degrade without WAAPI instead of throwing', async () => {
  const f = fixture({ drop: true, throwAnimate: true });
  f.widgets.style.transform = 'translateY(2px)';
  await f.motion.setDropActive(f.panel, true);
  assert.equal(f.widgets.style.transform, 'scale(1.012) translateY(-2px)');
  await f.motion.setDropActive(f.panel, false);
  assert.equal(f.widgets.style.transform, 'translateY(2px)');
  assert.equal(f.timers.size, 0);
  f.motion.destroy();
});

test('notification entry leaves a completed drop pose intact', async () => {
  const f = fixture({ drop: true });
  const entered = f.motion.setDropActive(f.panel, true);
  f.finish();
  await entered;
  assert.equal(f.dropzone.style.transform, 'scale(1.012) translateY(-2px)');
  const opened = f.motion.open(f.panel);
  f.finish();
  await opened;
  assert.equal(f.dropzone.style.transform, 'scale(1.012) translateY(-2px)');
  f.motion.destroy();
  assert.equal(f.dropzone.style.transform, '');
});

test('a finished drop release gives the dropzone back to panel motion', async () => {
  const f = fixture({ drop: true });
  const enter = f.motion.setDropActive(f.panel, true);
  f.finish();
  await enter;
  const leave = f.motion.setDropActive(f.panel, false);
  f.finish();
  await leave;
  const closing = f.motion.close(f.panel);
  f.animations.filter((animation) => !animation.cancelled
    && f.items.includes(animation.effect.target)).forEach((animation) => animation.finish());
  const count = f.animations.length;
  const reopening = f.motion.open(f.panel);
  assert.ok(f.animations.slice(count).some((animation) => animation.effect.target === f.dropzone));
  f.finish();
  await Promise.all([closing, reopening]);
});

test('native WAAPI drop reversal holds the painted pose and clears the inline transform', async () => {
  const source = await readFile(new URL(
    '../src/shell/desktop-shell/runtime/desktop/notification-center-motion.js',
    import.meta.url
  ), 'utf8');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<aside class="notification-center"><section class="notification-center-widgets"></section></aside>');
    const result = await page.evaluate(async (source) => {
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      const { createNotificationCenterMotion } = await import(url);
      URL.revokeObjectURL(url);
      const panel = document.querySelector('aside');
      const widgets = panel.querySelector('.notification-center-widgets');
      const motion = createNotificationCenterMotion();
      const shape = (value) => {
        const matrix = new DOMMatrixReadOnly(value === 'none' ? undefined : value);
        return [matrix.a, matrix.f];
      };
      const enter = motion.setDropActive(panel, true);
      const [running] = widgets.getAnimations();
      running.pause();
      running.currentTime = 120;
      const before = shape(getComputedStyle(widgets).transform);
      const leave = motion.setDropActive(panel, false);
      const after = shape(getComputedStyle(widgets).transform);
      widgets.getAnimations().forEach((animation) => animation.finish());
      await Promise.all([enter, leave]);
      const final = widgets.style.transform;
      motion.destroy();
      return { before, after, final };
    }, source);
    assert.ok(Math.abs(result.after[0] - result.before[0]) < 0.002, JSON.stringify(result));
    assert.ok(Math.abs(result.after[1] - result.before[1]) < 0.05, JSON.stringify(result));
    assert.equal(result.final, '');
  } finally { await browser.close(); }
});

test('cancelling a card dismissal settles instead of hanging', async () => {
  const f = fixture();
  const card = f.element('.notification-center-card');
  const pending = f.motion.dismissCard(card);
  f.animations.forEach((animation) => animation.cancel());
  const settled = await Promise.race([pending.then(() => 'settled'), wait(50).then(() => 'timeout')]);
  assert.equal(settled, 'settled');
  assert.equal(f.timers.size, 0);
});

test('batch dismissal reads every height before animating and settles when cancelled', async () => {
  const f = fixture();
  const cards = [0, 1, 2].map((index) => {
    const card = f.element(`.card-${index}`);
    card.height = 40 + index;
    return card;
  });
  const pending = f.motion.dismissCards(cards);
  assert.deepEqual(f.order, [
    'read:.card-0', 'read:.card-1', 'read:.card-2',
    'write:.card-0', 'write:.card-1', 'write:.card-2'
  ]);
  const timings = f.animations.map((animation) => animation.timing);
  assert.deepEqual(timings.map((timing) => timing.delay), [0, 40, 80]);
  assert.ok(timings.every((timing) => timing.duration === 300));
  f.animations.forEach((animation) => animation.cancel());
  const settled = await Promise.race([pending.then(() => 'settled'), wait(50).then(() => 'timeout')]);
  assert.equal(settled, 'settled');
  assert.equal(f.timers.size, 0);
});

test('a completed dismissal releases its forwards fill and hides nothing inline', async () => {
  const f = fixture();
  const card = f.element('.notification-center-card');
  const pending = f.motion.dismissCard(card);
  const [animation] = f.animations;
  assert.equal(animation.timing.fill, 'forwards');
  assert.equal(animation.timing.duration, 300);
  f.finish();
  await pending;
  assert.equal(animation.cancelled, true);
  assert.deepEqual(card.active, []);
  assert.equal(card.style.display, undefined, 'a dismissed card must not be hidden inline');
  assert.equal(card.style.opacity, '1');
  assert.equal(card.style.transform, 'none');
  assert.equal(f.timers.size, 0);
});

test('destroying during a dismissal settles it and releases the fill', async () => {
  const f = fixture();
  const card = f.element('.notification-center-card');
  const pending = f.motion.dismissCard(card);
  f.motion.destroy();
  const settled = await Promise.race([pending.then(() => 'settled'), wait(50).then(() => 'timeout')]);
  assert.equal(settled, 'settled');
  assert.equal(f.animations[0].cancelled, true);
  assert.deepEqual(card.active, []);
  assert.equal(f.timers.size, 0);
});

test('a batch with a card that cannot animate still settles and releases the rest', async () => {
  const f = fixture();
  const cards = [0, 1, 2].map((index) => f.element(`.card-${index}`));
  cards[1].animate = () => { throw new Error('no effect'); };
  const pending = f.motion.dismissCards(cards);
  assert.deepEqual(f.order, [
    'read:.card-0', 'read:.card-1', 'read:.card-2',
    'write:.card-0', 'write:.card-2'
  ]);
  assert.deepEqual(f.animations.map((animation) => animation.timing.delay), [0, 80]);
  f.finish();
  await pending;
  assert.ok(f.animations.every((animation) => animation.cancelled));
  assert.ok(cards.every((card) => card.active.length === 0));
  assert.equal(f.timers.size, 0);
});

test('an earlier card holds its collapse until the last card in the batch settles', async () => {
  const f = fixture();
  const cards = [f.element('.card-a'), f.element('.card-b')];
  const pending = f.motion.dismissCards(cards);
  const [first, second] = f.animations;
  first.finish();
  await wait(0);
  assert.equal(first.cancelled, false);
  assert.equal(cards[0].active.length, 1, 'an early card must not pop back mid-batch');
  assert.equal(second.cancelled, false);
  f.finish();
  await pending;
  assert.ok(f.animations.every((animation) => animation.cancelled));
  assert.ok(cards.every((card) => card.active.length === 0));
});

test('enabling reduced motion mid-dismissal releases the fill and hides nothing inline', async () => {
  const f = fixture();
  const cards = [f.element('.card-a'), f.element('.card-b')];
  const pending = f.motion.dismissCards(cards);
  f.media.update(true);
  const settled = await Promise.race([pending.then(() => 'settled'), wait(50).then(() => 'timeout')]);
  assert.equal(settled, 'settled');
  assert.ok(f.animations.every((animation) => animation.cancelled));
  assert.equal(f.timers.size, 0);
  const count = f.animations.length;
  await f.motion.dismissCards(cards);
  assert.equal(f.animations.length, count, 'reduced motion dismissal must not start an animation');
  assert.ok(cards.every((card) => card.style.display === undefined));
  f.motion.destroy();
  assert.equal(f.media.listeners.size, 0);
});

test('a drop handoff without WAAPI returns its targets and repeated inactive states stay inert', async () => {
  const f = fixture({ drop: true });
  const widgetAnimate = f.widgets.animate;
  const dropzoneAnimate = f.dropzone.animate;
  f.widgets.style.transform = 'translateY(2px)';
  f.widgets.animate = undefined;
  f.dropzone.animate = undefined;
  await f.motion.setDropActive(f.panel, true);
  assert.equal(f.widgets.style.transform, 'scale(1.012) translateY(-2px)');
  assert.equal(f.dropzone.style.transform, 'scale(1.012) translateY(-2px)');
  await f.motion.setDropActive(f.panel, false);
  assert.equal(f.widgets.style.transform, 'translateY(2px)');
  assert.equal(f.dropzone.style.transform, '');
  const reads = f.readCount();
  const writes = f.order.length;
  await f.motion.setDropActive(f.panel, false);
  assert.equal(f.readCount(), reads, 'an inactive repeat must not re-measure');
  assert.equal(f.order.length, writes, 'an inactive repeat must not start a handoff');
  assert.equal(f.animations.length, 0);
  f.widgets.animate = widgetAnimate;
  f.dropzone.animate = dropzoneAnimate;
  const count = f.animations.length;
  const opened = f.motion.open(f.panel);
  assert.ok(f.animations.slice(count).some((animation) => animation.effect.target === f.dropzone),
    'an exited dropzone returns to panel motion');
  f.finish();
  await opened;
  f.motion.destroy();
});

test('notification refresh leaves widget cards and stable panel chrome untouched', () => {
  const f = fixture();
  f.motion.refreshContent(f.panel);
  assert.ok(f.animations.some((animation) => animation.effect.target === f.items[2]));
  for (const index of [0, 3, 4]) {
    assert.equal(f.animations.filter((animation) => animation.effect.target === f.items[index]).length, 0);
  }
  f.motion.destroy();
});

test('notification refresh during first entry does not cancel or strand widget and chrome motion', async () => {
  const f = fixture();
  const open = f.motion.open(f.panel);
  const widgetEntry = f.animations.find((animation) => animation.effect.target === f.items[3]);
  const headerEntry = f.animations.find((animation) => animation.effect.target === f.items[0]);
  f.motion.refreshContent(f.panel);
  assert.equal(widgetEntry.cancelled, false);
  assert.equal(headerEntry.cancelled, false);
  f.finish();
  await open;
  assert.equal(f.items[3].style.opacity, '1');
  assert.equal(f.items[0].style.opacity, '1');
  f.motion.destroy();
});

test('reduced motion opens and closes immediately without creating WAAPI animations', async () => {
  const f = fixture({ reduced: true });
  await f.motion.open(f.panel);
  assert.equal(f.panel.style.opacity, '1');
  assert.equal(f.panel.style.transform, 'none');
  await f.motion.close(f.panel);
  f.motion.refreshContent(f.panel);
  assert.equal(f.panel.style.opacity, '0');
  assert.equal(f.animations.length, 0);
});

test('destroying a closing motion prevents its queued cleanup from changing the next owner', async () => {
  const f = fixture();
  const close = f.motion.close(f.panel);
  f.motion.destroy();
  f.items[2].style.opacity = '0.85';
  await close;
  assert.equal(f.items[2].style.opacity, '0.85');
  assert.equal(f.timers.size, 0);
});

test('a drop that starts during panel entry keeps its pose until the drag leaves', async () => {
  const f = fixture({ drop: true });
  const opened = f.motion.open(f.panel);
  const entry = f.dropzone.active[0];
  const pose = { transform: 'matrix(0.997, 0, 0, 0.997, 3, 0)' };
  f.sample(f.dropzone, pose);
  const entered = f.motion.setDropActive(f.panel, true);
  const handoff = f.dropzone.active.at(-1);
  assert.deepEqual(handoff.keyframes[0], pose);
  handoff.finish();
  f.widgets.active[0].finish();
  await entered;
  assert.equal(entry.cancelled, true, 'the old entry cannot cover the held pose');
  assert.equal(f.dropzone.style.transform, 'scale(1.012) translateY(-2px)');
  f.finish();
  await opened;
  assert.equal(f.dropzone.style.transform, 'scale(1.012) translateY(-2px)');
  f.motion.destroy();
  assert.equal(f.dropzone.style.transform, '');
  assert.equal(f.timers.size, 0);
});
