import test from 'node:test';
import assert from 'node:assert/strict';
import { arb, forAll } from './lib/pbt.mjs';
import {
  clampRange,
  computeActiveWidgetSources,
  sanitizeCssColor,
  sanitizeSafeUrl
} from '../src/config-schema/sanitize.ts';
import {
  getNestedPath,
  mergeV1ConfigForSave,
  resolveThemeConfig,
  setNestedPath
} from '../src/config-schema/migration.ts';
import {
  isExcludedNavigationPath,
  shouldIgnoreVisit
} from '../src/core/navigation/policy.ts';
import { resolveVisitContainers } from '../src/core/navigation/containers.ts';
import { createNavigationController } from '../src/core/navigation/index.ts';
import { isPointerInsideSafeTriangle } from '../src/core/overlay/safe-polygon.ts';
import { computeAnchoredPosition } from '../src/core/overlay/positioning.ts';
import { createOverlayStack } from '../src/core/overlay/stack.ts';
import { morphRectToWindow } from '../src/core/motion/continuity.ts';
import { createToastManager } from '../src/core/motion/toast.ts';
import { computeStaggerDelays, createCatalogController } from '../src/core/catalog/index.ts';
import { applyWallpaperLumaToRoot } from '../src/design-system/materials/wallpaper-optics.ts';
import { isChromiumDesktopForRefraction } from '../src/design-system/materials/refraction-pool.ts';
import { computeGaussianDockFrame } from '../src/shell/desktop-shell/runtime/desktop/dock-geometry.js';
import {
  applyThemeSettingsDraftToConfig,
  buildThemeSettingsDraft,
  isThemeImageUrl,
  rebaseThemeSettingsDraftAfterSave,
  themeSettingsValueAt,
  updateThemeSettingsDraft
} from '../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';
import { mergeSettingsChanges } from '../src/shell/desktop-shell/runtime/desktop/settings-model/save.js';
import { isCommentPageOnlyNavigation } from '../src/shared/comment-page-url.js';
import { parseCommentPermalink } from '../src/shared/comment-permalink.js';
import { withRequestDeadline } from '../src/shared/request-deadline.js';
import { buildShopBrowseUrl } from '../src/apps/shop/model.js';
import { isAuthenticationResponse } from '../src/shared/navigation-response.js';
import { scrollHashTargetIntoView, createWindowScrollStore } from '../src/core/navigation/window-scroll.ts';
import { readShikiDescriptor, readSignedWechatShareData } from '../src/core/navigation/plugin-lifecycle.ts';
import { createHoverDelayGroup } from '../src/core/overlay/hover-group.ts';
import { mountCoverFlowStage } from '../src/core/showcase/coverflow.ts';
import { mountTimeMachineArchive } from '../src/core/showcase/time-machine.ts';
import { computeBuildRevisionFromContents } from './lib/build-identity.mjs';

test('PBT #1: sanitizeCssColor blocks CSS breakout tokens, rejects mixed %/byte RGB, and is idempotent', async () => {
  const fallback = '#007AFF';
  const colorInputs = arb.union([
    arb.string({ maxLen: 48 }),
    arb.map(arb.tuple(arb.int(0, 255), arb.int(0, 255), arb.int(0, 255)), ([r, g, b]) => `rgb(${r}, ${g}, ${b})`),
    arb.map(arb.tuple(arb.int(0, 100), arb.int(0, 255), arb.int(0, 100)), ([r, g, b]) => `rgb(${r}%, ${g}, ${b}%)`),
    arb.map(arb.string({ minLen: 1, maxLen: 20 }), (s) => `#112233; background:url(${s})`)
  ]);
  await forAll(colorInputs, (input) => {
    const out = sanitizeCssColor(input, fallback);
    assert.equal(/[;{}<>'"\\]|url\(|expression\(|\/\*/i.test(out), false);
    assert.equal(sanitizeCssColor(out, fallback), out);
    if (/^rgb\(\d+%,\s*\d+,\s*\d+%\)$/.test(input)) {
      assert.equal(out, fallback);
    }
  }, { runs: 250, label: 'sanitizeCssColor' });
});

test('PBT #2: clampRange normalizes -0 to +0, stays finite inside [min, max], and is idempotent', async () => {
  const domain = arb.tuple(
    arb.float(-500, 500, { includeSpecial: true }),
    arb.int(-100, 50),
    arb.int(51, 200),
    arb.oneOf([0, 0.25, 0.5, 1])
  );
  await forAll(domain, ([raw, min, max, step]) => {
    const fallback = min;
    const y = clampRange(raw, min, max, fallback, step);
    assert.equal(Number.isFinite(y), true);
    assert.equal(Object.is(y, -0), false);
    assert.ok(y >= min && y <= max);
    assert.equal(clampRange(y, min, max, fallback, step), y);
  }, { runs: 250, label: 'clampRange' });
});

test('PBT #3: sanitizeSafeUrl and isThemeImageUrl reject dangerous schemes, credentials, and protocol-relative URLs', async () => {
  const evilArb = arb.union([
    arb.map(arb.ident(10), (s) => `javascript:${s}(1)`),
    arb.map(arb.ident(10), (s) => `data:text/html,<script>${s}</script>`),
    arb.map(arb.ident(10), (s) => `//${s}.evil.test/payload.png`),
    arb.map(arb.tuple(arb.ident(6), arb.ident(6)), ([u, p]) => `https://${u}:${p}@example.com/a.png`),
    arb.map(arb.ident(12), (s) => `/upload/${s}.webp`),
    arb.map(arb.ident(12), (s) => `https://cdn.example.com/${s}.png`)
  ]);
  await forAll(evilArb, (url) => {
    const safe = sanitizeSafeUrl(url, '');
    if (url.startsWith('/upload/') || url.startsWith('https://cdn.example.com/')) {
      assert.equal(safe, url);
      assert.equal(isThemeImageUrl(url), true);
    } else {
      assert.equal(safe, '');
      assert.equal(isThemeImageUrl(url), false);
    }
  }, { runs: 220, label: 'sanitizeSafeUrl' });
});

test('PBT #4: dotted path helpers and config save/draft pipelines are immune to prototype pollution', async () => {
  const protoSeg = arb.oneOf(['__proto__', 'constructor', 'prototype']);
  const pathArb = arb.tuple(arb.ident(6), protoSeg, arb.ident(6));
  await forAll(pathArb, ([a, bad, b]) => {
    const target = {};
    for (const p of [`${bad}.${b}`, `${a}.${bad}.${b}`, `${bad}`]) {
      setNestedPath(target, p, 'polluted');
      assert.equal(getNestedPath(target, p), undefined);
    }
    const merged = mergeV1ConfigForSave({ [bad]: { [b]: 'polluted' } }, { general: { developer: { debug: true } } });
    applyThemeSettingsDraftToConfig({ [bad]: { [b]: 'polluted' } }, {}, []);
    assert.equal(({})[b], undefined);
    assert.equal(Object.prototype[b], undefined);
    assert.equal(typeof merged, 'object');
  }, { runs: 200, label: 'proto-pollution' });
});

test('PBT #5 & #6: v1.0 6-group config resolution is strictly idempotent and preserves unknown third-party groups on save', async () => {
  const v1Arb = arb.record({
    scheme: arb.oneOf(['light', 'dark', 'system']),
    clarity: arb.int(0, 100),
    iconSize: arb.int(36, 64),
    debug: arb.bool(),
    pluginKey: arb.ident(8),
    pluginVal: arb.ident(10)
  });
  await forAll(v1Arb, ({ scheme, clarity, iconSize, debug, pluginKey, pluginVal }) => {
    const customGroup = `vendor_${pluginKey}`;
    const raw = {
      visual: {
        color_scheme: scheme,
        background: { mode: 'wallpaper', wallpaper: 'tahoe-dawn' }
      },
      desktop: { dock: { icon_size: iconSize } },
      general: { developer: { debug_mode: debug } },
      [customGroup]: { token: pluginVal }
    };
    const once = resolveThemeConfig(raw);
    const twice = resolveThemeConfig(once);
    assert.deepEqual(twice, once);
    assert.equal(once.visual.color_scheme, scheme);
    assert.equal(once.desktop.dock.icon_size, clampRange(iconSize, 36, 64, 48, 2));
    assert.equal(once.general.developer.debug_mode, debug);

    const saved = mergeV1ConfigForSave(raw, { ...once, visual: { ...once.visual, glass_clarity: clarity } });
    assert.deepEqual(saved[customGroup], { token: pluginVal });
    assert.equal(saved.visual.glass_clarity, clarity);
  }, { runs: 200, label: 'migration-and-save' });
});

test('PBT #7: computeActiveWidgetSources matches only widget type keys and never triggers false positives on id/title/notes', async () => {
  const widgetTypeArb = arb.oneOf([
    'system.clock',
    'plugin-steam.summary',
    'plugin-douban.showcase',
    'plugin-moments.recent',
    'plugin-links.feed',
    'plugin-photos.gallery',
    'plugin-docsme.quick',
    'plugin-bangumis.recent',
    'halo.random_tags',
    'halo.latest_posts',
    'halo.popular_posts',
    'halo.site_stats',
    'halo.categories'
  ]);
  const itemArb = arb.record({
    id: arb.oneOf(['my-plugin-steam-note', 'plugin-douban-fake-id', 'halo.tags.fake', 'w1']),
    title: arb.oneOf(['plugin-moments', 'plugin-photos', 'halo.popular_posts']),
    type: widgetTypeArb
  });
  await forAll(arb.array(itemArb, { minLen: 0, maxLen: 8 }), (widgets) => {
    const flags = computeActiveWidgetSources(JSON.stringify({ widgets }));
    const types = widgets.map((w) => w.type);
    assert.equal(flags.has_steam, types.includes('plugin-steam.summary'));
    assert.equal(flags.has_douban, types.includes('plugin-douban.showcase'));
    assert.equal(flags.has_moments, types.includes('plugin-moments.recent'));
    assert.equal(flags.has_links, types.includes('plugin-links.feed'));
    assert.equal(flags.has_photos, types.includes('plugin-photos.gallery'));
    assert.equal(flags.has_docsme, types.includes('plugin-docsme.quick'));
    assert.equal(flags.has_bangumis, types.includes('plugin-bangumis.recent'));
    assert.equal(flags.has_tags, types.includes('halo.random_tags'));
    assert.equal(flags.has_latest_posts, types.includes('halo.latest_posts'));
    assert.equal(flags.has_popular_posts, types.includes('halo.popular_posts'));
    assert.equal(flags.has_site_stats, types.includes('halo.site_stats'));
    assert.equal(flags.has_categories, types.includes('halo.categories'));
  }, { runs: 220, label: 'active-widget-sources' });
});

test('PBT #8 & #9: rebaseThemeSettingsDraftAfterSave preserves concurrent dirty edits and mergeSettingsChanges detects leaf conflicts', async () => {
  const editArb = arb.record({
    initialScheme: arb.oneOf(['light', 'dark']),
    savedScheme: arb.oneOf(['system', 'dark']),
    concurrentClarity: arb.int(10, 95),
    remoteClarity: arb.int(10, 95)
  });
  await forAll(editArb, ({ initialScheme, savedScheme, concurrentClarity, remoteClarity }) => {
    const baseCfg = { visual: { color_scheme: initialScheme, glass_clarity: 72 } };
    const baseDraft = buildThemeSettingsDraft(baseCfg);
    const savedDraft = updateThemeSettingsDraft(baseDraft, 'visual.color_scheme', savedScheme);
    const liveDraft = updateThemeSettingsDraft(savedDraft, 'visual.glass_clarity', concurrentClarity);
    const serverSavedDraft = buildThemeSettingsDraft({ visual: { color_scheme: savedScheme, glass_clarity: 72 } });

    const rebased = rebaseThemeSettingsDraftAfterSave(
      serverSavedDraft,
      liveDraft,
      ['visual.color_scheme', 'visual.glass_clarity']
    );
    assert.equal(themeSettingsValueAt(rebased.draft, 'visual.glass_clarity'), concurrentClarity);
    assert.equal(themeSettingsValueAt(rebased.draft, 'visual.color_scheme'), savedScheme);

    const disjointMerged = mergeSettingsChanges(
      { visual: { color_scheme: initialScheme, glass_clarity: remoteClarity } },
      savedDraft,
      ['visual.color_scheme'],
      { baseline: baseDraft }
    );
    assert.equal(typeof disjointMerged, 'object');

    if (concurrentClarity !== remoteClarity && concurrentClarity !== 72 && remoteClarity !== 72) {
      assert.throws(() => {
        mergeSettingsChanges(
          { visual: { color_scheme: initialScheme, glass_clarity: remoteClarity } },
          liveDraft,
          ['visual.glass_clarity'],
          { baseline: baseDraft }
        );
      });
    }
  }, { runs: 200, label: 'settings-rebase-and-conflict' });
});

test('PBT #10 & #11: rapid concurrent navigate() calls settle every Promise<boolean> and vetoed leave guards never mutate route', async () => {
  const burstArb = arb.tuple(
    arb.array(arb.ident(8), { minLen: 2, maxLen: 7 }),
    arb.bool()
  );
  const pageHtml = (slug) =>
    `<!doctype html><html><head><title>${slug}</title></head><body data-page-mode="browser-post" data-window-variant="browser" data-app-id="reader"><div id="window-frame-root"><div data-window-content-root>${slug}</div></div></body></html>`;

  await forAll(burstArb, async ([slugs, allowLeave]) => {
    let uniqSlugs = [...new Set(slugs)];
    if (uniqSlugs.length < 2) uniqSlugs = ['alpha', 'beta'];
    const ctrl = createNavigationController({
      initialUrl: 'https://blog.test/',
      initialHtml: '<!doctype html><html><head><title>Home</title></head><body data-page-mode="browser-home" data-window-variant="none"><div id="window-frame-root"></div></body></html>',
      fetchPage: async (url) => {
        await Promise.resolve();
        return { status: 200, url, html: pageHtml(url) };
      }
    });
    ctrl.registerLeaveGuard(async () => allowLeave);
    const promises = uniqSlugs.map((s) => ctrl.navigate(`https://blog.test/archives/${s}`));
    const results = await Promise.all(promises);
    assert.equal(results.every((r) => typeof r === 'boolean'), true);
    if (!allowLeave) {
      assert.equal(ctrl.getLocationHref(), 'https://blog.test/');
      assert.equal(results.every((r) => r === false), true);
    } else {
      assert.equal(ctrl.getLocationHref(), `https://blog.test/archives/${uniqSlugs[uniqSlugs.length - 1]}`);
      assert.deepEqual(results.slice(0, -1), new Array(uniqSlugs.length - 1).fill(false));
      assert.equal(results[results.length - 1], true);
    }
  }, { runs: 200, label: 'navigate-preemption-and-veto' });
});

test('PBT #12, #13 & #14: Swup policy exclusions, same-URL hash-only exclusion, and error-page stage container isolation', async () => {
  const routeArb = arb.record({
    excludedPrefix: arb.oneOf(['/console', '/uc', '/apis', '/login', '/logout', '/signup', '/oauth2', '/upload']),
    slug: arb.ident(8),
    hash: arb.ident(6),
    samePage: arb.bool(),
    fromVariant: arb.oneOf(['none', 'browser', 'explorer', 'docsme']),
    toVariant: arb.oneOf(['none', 'browser', 'explorer', 'docsme']),
    fromErr: arb.bool(),
    toErr: arb.bool()
  });
  await forAll(routeArb, ({ excludedPrefix, slug, hash, samePage, fromVariant, toVariant, fromErr, toErr }) => {
    assert.equal(isExcludedNavigationPath(`${excludedPrefix}/${slug}`), true);
    const cur = 'https://blog.test/posts/hello?tab=1';
    const target = samePage ? `https://blog.test/posts/hello?tab=1#${hash}` : `https://blog.test/posts/${slug}#${hash}`;
    if (samePage) {
      assert.equal(shouldIgnoreVisit(target, { currentUrl: cur }), true);
    } else if (slug !== 'hello') {
      assert.equal(shouldIgnoreVisit(target, { currentUrl: cur }), false);
    }

    const plan = resolveVisitContainers({
      from: {
        pageMode: fromVariant === 'none' ? 'browser-home' : 'browser-post',
        appId: 'reader',
        windowVariant: fromVariant,
        errorPage: fromErr,
        hasContentRoot: true,
        hasMomentsFeed: false
      },
      to: {
        pageMode: toVariant === 'none' ? 'browser-home' : 'browser-post',
        appId: 'reader',
        windowVariant: toVariant,
        errorPage: toErr,
        hasContentRoot: true,
        hasMomentsFeed: false
      },
      fromUrl: new URL('https://blog.test/a'),
      toUrl: new URL('https://blog.test/b')
    });
    if (fromErr || toErr || fromVariant === 'none' || toVariant === 'none' || fromVariant !== toVariant) {
      assert.equal(plan.scope, 'window');
      assert.deepEqual(plan.containers, ['#window-frame-root']);
    } else {
      assert.equal(plan.scope, 'content');
      assert.deepEqual(plan.containers, ['[data-window-content-root]']);
    }
  }, { runs: 250, label: 'swup-policy-and-containers' });
});

test('PBT #16, #17 & #18: comment-page URL detection, comment permalinks, request deadlines, and shop browse URLs', async () => {
  const inputArb = arb.record({
    slug: arb.ident(8),
    p1: arb.int(1, 20),
    p2: arb.int(1, 20),
    commentId: arb.ident(8),
    shopQuery: arb.string({ minLen: 0, maxLen: 16, alphabet: 'abcXYZ012 -_中文' }),
    shopPage: arb.int(0, 9)
  });
  await forAll(inputArb, async ({ slug, p1, p2, commentId, shopQuery, shopPage }) => {
    const u1 = `https://blog.test/archives/${slug}?comment-page=${p1}`;
    const u2 = `https://blog.test/archives/${slug}?comment-page=${p2}`;
    assert.equal(isCommentPageOnlyNavigation(u1, u2), p1 !== p2);

    const parsed = parseCommentPermalink(`#halo-comment=${commentId}`);
    assert.equal(parsed?.comment, commentId);

    const fastVal = await withRequestDeadline(async () => slug, { timeoutMs: 60 });
    assert.equal(fastVal, slug);

    const shopUrl = buildShopBrowseUrl('https://blog.test/shop/products', { keyword: shopQuery, page: shopPage });
    assert.ok(shopUrl.startsWith('https://blog.test/shop/products'));
    if (shopPage <= 1 || shopQuery.trim().length > 0) assert.equal(shopUrl.includes('page='), false);
  }, { runs: 200, label: 'url-and-deadline-contracts' });
});

test('PBT #19 & #20: Gaussian Dock maintains exact constant visual gap g, antisymmetry, and reduced-motion tooltip hit-testing', async () => {
  const dockArb = arb.record({
    count: arb.int(2, 14),
    baseSize: arb.int(36, 72),
    iconGap: arb.int(4, 20),
    maxScale: arb.float(1.0, 1.9),
    range: arb.float(100, 260),
    mouseX: arb.float(-120, 1200),
    reduced: arb.bool()
  });
  await forAll(dockArb, ({ count, baseSize, iconGap, maxScale, range, mouseX, reduced }) => {
    const step = baseSize + iconGap;
    const centers = Float64Array.from({ length: count }, (_, i) => 100 + i * step);
    const effectiveMax = reduced ? 1 : maxScale;
    const scales = new Float64Array(count);
    const shifts = new Float64Array(count);
    const lifts = new Float64Array(count);
    const hit = computeGaussianDockFrame({
      mouseX,
      restCenters: centers,
      baseSize,
      range,
      maxScale: effectiveMax,
      maxLift: 6,
      outScales: scales,
      outShifts: shifts,
      outLifts: lifts
    });
    assert.ok(hit.index >= 0 && hit.index < count);

    for (let i = 0; i < count; i += 1) {
      assert.ok(scales[i] >= 1 - 1e-9 && scales[i] <= effectiveMax + 1e-9);
      if (reduced) {
        assert.equal(scales[i], 1);
        assert.equal(Math.abs(shifts[i]), 0);
      }
      if (i + 1 < count) {
        const rightEdge = centers[i] + shifts[i] + (scales[i] * baseSize) / 2;
        const leftNext = centers[i + 1] + shifts[i + 1] - (scales[i + 1] * baseSize) / 2;
        assert.ok(Math.abs((leftNext - rightEdge) - iconGap) < 1e-6);
      }
    }

    const mid = (centers[0] + centers[count - 1]) / 2;
    const mScales = new Float64Array(count);
    const mShifts = new Float64Array(count);
    const mLifts = new Float64Array(count);
    computeGaussianDockFrame({
      mouseX: 2 * mid - mouseX,
      restCenters: centers,
      baseSize,
      range,
      maxScale: effectiveMax,
      maxLift: 6,
      outScales: mScales,
      outShifts: mShifts,
      outLifts: mLifts
    });
    for (let i = 0; i < count; i += 1) {
      assert.ok(Math.abs(scales[i] - mScales[count - 1 - i]) < 1e-6);
      assert.ok(Math.abs(shifts[i] + mShifts[count - 1 - i]) < 1e-6);
    }
  }, { runs: 250, label: 'gaussian-dock-physics' });
});

test('PBT #21, #22 & #23: Safe-triangle convexity/expiry, 4-quadrant anchored positioning, and LIFO overlay Escape stack', async () => {
  const geomArb = arb.record({
    ax: arb.float(40, 220),
    ay: arb.float(40, 200),
    rw: arb.float(120, 260),
    rh: arb.float(100, 240),
    u: arb.float(0.15, 0.4),
    v: arb.float(0.15, 0.4),
    dt: arb.int(0, 360),
    depth: arb.int(1, 8)
  });
  await forAll(geomArb, ({ ax, ay, rw, rh, u, v, dt, depth }) => {
    const prev = { x: ax, y: ay };
    const submenuRect = { left: ax + 40, top: ay - 30, right: ax + 40 + rw, bottom: ay - 30 + rh };
    const topC = { x: submenuRect.left, y: submenuRect.top };
    const botC = { x: submenuRect.left, y: submenuRect.bottom };
    const w = 1 - u - v;
    const curr = { x: w * prev.x + u * topC.x + v * botC.x, y: w * prev.y + u * topC.y + v * botC.y };
    const accepted = isPointerInsideSafeTriangle(prev, curr, submenuRect, dt, 180);
    if (dt > 180) assert.equal(accepted, false);
    else assert.equal(accepted, true);

    const fw = Math.min(rw, 260);
    const fh = Math.min(rh, 200);
    const pos = computeAnchoredPosition({
      triggerRect: { left: ax, top: ay, right: ax + 40, bottom: ay + 24, width: 40, height: 24 },
      floatingSize: { width: fw, height: fh },
      viewport: { width: 480, height: 360 },
      preferredPlacement: 'bottom-start',
      offsetPx: 6,
      marginPx: 8
    });
    assert.ok(pos.x >= 8 && pos.x + fw <= 480 - 8);
    assert.ok(pos.y >= 8 && pos.y + fh <= 360 - 8);

    const stack = createOverlayStack();
    const closed = [];
    const focused = [];
    for (let i = 0; i < depth; i += 1) {
      stack.open({
        id: `ov-${i}`,
        triggerEl: { focus: () => focused.push(i) },
        onClose: () => closed.push(i)
      });
    }
    assert.equal(stack.handleEscape(), true);
    assert.deepEqual(closed, [depth - 1]);
    assert.deepEqual(focused, [depth - 1]);
    assert.equal(stack.size(), depth - 1);
  }, { runs: 220, label: 'overlay-safe-polygon-and-stack' });
});

test('PBT #24 & #25: Spatial continuity morph mid-flight cancellation + Toast 5s Undo/Commit mutual exclusion', async () => {
  const actionArb = arb.record({
    reduced: arb.bool(),
    choice: arb.oneOf(['undo', 'commit', 'undo-then-commit', 'dismiss'])
  });
  await forAll(actionArb, ({ reduced, choice }) => {
    let cancelled = 0;
    let interacting = false;
    const winA = {
      style: { setProperty() {}, pointerEvents: '' },
      getBoundingClientRect: () => ({ left: 100, top: 80, width: 800, height: 560 }),
      animate() {
        return {
          finished: new Promise(() => {}),
          cancel() { cancelled += 1; }
        };
      }
    };
    const m1 = morphRectToWindow({
      sourceRect: { left: 20, top: 20, width: 64, height: 64 },
      windowEl: winA,
      direction: 'open',
      reducedMotion: reduced,
      onInteractingChange: (active) => { interacting = active; }
    });
    const m2 = morphRectToWindow({
      sourceRect: { left: 80, top: 20, width: 64, height: 64 },
      windowEl: winA,
      direction: 'open',
      reducedMotion: reduced,
      onInteractingChange: (active) => { interacting = active; }
    });
    assert.ok(cancelled >= 1);
    m2.cancel();
    m1.cancel();
    assert.equal(interacting, false);

    const timers = new Map();
    let tid = 1;
    const mgr = createToastManager({
      setTimeoutFn: (fn) => { const id = tid++; timers.set(id, fn); return id; },
      clearTimeoutFn: (id) => { timers.delete(id); },
      doc: null
    });
    let commits = 0;
    let undos = 0;
    const handle = mgr.show({
      message: 'Widget removed',
      onCommit: () => { commits += 1; },
      onUndo: () => { undos += 1; }
    });
    if (choice === 'undo') handle.undo();
    else if (choice === 'commit') { for (const fn of [...timers.values()]) fn(); }
    else if (choice === 'undo-then-commit') { handle.undo(); for (const fn of [...timers.values()]) fn(); }
    else { handle.dismiss(false); for (const fn of [...timers.values()]) fn(); }
    assert.ok(commits + undos <= 1);
  }, { runs: 200, label: 'continuity-and-toast-mutex' });
});

test('PBT #26, #27 & #28: Catalog generation-ID race cancellation, wallpaper/refraction invariants, and build-revision determinism', async () => {
  const sysArb = arb.record({
    queries: arb.array(arb.ident(6), { minLen: 2, maxLen: 6 }),
    itemCount: arb.int(0, 30),
    luma: arb.float(-10, 10, { includeSpecial: true }),
    ua: arb.oneOf([
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:128.0) Gecko/20100101 Firefox/128.0',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/128.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
    ]),
    files: arb.array(arb.tuple(arb.ident(8), arb.string({ minLen: 1, maxLen: 24 })), { minLen: 2, maxLen: 8 })
  });
  await forAll(sysArb, async ({ queries, itemCount, luma, ua, files }) => {
    const resolvers = [];
    let latestItems = [];
    const catalog = createCatalogController({
      initialPage: 1,
      initialHasNext: true,
      fetchPage: ({ filter }) => new Promise((resolve) => { resolvers.push({ q: filter.q, resolve }); }),
      onAppendItems: (items) => { latestItems = items; }
    });
    const tasks = queries.map((q) => catalog.applyFilter({ q }));
    for (let i = resolvers.length - 1; i >= 0; i -= 1) {
      resolvers[i].resolve({ items: [{ id: resolvers[i].q }], hasNext: false });
    }
    await Promise.all(tasks);
    assert.deepEqual(latestItems, [{ id: queries[queries.length - 1] }]);
    catalog.destroy();

    const delays = computeStaggerDelays(itemCount);
    for (let i = 8; i < delays.length; i += 1) assert.equal(delays[i], 0);

    const rootDoc = { documentElement: { style: { props: {}, setProperty(k, v) { this.props[k] = v; } }, dataset: {} } };
    const sample = applyWallpaperLumaToRoot(luma, rootDoc);
    assert.ok(sample.luma >= 0 && sample.luma <= 1);
    assert.equal(
      isChromiumDesktopForRefraction({ userAgent: ua, maxTouchPoints: 0, innerWidth: 1440 }),
      ua.includes('Chrome/130.0.0.0')
    );

    const uniqMap = new Map(files.map(([k, v]) => [`src/${k}.ts`, Buffer.from(v)]));
    if (uniqMap.size >= 2) {
      const entries = [...uniqMap.entries()];
      const revForward = computeBuildRevisionFromContents(new Map(entries));
      const revReverse = computeBuildRevisionFromContents(new Map([...entries].reverse()));
      assert.equal(revForward, revReverse);
      const mutated = new Map(entries.map(([k, v], idx) => (idx === 0 ? [k, Buffer.concat([v, Buffer.from('!')])] : [k, v])));
      assert.notEqual(computeBuildRevisionFromContents(mutated), revForward);
    }
  }, { runs: 200, label: 'catalog-optics-and-build-revision' });
});

test('PBT #29 (Counterexample #9): isAuthenticationResponse matches auth & oauth2 paths case-insensitively', async () => {
  const authArb = arb.record({
    seg: arb.oneOf(['login', 'LOGIN', 'Login', 'logout', 'signup', 'password-reset', 'oauth2', 'OAUTH2']),
    rest: arb.ident(8),
    isAuth: arb.bool()
  });
  await forAll(authArb, ({ seg, rest, isAuth }) => {
    const url = isAuth ? `https://blog.test/${seg}/${rest}` : `https://blog.test/posts/${rest}`;
    assert.equal(isAuthenticationResponse({ url }), isAuth);
  }, { runs: 200, label: 'auth-response-case-oauth2' });
});

test('PBT #30 (Counterexample #10): scrollHashTargetIntoView never throws on adversarial hashes even without global CSS.escape', async () => {
  const prevCss = globalThis.CSS;
  try {
    delete globalThis.CSS;
    await forAll(arb.string({ minLen: 0, maxLen: 40 }), (rawHash) => {
      let invalidSelectorThrown = false;
      const fakeDoc = {
        getElementById: () => null,
        querySelector: (sel) => {
          if (/\[name="[^"\\]*"[^]]/.test(sel)) {
            invalidSelectorThrown = true;
            throw new SyntaxError('invalid selector');
          }
          return null;
        }
      };
      const found = scrollHashTargetIntoView(`#${rawHash}`, fakeDoc);
      assert.equal(invalidSelectorThrown, false, `scrollHashTargetIntoView produced invalid selector for hash: ${JSON.stringify(rawHash)}`);
      assert.equal(found, false);
    }, { runs: 220, label: 'hash-scroll-escape-safety' });
  } finally {
    if (prevCss !== undefined) globalThis.CSS = prevCss;
  }
});

test('PBT #31 (Counterexample #12): readShikiDescriptor parses nested JSON objects, rejects cross-origin/non-JSON payloads, and readSignedWechatShareData rejects arrays', async () => {
  const shikiArb = arb.record({
    light: arb.ident(8),
    nestedVal: arb.ident(8),
    evil: arb.bool()
  });
  await forAll(shikiArb, ({ light, nestedVal, evil }) => {
    const cfg = { lightTheme: light, darkTheme: 'github-dark', themes: { custom: { name: nestedVal } }, excludedLanguages: ['mermaid'] };
    const importPath = evil ? 'https://evil.test/plugins/shiki/assets/static/shiki-code.js' : '/plugins/shiki/assets/static/shiki-code.js?v=1.2.3';
    const body = evil
      ? `import { renderCodeBlock } from '${importPath}'; renderCodeBlock({ lightTheme: alert(1) });`
      : `import { renderCodeBlock } from '${importPath}'; renderCodeBlock(${JSON.stringify(cfg)});`;
    const doc = { head: { querySelectorAll: () => [{ textContent: body }] } };
    const desc = readShikiDescriptor(doc);
    if (evil) {
      assert.equal(desc, null);
    } else {
      assert.ok(desc);
      assert.deepEqual(JSON.parse(desc.renderConfig), cfg);
    }
  }, { runs: 200, label: 'shiki-descriptor-balanced-json' });

  const arrayWechatDoc = {
    head: {
      querySelectorAll: () => [{
        textContent: `(function () {\n    if (!/MicroMessenger|QQ\\//i.test(navigator.userAgent)) return;\n    var data = [1,2,3];\n    function configure() {\n        wx.config(data.config);\n        wx.ready(function () {\n            wx.updateAppMessageShareData(data.share);\n            wx.updateTimelineShareData(data.share);\n        });\n        wx.error(function (error) {\n            console.error("Wechat JS-SDK config error:", error);\n        });\n    }\n    if (window.wx) {\n        configure();\n    } else {\n        var sdk = document.createElement("script");\n        sdk.src = "https://res.wx.qq.com/open/js/jweixin-1.6.0.js";\n        sdk.async = true;\n        sdk.onload = configure;\n        document.head.appendChild(sdk);\n    }\n})();`
      }]
    }
  };
  assert.equal(readSignedWechatShareData(arrayWechatDoc), null);
});

test('PBT #32 (Counterexample #13): CoverFlow & TimeMachine indices stay valid integers under NaN, Infinity, floats, and out-of-range jumps', async () => {
  const idxArb = arb.tuple(
    arb.int(1, 10),
    arb.array(arb.float(-50, 50, { includeSpecial: true }), { minLen: 1, maxLen: 8 })
  );
  await forAll(idxArb, ([count, inputs]) => {
    const ac = new AbortController();
    const makeNodes = () => Array.from({ length: count }, () => ({ dataset: {}, style: { setProperty() {} } }));
    const cfRoot = { querySelectorAll: () => makeNodes(), addEventListener() {} };
    const tmRoot = { dataset: {}, querySelectorAll: () => makeNodes(), addEventListener() {} };
    const cf = mountCoverFlowStage(cfRoot, { signal: ac.signal });
    const tm = mountTimeMachineArchive(tmRoot, { signal: ac.signal });
    for (const v of inputs) {
      cf.setActiveIndex(v);
      tm.setActiveIndex(v);
      assert.equal(Number.isInteger(cf.getActiveIndex()), true);
      assert.ok(cf.getActiveIndex() >= 0 && cf.getActiveIndex() < count);
      assert.equal(Number.isInteger(tm.getActiveIndex()), true);
      assert.ok(tm.getActiveIndex() >= 0 && tm.getActiveIndex() < count);
    }
    ac.abort();
    assert.equal(tmRoot.dataset.timeMachineActive, undefined);
  }, { runs: 220, label: 'showcase-index-totality' });
});

test('PBT #33 (Counterexample #14): HoverDelayGroup never enters warm 0ms state on stray notifyClosed() or negative clock skew', async () => {
  const opsArb = arb.record({
    strayCloses: arb.int(1, 6),
    openDelay: arb.int(80, 400),
    warmWindow: arb.int(100, 500),
    delta: arb.int(-200, 700)
  });
  await forAll(opsArb, ({ strayCloses, openDelay, warmWindow, delta }) => {
    let clock = 1000;
    const grp = createHoverDelayGroup({ openDelayMs: openDelay, warmWindowMs: warmWindow, now: () => clock });
    for (let i = 0; i < strayCloses; i += 1) grp.notifyClosed();
    assert.equal(grp.resolveDelay(), openDelay);

    grp.notifyOpened();
    assert.equal(grp.resolveDelay(), 0);
    grp.notifyClosed();
    clock = 1000 + delta;
    const expected = delta >= 0 && delta <= warmWindow ? 0 : openDelay;
    assert.equal(grp.resolveDelay(), expected);
  }, { runs: 220, label: 'hover-delay-group-state' });
});

test('PBT #34 (Counterexample #15): out-of-order async leave guard resolution never lets an older navigate() overwrite a newer committed route', async () => {
  const pairArb = arb.tuple(arb.ident(6), arb.ident(6));
  const htmlOf = (s) => `<!doctype html><html><head><title>${s}</title></head><body data-page-mode="browser-post" data-window-variant="browser" data-app-id="reader"><div id="window-frame-root"><div data-window-content-root>${s}</div></div></body></html>`;
  await forAll(pairArb, async ([rawA, rawB]) => {
    const a = `a_${rawA}`;
    const b = `b_${rawB}`;
    const pendingGuards = [];
    const ctrl = createNavigationController({
      initialUrl: 'https://blog.test/',
      initialHtml: '<!doctype html><html><head><title>Home</title></head><body data-page-mode="browser-home" data-window-variant="none"><div id="window-frame-root"></div></body></html>',
      fetchPage: async (url) => ({ status: 200, url, html: htmlOf(url) })
    });
    ctrl.registerLeaveGuard(() => new Promise((resolve) => { pendingGuards.push(resolve); }));
    const pA = ctrl.navigate(`https://blog.test/archives/${a}`);
    const pB = ctrl.navigate(`https://blog.test/archives/${b}`);
    // Resolve NEWER guard B first and let B commit completely, THEN resolve OLDER guard A!
    pendingGuards[1](true);
    const resB = await pB;
    pendingGuards[0](true);
    const resA = await pA;
    assert.equal(resB, true);
    assert.equal(resA, false);
    assert.equal(ctrl.getLocationHref(), `https://blog.test/archives/${b}`);
  }, { runs: 200, label: 'async-leave-guard-race' });
});

test('PBT #35 (Historical git fix #9a2ccae8 / WindowScrollStore): LRU cap bounds memory at 64 entries while restoring exact saved scroll coords', async () => {
  const scrollArb = arb.array(arb.tuple(arb.int(0, 5000), arb.int(0, 1200)), { minLen: 2, maxLen: 15 });
  await forAll(scrollArb, (coords) => {
    const store = createWindowScrollStore();
    for (let i = 0; i < 70; i += 1) {
      const [top, left] = coords[i % coords.length];
      store.save(`k-${i}`, (sel) => (sel === '.window-body' ? { scrollTop: top, scrollLeft: left } : null));
    }
    assert.equal(store.restore('k-0', () => ({ scrollTop: 99, scrollLeft: 99 })), false);
    const target = { scrollTop: 0, scrollLeft: 0 };
    assert.equal(store.restore('k-69', (sel) => (sel === '.window-body' ? target : null)), true);
    const [expTop, expLeft] = coords[69 % coords.length];
    assert.deepEqual(target, { scrollTop: expTop, scrollLeft: expLeft });
  }, { runs: 100, label: 'scroll-store-lru' });
});
