import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { readLiveBuildContext } from './lib/live-build-context.mjs';
const base = process.env.SMOKE_BASE_URL || 'http://localhost:8090';
const evidenceDir = process.env.NAVIGATION_EVIDENCE_DIR || 'output/verification/swup-navigation-live';
const evidencePath = `${evidenceDir}/readiness-results.json`;
const records = [];
function deferred() { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; }
async function openReadyPage(browser) {
  const page = await browser.newPage();
  await page.goto(new URL('/links', base).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => typeof window.__SKY_NAVIGATE__ === 'function' &&
    window.pjax === undefined && document.body.dataset.appId === 'links');
  await page.evaluate(() => {
    window.__navigationReadinessProbe = { events: [] };
    const events = window.__navigationReadinessProbe.events;
    document.addEventListener('sky:visit:start', (event) => { const { fromUrl, toUrl, scope, trigger } = event.detail || {}; events.push({ type: 'start', fromUrl, toUrl, scope, trigger }); });
    document.addEventListener('sky:visit:ready', (event) => {
      const { toUrl, appId, scope, pageMode, windowVariant } = event.detail || {};
      const frame = document.getElementById('window-frame-root');
      events.push({
        type: 'ready', toUrl,
        appId, scope, pageMode, windowVariant, observed: {
          location: window.location.href, bodyAppId: document.body.dataset.appId || '', bodyPageApp: document.body.dataset.pageApp || '', framePresent: Boolean(frame?.isConnected),
          legacyPjaxDefined: typeof window.pjax !== 'undefined'
        }
      });
    });
    document.addEventListener('sky:visit:end', (event) => {
      const { toUrl, appId, scope } = event.detail || {};
      events.push({
        type: 'end', toUrl, appId, scope,
        swupBusy: document.documentElement.hasAttribute('data-swup-busy')
      });
    });
    document.addEventListener('sky:visit:abort', (event) => { events.push({ type: 'abort', ...(event.detail || {}) }); });
  });
  return page;
}
async function gateHtml(page, pathname) {
  const arrived = deferred();
  const released = deferred();
  const requests = [];
  await page.route(new URL(pathname, base).href, async (route) => {
    if (route.request().resourceType() === 'document') {
      await route.continue();
      return;
    }
    requests.push({ url: route.request().url(), type: route.request().resourceType() });
    arrived.resolve();
    await released.promise;
    try {
      await route.continue();
    }
    catch { }
  });
  return { arrived: arrived.promise, release: released.resolve, requests };
}
const browser = await chromium.launch();
try {
  for (const { name, expectedScope, target, finalUrl } of [{ name: 'cross-window ready', expectedScope: 'window', target: '/archives', finalUrl: '/archives' },
  { name: 'same-window content ready', expectedScope: 'content', target: '/links?group=tools', finalUrl: '/links' }]) {
    const page = await openReadyPage(browser);
    const gate = await gateHtml(page, target);
    try {
      await page.evaluate((t) => { const a = document.createElement('a'); a.href = t; document.body.append(a); a.click(); a.remove(); }, target);
      await gate.arrived;
      gate.release();
      await page.waitForFunction(() => window.__navigationReadinessProbe.events.filter((e) => e.type === 'end').length >= 1);
      const events = await page.evaluate(() => window.__navigationReadinessProbe.events);
      records.push({ name, requests: gate.requests, events });
      const starts = events.filter((e) => e.type === 'start');
      const readies = events.filter((e) => e.type === 'ready');
      const ends = events.filter((e) => e.type === 'end');
      assert.equal(starts.length, 1);
      assert.equal(readies.length, 1);
      assert.equal(ends.length, 1);
      assert.ok(events.indexOf(readies[0]) < events.indexOf(ends[0]), 'sky:visit:ready must precede sky:visit:end');
      assert.equal(readies[0].scope, expectedScope);
      assert.equal(readies[0].observed.location.startsWith(new URL(finalUrl, base).href), true);
      assert.equal(readies[0].appId, readies[0].observed.bodyAppId);
      assert.equal(readies[0].appId, readies[0].observed.bodyPageApp);
      assert.equal(readies[0].observed.framePresent, true);
      assert.equal(readies[0].observed.legacyPjaxDefined, false);
      assert.equal(ends[0].swupBusy, false);
    }
    finally {
      gate.release();
      await page.close();
    }
  }
  {
    const page = await openReadyPage(browser);
    const oldGate = await gateHtml(page, '/archives');
    const newGate = await gateHtml(page, '/categories');
    try {
      await page.evaluate(() => { void window.__SKY_NAVIGATE__('/archives'); });
      await oldGate.arrived;
      await page.evaluate(() => { void window.__SKY_NAVIGATE__('/categories'); });
      await newGate.arrived;
      newGate.release();
      await page.waitForFunction(() => location.pathname === '/categories' &&
        document.body.dataset.appId === 'explorer-categories' && !document.documentElement.hasAttribute('data-swup-busy'));
      oldGate.release();
      const events = await page.evaluate(() => window.__navigationReadinessProbe.events);
      records.push({ name: 'rapid click concurrency preemption', events });
      assert.equal(events.filter((e) => e.type === 'abort').length >= 1, true, 'superseded visit must abort');
      assert.equal(events.filter((e) => e.type === 'ready').length, 1, 'only latest visit emits ready');
      assert.equal(events.find((e) => e.type === 'ready')?.appId, 'explorer-categories');
    }
    finally {
      newGate.release();
      oldGate.release();
      await page.close();
    }
  }
  const context = await readLiveBuildContext(base);
  await fs.mkdir(evidenceDir, { recursive: true });
  await fs.writeFile(evidencePath, JSON.stringify({ context, records }, null, 2) + '\n');
  console.log(`Pure Swup 4 navigation readiness contract passed: ${records.length} scenarios`);
}
finally {
  await browser.close();
}
