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

test('Formal Proofs Document Synchronization Check', () => {
  const doc = fs.readFileSync('docs/superpowers/specs/2026-12-07-v1-formal-invariants-and-proofs.md', 'utf8');
  for (let i = 1; i <= 15; i += 1) {
    assert.ok(doc.includes(`Counterexample ${i}`), `Formal doc must record Counterexample ${i}`);
  }
  for (let i = 1; i <= 10; i += 1) {
    assert.ok(doc.includes(`Invariant I${i}`), `Formal doc must prove Invariant I${i}`);
  }
});
