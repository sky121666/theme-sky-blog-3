import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE_URL = process.env.HALO_BASE_URL || 'http://localhost:8090';
const PREVIEW_THEME = 'theme-sky-blog-3';
const BASE_ORIGIN = new URL(BASE_URL).origin;

const ROUTES_TO_AUDIT = [
  ['/archives', 'explorer-archives'],
  ['/categories', 'explorer-categories'],
  ['/tags', 'explorer-tags'],
  ['/moments', 'moments'],
  ['/links', 'links'],
  ['/bangumis', 'bangumis'],
  ['/douban', 'douban'],
  ['/steam', 'steam'],
  ['/equipments', 'equipments'],
  ['/docs', 'docsme'],
  ['/photos', 'photos']
];

function withPreviewParam(rawUrl) {
  const u = new URL(rawUrl, BASE_URL);
  if (u.origin === BASE_ORIGIN && !/^\/(?:themes|plugins|upload|apis)\//.test(u.pathname)) {
    u.searchParams.set('preview-theme', PREVIEW_THEME);
  }
  return u.toString();
}

const browser = await chromium.launch({ headless: true });
try {
  // 1. Desktop 1440x900 full-matrix verification
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (
      u.origin === BASE_ORIGIN &&
      !u.searchParams.has('preview-theme') &&
      !/^\/(?:themes|plugins|upload|apis)\//.test(u.pathname)
    ) {
      u.searchParams.set('preview-theme', PREVIEW_THEME);
      await route.continue({ url: u.toString() });
      return;
    }
    await route.continue();
  });

  const page = await context.newPage();
  const pageErrors = [];
  const internalConsoleErrors = [];
  const manifestFetches = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    const loc = msg.location()?.url || '';
    // Ignore known third-party external favicon / ORB console noise
    if (loc && !loc.startsWith(BASE_ORIGIN)) return;
    if (/ERR_BLOCKED_BY_ORB|favicon/i.test(text)) return;
    internalConsoleErrors.push(`${text} (${loc || 'inline'})`);
  });
  page.on('request', (req) => {
    if (req.url().includes('asset-manifest.json')) manifestFetches.push(req.url());
  });

  await page.goto(withPreviewParam('/'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__THEME_ALPINE_STARTED__), null, { timeout: 10000 });

  const coldStart = await page.evaluate(() => ({
    hasLegacyPjax: typeof window.pjax !== 'undefined',
    hasInlineManifest: Boolean(window.__THEME_ASSET_MANIFEST__?.__meta?.version),
    manifestVersion: window.__THEME_ASSET_MANIFEST__?.__meta?.version || '',
    hasSettingsHost: Boolean(document.getElementById('theme-settings-host')),
    eagerSettingsOverlayCount: document.querySelectorAll('.theme-settings-overlay').length,
    glassClarityVar: getComputedStyle(document.documentElement).getPropertyValue('--sky-glass-clarity').trim(),
    hasDock: Boolean(document.querySelector('.dock-bar')),
    refractionReady: document.documentElement.dataset.refractionReady || ''
  }));

  assert.equal(coldStart.hasLegacyPjax, false, 'window.pjax must be completely absent');
  assert.equal(coldStart.hasInlineManifest, true, 'window.__THEME_ASSET_MANIFEST__ must be embedded inline');
  assert.equal(coldStart.manifestVersion, '1.0.0', 'embedded manifest version must be 1.0.0');
  assert.equal(coldStart.hasSettingsHost, true, '#theme-settings-host must exist');
  assert.equal(coldStart.eagerSettingsOverlayCount, 0, 'Settings modal SSR HTML must be deferred on visitor cold start');
  assert.equal(manifestFetches.length, 0, 'Cold start must perform 0 HTTP fetches for asset-manifest.json');
  assert.ok(coldStart.glassClarityVar.length > 0, '--sky-glass-clarity token must resolve on :root');
  assert.equal(coldStart.hasDock, true, '.dock-bar must render on desktop');

  // Verify zero-reflow Gaussian Dock magnification on hover
  const dockBox = await page.locator('.dock-bar').boundingBox();
  if (dockBox) {
    const widthsBefore = await page.evaluate(() => [...document.querySelectorAll('.dock-bar .dock-icon')].map((el) => el.style.width));
    await page.mouse.move(dockBox.x + dockBox.width / 2, dockBox.y + dockBox.height / 2);
    await page.waitForTimeout(80);
    const dockCheck = await page.evaluate((before) => {
      const items = [...document.querySelectorAll('.dock-bar .dock-icon')];
      return {
        count: items.length,
        anyAnimatedWidthMutation: items.some((el, idx) => el.style.width !== before[idx]),
        anyTransformApplied: items.some((el) => el.style.transform.includes('translate3d'))
      };
    }, widthsBefore);
    assert.equal(dockCheck.anyAnimatedWidthMutation, false, 'Dock magnification must never mutate inline style.width during hover');
    if (dockCheck.count > 0) {
      assert.equal(dockCheck.anyTransformApplied, true, 'Dock magnification must apply GPU translate3d transform');
    }
  }

  // Probe & Swup-navigate every installed route on 8090, waiting for real sky:visit:ready & appId swap
  const routeTimings = {};
  const skippedRoutes = [];
  for (const [routePath, expectedAppId] of ROUTES_TO_AUDIT) {
    const headResp = await fetch(withPreviewParam(routePath), { method: 'GET', redirect: 'follow' });
    if (headResp.status === 404) {
      skippedRoutes.push(routePath);
      continue;
    }
    assert.equal(headResp.status, 200, `Expected HTTP 200 for ${routePath}, got ${headResp.status}`);
    const t0 = performance.now();
    await page.evaluate((href) => {
      window.__SKY_LAST_READY_PATH__ = '';
      document.addEventListener('sky:visit:ready', () => {
        window.__SKY_LAST_READY_PATH__ = window.location.pathname;
      }, { once: true });
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, routePath);
    await page.waitForFunction(
      ([expectedPath, appId]) =>
        window.__SKY_LAST_READY_PATH__.replace(/\/$/, '') === expectedPath.replace(/\/$/, '') &&
        document.body?.dataset?.appId === appId &&
        Boolean(document.querySelector(`[data-app-root="${appId}"]`)),
      [routePath, expectedAppId],
      { timeout: 10000 }
    );
    const elapsedMs = Math.round(performance.now() - t0);
    const info = await page.evaluate((appId) => {
      const win = document.querySelector('.macos-window');
      return {
        appId: document.body?.dataset?.appId || '',
        variant: document.body?.dataset?.windowVariant || '',
        containerName: win ? getComputedStyle(win).containerName : '',
        hasAppRoot: Boolean(document.querySelector(`[data-app-root="${appId}"]`))
      };
    }, expectedAppId);
    assert.equal(info.appId, expectedAppId, `${routePath}: expected data-app-id=${expectedAppId}, got ${info.appId}`);
    assert.equal(info.hasAppRoot, true, `${routePath}: missing [data-app-root="${expectedAppId}"]`);
    assert.ok(info.containerName.includes('windowframe'), `${routePath}: .macos-window missing container-name: windowframe`);
    assert.ok(elapsedMs < 4000, `${routePath}: Swup navigation took too long (${elapsedMs}ms)`);
    routeTimings[routePath] = { ms: elapsedMs, appId: info.appId, variant: info.variant };
  }

  // Narrow-window @container windowframe resize check + Reader cold & warm transition
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = '/archives';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  await page.waitForFunction(() => window.location.pathname === '/archives', null, { timeout: 8000 });
  const narrowWidth = await page.evaluate(() => {
    const win = document.querySelector('.macos-window');
    win.style.width = '520px';
    return Math.round(win.getBoundingClientRect().width);
  });
  assert.equal(narrowWidth, 520);

  const firstPostHref = await page.evaluate(() => document.querySelector('a[href^="/archives/"]:not([href="/archives"])')?.getAttribute('href') || null);
  let readerColdMs = null;
  let readerWarmMs = null;
  if (firstPostHref) {
    const tCold = performance.now();
    await page.evaluate((href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, firstPostHref);
    await page.waitForFunction(() => document.body?.dataset?.appId === 'reader', null, { timeout: 8000 });
    readerColdMs = Math.round(performance.now() - tCold);

    await page.evaluate(() => {
      const a = document.createElement('a');
      a.href = '/archives';
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
    await page.waitForFunction(() => document.body?.dataset?.appId === 'explorer-archives', null, { timeout: 8000 });

    const tWarm = performance.now();
    await page.evaluate((href) => {
      const a = document.createElement('a');
      a.href = href;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, firstPostHref);
    await page.waitForFunction(() => document.body?.dataset?.appId === 'reader', null, { timeout: 8000 });
    readerWarmMs = Math.round(performance.now() - tWarm);
  }

  // Return to desktop Home and verify no leaked window errors
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = '/';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  await page.waitForFunction(() => window.location.pathname === '/', null, { timeout: 8000 });

  assert.deepEqual(pageErrors, [], `Desktop live verification had page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(internalConsoleErrors, [], `Desktop live verification had internal console errors: ${internalConsoleErrors.join('; ')}`);
  assert.equal(manifestFetches.length, 0, 'Swup navigation must never fetch asset-manifest.json');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await context.close();

  // 2. Mobile 390x844 + prefers-reduced-motion: reduce verification
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    isMobile: true,
    hasTouch: true
  });
  const mobilePage = await mobileCtx.newPage();
  const mobileErrors = [];
  mobilePage.on('pageerror', (err) => mobileErrors.push(err.message));
  await mobilePage.goto(withPreviewParam('/archives'), { waitUntil: 'domcontentloaded' });
  await mobilePage.waitForFunction(() => Boolean(window.__THEME_ALPINE_STARTED__), null, { timeout: 10000 });
  const mobileNoOverflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  assert.equal(mobileNoOverflow, true, 'Mobile 390x844 /archives must not overflow horizontally');
  assert.deepEqual(mobileErrors, [], `Mobile reduced-motion verification had page errors: ${mobileErrors.join('; ')}`);
  await mobileCtx.close();

  console.log(JSON.stringify({
    status: 'PASS',
    auditedRoutes: Object.keys(routeTimings).length,
    skippedRoutes,
    routeTimings,
    readerColdMs,
    readerWarmMs,
    manifestFetches: manifestFetches.length,
    refractionReady: coldStart.refractionReady,
    mobileNoOverflow
  }, null, 2));
} finally {
  await browser.close();
}
