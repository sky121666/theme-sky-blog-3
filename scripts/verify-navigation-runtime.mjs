import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { readLiveBuildContext } from './lib/live-build-context.mjs';
const base = process.env.SMOKE_BASE_URL || 'http://localhost:8090';
const evidenceDir = process.env.NAVIGATION_EVIDENCE_DIR || 'output/verification/swup-navigation-live';
const browser = await chromium.launch();
const scenarios = [];
async function ready(page) {
  await page.goto(new URL('/links', base).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => typeof window.__SKY_NAVIGATE__ === 'function' && typeof window.__SKY_REGISTER_GUARD__ === 'function' && window.pjax === undefined &&
    window.Alpine?.store('themeSettings') && document.body.dataset.appId === 'links');
}
try {
  {
    const page = await browser.newPage();
    await ready(page);
    await page.evaluate(() => {
      window.__navigationGuardProbe = { votes: 0, starts: 0 };
      window.__SKY_REGISTER_GUARD__(() => {
        window.__navigationGuardProbe.votes += 1;
        return false;
      });
      document.addEventListener('sky:visit:start', () => { window.__navigationGuardProbe.starts += 1; });
      const link = document.createElement('a');
      link.id = 'navigation-guard-probe';
      link.href = '/links?group=tools';
      link.textContent = 'guard fixture';
      link.style.cssText = 'position:fixed;top:80px;left:20px;z-index:2147483647;background:white;padding:10px';
      document.body.append(link);
    });
    await page.click('#navigation-guard-probe');
    const result = await page.evaluate(() => ({ ...window.__navigationGuardProbe, url: location.pathname + location.search }));
    assert.equal(result.votes, 1, 'click must consult leave guards once');
    assert.equal(result.starts, 0, 'veto must not start Swup visit');
    assert.equal(result.url, '/links', 'veto must preserve current URL');
    scenarios.push('same-variant leave-guard veto');
    await page.close();
  }
  {
    const dirty = await browser.newPage();
    await ready(dirty);
    let dialogs = 0;
    dirty.on('dialog', async (dialog) => { dialogs += 1; await dialog.accept(); });
    const dual = await dirty.evaluate(async () => {
      const desktop = Alpine.$data(document.querySelector('.desktop-surface'));
      desktop.serverLayoutMutationVersion = desktop.serverLayoutSavedMutationVersion + 1;
      let secondGuardVotes = 0;
      window.__SKY_REGISTER_GUARD__(() => {
        secondGuardVotes += 1;
        return false;
      });
      const result = await window.__SKY_NAVIGATE__('/archives');
      return {
        result, secondGuardVotes, desktopDirty: desktop.serverLayoutMutationVersion !== desktop.serverLayoutSavedMutationVersion,
        url: location.pathname
      };
    });
    assert.equal(dialogs, 1, 'desktop layout guard must prompt');
    assert.equal(dual.secondGuardVotes, 1, 'second guard must also vote');
    assert.equal(dual.result, false);
    assert.equal(dual.desktopDirty, true, 'later veto must retain earlier desktop draft');
    assert.equal(dual.url, '/links');
    scenarios.push('multi-guard voting: allow then veto preserves desktop draft');
    await dirty.close();
  }
  {
    const hiddenWindow = await browser.newPage();
    await ready(hiddenWindow);
    await hiddenWindow.evaluate(() => {
      Alpine.store('windowManager').showDesktop();
      window.__revealDone = false;
      document.addEventListener('sky:visit:ready', () => {
        window.__revealDone = true;
      });
      const link = document.createElement('a');
      link.href = '/archives';
      document.body.append(link);
      link.click();
      link.remove();
    });
    await hiddenWindow.waitForFunction(() => window.__revealDone);
    assert.equal(await hiddenWindow.evaluate(() => Alpine.store('windowManager').show), true, 'Swup navigation from desktop must reveal the resulting window');
    scenarios.push('desktop Swup navigation reveals hidden window');
    await hiddenWindow.close();
  }
  {
    const historyPage = await browser.newPage();
    await ready(historyPage);
    await historyPage.evaluate(() => {
      window.__historyReady = false;
      document.addEventListener('sky:visit:ready', () => { window.__historyReady = true; });
      void window.__SKY_NAVIGATE__('/archives');
    });
    await historyPage.waitForFunction(() => window.__historyReady && location.pathname === '/archives');
    await historyPage.evaluate(() => {
      window.__historyEvents = [];
      document.addEventListener('sky:visit:ready', (e) => window.__historyEvents.push(e.detail));
      history.back();
    });
    await historyPage.waitForFunction(() => window.__historyEvents.length >= 1 && location.pathname === '/links' && document.body.dataset.appId === 'links');
    await historyPage.evaluate(() => { window.__historyEvents = []; history.forward(); });
    await historyPage.waitForFunction(() => window.__historyEvents.length >= 1 && location.pathname === '/archives' && document.body.dataset.appId === 'explorer-archives');
    scenarios.push('history back and forward match DOM via Pure Swup 4');
    const source = await historyPage.evaluate(() => {
      const snap = { url: location.href };
      window.__popstateVotes = 0;
      window.__historyFrame = document.getElementById('window-frame-root');
      window.__SKY_REGISTER_GUARD__(() => { window.__popstateVotes += 1; return false; });
      history.back();
      return snap;
    });
    await historyPage.waitForFunction((expectedUrl) => window.__popstateVotes === 1 && location.href === expectedUrl, source.url);
    assert.equal(await historyPage.evaluate(() => window.__historyFrame === document.getElementById('window-frame-root')), true);
    scenarios.push('popstate veto rolls back to committed source entry');
    await historyPage.close();
  }
  {
    const offline = await browser.newPage();
    await ready(offline);
    await offline.route(new URL('/archives', base).href, (route) => route.abort('failed'));
    const outcome = await offline.evaluate(async () => {
      const beforeFrame = document.getElementById('window-frame-root');
      const ok = await window.__SKY_NAVIGATE__('/archives');
      return {
        ok, sameFrame: beforeFrame === document.getElementById('window-frame-root'),
        url: location.pathname + location.search, busy: document.documentElement.hasAttribute('data-swup-busy')
      };
    });
    assert.deepEqual(outcome, { ok: false, sameFrame: true, url: '/links', busy: false });
    scenarios.push('network failure retains current frame and clears busy state');
    await offline.close();
  }
  const context = await readLiveBuildContext(base);
  await fs.mkdir(evidenceDir, { recursive: true });
  await fs.writeFile(`${evidenceDir}/runtime-results.json`, JSON.stringify({ context, scenarios }, null, 2) + '\n');
  console.log(`live Pure Swup 4 navigation admission passed: ${scenarios.length} cases`);
}
finally {
  await browser.close();
}
