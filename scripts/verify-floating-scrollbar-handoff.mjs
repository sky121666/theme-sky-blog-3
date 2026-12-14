import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

// Exercise the current scrollbar implementation and real early-surface handoff
// in native DOM, without booting unrelated shell services or loading built assets.
const shell = await readFile(new URL('../src/shell/desktop-shell/runtime/desktop/shell.js', import.meta.url), 'utf8');
const early = await readFile(new URL('../src/shell/desktop-shell/runtime/desktop/surface/early-surface.js', import.meta.url), 'utf8');
const shellEnd = shell.indexOf('export function registerShellComponents(');
const reconcileStart = early.indexOf('export function reconcileEarlyDesktopSurface(');
assert.ok(shellEnd > 0 && reconcileStart > 0, 'Locate the current production functions');
const source = shell.slice(0, shellEnd).replace(/^import .*;\n/gm, '').replace(/^export /gm, '');
const reconcile = early.slice(reconcileStart).replace(/^export /gm, '');
const script = `${source}\n${reconcile}\nwindow.scrollbarHandoff = { initFloatingScrollbars, reconcileEarlyDesktopSurface };`;
const windowCss = await readFile(new URL('../src/shell/desktop-shell/styles/desktop/window.css', import.meta.url), 'utf8');
const engine = process.env.ENGINE === 'webkit' ? webkit : chromium;
const browser = await engine.launch({ headless: true });
const failures = [];
let passed = 0;

async function verifyTrack(horizontal) {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.setContent(`<!doctype html><style>
      #article-content { position:absolute; left:300px; top:300px; width:244px; height:244px }
      #host { margin:0; padding:0; border:0; width:244px; height:244px; overflow:auto }
      #content { display:block; width:1244px; height:1244px }
    </style><div id="article-content" class="${horizontal ? '' : 'window-resizable'}">${horizontal
      ? '<pre id="host"><code id="content"></code></pre>'
      : '<div id="host" class="window-body" data-window-scroll><div id="content"></div></div><div class="window-resize-handle window-resize-handle--e"></div>'}</div>`);
    await page.addStyleTag({ content: windowCss });
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'platform', { value: 'Win32' });
      Object.defineProperty(navigator, 'userAgentData', { value: undefined });
    });
    await page.addScriptTag({ content: source + '\ninitFloatingScrollbars()' });
    const thumb = page.locator('.window-scrollbar-thumb');
    await thumb.hover({ timeout: 3000 });
    const read = async () => {
      const state = await thumb.evaluate(async (el, horizontal) => {
        const track = el.parentElement;
        const host = track.parentElement;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.all(track.getAnimations().map(animation => animation.finished));
        const a = host.getBoundingClientRect();
        const b = track.getBoundingClientRect();
        const c = el.getBoundingClientRect();
        const x = c.x + c.width / 2;
        const y = c.y + c.height / 2;
        // Only the thumb should take precedence over the transparent resize handle.
        const handle = host.nextElementSibling;
        return {
          x, y, hit: document.elementFromPoint(x, y) === el,
          canResize: horizontal || (document.elementFromPoint(a.right - 2, y) === handle
            && document.elementFromPoint(x, y + (y < a.y + a.height / 2 ? 60 : -60)) === handle),
          track: [b.x - a.x, b.y - a.y], size: [host.scrollWidth, host.scrollHeight],
          offset: horizontal ? host.scrollLeft : host.scrollTop,
          position: horizontal ? c.x - b.x : c.y - b.y
        };
      }, horizontal);
      assert.deepEqual(state.size, [1244, 1244], 'Overlay must not extend the scroll range');
      assert.deepEqual(state.track, horizontal ? [3, 233] : [233, 3], 'Track stays pinned on both axes');
      assert.ok(state.hit, 'Thumb center remains reachable');
      assert.ok(state.canResize, 'The adjoining east edge remains usable for resizing');
      return state;
    };
    const drag = async ({ x, y }, delta) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(horizontal ? x + delta : x, horizontal ? y : y + delta, { steps: 6 });
      await page.mouse.up();
      return read();
    };
    const start = await read();
    assert.equal(start.position, 0);
    const middle = await drag(start, 97);
    assert.ok(Math.abs(middle.offset - 503) <= 1);
    assert.equal(middle.position, 97);
    const end = await drag(middle, 150);
    assert.equal(end.offset, 1000, 'Second grab reaches the end');
    assert.equal(end.position, 193);
    await page.locator('#host').evaluate(host => host.scrollTo(1000, 1000));
    assert.equal((await read()).position, 193);
    const writes = await thumb.evaluate(el => {
      const observer = new MutationObserver(() => {});
      observer.observe(el.parentElement, { attributes: true, subtree: true });
      el.parentElement.parentElement.dispatchEvent(new Event('scroll'));
      const count = observer.takeRecords().length;
      observer.disconnect();
      return count;
    });
    assert.equal(writes, 0, 'Unchanged scroll offsets must not rewrite overlay styles');
    await page.locator('#host').evaluate(host => host.scrollTo(0, 0));
    assert.equal((await read()).position, 0);
    await page.locator('#host').evaluate(host => host.scrollTo(1000, 1000));
    await read();
    const shrunk = await page.locator('#host').evaluate(host => {
      host.firstElementChild.style.cssText = 'width:50px;height:50px';
      host.firstElementChild.dispatchEvent(new Event('load'));
      return [host.scrollWidth, host.scrollHeight, host.lastElementChild.dataset.hidden];
    });
    assert.deepEqual(shrunk, [244, 244, 'true'], 'Old translation must not retain overflow after shrink');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function verifyRemoval(platform) {
  const page = await browser.newPage({ offline: true });
  try {
    await page.setContent('<!doctype html><article id="article-content"><section></section><aside></aside></article>');
    await page.addScriptTag({ content: script });
    const result = await page.evaluate(async platform => {
      Object.defineProperty(navigator, 'platform', { value: platform });
      Object.defineProperty(navigator, 'userAgentData', { value: undefined });
      const timers = new Set();
      const frames = new Map();
      let id = 0;
      window.setTimeout = () => { timers.add(++id); return id; };
      window.clearTimeout = key => timers.delete(key);
      window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
      window.cancelAnimationFrame = key => frames.delete(key);
      window.scrollbarHandoff.initFloatingScrollbars();
      window.scrollbarHandoff.initFloatingScrollbars();
      const { snapshot } = window.__THEME_FLOATING_SCROLLBAR_DEBUG__;
      const batch = document.querySelector('section');
      const destination = document.querySelector('aside');
      batch.innerHTML = ('<div data-window-scroll style="height:100px;overflow:auto"><div style="height:500px"></div></div>'
        + '<pre style="width:100px;overflow:auto"><code style="display:block;width:500px">data</code></pre>').repeat(64);
      const hosts = [...batch.children];
      for (const host of hosts) host.dispatchEvent(new Event('scroll'));
      const { style } = document.body;
      style.cursor = 'text';
      style.userSelect = 'auto';
      const drag = host => {
        const thumb = host.querySelector('.window-scrollbar-thumb');
        thumb.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true }));
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientY: 30 }));
        return thumb;
      };
      const win = platform === 'Win32';
      if (win) drag(hosts[0]);
      const state = () => [snapshot(), timers.size, frames.size, style.cursor, style.userSelect];
      const before = state();
      const stale = frames.get(id);
      batch.remove();
      destination.before(batch);
      await Promise.resolve();
      const reinserted = state();
      destination.append(hosts.at(-1));
      batch.remove();
      await Promise.resolve();
      const after = state();
      stale?.();
      const staleOffset = hosts[0].scrollTop;
      const inactive = hosts.slice(0, -1).every(host => !host.dataset.scrollbarActive);
      const retained = hosts.at(-1).dataset.scrollbarActive;
      destination.remove();
      await Promise.resolve();
      const final = state();
      let thumbRemoved;
      if (win) {
        document.body.append(hosts[0]);
        hosts[0].dispatchEvent(new Event('scroll'));
        drag(hosts[0]).remove();
        await Promise.resolve();
        thumbRemoved = state();
      }
      return { before, reinserted, after, staleOffset, inactive, retained, final, thumbRemoved };
    }, platform);
    const connected = n => ({ initialized: n, connected: n, disconnected: 0 });
    const idle = n => [connected(n), n, 0, 'text', 'auto'];
    assert.deepEqual(result.before, platform === 'Win32' ? [connected(128), 128, 1, 'grabbing', 'none'] : idle(128));
    assert.deepEqual(result.reinserted, result.before, 'Same-task reinsertion preserves active hosts and drag');
    assert.equal(result.staleOffset, 0, 'Cancelled frame cannot scroll a removed host');
    assert.deepEqual(result.after, idle(1), 'Batch removal releases detached hosts, timers and drag before the next frame');
    assert.ok(result.inactive);
    assert.equal(result.retained, 'true');
    assert.deepEqual(result.final, idle(0), 'Moved host stays tracked under its new parent');
    if (platform === 'Win32') assert.deepEqual(result.thumbRemoved, idle(1), 'Removing just the thumb ends the drag');
  } finally { await page.close(); }
}

try {
  for (const platform of ['MacIntel', 'Win32']) for (const isHome of [false, true]) {
    const name = `${platform} ${isHome ? 'home' : 'app route'}`;
    const context = await browser.newContext();
    await context.addInitScript(platform => Object.defineProperty(navigator, 'platform', { get: () => platform }), platform);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.abort());
    try {
      await page.setContent(`<!doctype html><html><body><div id="surface">
        <div data-early-desktop-surface aria-hidden="true" ${isHome ? '' : 'hidden'}>
          <div class="desktop-widgets-grid-shell" data-early-desktop-grid-shell>
            <span data-early-desktop-key="fixture-icon">Placeholder</span>
          </div>
        </div>
        <section id="layer"><div id="live-shell" class="desktop-widgets-grid-shell" style="width:200px;height:100px;overflow:auto">
          <div id="grid" style="height:500px"><div class="desktop-node-slot" data-desktop-key="fixture-icon" style="left:0px;top:0px;width:64px;height:64px"><div class="desktop-icon"></div></div></div>
        </div></section>
      </div></body></html>`);
      await page.addScriptTag({ content: script });
      const result = await page.evaluate(async isHome => {
        const { initFloatingScrollbars, reconcileEarlyDesktopSurface } = window.scrollbarHandoff;
        const earlyShell = document.querySelector('[data-early-desktop-grid-shell]');
        const liveShell = document.querySelector('#live-shell');
        initFloatingScrollbars();
        initFloatingScrollbars();
        const earlyRegisteredInitially = earlyShell.classList.contains('floating-scrollbar-host');
        // Registration can also happen through delegated native event paths.
        for (const type of ['scroll', 'pointerover', 'focusin', 'load']) {
          earlyShell.firstElementChild.dispatchEvent(new Event(type, { bubbles: true }));
        }
        const observer = new MutationObserver(() => {});
        observer.observe(liveShell, { attributes: true });
        for (let i = 0; i < 48; i++) {
          liveShell.firstElementChild.dispatchEvent(new PointerEvent('pointerover', {
            bubbles: true, relatedTarget: liveShell
          }));
        }
        const hoverWrites = observer.takeRecords().map(record => record.attributeName);
        for (let i = 0; i < 48; i++) liveShell.dispatchEvent(new Event('scroll'));
        const scrollWrites = observer.takeRecords().map(record => record.attributeName);
        observer.disconnect();
        const before = {
          hoverWrites, scrollWrites,
          snapshot: window.__THEME_FLOATING_SCROLLBAR_DEBUG__.snapshot(),
          earlyRegisteredInitially,
          earlyRegisteredAfterEvents: earlyShell.classList.contains('floating-scrollbar-host'),
          earlyOverlays: earlyShell.querySelectorAll('.window-scrollbar-overlay').length,
          liveRegistered: liveShell.classList.contains('floating-scrollbar-host'),
          liveOverlays: liveShell.querySelectorAll(':scope > .window-scrollbar-overlay').length
        };
        // Handoff happens after initial registration, as it does during startup.
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const complete = reconcileEarlyDesktopSurface({
          $refs: { grid: document.querySelector('#grid'), layer: document.querySelector('#layer'), surface: document.querySelector('#surface') },
          lastGridShellWidth: 200, widgetsDisposed: false, enabled: true, isHome,
          placedDesktopNodes: [{ key: 'fixture-icon', kind: 'icon' }],
          visibleDesktopNodeKeys: ['fixture-icon'],
          getDesktopNodeStyle: () => 'left:0px;top:0px;width:64px;height:64px;'
        });
        return {
          before, complete, earlyConnected: earlyShell.isConnected,
          after: window.__THEME_FLOATING_SCROLLBAR_DEBUG__.snapshot(),
          domHosts: document.querySelectorAll('.floating-scrollbar-host').length,
          liveRegisteredAfterHandoff: liveShell.classList.contains('floating-scrollbar-host')
        };
      }, isHome);
      assert.deepEqual(errors, [], 'No unhandled native DOM errors');
      assert.equal(result.before.hoverWrites.length, 0, 'Moving among children must not re-register the same host');
      assert.deepEqual(result.before.scrollWrites, ['data-scrollbar-active'], 'One scroll burst should activate the host only once');
      assert.equal(result.before.liveRegistered, true, 'The real desktop grid remains registered');
      assert.equal(result.before.earlyRegisteredInitially, false, 'The early placeholder must never become a floating scrollbar host');
      assert.equal(result.before.earlyRegisteredAfterEvents, false, 'Delegated events must not register the early placeholder');
      assert.equal(result.before.earlyOverlays, 0, 'The early placeholder must not receive an overlay');
      assert.equal(result.before.liveOverlays, platform === 'Win32' ? 1 : 0, 'Normal platform overlay behavior remains intact without duplicates');
      assert.deepEqual(result.before.snapshot, { initialized: 1, connected: 1, disconnected: 0 });
      assert.equal(result.complete, true, 'The actual production handoff completes');
      assert.equal(result.earlyConnected, false, 'The actual handoff removes the early DOM');
      assert.deepEqual(result.after, { initialized: 1, connected: 1, disconnected: 0 }, 'Handoff must leave no disconnected scrollbar containers');
      assert.equal(result.domHosts, 1);
      assert.equal(result.liveRegisteredAfterHandoff, true);
      if (platform === 'Win32') {
        await page.evaluate(() => {
          const request = window.requestAnimationFrame;
          const cancel = window.cancelAnimationFrame;
          const frames = new Map();
          let id = 0;
          window.requestAnimationFrame = callback => (frames.set(++id, callback), id);
          window.cancelAnimationFrame = key => frames.delete(key);
          const { style } = document.body;
          style.cursor = 'text';
          style.userSelect = 'auto';
          for (const horizontal of [false, true]) {
            const root = document.createElement('section');
            root.id = 'article-content';
            root.innerHTML = horizontal
              ? '<pre style="width:100px;overflow:auto"><code style="display:block;width:500px">data</code></pre>'
              : '<div data-window-scroll style="height:100px;overflow:auto"><div style="height:500px"></div></div>';
            document.body.append(root);
            const host = root.firstElementChild;
            host.dispatchEvent(new Event('scroll'));
            const thumb = host.querySelector('.window-scrollbar-thumb');
            thumb.setPointerCapture = () => { throw new Error('Capture unavailable'); };
            const key = horizontal ? 'scrollLeft' : 'scrollTop';
            const half = horizontal ? 32 : 30;
            const writes = [];
            Object.defineProperty(host, key, { get: () => writes.at(-1) ?? 0, set: value => writes.push(value) });
            const fire = (type, client, pointerId = 7) => {
              const target = type === 'pointerdown' ? thumb : window;
              target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), {
                pointerId, [horizontal ? 'clientX' : 'clientY']: client
              }));
            };
            const check = (ok, label) => { if (!ok) throw new Error(key + ' ' + label); };
            const restored = () => style.cursor === 'text' && style.userSelect === 'auto' && !frames.size;
            fire('pointerdown', 0);
            for (let n = 1; n <= 48; n++) fire('pointermove', n);
            fire('pointerup', 0, 8);
            check(!writes.length && frames.size === 1, 'coalesce owned moves');
            const stale = frames.get(id);
            fire('pointerup', half);
            check(restored() && writes.length === 1 && writes[0] === 200, 'flush release coordinate');
            fire('pointerdown', half);
            fire('pointermove', 0);
            fire('pointermove', Infinity);
            fire('pointermove', half, 8);
            stale();
            check(writes.length === 1 && frames.size === 1, 'ignore old frame');
            frames.get(id)();
            frames.delete(id);
            fire('pointerup', 0);
            check(restored() && writes.length === 2 && writes[1] === 0, 'apply once per coordinate');
            fire('pointerdown', 0);
            fire('pointermove', half);
            fire('pointerup', NaN);
            check(restored() && writes.length === 3 && writes[2] === 200, 'fallback to last sample');
            for (const type of ['pointercancel', 'lostpointercapture', 'blur', 'pagehide', 'resize', 'sky:visit:start', 'sky:visit:ready', 'detach']) {
              fire('pointerdown', half);
              fire('pointermove', 0);
              const pending = frames.get(id);
              if (type === 'detach') root.remove();
              else if (type.startsWith('sky:')) document.dispatchEvent(new Event(type));
              else fire(type);
              if (type === 'detach') frames.delete(id);
              else check(restored(), type + ' cancels pending frame');
              pending();
              check(restored() && writes.length === 3, type);
            }
            document.body.append(root);
            const schedule = window.requestAnimationFrame;
            window.requestAnimationFrame = undefined;
            fire('pointerdown', half);
            fire('pointermove', 0);
            check(writes.length === 4 && writes[3] === 0, 'synchronous move without RAF');
            fire('pointerup', 0);
            check(restored() && writes.length === 4, 'synchronous release deduplicated');
            window.requestAnimationFrame = schedule;
            root.remove();
          }
          window.requestAnimationFrame = request;
          window.cancelAnimationFrame = cancel;
        });
        // Without theme CSS the vertical track uses the 96px fallback, while
        // the horizontal overlay fills its 100px parent. Both thumbs are 36px.
        const axes = await page.evaluate(() => {
          const article = document.createElement('div');
          article.id = 'article-content';
          article.innerHTML = '<pre style="margin:0;width:100px;overflow:auto"><code style="display:block;width:500px">data</code></pre>';
          document.body.appendChild(article);
          return [document.querySelector('#live-shell'), article.firstElementChild].map((host, i) => {
            const offset = i ? 'scrollLeft' : 'scrollTop';
            host[offset] = 200;
            host.dispatchEvent(new Event('scroll'));
            const overlay = host.querySelector('.window-scrollbar-overlay');
            const thumb = overlay.firstElementChild;
            const pos = thumb.style.getPropertyValue(i ? '--window-scrollbar-thumb-left' : '--window-scrollbar-thumb-top');
            host.firstElementChild.style[i ? 'width' : 'height'] = '50px';
            host.firstElementChild.dispatchEvent(new Event('load'));
            return [host.dataset.scrollbarAxis, pos, overlay.dataset.hidden, host.querySelectorAll('.window-scrollbar-overlay').length];
          });
        });
        assert.deepEqual(axes, [['y', '30px', 'true', 1], ['x', '32px', 'true', 1]]);
      }
      assert.deepEqual(errors, [], 'No errors from dynamic scrollbar updates');
      passed++;
      console.log(`PASS ${name}: early excluded, normal grid retained, handoff leaves 0 disconnected containers`);
    } catch (error) {
      failures.push(error);
      console.error(`FAIL ${name}: ${error.message}`);
    } finally { await context.close(); }
  }
  for (const platform of ['MacIntel', 'Win32']) {
    try {
      await verifyRemoval(platform);
      passed++;
      console.log(`PASS ${platform} same-page removal and reparenting`);
    } catch (error) {
      failures.push(error);
      console.error(`FAIL ${platform}: ${error.message}`);
    }
  }
  for (const horizontal of [false, true]) {
    await verifyTrack(horizontal);
    passed++;
    console.log(`PASS ${horizontal ? 'horizontal' : 'vertical'} production CSS track, repeat drag and native scrolling`);
  }
} finally { await browser.close(); }
if (failures.length) throw new AggregateError(failures, `${failures.length} floating scrollbar handoff scenarios failed`);
console.log(`PASS floating scrollbar handoff: ${passed} native ${engine.name()} scenarios`);
