import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readCssBundleSync } from './lib/read-css-bundle.mjs';
const root = new URL('../', import.meta.url);
const read = (name) => fs.readFile(new URL(name, root), 'utf8');
const moduleUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const [interactions, navClient, deadline, permalink, pageUrl, utils] = await Promise.all([read('src/apps/moments/interactions.js'), read('src/core/navigation/client.js'),
read('src/shared/request-deadline.js'), read('src/shared/comment-permalink.js'), read('src/shared/comment-page-url.js'), read('src/shared/utils.js')]);
const styles = readCssBundleSync(new URL('src/apps/moments/styles/moment.css', root));
const source = interactions
  .replace("from '../../core/navigation/client.js'", `from '${moduleUrl(navClient)}'`)
  .replace("from '../../shared/request-deadline.js'", `from '${moduleUrl(deadline)}'`)
  .replace("from '../../shared/utils.js'", `from '${moduleUrl(utils)}'`)
  .replace("from '../../shared/comment-permalink.js'", `from '${moduleUrl(permalink.replace("from './comment-page-url.js'", `from '${moduleUrl(pageUrl)}'`))}'`);
const browser = await chromium.launch({ headless: true });
const failures = [];
let passed = 0;
async function fixture({ single = false, width = 1100 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const request = route.request();
    assert.equal(request.method(), 'GET', 'photo fixture must never write HTTP state');
    if (request.isNavigationRequest())
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Moments modal fixture</title>' });
    if (new URL(request.url()).pathname.endsWith('.svg'))
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="blue"/></svg>' });
    if (new URL(request.url()).pathname.endsWith('.mp4'))
      return route.fulfill({ status: 204, body: '' });
    throw new Error(`Unexpected fixture request: ${request.url()}`);
  });
  await page.goto('http://moments-photo.test/');
  await page.setContent(`
    <button id="outside">页面背景按钮</button>
    <div id="shell"><nav id="shell-nav"><a href="#background">背景链接</a></nav>
      <div id="window-parent"><section class="moments-window">
        <div id="window-toolbar" aria-hidden="false"><button>窗口背景按钮</button></div>
        <main data-app-root="moments"><div class="moments-feed-list"><div class="moment-feed-gallery">
          <div id="photo-a" role="button" tabindex="0" data-moment-photo data-moment-photo-url="/a.svg"><img src="/a.svg" alt="图片 A"></div>
          ${single ? '' : '<div id="photo-b" role="button" tabindex="0" data-moment-photo data-moment-photo-url="/b.svg" data-moment-photo-live-url="/live.mp4"><img src="/b.svg" alt="实况图片 B"></div>'}
        </div><button id="background">列表背景按钮</button></div></main>
        <div id="authored-hidden" aria-hidden="true">已有隐藏语义</div>
        <div id="authored-inert" inert="retained" aria-hidden="false"><button>原来禁用的背景</button></div>
      </section><aside id="window-sibling"><button>旁边窗口按钮</button></aside></div>
    </div><button id="destination">下一页焦点</button>
  `);
  await page.addStyleTag({ content: `${styles}\n[hidden] { display: none !important; } .moments-window { position: relative; width: min(800px, 100%); height: 600px; } [data-moment-photo] { display: inline-block; }` });
  await page.addScriptTag({ type: 'module', content: `${source}\nwindow.__setup = setupMomentInteractions; window.__cleanup = setupMomentInteractions(document);` });
  await page.waitForFunction(() => typeof window.__cleanup === 'function');
  return { page, errors };
}
async function active(page) { return page.evaluate(() => { const node = document.activeElement; return Array.from(node?.attributes || []).find((attribute) => /^data-photo-/.test(attribute.name))?.name || node?.id || node?.tagName; }); }
async function open(page, trigger = '#photo-a') {
  await page.locator(trigger).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.classList.contains('moment-photo-viewer-close'));
  assert.equal(await page.locator('.moment-photo-viewer').getAttribute('aria-modal'), 'true');
}
async function check(name, run, options) {
  const f = await fixture(options);
  try {
    await run(f.page);
    assert.deepEqual(f.errors, [], 'viewer must not produce browser runtime errors');
    passed += 1;
    console.log(`PASS ${name}`);
  }
  catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}: ${error.message}`);
  }
  finally {
    await f.page.close();
  }
}
try {
  await check('Enter focuses close; single static photo loops Tab and Shift+Tab inside visible controls', async (page) => {
    await open(page);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await active(page), 'data-photo-reset', 'Shift+Tab from close must wrap to the final visible control');
    await page.keyboard.press('Tab');
    assert.equal(await active(page), 'data-photo-close');
    for (const expected of ['data-photo-zoom-out', 'data-photo-zoom-in', 'data-photo-reset', 'data-photo-close']) {
      await page.keyboard.press('Tab');
      assert.equal(await active(page), expected, 'hidden previous/next/live controls must not receive Tab');
    }
  }, { single: true });
  await check('Tab uses currently enabled and visible controls, including conditional LivePhoto', async (page) => {
    await open(page);
    await page.evaluate(() => {
      document.querySelector('[data-photo-zoom-in]').disabled = true;
      document.querySelector('[data-photo-zoom-out]').style.display = 'none';
    });
    for (const expected of ['data-photo-prev', 'data-photo-next', 'data-photo-reset', 'data-photo-close']) {
      await page.keyboard.press('Tab');
      assert.equal(await active(page), expected);
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await active(page), 'data-photo-live-toggle', 'LivePhoto control enters the cycle only for a live image');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Tab');
    assert.equal(await active(page), 'data-photo-close', 'hiding the currently focused LivePhoto control must recover into the modal');
    await page.evaluate(() => document.querySelectorAll('.moment-photo-viewer button').forEach((button) => { button.hidden = true; }));
    await page.keyboard.press('Tab');
    assert.equal(await active(page), 'DIV', 'a modal without available controls keeps focus on the dialog');
    assert.equal(await page.evaluate(() => document.activeElement.matches('.moment-photo-viewer')), true);
  });
  await check('modal isolates every background branch and restores authored inert and aria-hidden exactly', async (page) => {
    await open(page);
    const ids = ['outside', 'shell-nav', 'window-sibling', 'window-toolbar', 'authored-hidden', 'authored-inert', 'destination'];
    const isolation = await page.evaluate((names) => names.map((name) => {
      const node = document.getElementById(name);
      return { id: name, inert: node.inert, hidden: node.getAttribute('aria-hidden') };
    }), ids);
    assert.deepEqual(isolation, ids.map((id) => ({ id, inert: true, hidden: 'true' })));
    assert.doesNotMatch(await page.locator('body').ariaSnapshot(), /背景链接|页面背景按钮|列表背景按钮/);
    await page.evaluate(() => document.querySelector('#background').focus());
    assert.equal(await active(page), 'data-photo-close', 'programmatic focus must not enter inert background');
    await page.keyboard.press('Escape');
    assert.equal(await active(page), 'photo-a');
    assert.deepEqual(await page.evaluate((names) => names.map((name) => {
      const node = document.getElementById(name);
      return { id: name, inert: node.getAttribute('inert'), hidden: node.getAttribute('aria-hidden') };
    }), ids), [{ id: 'outside', inert: null, hidden: null }, { id: 'shell-nav', inert: null, hidden: null },
    { id: 'window-sibling', inert: null, hidden: null }, { id: 'window-toolbar', inert: null, hidden: 'false' }, { id: 'authored-hidden', inert: null, hidden: 'true' },
    { id: 'authored-inert', inert: 'retained', hidden: 'false' }, { id: 'destination', inert: null, hidden: null }]);
    assert.match(await page.locator('body').ariaSnapshot(), /背景链接|页面背景按钮|列表背景按钮/);
  });
  await check('close button and Escape each restore their original image trigger on repeated opens', async (page) => {
    for (const [trigger, method] of [['#photo-a', 'button'], ['#photo-b', 'Escape'], ['#photo-a', 'Escape']]) {
      await open(page, trigger);
      if (method === 'button')
        await page.locator('.moment-photo-viewer-close').click();
      else
        await page.keyboard.press(method);
      assert.equal(await active(page), trigger.slice(1));
      assert.equal(await page.locator('.moment-photo-viewer').isHidden(), true);
    }
  });
  await check('page cleanup releases background without restoring stale trigger focus or leaving key handlers', async (page) => {
    await open(page);
    const triggerFocusCount = await page.evaluate(async () => {
      let focuses = 0;
      document.querySelector('#photo-a').addEventListener('focus', () => { focuses += 1; });
      window.__cleanup();
      document.querySelector('#destination').focus();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return focuses;
    });
    assert.equal(triggerFocusCount, 0, 'leaving Moments must not return focus to the previous page trigger');
    assert.equal(await active(page), 'destination', 'late focus work must not steal the new page focus');
    assert.equal(await page.locator('.moment-photo-viewer').count(), 0);
    assert.equal(await page.locator('#outside').getAttribute('inert'), null);
    assert.equal(await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))), true);
  });
  await check('existing image navigation, zoom, reset, LivePhoto and touch gestures remain functional', async (page) => {
    await open(page);
    await page.locator('[data-photo-zoom-in]').click();
    assert.equal(await page.locator('.moment-photo-viewer').getAttribute('data-scale'), '120');
    await page.locator('[data-photo-reset]').click();
    assert.equal(await page.locator('.moment-photo-viewer').getAttribute('data-scale'), '100');
    await page.locator('[data-photo-stage]').dispatchEvent('wheel', { deltaY: -20, clientX: 150, clientY: 150 });
    assert.equal(await page.locator('.moment-photo-viewer').getAttribute('data-scale'), '112');
    await page.locator('[data-photo-reset]').click();
    const stage = page.locator('[data-photo-stage]');
    await stage.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 250, clientY: 200, button: 0 });
    await stage.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 200, button: 0 });
    assert.equal(await page.locator('[data-photo-counter]').textContent(), '2 / 2');
    await page.locator('[data-photo-live-toggle]').click();
    assert.equal(await page.locator('[data-photo-live]').isVisible(), true);
    await page.locator('[data-photo-live-toggle]').click();
    assert.equal(await page.locator('[data-photo-live]').isHidden(), true);
    await stage.dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 150, button: 0 });
    await stage.dispatchEvent('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 150, button: 0 });
    await stage.dispatchEvent('pointermove', { pointerId: 3, pointerType: 'touch', clientX: 300, clientY: 150, button: 0 });
    assert.equal(await page.locator('.moment-photo-viewer').getAttribute('data-scale'), '200');
    await stage.dispatchEvent('pointerup', { pointerId: 3, pointerType: 'touch', clientX: 300, clientY: 150, button: 0 });
    await stage.dispatchEvent('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 150, button: 0 });
  }, { width: 390 });
  async function gesture(page, ...steps) {
    return page.evaluate(async (steps) => {
      const viewer = document.querySelector('.moment-photo-viewer');
      const stage = viewer.querySelector('[data-photo-stage]');
      const image = viewer.querySelector('[data-photo-image]');
      for (const [type, pointerId, x, y = 150] of steps) {
        if (type === 'frame') {
          await new Promise(requestAnimationFrame);
          continue;
        }
        if (type === 'blur' || type === 'pagehide') {
          window.dispatchEvent(new Event(type));
          continue;
        }
        const event = new PointerEvent(type, { pointerId, pointerType: 'touch', clientX: x ?? 0, clientY: y, bubbles: true });
        if (x === null)
          Object.defineProperty(event, 'clientX', { value: NaN });
        stage.dispatchEvent(event);
      }
      return {
        counter: viewer.querySelector('[data-photo-counter]').textContent,
        scale: viewer.dataset.scale,
        panning: [viewer, image, viewer.querySelector('[data-photo-live]')].some((node) => node.classList.contains('is-panning')),
        transform: image.style.transform
      };
    }, steps);
  }
  for (const reason of ['pointercancel', 'lostpointercapture', 'blur', 'pagehide']) {
    await check(reason + ' ends the entire gesture without navigation or stale releases', async (page) => {
      await open(page);
      const result = await gesture(page, ['pointerdown', 1, 230], [reason, 1, 40]);
      assert.equal(result.counter, '1 / 2');
      assert.equal(result.panning, false);
      const late = await gesture(page, ['pointermove', 1, 60], ['pointerup', 1, 40], ['frame']);
      assert.deepEqual(late, result);
      assert.equal((await gesture(page, ['pointerdown', 2, 230], ['pointerup', 2, 160])).counter, '2 / 2');
    });
  }
  await check('foreign and invalid pointers cannot take over or navigate', async (page) => {
    await open(page);
    const start = await gesture(page, ['pointerdown', 1, 200]);
    assert.deepEqual(await gesture(page, ['pointermove', 1, null], ['pointercancel', 3, 20], ['pointerup', 3, 20]), start);
    assert.equal((await gesture(page, ['pointerup', 1, null])).panning, false);
    assert.equal((await gesture(page, ['pointerdown', 4, null])).panning, false);
    assert.equal((await gesture(page, ['pointerup', 1, 20])).counter, '1 / 2');
  });
  await check('pinch handoff pans to the release point without swiping or seeding a tap', async (page) => {
    await open(page);
    const end = await gesture(page, ['pointerdown', 1, 200], ['pointerdown', 2, 300], ['pointerup', 2, 300],
      ['pointermove', 1, 170], ['pointermove', 1, 160], ['pointerup', 1, 100], ['frame']);
    assert.equal(end.counter, '1 / 2');
    assert.match(end.transform, /- 100px/);
    assert.equal(end.panning, false);
    const tap = await gesture(page, ['pointerdown', 3, 100], ['pointerdown', 4, 200], ['pointerup', 4, 200],
      ['pointerup', 3, 100], ['frame'], ['pointerdown', 5, 100], ['pointerup', 5, 100]);
    assert.equal(tap.scale, '100');
    assert.equal((await gesture(page, ['frame'], ['pointerdown', 6, 100], ['pointerup', 6, 100])).scale, '200');
  });
  await check('final pinch coordinates win and navigation clears pending movement', async (page) => {
    await open(page);
    const pinch = await gesture(page, ['pointerdown', 1, 100], ['pointerdown', 2, 200],
      ['pointermove', 2, 220], ['pointermove', 2, 240], ['pointerup', 2, 300], ['frame']);
    assert.equal(pinch.scale, '200');
    await page.keyboard.press('ArrowRight');
    const next = await gesture(page, ['pointerup', 1, 10], ['frame']);
    assert.equal(next.counter, '2 / 2');
    assert.equal(next.scale, '100');
    assert.equal(next.panning, false);
  });
  await check('pinch geometry is read once per paint and capture failure cannot strand a gesture', async (page) => {
    await open(page);
    await gesture(page, ['pointerdown', 1, 100], ['pointerdown', 2, 200]);
    const burst = await page.evaluate(async () => {
      const stage = document.querySelector('[data-photo-stage]');
      const original = stage.getBoundingClientRect;
      let reads = 0;
      stage.getBoundingClientRect = () => { reads++; return original.call(stage); };
      for (let clientX = 201; clientX <= 296; clientX++) {
        stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', clientX, clientY: 150 }));
      }
      const first = reads;
      await new Promise(requestAnimationFrame);
      stage.getBoundingClientRect = original;
      stage.hasPointerCapture = () => true;
      stage.releasePointerCapture = () => { throw new DOMException('gone', 'NotFoundError'); };
      return [first, reads, document.querySelector('.moment-photo-viewer').dataset.scale];
    });
    assert.deepEqual(burst, [1, 2, '196']);
    const end = await gesture(page, ['pointercancel', 2, 296], ['pointerup', 1, 20]);
    assert.equal(end.panning, false);
    assert.equal(end.counter, '1 / 2');
  });
  await check('close and reopen discard previous tap and pointer ownership', async (page) => {
    await open(page);
    await gesture(page, ['pointerdown', 1, 200], ['pointerup', 1, 200], ['pointerdown', 2, 200]);
    await page.keyboard.press('Escape');
    await open(page);
    const next = await gesture(page, ['pointerup', 2, 20], ['pointerdown', 3, 200], ['pointerup', 3, 200]);
    assert.equal(next.counter, '1 / 2');
    assert.equal(next.scale, '100');
  });
  await check('canceling either pinch contact clears both and breaks the tap sequence', async (page) => {
    await open(page);
    const end = await gesture(page, ['pointerdown', 1, 100], ['pointerup', 1, 100], ['frame'],
      ['pointerdown', 2, 100], ['pointerdown', 3, 200], ['pointercancel', 3, 200],
      ['pointerup', 2, 100], ['frame'], ['pointerdown', 4, 100], ['pointerup', 4, 100]);
    assert.equal(end.scale, '100');
    assert.equal(end.panning, false);
    assert.equal(end.counter, '1 / 2');
  });
  await check('same-frame moves coalesce and disposal prevents delayed writes', async (page) => {
    await open(page);
    const burst = await gesture(page, ['pointerdown', 1, 100], ['pointermove', 1, 110],
      ['pointermove', 1, 120], ['pointermove', 1, 130]);
    assert.match(burst.transform, /10px/);
    assert.match((await gesture(page, ['frame'])).transform, /30px/);
    const disposed = await page.evaluate(async () => {
      const stage = document.querySelector('[data-photo-stage]');
      const image = stage.querySelector('[data-photo-image]');
      for (const clientX of [140, 150])
        stage.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'touch', clientX, clientY: 150 }));
      window.__cleanup();
      let writes = 0;
      const observer = new MutationObserver((records) => { writes += records.length; });
      observer.observe(image, { attributes: true });
      stage.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 300 }));
      await new Promise(requestAnimationFrame);
      return [image.isConnected, image.classList.contains('is-panning'), writes + observer.takeRecords().length];
    });
    assert.deepEqual(disposed, [false, false, 0]);
  });
}
finally {
  await browser.close();
}
console.log(`Moments photo modal: ${passed} passed, ${failures.length} failed; current source: ${fileURLToPath(new URL('src/apps/moments/interactions.js', root))}`);
if (failures.length)
  throw new AggregateError(failures.map(({ name, error }) => new Error(`${name}: ${error.message}`)), 'Moments photo modal regression failed');
