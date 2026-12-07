import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { readLiveBuildContext } from './lib/live-build-context.mjs';
const base = process.env.SMOKE_BASE_URL || 'http://localhost:8090';
const evidenceDir = process.env.NAVIGATION_EVIDENCE_DIR || 'output/verification/swup-navigation-live';
const targetUrl = new URL('/archives', base).href;
const fixtures = [{
  name: 'malformed response without shell',
  transform: () => '<!doctype html><html><head></head><body>broken response</body></html>'
}, {
  name: 'missing frame', transform: (html) => {
    assert.match(html, /id="window-frame-root"/, 'live response must contain the expected frame');
    return html.replace('id="window-frame-root"', 'id="missing-window-frame-root"');
  }
}, { name: 'auth page response', transform: () => '<!doctype html><html><head><title>Login</title></head><body data-page-mode="auth" data-app-id="auth"><main>Login</main></body></html>' }];
const browser = await chromium.launch();
try {
  for (const fixture of fixtures) {
    const page = await browser.newPage();
    const dialogs = [];
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.type()); if (dialog.type() === 'beforeunload')
        await dialog.dismiss();
      else
        await dialog.accept();
    });
    try {
      await page.goto(new URL('/links', base).href, { waitUntil: 'commit' });
      await page.waitForFunction(() => typeof window.__SKY_NAVIGATE__ === 'function' && window.pjax === undefined && document.body.dataset.appId === 'links');
      let responseInjected = false;
      await page.route(targetUrl, async (route) => {
        if (route.request().resourceType() === 'document') {
          await route.continue();
          return;
        }
        const response = await route.fetch();
        const html = await response.text();
        responseInjected = true;
        await route.fulfill({ response, body: fixture.transform(html) });
      });
      await page.evaluate(() => {
        window.__navigationResponseProbe = { frame: document.getElementById('window-frame-root'), aborts: [], ready: 0, beforeUnload: 0 };
        document.addEventListener('sky:visit:abort', (event) => {
          window.__navigationResponseProbe.aborts.push(event.detail);
        });
        document.addEventListener('sky:visit:ready', () => { window.__navigationResponseProbe.ready += 1; });
        window.addEventListener('beforeunload', (event) => {
          window.__navigationResponseProbe.beforeUnload += 1;
          event.preventDefault();
          event.returnValue = '';
        });
        const trigger = document.createElement('button');
        trigger.id = 'navigation-response-trigger';
        trigger.textContent = 'Navigate';
        trigger.style.cssText = 'position:fixed;top:60px;left:20px;z-index:2147483647';
        trigger.addEventListener('click', () => { void window.__SKY_NAVIGATE__('/archives'); });
        document.body.append(trigger);
      });
      await page.click('#navigation-response-trigger');
      await page.waitForFunction(() => window.__navigationResponseProbe?.aborts.length > 0);
      await page.waitForTimeout(200);
      const actual = await page.evaluate(() => ({
        url: window.location.pathname + window.location.search, appId: document.body.dataset.appId,
        sameFrame: window.__navigationResponseProbe.frame === document.getElementById('window-frame-root'), ready: window.__navigationResponseProbe.ready, beforeUnload: window.__navigationResponseProbe.beforeUnload,
        abortedToNative: window.__navigationResponseProbe.aborts.map((d) => d.abortedToNative)
      }));
      assert.equal(responseInjected, true, `${fixture.name}: Swup response fixture must be used`);
      assert.deepEqual(actual.abortedToNative, [true], `${fixture.name}: invalid/auth shell must abort to native handoff`);
      assert.equal(actual.ready, 0, `${fixture.name}: native handoff must not emit sky:visit:ready`);
      assert.ok(actual.beforeUnload > 0, `${fixture.name}: browser must attempt native navigation`);
      assert.ok(dialogs.includes('beforeunload'), `${fixture.name}: external beforeunload veto must be exercised`);
      assert.equal(actual.url, '/links', `${fixture.name}: veto must retain the source URL`);
      assert.equal(actual.appId, 'links', `${fixture.name}: veto must retain the source app`);
      assert.equal(actual.sameFrame, true, `${fixture.name}: veto must retain the source frame`);
    }
    finally {
      await page.close();
    }
  }
  const context = await readLiveBuildContext(base);
  await fs.mkdir(evidenceDir, { recursive: true });
  await fs.writeFile(`${evidenceDir}/response-results.json`, JSON.stringify({ context, cases: fixtures.map(({ name }) => name) }, null, 2) + '\n');
  console.log(`Pure Swup 4 navigation response handoff passed: ${fixtures.length} malformed/auth shell cases`);
}
finally {
  await browser.close();
}
