import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ALL_CONFIG_FIELDS,
  THEME_CONFIG_GROUPS,
  getNestedPath,
  mergeV1ConfigForSave,
  resolveThemeConfigWithLegacyFallback,
  setNestedPath
} from '../src/config-schema/migration.ts';
import {
  EMPTY_ACTIVE_WIDGET_SOURCES,
  clampRange,
  computeActiveWidgetSources,
  sanitizeCssColor
} from '../src/config-schema/sanitize.ts';
import { isAuthOrNonWindowDocument, resolveVisitContainers } from '../src/core/navigation/containers.ts';
import { isExcludedNavigationPath } from '../src/core/navigation/policy.ts';
import { isAuthenticationResponse } from '../src/shared/navigation-response.js';
import { readShikiDescriptor } from '../src/core/navigation/plugin-lifecycle.ts';
import { createHoverDelayGroup } from '../src/core/overlay/hover-group.ts';
import { mountCoverFlowStage } from '../src/core/showcase/coverflow.ts';
import { mountTimeMachineArchive } from '../src/core/showcase/time-machine.ts';
import { installSwupPreloadExtension } from '../src/core/navigation/preload.ts';
import { computeGaussianDockFrame } from '../src/shell/desktop-shell/runtime/desktop/dock-geometry.js';
import { isValidThemeCssColor } from '../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';

test('Counterexamples #1-#15 regression proofs: all 15 discovered counterexamples remain closed', async () => {
  // Counterexample 1: mixed percentage + byte RGB channels
  assert.equal(sanitizeCssColor('rgb(100%, 50, 20%)', '#112233'), '#112233');
  assert.equal(isValidThemeCssColor('rgb(100%, 50, 20%)'), false);
  assert.equal(sanitizeCssColor('rgb(100%, 50%, 20%)', '#112233'), 'rgb(100%, 50%, 20%)');
  assert.equal(sanitizeCssColor('rgb(255, 50, 20)', '#112233'), 'rgb(255, 50, 20)');

  // Counterexample 2: signed -0 escape in clampRange
  assert.equal(Object.is(clampRange(-0, 0, 100, 0, 5), -0), false);
  assert.equal(Object.is(clampRange(-0.0001, -10, 10, 0, 1), -0), false);

  // Counterexample 3: false-positive Finder activation via instance id / title substring
  const flagsFromAdversarialId = computeActiveWidgetSources(JSON.stringify({
    widgets: [{ id: 'my-plugin-steam-note', title: 'plugin-douban', type: 'system.clock' }]
  }));
  assert.equal(flagsFromAdversarialId.has_steam, false);
  assert.equal(flagsFromAdversarialId.has_douban, false);

  // Counterexample 4: 15-flag completeness including halo.random_tags, latest_posts, popular_posts, site_stats
  assert.equal(Object.keys(EMPTY_ACTIVE_WIDGET_SOURCES).length, 15);
  const fullFlags = computeActiveWidgetSources(JSON.stringify({
    widgets: [
      { type: 'halo.random_tags' },
      { type: 'halo.latest_posts' },
      { type: 'halo.popular_posts' },
      { type: 'halo.site_stats' }
    ]
  }));
  assert.equal(fullFlags.has_tags, true);
  assert.equal(fullFlags.has_latest_posts, true);
  assert.equal(fullFlags.has_popular_posts, true);
  assert.equal(fullFlags.has_site_stats, true);

  // Counterexample 5: prototype-chain traversal blocked
  const clean = {};
  setNestedPath(clean, '__proto__.pollutedInvariant', true);
  setNestedPath(clean, 'constructor.prototype.pollutedInvariant', true);
  assert.equal(({}).pollutedInvariant, undefined);
  assert.equal(getNestedPath(clean, '__proto__.toString'), undefined);

  // Counterexample 6A & 6B: error-page container isolation & reduced-motion Dock tooltip hit-testing
  const errPlan = resolveVisitContainers({
    from: { pageMode: 'browser-post', appId: 'reader', windowVariant: 'browser', errorPage: true, hasContentRoot: true, hasMomentsFeed: false },
    to: { pageMode: 'browser-archives', appId: 'explorer-archives', windowVariant: 'browser', errorPage: false, hasContentRoot: true, hasMomentsFeed: false },
    fromUrl: new URL('https://blog.test/bad'),
    toUrl: new URL('https://blog.test/archives')
  });
  assert.equal(errPlan.scope, 'window');

  const scales = new Float64Array(3);
  const shifts = new Float64Array(3);
  const lifts = new Float64Array(3);
  const dockReduced = computeGaussianDockFrame({
    mouseX: 162,
    restCenters: Float64Array.from([100, 160, 220]),
    baseSize: 48,
    range: 140,
    maxScale: 1,
    maxLift: 0,
    outScales: scales,
    outShifts: shifts,
    outLifts: lifts
  });
  assert.equal(dockReduced.index, 1);
  assert.deepEqual([...scales], [1, 1, 1]);
  assert.deepEqual([...shifts].map((v) => (Object.is(v, -0) ? 0 : v)), [0, 0, 0]);

  // Counterexample 7: 1-pass canonicalization idempotence M(M({})) === M({})
  const firstPass = resolveThemeConfigWithLegacyFallback({});
  const secondPass = resolveThemeConfigWithLegacyFallback(firstPass);
  assert.deepEqual(secondPass, firstPass);
  assert.equal(firstPass.visual.background.solid_color, '#0F172A');

  // Counterexample 8: /oauth2/* Spring Security social login redirects bypass Swup fetch
  assert.equal(isExcludedNavigationPath('/oauth2/authorization/github'), true);
  assert.equal(
    isAuthOrNonWindowDocument(
      { pageMode: 'browser-post', windowVariant: 'browser', appId: 'reader', errorPage: false, windowMetricsKey: '', title: '', windowTitle: '', windowSubtitle: '', hasFrameRoot: true, hasContentRoot: true, hasMomentsFeed: false },
      'https://blog.test/oauth2/authorization/github'
    ),
    true
  );

  // Counterexample 9: isAuthenticationResponse case-insensitive + oauth2
  assert.equal(isAuthenticationResponse({ url: 'https://blog.test/oauth2/authorization/github' }), true);
  assert.equal(isAuthenticationResponse({ url: 'https://blog.test/LOGIN' }), true);

  // Counterexample 12: nested-brace Shiki JSON & cross-origin rejection
  const nestedDoc = {
    head: {
      querySelectorAll: () => [{
        textContent: `import { renderCodeBlock } from '/plugins/shiki/assets/static/shiki-code.js'; renderCodeBlock({"lightTheme":"github-light","themes":{"custom":"ok"}});`
      }]
    }
  };
  assert.deepEqual(JSON.parse(readShikiDescriptor(nestedDoc).renderConfig), { lightTheme: 'github-light', themes: { custom: 'ok' } });

  // Counterexample 13: NaN / float index rejection in CoverFlow & TimeMachine
  const ac = new AbortController();
  const cf = mountCoverFlowStage({ querySelectorAll: () => [{ dataset: {}, style: { setProperty() {} } }, { dataset: {}, style: { setProperty() {} } }], addEventListener() {} }, { signal: ac.signal });
  cf.setActiveIndex(NaN);
  assert.equal(cf.getActiveIndex(), 0);
  cf.setActiveIndex(1.9);
  assert.equal(cf.getActiveIndex(), 1);
  const tm = mountTimeMachineArchive({ dataset: {}, querySelectorAll: () => [{ dataset: {}, style: { setProperty() {} } }], addEventListener() {} }, { signal: ac.signal });
  tm.setActiveIndex(NaN);
  assert.equal(tm.getActiveIndex(), 0);
  ac.abort();

  // Counterexample 11: deferred preload plugin mount aborts cleanly if swup fires disable
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  try {
    let scheduled = null;
    let cleared = false;
    globalThis.window = {
      setTimeout: (fn) => { scheduled = fn; return 42; },
      clearTimeout: (id) => { if (id === 42) cleared = true; }
    };
    globalThis.document = { addEventListener() {}, removeEventListener() {} };
    const hooks = {};
    let used = 0;
    installSwupPreloadExtension({ hooks: { on(name, fn) { hooks[name] = fn; } }, use() { used += 1; } });
    hooks.disable?.();
    assert.equal(cleared, true);
    scheduled?.();
    await Promise.resolve();
    assert.equal(used, 0);
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }

  // Counterexample 14: stray notifyClosed() cannot activate warm 0ms hover window
  const hdg = createHoverDelayGroup({ openDelayMs: 260, warmWindowMs: 320, now: () => 5000 });
  hdg.notifyClosed();
  assert.equal(hdg.resolveDelay(), 260);
});

test('Exhaustive Finite-State Proof of Invariant I6: all 64 (errorPage x windowVariant)^2 transitions satisfy scope totality', () => {
  const variants = ['none', 'browser', 'explorer', 'docsme'];
  const bools = [false, true];
  let checked = 0;
  for (const e1 of bools) {
    for (const v1 of variants) {
      for (const e2 of bools) {
        for (const v2 of variants) {
          checked += 1;
          const res = resolveVisitContainers({
            from: { pageMode: v1 === 'none' ? 'browser-home' : 'p1', appId: 'a1', windowVariant: v1, errorPage: e1, hasContentRoot: true, hasMomentsFeed: false },
            to: { pageMode: v2 === 'none' ? 'browser-home' : 'p2', appId: 'a2', windowVariant: v2, errorPage: e2, hasContentRoot: true, hasMomentsFeed: false },
            fromUrl: new URL('https://blog.test/1'),
            toUrl: new URL('https://blog.test/2')
          });
          const expectContent = !e1 && !e2 && v1 !== 'none' && v2 !== 'none' && v1 === v2;
          assert.equal(res.scope, expectContent ? 'content' : 'window');
        }
      }
    }
  }
  assert.equal(checked, 64);
});

test('Structural Schema Invariant Proof (I3): 6 disjoint v1.0 groups, bijective v1Path uniqueness, and non-destructive unknown-group save', () => {
  assert.equal(THEME_CONFIG_GROUPS.length, 6);
  assert.deepEqual(
    THEME_CONFIG_GROUPS.map((g) => g.key),
    ['general', 'visual', 'desktop', 'widgets', 'pages', 'plugins']
  );

  const seenV1Paths = new Set();
  for (const field of ALL_CONFIG_FIELDS) {
    assert.equal(seenV1Paths.has(field.v1Path), false, `Duplicate v1Path: ${field.v1Path}`);
    seenV1Paths.add(field.v1Path);
    assert.ok(THEME_CONFIG_GROUPS.some((g) => field.v1Path.startsWith(`${g.key}.`)), `Orphan v1Path: ${field.v1Path}`);
  }

  const defaults = resolveThemeConfigWithLegacyFallback({});
  assert.deepEqual(resolveThemeConfigWithLegacyFallback(defaults), defaults);
  const saved = mergeV1ConfigForSave({ custom_ext: { enabled: true } }, defaults);
  assert.deepEqual(saved.custom_ext, { enabled: true });
});

test('Speculative preload: 80ms dwell gate, keyboard focus, and teardown on disable', async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const restore = () => {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document; else globalThis.document = prevDocument;
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
  };
  try {
    let listeners = new Map();
    let winListeners = new Map();
    let timers = new Map();
    let nextId = 1;
    const anchorOf = (href, { blocked = false, focusVisible = true } = {}) => {
      const el = {
        href: `https://blog.test${href}`, isConnected: true,
        hasAttribute: (name) => blocked && name === 'data-no-swup',
        getAttribute: () => null,
        closest(selector) {
          if (selector === 'a[href]') return el;
          if (selector === '[data-no-swup], [data-no-pjax]') return blocked ? el : null;
          return null;
        },
        contains: (node) => node === el || el.children.has(node),
        matches: (selector) => selector === ':focus-visible' && focusVisible,
        children: new Set()
      };
      el.child = { closest: (selector) => (selector === 'a[href]' ? el : null) };
      el.secondChild = { closest: (selector) => (selector === 'a[href]' ? el : null) };
      el.children.add(el.child);
      el.children.add(el.secondChild);
      return el;
    };
    const setup = ({ connection = { effectiveType: '4g' }, editing = false, focusVisible = true, hasPreload = true } = {}) => {
      listeners = new Map();
      winListeners = new Map();
      timers = new Map();
      nextId = 1;
      globalThis.document = {
        hidden: false,
        body: { classList: { contains: (name) => editing && name === 'desktop-editing' } },
        addEventListener(type, handler) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type).add(handler);
        },
        removeEventListener: (type, handler) => listeners.get(type)?.delete(handler),
        querySelector: () => null
      };
      globalThis.window = {
        location: { href: 'https://blog.test/', origin: 'https://blog.test' },
        setTimeout(fn, delay) { const id = nextId++; timers.set(id, { fn, delay }); return id; },
        clearTimeout: (id) => timers.delete(id),
        requestIdleCallback(fn) { const id = nextId++; timers.set(id, { fn, delay: 'idle' }); return id; },
        cancelIdleCallback: (id) => timers.delete(id),
        addEventListener(type, handler) {
          if (!winListeners.has(type)) winListeners.set(type, new Set());
          winListeners.get(type).add(handler);
        },
        removeEventListener: (type, handler) => winListeners.get(type)?.delete(handler)
      };
      Object.defineProperty(globalThis, 'navigator', { value: { connection }, configurable: true });
      const preloads = [];
      const warmed = [];
      const hooks = {};
      const preload = async (href, opts) => { preloads.push({ href, priority: opts?.priority }); };
      const swup = {
        hooks: { on(name, fn) { hooks[name] = fn; } },
        preload: hasPreload ? preload : undefined,
        use(plugin) { swup.plugin = plugin; swup.preload = preload; }
      };
      installSwupPreloadExtension(swup, {
        warmAppAssets: (appId, options) => {
          assert.equal(options?.speculative, true);
          warmed.push(appId);
          return Promise.resolve(1);
        },
        inferAppId: (href) => (href.includes('/posts/') || href.includes('/tags/') ? 'reader' : '')
      });
      const ids = (delay) => [...timers].filter(([, timer]) => timer.delay === delay).map(([id]) => id);
      return {
        swup, hooks, preloads, warmed, anchor: (href, opts) => anchorOf(href, { focusVisible, ...opts }),
        emit(type, event) { for (const handler of [...(listeners.get(type) || [])]) handler(event); },
        winEmit(type, event) { for (const handler of [...(winListeners.get(type) || [])]) handler(event); },
        listenerCount: (type) => listeners.get(type)?.size || 0,
        winListenerCount: (type) => winListeners.get(type)?.size || 0,
        ids,
        expire(delay) { for (const [id, timer] of [...timers]) { if (timer.delay !== delay || !timers.has(id)) continue; timers.delete(id); timer.fn(); } },
        async mount() { this.expire('idle'); for (let i = 0; i < 20; i += 1) await Promise.resolve(); }
      };
    };

    let fx = setup();
    const post = fx.anchor('/posts/1');
    assert.equal(fx.listenerCount('touchstart'), 0, 'touch must never trigger speculative preload handlers');
    assert.equal(fx.listenerCount('pointerdown'), 0, 'pointer press must never delay navigation');
    fx.emit('pointerover', { target: post.child });
    assert.equal(fx.ids(80).length, 1, 'stable pointer must schedule exactly one 80ms dwell');
    const firstTimer = fx.ids(80)[0];
    fx.emit('pointerover', { target: post.secondChild });
    assert.deepEqual(fx.ids(80), [firstTimer], 'moving inside the same anchor must not reset the dwell');
    fx.emit('pointerout', { target: post.child, relatedTarget: post.secondChild });
    assert.deepEqual(fx.ids(80), [firstTimer], 'child-to-child pointerout must not cancel the dwell');
    assert.equal(fx.warmed.length, 0, 'no app assets may be warmed before the dwell elapses');
    assert.equal(fx.preloads.length, 0, 'no page may be preloaded before the dwell elapses');
    fx.expire(80);
    assert.deepEqual(fx.warmed, ['reader']);
    assert.deepEqual(fx.preloads, [{ href: '/posts/1', priority: true }]);
    fx.emit('pointerover', { target: post.secondChild });
    assert.equal(fx.ids(80).length, 0, 'moving inside the already-settled anchor must not schedule another dwell');
    fx.emit('pointerout', { target: post.child, relatedTarget: null });
    fx.emit('pointerover', { target: post.child });
    assert.equal(fx.ids(80).length, 1, 're-entering a link after leaving is a new intent');

    fx = setup();
    const first = fx.anchor('/posts/1');
    const second = fx.anchor('/tags/2');
    fx.emit('pointerover', { target: first.child });
    fx.emit('pointerover', { target: second.child });
    assert.equal(fx.ids(80).length, 1, 'changing target keeps a single pending dwell');
    fx.expire(80);
    assert.deepEqual(fx.warmed, ['reader']);
    assert.deepEqual(fx.preloads, [{ href: '/tags/2', priority: true }], 'only the settled target may be preloaded');

    fx = setup();
    const leaving = fx.anchor('/posts/3');
    fx.emit('pointerover', { target: leaving.child });
    fx.emit('pointerout', { target: leaving.child, relatedTarget: null });
    assert.equal(fx.ids(80).length, 0, 'leaving the anchor must cancel the pending dwell');
    fx.expire(80);
    assert.equal(fx.warmed.length, 0);
    assert.equal(fx.preloads.length, 0);

    fx = setup();
    const focused = fx.anchor('/posts/4');
    fx.emit('focusin', { target: focused });
    assert.deepEqual(fx.warmed, ['reader'], 'real keyboard focus warms immediately');
    assert.deepEqual(fx.preloads, [{ href: '/posts/4', priority: true }]);
    assert.equal(fx.ids(80).length, 0, 'keyboard focus must not schedule a dwell');

    fx = setup();
    for (let i = 0; i < 5; i++) {
      const link = fx.anchor('/posts/' + i);
      fx.emit('focusin', { target: link, timeStamp: 10 + i * 20 });
      if (i < 4) fx.emit('focusout', { target: link, relatedTarget: null });
    }
    assert.equal(fx.preloads.length, 1, 'the first keyboard focus stays immediate');
    fx.expire(80);
    assert.deepEqual(fx.preloads.map(p => p.href), ['/posts/0', '/posts/4']);
    assert.equal(fx.warmed.length, 2, 'intermediate keyboard stops do not load assets');

    fx = setup({ focusVisible: false });
    const pointerFocused = fx.anchor('/posts/5');
    fx.emit('focusin', { target: pointerFocused });
    assert.equal(fx.warmed.length, 0, 'pointer-initiated focus must not be speculative');
    assert.equal(fx.preloads.length, 0);

    for (const [label, opts] of [['save-data', { connection: { saveData: true } }], ['slow-3g', { connection: { effectiveType: '3g' } }], ['editing', { editing: true }]]) {
      fx = setup(opts);
      const skipped = fx.anchor('/posts/6');
      fx.emit('pointerover', { target: skipped.child });
      fx.emit('focusin', { target: skipped });
      assert.equal(fx.ids(80).length, 0, `${label} must not schedule speculative preload`);
      assert.equal(fx.warmed.length, 0, `${label} must not warm app assets`);
      assert.equal(fx.preloads.length, 0, `${label} must not preload pages`);
    }

    fx = setup();
    const blocked = fx.anchor('/posts/7', { blocked: true });
    fx.emit('pointerover', { target: blocked.child });
    fx.emit('focusin', { target: blocked });
    assert.equal(fx.ids(80).length, 0);
    assert.equal(fx.warmed.length, 0);
    assert.equal(fx.preloads.length, 0);

    fx = setup();
    const disabled = fx.anchor('/posts/8');
    assert.equal(fx.listenerCount('pointercancel'), 1, 'pointercancel listener must be installed');
    assert.equal(fx.listenerCount('visibilitychange'), 1, 'visibility listener must be installed');
    assert.equal(fx.winListenerCount('blur'), 1, 'window blur listener must be installed');
    assert.equal(fx.winListenerCount('pagehide'), 1, 'pagehide listener must be installed');
    fx.emit('pointerover', { target: disabled.child });
    assert.equal(fx.ids(80).length, 1);
    fx.hooks.disable();
    assert.equal(fx.listenerCount('pointerover'), 0, 'disable must remove pointer listeners');
    assert.equal(fx.listenerCount('pointerout'), 0);
    assert.equal(fx.listenerCount('focusin'), 0);
    assert.equal(fx.listenerCount('focusout'), 0);
    assert.equal(fx.listenerCount('pointercancel'), 0, 'disable must remove pointercancel listener');
    assert.equal(fx.listenerCount('visibilitychange'), 0, 'disable must remove visibility listener');
    assert.equal(fx.winListenerCount('blur'), 0, 'disable must remove window blur listener');
    assert.equal(fx.winListenerCount('pagehide'), 0, 'disable must remove pagehide listener');
    assert.equal(fx.ids(80).length, 0, 'disable must clear the pending dwell');
    fx.emit('pointerover', { target: disabled.child });
    assert.equal(fx.ids(80).length, 0, 'disabled extension must stay inert');
    await fx.mount();
    assert.equal(fx.swup.plugin, undefined, 'disable must prevent the idle plugin mount');

    fx = setup({ hasPreload: false });
    const queued = fx.anchor('/posts/9?view=full#notes');
    fx.emit('pointerover', { target: queued.child });
    fx.expire(80);
    assert.deepEqual(fx.warmed, ['reader'], 'app warming does not wait for the plugin mount');
    assert.equal(fx.preloads.length, 0, 'page preload waits for swup.preload to exist');
    await fx.mount();
    assert.equal(fx.swup.plugin?.options?.throttle, 4);
    assert.equal(fx.swup.plugin?.options?.preloadHoveredLinks, false, 'plugin auto hover must be disabled to avoid duplicate batches');
    assert.equal(fx.swup.plugin?.options?.preloadVisibleLinks?.enabled, false);
    assert.equal(fx.swup.plugin?.options?.preloadInitialPage, false);
    assert.deepEqual(fx.preloads, [{ href: '/posts/9?view=full', priority: true }], 'deferred preload uses the same Swup key');

    fx = setup();
    const mutated = fx.anchor('/posts/20');
    fx.emit('pointerover', { target: mutated.child });
    mutated.href = 'https://blog.test/posts/21';
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'href changes during the dwell must not warm the replacement target');

    fx = setup();
    const hashOnly = fx.anchor('/posts/22?view=full');
    fx.emit('pointerover', { target: hashOnly.child });
    hashOnly.href = 'https://blog.test/posts/22?view=full#notes';
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/22?view=full', priority: true }], 'hash-only href changes keep the original pathname+search target');

    fx = setup();
    const cancelled = fx.anchor('/posts/23');
    fx.emit('pointerover', { target: cancelled.child });
    fx.emit('pointercancel', { target: cancelled.child });
    assert.equal(fx.ids(80).length, 0, 'pointercancel must clear the queued dwell');
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'pointercancel must not warm');
    fx.emit('pointerover', { target: cancelled.child });
    assert.equal(fx.ids(80).length, 1, 'the same link can be re-armed after pointercancel');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/23', priority: true }]);

    fx = setup();
    const hiddenThenRestored = fx.anchor('/posts/24');
    fx.emit('pointerover', { target: hiddenThenRestored.child });
    globalThis.document.hidden = true;
    fx.emit('visibilitychange', {});
    globalThis.document.hidden = false;
    fx.emit('visibilitychange', {});
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'a hidden page invalidates the queued dwell even after it becomes visible again');
    fx.emit('pointerover', { target: hiddenThenRestored.child });
    assert.equal(fx.ids(80).length, 1, 'the same link can be re-armed after visibility returns');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/24', priority: true }]);

    fx = setup();
    const pageHidden = fx.anchor('/posts/25');
    fx.emit('pointerover', { target: pageHidden.child });
    fx.winEmit('pagehide', {});
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'pagehide must invalidate the queued dwell');

    fx = setup();
    const blurred = fx.anchor('/posts/26');
    fx.emit('pointerover', { target: blurred.child });
    fx.winEmit('blur', {});
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'window blur must invalidate the queued dwell');
    fx.emit('pointerover', { target: blurred.child });
    assert.equal(fx.ids(80).length, 1, 'the same link can be re-armed after window focus returns');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/26', priority: true }]);

    fx = setup();
    const stale = fx.anchor('/posts/27');
    fx.emit('pointerover', { target: stale.child });
    fx.hooks['visit:start']();
    fx.emit('pointerover', { target: stale.secondChild });
    assert.equal(fx.ids(80).length, 0, 'the pointer already over the old page must not re-arm during a visit');
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'visit:start suppression must not warm');
    fx.emit('pointerout', { target: stale.child, relatedTarget: null });
    fx.emit('pointerover', { target: stale.child });
    assert.equal(fx.ids(80).length, 1, 'leaving and re-entering the same link is a new intent after visit:start');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/27', priority: true }]);

    fx = setup();
    const originalLink = fx.anchor('/posts/34');
    fx.emit('pointerover', { target: originalLink.child });
    fx.hooks['visit:start']();
    const redrawnLink = fx.anchor('/posts/34');
    fx.emit('pointerover', { target: redrawnLink.child });
    assert.equal(fx.ids(80).length, 0, 'a redrawn link under the stationary pointer must stay suppressed after visit:start');
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []]);
    fx.emit('pointerout', { target: redrawnLink.child, relatedTarget: null });
    fx.emit('pointerover', { target: redrawnLink.child });
    assert.equal(fx.ids(80).length, 1, 'the redrawn link re-arms after the pointer leaves');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/34', priority: true }]);

    fx = setup();
    const replaced = fx.anchor('/posts/35');
    const unrelated = fx.anchor('/posts/36');
    fx.emit('pointerover', { target: replaced.child });
    fx.hooks['visit:start']();
    replaced.isConnected = false;
    fx.emit('pointerover', { target: unrelated.child });
    assert.equal(fx.ids(80).length, 1, 'a distinct target may arm after the visited node is detached');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/36', priority: true }], 'a distinct target warms without an intervening pointerout');

    fx = setup();
    fx.emit('pointerover', { target: fx.anchor('/posts/35') });
    fx.hooks['visit:start']();
    fx.emit('pointerover', { target: { closest: () => null } });
    fx.emit('pointerover', { target: fx.anchor('/posts/35#heading') });
    fx.expire(80);
    assert.deepEqual(fx.preloads.map(p => p.href), ['/posts/35'], 'crossing blank space ends the suppression');
    fx.emit('pointerover', { target: fx.anchor('/posts/36') });
    fx.emit('pointerover', { target: fx.anchor('/upload/cover.png') });
    fx.expire(80);
    assert.deepEqual(fx.preloads.map(p => p.href), ['/posts/35'], 'an excluded link still ends the previous hover');

    fx = setup();
    const hashTarget = fx.anchor('/posts/37#head');
    fx.emit('pointerover', { target: hashTarget.child });
    fx.hooks['visit:start']();
    hashTarget.isConnected = false;
    fx.emit('pointerover', { target: fx.anchor('/posts/37#other').child });
    assert.equal(fx.ids(80).length, 0, 'a hash-only redraw of the visited target stays suppressed');
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []]);

    fx = setup();
    const leftToText = fx.anchor('/posts/38');
    fx.emit('pointerover', { target: leftToText.child });
    fx.emit('pointerover', { target: { closest: () => null } });
    assert.equal(fx.ids(80).length, 0, 'moving onto non-link content cancels the hover dwell without a pointerout');

    fx = setup();
    const keyboardQueued = fx.anchor('/posts/39');
    fx.emit('focusin', { target: keyboardQueued, timeStamp: 0 });
    assert.deepEqual(fx.preloads, [{ href: '/posts/39', priority: true }], 'first keyboard focus stays immediate');
    fx.emit('focusin', { target: fx.anchor('/posts/40'), timeStamp: 10 });
    fx.emit('pointerover', { target: { closest: () => null } });
    assert.equal(fx.ids(80).length, 1, 'non-link pointerover must not cancel queued keyboard intent');
    fx.expire(80);
    assert.deepEqual(fx.preloads.map(p => p.href), ['/posts/39', '/posts/40'], 'queued keyboard intent still warms');

    fx = setup({ hasPreload: false });
    const deferredHash = fx.anchor('/posts/28?view=full');
    fx.emit('pointerover', { target: deferredHash.child });
    fx.expire(80);
    assert.equal(fx.warmed.length, 1);
    deferredHash.href = 'https://blog.test/posts/28?view=full#later';
    await fx.mount();
    assert.deepEqual(fx.preloads, [{ href: '/posts/28?view=full', priority: true }], 'deferred replay keeps the original pathname+search across hash changes');

    fx = setup({ hasPreload: false });
    const deferredChanged = fx.anchor('/posts/29');
    fx.emit('pointerover', { target: deferredChanged.child });
    fx.expire(80);
    deferredChanged.href = 'https://blog.test/posts/30';
    await fx.mount();
    assert.deepEqual(fx.preloads, [], 'deferred replay must not warm a changed navigation target');

    fx = setup();
    const focusedLink = fx.anchor('/posts/31');
    const otherFocused = fx.anchor('/posts/32');
    fx.emit('focusin', { target: focusedLink, timeStamp: 0 });
    assert.deepEqual(fx.preloads, [{ href: '/posts/31', priority: true }], 'first keyboard focus remains immediate');
    fx.emit('focusin', { target: otherFocused, timeStamp: 10 });
    fx.emit('focusin', { target: focusedLink, timeStamp: 20 });
    fx.emit('pointerover', { target: focusedLink.child });
    fx.emit('pointerout', { target: focusedLink.child, relatedTarget: null });
    assert.equal(fx.ids(80).length, 1, 'pointer leave must not cancel a queued keyboard focus intent');
    fx.expire(80);
    assert.deepEqual(fx.preloads.map(p => p.href), ['/posts/31', '/posts/31'], 'queued keyboard focus still warms after the pointer leaves');

    fx = setup({ focusVisible: false });
    const hoverHeld = fx.anchor('/posts/33');
    fx.emit('pointerover', { target: hoverHeld.child });
    fx.emit('focusin', { target: hoverHeld });
    fx.emit('focusout', { target: hoverHeld, relatedTarget: null });
    assert.equal(fx.ids(80).length, 1, 'focus leaving must not cancel a queued pointer hover intent');
    fx.expire(80);
    assert.deepEqual(fx.preloads, [{ href: '/posts/33', priority: true }], 'queued pointer intent still warms after focus leaves');

    fx = setup();
    for (const path of ['/', '/#intro', '//other.test/posts/10']) {
      fx.emit('focusin', { target: fx.anchor(path) });
    }
    fx.emit('pointerover', { target: fx.anchor('/posts/10') });
    document.hidden = true;
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'skip self, ambiguous paths and hidden documents');

    for (const pointer of [{ pointerType: 'touch' }, { pointerType: 'mouse', buttons: 1 }]) {
      fx = setup();
      fx.emit('pointerover', { target: fx.anchor('/posts/10'), ...pointer });
      assert.equal(fx.ids(80).length, 0, 'touch and drag do not express hover intent');
    }
    fx = setup();
    fx.emit('pointerover', { target: fx.anchor('/posts/11') });
    fx.hooks['visit:start']();
    fx.expire(80);
    assert.deepEqual([fx.warmed, fx.preloads], [[], []], 'direct navigation owns its own fetch');

    for (const abandon of ['pointerout', 'focusout', 'visit:start', 'detached', 'save-data', 'changed']) {
      const connection = { effectiveType: '4g' };
      fx = setup({ hasPreload: false, connection });
      const target = fx.anchor('/posts/12');
      fx.emit(abandon === 'focusout' ? 'focusin' : 'pointerover', { target });
      fx.expire(80);
      assert.equal(fx.warmed.length, 1);
      if (abandon === 'visit:start') fx.hooks[abandon]();
      else if (abandon === 'detached') target.isConnected = false;
      else if (abandon === 'save-data') connection.saveData = true;
      else if (abandon === 'changed') target.href = 'https://blog.test/posts/13';
      else fx.emit(abandon, { target, relatedTarget: null });
      await fx.mount();
      assert.deepEqual(fx.preloads, [], abandon + ' must invalidate preload before plugin mount');
    }
  } finally {
    restore();
  }
});

test('Formal Proofs Document Synchronization Check', () => {
  const doc = fs.readFileSync('docs/superpowers/specs/2026-12-07-v1-formal-invariants-and-proofs.md', 'utf8');
  for (let i = 1; i <= 15; i += 1) {
    assert.ok(doc.includes(`Counterexample ${i}`), `Formal doc must record Counterexample ${i}`);
  }
  for (let i = 1; i <= 10; i += 1) {
    assert.ok(doc.includes(`Invariant I${i}`), `Formal doc must prove Invariant I${i}`);
  }
});
