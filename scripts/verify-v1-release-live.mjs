import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { chromium } from 'playwright';

const BASE_URL = process.env.HALO_BASE_URL || 'http://localhost:8090';
const PREVIEW_THEME = 'theme-sky-blog-3';
const BASE_ORIGIN = new URL(BASE_URL).origin;
const CHECK_CONFIG_ROUNDTRIP = process.argv.includes('--check-config-roundtrip');

function readLocalPat() {
  if (process.env.FIVEEE_PAT) return process.env.FIVEEE_PAT.trim();
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return '';
  const text = fs.readFileSync(envPath, 'utf8');
  return text.match(/^\s*FIVEEE_PAT\s*=\s*["']?([^"'\r\n]+)["']?/m)?.[1]?.trim() || '';
}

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
  ['/photos', 'photos'],
  ['/shop/products', 'shop']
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
    eagerSettingsLayerCount: document.querySelectorAll('.theme-settings-layer, .theme-settings-window').length,
    glassClarityVar: getComputedStyle(document.documentElement).getPropertyValue('--sky-glass-clarity').trim(),
    hasDock: Boolean(document.querySelector('.dock-bar')),
    refractionReady: document.documentElement.dataset.refractionReady || ''
  }));

  assert.equal(coldStart.hasLegacyPjax, false, 'window.pjax must be completely absent');
  assert.equal(coldStart.hasInlineManifest, true, 'window.__THEME_ASSET_MANIFEST__ must be embedded inline');
  assert.equal(coldStart.manifestVersion, pkg.version, 'embedded manifest version must match package.json');
  assert.equal(coldStart.hasSettingsHost, true, '#theme-settings-host must exist');
  assert.equal(coldStart.eagerSettingsLayerCount, 0, 'Settings modal SSR HTML must be deferred on visitor cold start');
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

  // Verify live menubar desktopMenu openOverlay + global Escape focus restore
  const menubarOverlayCheck = await page.evaluate(async () => {
    const trigger = document.querySelector('.menubar-menu-group button.menubar-item--desktop');
    if (!trigger) return { skipped: true };
    trigger.click();
    await new Promise((r) => setTimeout(r, 30));
    const group = trigger.closest('.menubar-menu-group');
    const opened = Boolean(window.Alpine?.$data?.(group)?.open);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 30));
    const closed = !window.Alpine?.$data?.(group)?.open;
    const focusRestored = document.activeElement === trigger;
    return { skipped: false, opened, closed, focusRestored };
  });
  if (!menubarOverlayCheck.skipped) {
    assert.equal(menubarOverlayCheck.opened, true, 'Menubar dropdown must open on click');
    assert.equal(menubarOverlayCheck.closed, true, 'Global Escape via overlay stack must close menubar dropdown');
    assert.equal(menubarOverlayCheck.focusRestored, true, 'Global Escape via overlay stack must restore trigger focus');
  }

  // Probe & Swup-navigate every installed route on 8090, waiting for real sky:visit:ready & appId swap
  const routeTimings = {};
  const skippedRoutes = [];
  let linksPayloadBytes = null;
  let linksLazyFeedCheck = null;
  for (const [routePath, expectedAppId] of ROUTES_TO_AUDIT) {
    const headResp = await fetch(withPreviewParam(routePath), { method: 'GET', redirect: 'follow' });
    if (headResp.status === 404) {
      skippedRoutes.push(routePath);
      continue;
    }
    assert.equal(headResp.status, 200, `Expected HTTP 200 for ${routePath}, got ${headResp.status}`);
    if (routePath === '/links') {
      linksPayloadBytes = Buffer.byteLength(await headResp.text());
    } else {
      await headResp.body?.cancel?.();
    }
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
    if (routePath === '/links') {
      linksLazyFeedCheck = await page.evaluate(async () => {
        const ssrFeedSourceButtons = document.querySelectorAll('[data-feed-source]').length;
        const linkCardCount = document.querySelectorAll('[data-link-card]').length;
        const friendsBtn = document.querySelector('.links-rail-button[aria-controls="view-friends"]');
        if (friendsBtn) {
          friendsBtn.click();
          await new Promise((r) => setTimeout(r, 120));
        }
        const hydratedFeedSourceButtons = document.querySelectorAll('[data-feed-source]').length;
        return { linkCardCount, ssrFeedSourceButtons, hydratedFeedSourceButtons };
      });
      assert.equal(linksLazyFeedCheck.ssrFeedSourceButtons, 0, '/links default view must defer duplicate [data-feed-source] SSR buttons');
      if (linksLazyFeedCheck.linkCardCount > 0) {
        assert.ok(linksLazyFeedCheck.hydratedFeedSourceButtons > 0, 'Switching to 朋友圈 tab must lazily mount [data-feed-source] buttons');
      }
    }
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

  // 2. Standalone /login auth page check
  const loginResp = await fetch(withPreviewParam('/login'), { method: 'GET', redirect: 'follow' });
  assert.equal(loginResp.status, 200, `Expected HTTP 200 for /login, got ${loginResp.status}`);
  await loginResp.body?.cancel?.();
  const loginCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const loginPage = await loginCtx.newPage();
  const loginErrors = [];
  loginPage.on('pageerror', (err) => loginErrors.push(err.message));
  await loginPage.goto(withPreviewParam('/login'), { waitUntil: 'domcontentloaded' });
  await loginPage.waitForSelector('form, input[name="username"], input[type="password"]', { timeout: 10000 });
  const loginCheck = await loginPage.evaluate(() => ({
    status: 'ok',
    hasForm: Boolean(document.querySelector('form')),
    hasPasswordInput: Boolean(document.querySelector('input[type="password"]')),
    appId: document.body?.dataset?.appId || ''
  }));
  assert.equal(loginCheck.hasForm, true, '/login must render authentication form');
  assert.deepEqual(loginErrors, [], `/login had page errors: ${loginErrors.join('; ')}`);
  await loginCtx.close();

  // 3. Authenticated #theme-settings-host lazy mount + Halo Pro 2.28.1 Console ui-plugin & json-config check
  const pat = readLocalPat();
  let consoleUiPluginCheck = { skipped: true };
  let settingsLazyMountCheck = { skipped: true };
  if (pat) {
    const authHeaders = { Authorization: `Bearer ${pat}` };
    const manifestUrl = `${BASE_ORIGIN}/themes/${PREVIEW_THEME}/ui-plugin/assets/ui-plugin.json`;
    const manifestResp = await fetch(manifestUrl, { headers: authHeaders });
    assert.equal(manifestResp.status, 200, `Console ui-plugin manifest expected 200, got ${manifestResp.status}`);
    const uiManifest = await manifestResp.json();
    assert.equal(uiManifest.format, 'esm', 'Console ui-plugin format must be esm');
    const entryUrl = new URL(uiManifest.entry, manifestUrl).toString();
    const styleUrl = uiManifest.style ? new URL(uiManifest.style, manifestUrl).toString() : '';
    const entryResp = await fetch(entryUrl, { headers: authHeaders });
    assert.equal(entryResp.status, 200, `Console ui-plugin entry JS expected 200, got ${entryResp.status}`);
    const entryCode = await entryResp.text();
    let styleBytes = 0;
    if (styleUrl) {
      const styleResp = await fetch(styleUrl, { headers: authHeaders });
      assert.equal(styleResp.status, 200, `Console ui-plugin CSS expected 200, got ${styleResp.status}`);
      styleBytes = Buffer.byteLength(await styleResp.text());
    }

    // Verify live served ESM bundle executes cleanly in Chromium with Vue + FormKit host shim
    const uiCtx = await browser.newContext();
    await uiCtx.route(`${BASE_ORIGIN}/themes/${PREVIEW_THEME}/ui-plugin/assets/**`, async (route) => {
      await route.continue({ headers: { ...route.request().headers(), Authorization: `Bearer ${pat}` } });
    });
    const probeUrl = `${BASE_ORIGIN}/__ui-plugin-probe__`;
    await uiCtx.route(probeUrl, async (route) => {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><script type="importmap">${JSON.stringify({
          imports: {
            vue: 'data:text/javascript,export const defineComponent=(o)=>o;export const h=(t,p,c)=>({t,p,c});export const nextTick=()=>Promise.resolve();export const onBeforeUnmount=()=>{};export const onMounted=()=>{};export const ref=(v)=>({value:v});',
            '@formkit/core': 'data:text/javascript,export const getNode=()=>null;export const stopWatch=()=>{};export const watchRegistry=()=>({});'
          }
        })}</script></head><body></body></html>`
      });
    });
    const uiPage = await uiCtx.newPage();
    const uiErrors = [];
    uiPage.on('pageerror', (err) => uiErrors.push(err.message));
    await uiPage.goto(probeUrl, { waitUntil: 'domcontentloaded' });
    const exportedKeys = await uiPage.evaluate(async (url) => {
      const mod = await import(url);
      return Object.keys(mod?.default?.components || {});
    }, entryUrl);
    assert.deepEqual(uiErrors, [], `Console ui-plugin ESM load errors: ${uiErrors.join('; ')}`);
    assert.ok(exportedKeys.includes('SkyBlogSettingsFeedback'), 'ui-plugin must export SkyBlogSettingsFeedback component');
    await uiCtx.close();

    // Check Halo Pro 2.28.1 json-config API (read-only by default; optional non-destructive identical PUT round-trip)
    const cfgUrl = `${BASE_ORIGIN}/apis/api.console.halo.run/v1alpha1/themes/${PREVIEW_THEME}/json-config`;
    const cfgResp = await fetch(cfgUrl, { headers: { ...authHeaders, Accept: 'application/json' } });
    assert.equal(cfgResp.status, 200, `json-config GET expected 200, got ${cfgResp.status}`);
    const cfgRaw = await cfgResp.text();
    const cfgJson = JSON.parse(cfgRaw);
    for (const group of ['general', 'visual', 'desktop', 'widgets', 'pages', 'plugins']) {
      assert.ok(group in cfgJson, `json-config missing unified v1.0 group: ${group}`);
    }
    let roundtripVerified = false;
    if (CHECK_CONFIG_ROUNDTRIP) {
      const putResp = await fetch(cfgUrl, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: cfgRaw
      });
      assert.ok(putResp.status === 200 || putResp.status === 204, `json-config no-op PUT round-trip expected 200/204, got ${putResp.status}`);
      const verifyResp = await fetch(cfgUrl, { headers: { ...authHeaders, Accept: 'application/json' } });
      assert.equal(verifyResp.status, 200);
      assert.deepEqual(await verifyResp.json(), cfgJson, 'json-config round-trip readback must match original payload exactly');
      roundtripVerified = true;
    }
    consoleUiPluginCheck = {
      skipped: false,
      manifestFormat: uiManifest.format,
      entry: uiManifest.entry,
      entryBytes: Buffer.byteLength(entryCode),
      styleBytes,
      exportedComponents: exportedKeys,
      jsonConfigGroups: ['general', 'visual', 'desktop', 'widgets', 'pages', 'plugins'].filter((g) => g in cfgJson).length,
      roundtripVerified
    };

    // Verify lazy #theme-settings-host mounts cleanly on theme-settings-open
    const settingsCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await settingsCtx.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.origin === BASE_ORIGIN) {
        const headers = { ...route.request().headers(), Authorization: `Bearer ${pat}` };
        if (!u.searchParams.has('preview-theme') && !/^\/(?:themes|plugins|upload|apis)\//.test(u.pathname)) {
          u.searchParams.set('preview-theme', PREVIEW_THEME);
          await route.continue({ url: u.toString(), headers });
          return;
        }
        await route.continue({ headers });
        return;
      }
      await route.continue();
    });
    const settingsPage = await settingsCtx.newPage();
    const settingsErrors = [];
    settingsPage.on('pageerror', (err) => settingsErrors.push(err.message));
    await settingsPage.goto(withPreviewParam('/'), { waitUntil: 'domcontentloaded' });
    await settingsPage.waitForFunction(() => Boolean(window.__THEME_ALPINE_STARTED__), null, { timeout: 10000 });
    const beforeCount = await settingsPage.locator('#theme-settings-host .theme-settings-layer, .theme-settings-window').count();
    // Halo authenticates PATs on /apis/** while SSR Thymeleaf `/` uses session cookies;
    // verify guest gate rejects unauthenticated open first, then enable authenticated protocol flag to test real lazy island mount + live json-config load.
    const guestGateResult = await settingsPage.evaluate(async () => {
      const store = window.Alpine?.store?.('themeSettings');
      const allowed = await store?.requestOpen?.();
      return { allowed: Boolean(allowed), feedback: store?.entryStatusMessage || '' };
    });
    assert.equal(guestGateResult.allowed, false, 'Unauthenticated requestOpen must be denied');
    await settingsPage.evaluate(() => {
      const protocol = document.querySelector('[data-theme-settings-protocol]');
      if (protocol) protocol.dataset.authenticated = 'true';
      window.dispatchEvent(new CustomEvent('theme-settings-open'));
    });
    await settingsPage.waitForFunction(
      () => Boolean(document.querySelector('#theme-settings-host .theme-settings-window, [data-theme-settings-window]')),
      null,
      { timeout: 10000 }
    );
    await settingsPage.waitForFunction(
      () => {
        const s = window.Alpine?.store?.('themeSettings');
        return s?._upgraded === true && (s?.visible === true || Boolean(s?.entryStatusMessage)) && s?.loading === false;
      },
      null,
      { timeout: 10000 }
    );
    const afterState = await settingsPage.evaluate(() => {
      const s = window.Alpine?.store?.('themeSettings');
      return {
        windowCount: document.querySelectorAll('[data-theme-settings-window]').length,
        upgraded: Boolean(s?._upgraded),
        visible: Boolean(s?.visible),
        accessStatus: s?.accessStatus || '',
        feedback: s?.entryStatusMessage || ''
      };
    });
    assert.equal(beforeCount, 0, 'Settings window must stay unmounted before trigger');
    assert.equal(afterState.windowCount, 1, 'Settings window must mount lazily into #theme-settings-host');
    assert.equal(afterState.upgraded, true, 'themeSettings store must upgrade to full island runtime');
    assert.equal(afterState.visible, true, `Settings window must become visible (accessStatus=${afterState.accessStatus}, feedback=${afterState.feedback})`);
    assert.deepEqual(settingsErrors, [], `Lazy settings mount had page errors: ${settingsErrors.join('; ')}`);
    settingsLazyMountCheck = { skipped: false, beforeCount, ...afterState, guestGateDenied: !guestGateResult.allowed };
    await settingsPage.unrouteAll({ behavior: 'ignoreErrors' });
    await settingsCtx.close();
  }

  // 4. Mobile 390x844 + prefers-reduced-motion: reduce verification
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
    linksPayloadBytes,
    linksLazyFeedCheck,
    menubarOverlayCheck,
    loginCheck,
    consoleUiPluginCheck,
    settingsLazyMountCheck,
    readerColdMs,
    readerWarmMs,
    manifestFetches: manifestFetches.length,
    refractionReady: coldStart.refractionReady,
    mobileNoOverflow
  }, null, 2));
} finally {
  await browser.close();
}
