import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

// Exercise the production owners against real browser DOM. Network is replaced
// only for recovery cases; this check does not require Halo or generated assets.
const bundle = await build({ stdin: { contents: `
  import { DoubanApp } from './src/apps/douban/runtime.js';
  import './src/apps/photos/hydrate.js';
  import './src/apps/shop/hydrate.js';
  import './src/apps/equipments/hydrate.js';
  import './src/apps/explorer/archives/hydrate.js';
  import { registerSteamExplorer } from './src/apps/steam/runtime.js';
  import { registerBangumisExplorer } from './src/apps/bangumis/runtime.js';
  import { registerEquipmentsExplorer } from './src/apps/equipments/runtime.js';
  window.catalogOwners = { DoubanApp };
  for (const register of [registerSteamExplorer, registerBangumisExplorer, registerEquipmentsExplorer]) {
    register({ data(name, factory) { window.catalogOwners[name] = factory; } });
  }
`, resolveDir: process.cwd(), loader: 'js' }, loader: { '.css': 'empty' }, bundle: true, format: 'iife', write: false, logLevel: 'silent' });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ reducedMotion: 'reduce' });
const results = [];
async function check(name, run) {
  try { await page.setContent('<html><body></body></html>'); await page.addScriptTag({ content: bundle.outputFiles[0].text }); await run(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', message: error.message }); }
}
async function doubanFixture() {
  await page.evaluate(() => {
    document.body.dataset.pageApp = 'douban';
    document.body.innerHTML = `<div data-app-root="douban"><section><button data-before>开始</button><button data-douban-view="grid">网格</button><button data-douban-view="list">列表</button><div data-douban-grid style="display:grid;grid-template-columns:repeat(2,1fr)"></div><table data-douban-list hidden><tbody data-douban-list-body></tbody></table><button data-douban-retry>重试</button></section><div data-douban-quicklook aria-hidden="true" inert><button class="douban-quicklook-backdrop" data-douban-close-preview tabindex="-1">关闭背景</button><article class="douban-quicklook-card" role="dialog" aria-modal="true"><button class="douban-quicklook-close" data-douban-close-preview>关闭</button><h2 data-douban-preview-title></h2><a data-douban-preview-link>详情</a></article></div></div>`;
    const app = new catalogOwners.DoubanApp(document.querySelector('[data-app-root]'));
    app.state.items = [{ spec: { id: 'one', name: '第一部', link: 'https://example.org/film/one' } }, { spec: { id: 'two', name: '第二部' } }, { spec: { id: 'three', name: '第三部' } }];
    app.renderItems();
    app.root.addEventListener('click', app.onClick);
    document.addEventListener('keydown', app.onKeydown);
    window.app = app;
  });
}
try {
  await check('豆瓣过渡未提交即拒绝时仍打开、关闭，迟到回调不影响下一次预览', async () => {
    await doubanFixture();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    try {
      const result = await page.evaluate(async () => {
        const preview = app.query('[data-douban-quicklook]');
        preview.insertAdjacentHTML('beforeend', '<div class="douban-quicklook-poster" style="height:20px"></div>');
        const [a, b] = app.root.querySelectorAll('.douban-card');
        const close = preview.querySelector('.douban-quicklook-close');
        a.focus();
        document.startViewTransition = undefined;
        app.openPreview('one', a);
        await new Promise(requestAnimationFrame);
        const late = [];
        document.startViewTransition = apply => {
          late.push(apply);
          const failed = Promise.reject(new Error('skipped before update'));
          return { updateCallbackDone: failed, finished: failed };
        };
        const frame = () => new Promise(requestAnimationFrame);
        const press = key => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        press('Escape'); press('Escape');
        await frame();
        const closed = preview.inert && !app.quickLookClosing && document.activeElement === a;
        press('Enter');
        await frame(); await frame();
        const opened = !preview.inert && a.closest('section').inert && document.activeElement === close;
        press('Escape'); press('Escape');
        await frame();
        const returned = preview.inert && !app.quickLookClosing && document.activeElement === a;
        b.focus();
        press(' ');
        await frame(); await frame();
        late.forEach(apply => apply());
        const reopened = !preview.inert && document.activeElement === close && app.state.focusedId === 'two';
        press('Escape');
        await frame();
        return { closed, opened, returned, reopened, restored: document.activeElement === b, count: late.length };
      });
      assert.deepEqual(result, { closed: true, opened: true, returned: true, reopened: true, restored: true, count: 5 });
    } finally {
      await page.evaluate(() => { app.destroy(); delete document.startViewTransition; });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
  });
  await check('豆瓣旧过渡的拒绝和迟到提交不能覆盖重开或离页', async () => {
    await doubanFixture();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    try {
      const result = await page.evaluate(async () => {
        const preview = app.query('[data-douban-quicklook]');
        preview.insertAdjacentHTML('beforeend', '<div class="douban-quicklook-poster" style="height:20px"></div>');
        const [a, b] = app.root.querySelectorAll('.douban-card');
        const pending = [];
        const defer = apply => {
          const finished = new Promise((_, reject) => pending.push({ apply, reject }));
          return { updateCallbackDone: finished, finished };
        };
        document.startViewTransition = defer;
        app.openPreview('one', a);
        document.startViewTransition = undefined;
        app.openPreview('two', b);
        pending[0].reject();
        await new Promise(requestAnimationFrame);
        pending[0].apply();
        const current = document.activeElement === preview.querySelector('.douban-quicklook-close');
        app.closePreview();
        const returned = document.activeElement === b;
        document.startViewTransition = defer;
        app.openPreview('one', a);
        document.body.dataset.pageApp = 'other';
        pending[1].reject();
        await new Promise(requestAnimationFrame);
        pending[1].apply();
        return { current, returned, left: preview.inert && !a.closest('section').inert && document.activeElement === b };
      });
      assert.deepEqual(result, { current: true, returned: true, left: true });
    } finally {
      await page.evaluate(() => { app.destroy(); delete document.startViewTransition; });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
  });
  await check('豆瓣忽略组合输入、修饰键和已处理的预览按键', async () => {
    await doubanFixture();
    const result = await page.evaluate(() => {
      const card = app.query('.douban-card');
      card.focus();
      const ignored = (target, key) => [
        { isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { altKey: true },
        { metaKey: true }, { shiftKey: true }, { handled: true }
      ].map(options => {
        const seq = app.quickLookSeq;
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
        if (options.handled) event.preventDefault();
        target.dispatchEvent(event);
        return seq === app.quickLookSeq && event.defaultPrevented === !!options.handled;
      }).every(Boolean);
      const enter = ignored(card, 'Enter');
      const space = ignored(card, ' ');
      app.openPreview('one', card);
      const escape = ignored(app.query('.douban-quicklook-close'), 'Escape');
      app.destroy();
      return { enter, space, escape };
    });
    assert.deepEqual(result, { enter: true, space: true, escape: true });
  });
  await check('豆瓣预览尊重主动移焦，切换视图后回到当前条目', async () => {
    await doubanFixture();
    const result = await page.evaluate(async () => {
      const card = app.query('.douban-card');
      const link = app.query('[data-douban-preview-link]');
      const outside = document.body.appendChild(document.createElement('button'));
      card.focus();
      app.openPreview('one', card);
      link.focus();
      await new Promise(requestAnimationFrame);
      const stayed = document.activeElement === link;
      app.setViewMode('list');
      app.closePreview();
      const row = app.query('[data-douban-list-body] button');
      const switched = document.activeElement === row;
      app.openPreview('one', row);
      outside.focus();
      await new Promise(requestAnimationFrame);
      const keptOpen = document.activeElement === outside;
      outside.focus();
      app.closePreview();
      const keptClose = document.activeElement === outside;
      app.destroy();
      return { stayed, switched, keptOpen, keptClose };
    });
    assert.deepEqual(result, { stayed: true, switched: true, keptOpen: true, keptClose: true });
  });
  await check('豆瓣预览连续关闭、重开和销毁只释放本次接管的背景', async () => {
    await doubanFixture();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    try {
      const result = await page.evaluate(() => {
        const shell = app.root.querySelector('section');
        const reserved = document.createElement('aside');
        reserved.setAttribute('inert', 'reserved');
        app.root.append(reserved);
        const preview = app.root.querySelector('[data-douban-quicklook]');
        preview.insertAdjacentHTML('beforeend', '<div class="douban-quicklook-poster" style="height:20px"></div>');
        const [a, b] = shell.querySelectorAll('.douban-card');
        const pending = [];
        document.startViewTransition = (apply) => {
          const finished = new Promise(resolve => pending.push(() => { apply(); resolve(); }));
          return { updateCallbackDone: finished, finished };
        };
        const open = card => {
          app.openPreview(card.dataset.doubanItemId, card);
          pending.shift()();
        };
        open(a);
        app.closePreview();
        app.closePreview();
        pending.splice(0).forEach(commit => commit());
        const twice = [shell.inert, document.activeElement === a, reserved.getAttribute('inert')];
        open(a);
        app.closePreview();
        const stale = pending.shift();
        open(b);
        stale();
        const takeover = shell.inert && preview.classList.contains('is-open');
        app.closePreview();
        pending.shift()();
        const returned = document.activeElement === b && !shell.inert;
        open(a);
        app.closePreview();
        app.destroy();
        const released = !shell.inert && preview.inert;
        pending.shift()();
        delete document.startViewTransition;
        return { twice, takeover, returned, released, reserved: reserved.getAttribute('inert') };
      });
      assert.deepEqual(result, { twice: [false, true, 'reserved'], takeover: true, returned: true, released: true, reserved: 'reserved' });
    } finally {
      await page.evaluate(() => { delete document.startViewTransition; });
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
  });
  await check('归档时光机只同步变化的月份与年份，延迟挂载和旧退出按钮不抢焦点', async () => {
    const result = await page.evaluate(async () => {
      const { appLifecycles, appRegistrars } = window.__THEME_PAGE_APP_REGISTRY__;
      const life = appLifecycles['explorer-archives'];
      document.body.innerHTML = `<button id="elsewhere">外部</button><main><div class="archive-workspace" data-active-year="2026" data-active-month-key="2026-11">
        <nav class="archive-sidebar-nav"><button data-archive-year-option class="is-active" data-year="2026" aria-current="page"></button><button data-archive-year-option data-year="2025"></button></nav>
        <button data-archive-tm-toggle>打开</button><div class="archive-columns"><div data-archive-month-list></div></div>
        <div hidden tabindex="-1" data-archive-tm-container></div></div></main>`;
      const root = document.querySelector('main');
      const workspace = root.firstElementChild;
      const stage = root.querySelector('[data-archive-tm-container]');
      const toggle = root.querySelector('[data-archive-tm-toggle]');
      const other = document.querySelector('#elsewhere');
      const yearNav = root.querySelector('nav');
      const selected = () => yearNav.querySelector('.is-active[aria-current="page"]')?.dataset.year;
      for (let i = 0; i < 120; i++) {
        const post = document.createElement('a');
        post.dataset.archivePostOption = '';
        post.dataset.parentMonthKey = (2026 - Math.floor(i / 12)) + '-' + String(12 - i % 12).padStart(2, '0');
        root.querySelector('.archive-columns').append(post);
      }
      life.hydrate(root);
      toggle.focus();
      toggle.click();
      const outdated = stage.querySelector('[data-archive-tm-exit]');
      other.focus();
      await new Promise(requestAnimationFrame);
      const keptFocus = document.activeElement === other;
      const ticks = stage.querySelectorAll('.archive-tm-tick');
      const initial = ticks[1].getAttribute('aria-current');
      let tickWrites = 0, yearWrites = 0;
      for (const el of [...ticks, ...yearNav.children]) {
        for (const method of ['setAttribute', 'removeAttribute']) {
          const original = el[method];
          el[method] = function (key, ...args) {
            if (key === 'aria-current') el.parentNode === yearNav ? yearWrites++ : tickWrites++;
            return original.call(this, key, ...args);
          };
        }
      }
      ticks[2].click();
      ticks[2].click();
      const writes = [tickWrites, yearWrites];
      ticks[13].click();
      const year = selected();
      let explorer;
      appRegistrars.at(-1)({ data(name, factory) { if (name === 'archiveExplorer') explorer = factory(); } });
      Object.assign(explorer, { $root: workspace, activeYear: '2026' });
      explorer.renderArchiveCatalog(['2026', '2025'].map(year => ({ year, months: [] })));
      const lateYear = selected();
      const exit = stage.querySelector('[data-archive-tm-exit]');
      exit.click();
      const restored = selected() === '2026' && document.activeElement === toggle;
      toggle.click();
      await new Promise(requestAnimationFrame);
      outdated.click();
      exit.click();
      const reopened = !stage.hidden && document.activeElement === stage;
      life.dispose(root);
      return { keptFocus, count: ticks.length, initial, writes, year, lateYear, restored, reopened };
    });
    assert.deepEqual(result, { keptFocus: true, count: 120, initial: 'true', writes: [2, 0], year: '2025', lateYear: '2025', restored: true, reopened: true });
  });
  await check('豆瓣网格和表格均可用 Tab、Enter 打开预览并回焦', async () => {
    await doubanFixture();
    const card = page.locator('[data-douban-grid] [data-douban-item-id]').first();
    assert.equal(await card.getAttribute('role'), 'button');
    assert.equal(await card.getAttribute('tabindex'), '0');
    await card.focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-douban-quicklook]').classList.contains('is-open'));
    await page.keyboard.press('Escape');
    assert.equal(await card.evaluate(el => el === document.activeElement), true);
    await page.evaluate(() => app.setViewMode('list'));
    const rowButton = page.locator('[data-douban-list-body] button').first();
    await rowButton.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-douban-quicklook]').getAttribute('aria-hidden'), 'false');
    await page.evaluate(() => app.destroy());
  });
  await check('豆瓣真实 backdrop 结构的初始焦点进入 dialog 内关闭按钮', async () => {
    await doubanFixture();
    await page.locator('[data-douban-grid] [data-douban-item-id]').first().focus();
    await page.keyboard.press('Enter');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.douban-quicklook-close').evaluate(el => el === document.activeElement), true, 'Initial modal focus must not land on the earlier backdrop button');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.locator('[data-douban-preview-link]').evaluate(el => el === document.activeElement), true, 'Shift+Tab wraps to the last control inside the dialog');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.douban-quicklook-close').evaluate(el => el === document.activeElement), true, 'Tab wraps to the first control inside the dialog');
    await page.evaluate(() => app.destroy());
  });
  await check('豆瓣预览在焦点落到 dialog 外时回收正反向 Tab', async () => {
    await doubanFixture();
    const result = await page.evaluate(() => {
      app.openPreview('one', document.querySelector('[data-douban-grid] [data-douban-item-id]'));
      const backdrop = document.querySelector('.douban-quicklook-backdrop');
      const dialog = document.querySelector('[role="dialog"]');
      return [false, true].map(shiftKey => {
        backdrop.focus();
        const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
        backdrop.dispatchEvent(event);
        return { shiftKey, prevented: event.defaultPrevented, inside: dialog.contains(document.activeElement), first: document.activeElement.classList.contains('douban-quicklook-close') };
      });
    });
    assert.deepEqual(result, [{ shiftKey: false, prevented: true, inside: true, first: true }, { shiftKey: true, prevented: true, inside: true, first: false }]);
    await page.evaluate(() => app.destroy());
  });
  await check('豆瓣方向键遵循实际网格列数并保留控件的原生按键', async () => {
    await doubanFixture();
    await page.locator('[data-douban-grid] [data-douban-item-id]').first().focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => app.state.focusedId), 'three');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.doubanItemId), 'three');
    await page.locator('[data-douban-view="grid"]').focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => app.state.focusedId), 'three');
    await page.evaluate(() => app.destroy());
  });
  await check('豆瓣 320 项方向键只更新前后两项，重复高亮零写入', async () => {
    await doubanFixture();
    const costs = await page.evaluate(() => {
      app.state.items = Array.from({ length: 320 }, (_, i) => ({ id: 'film-' + i, name: '电影' + i }));
      app.state.focusedId = '';
      app.renderItems();
      const grid = app.query('[data-douban-grid]');
      grid.children[310].focus();
      grid.style.gridTemplateColumns = 'repeat(5, 1fr)';
      let reads = 0, writes = 0, searches = 0, scrolled = false;
      const destination = grid.children[315];
      const scroll = destination.scrollIntoView.bind(destination);
      destination.scrollIntoView = options => {
        scrolled = options.block === 'nearest';
        scroll(options);
      };
      app.state.visibleItems = new Proxy(app.state.visibleItems, {
        get(target, key) {
          if (/^\d+$/.test(String(key))) reads++;
          return target[key];
        }
      });
      const originals = [];
      function countCalls(object, method, count) {
        const original = object[method];
        originals.push(() => { object[method] = original; });
        object[method] = function (...args) {
          count(args[0]);
          return original.apply(this, args);
        };
      }
      try {
        for (const method of ['toggle', 'add', 'remove']) {
          countCalls(DOMTokenList.prototype, method, name => { if (name === 'is-focused') writes++; });
        }
        for (const method of ['querySelector', 'querySelectorAll']) {
          countCalls(Element.prototype, method, selector => { if (selector.includes('data-douban-item-id')) searches++; });
        }
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
        const move = { reads, writes, searches };
        writes = 0;
        app.highlightFocusedItem();
        return { move, repeatedWrites: writes, scrolled, focused: document.activeElement.dataset.doubanItemId };
      } finally {
        originals.forEach(restore => restore());
      }
    });
    assert.equal(costs.focused, 'film-315');
    assert.equal(costs.scrolled, true);
    assert.ok(costs.move.reads <= 4 && costs.move.writes === 4 && costs.move.searches === 0 && costs.repeatedWrites === 0, JSON.stringify(costs));
    await page.evaluate(() => app.destroy());
  });
  await check('豆瓣筛选重绘、追加和切换视图后双视图高亮唯一，离页释放按键', async () => {
    await doubanFixture();
    const highlighted = () => page.locator('[data-douban-item-id].is-focused').evaluateAll(nodes => nodes.map(node => node.dataset.doubanItemId));
    await page.evaluate(async () => {
      app.fetchGenres = async () => [];
      app.fetchCount = async () => 321;
      app.fetchList = async page => ({
        items: page === 1 ? Array.from({ length: 320 }, (_, i) => ({ id: 'entry-' + i })) : [{ id: 'last' }],
        total: 321
      });
      app.state.pageSize = 320;
      app.state.keyword = '筛选';
      await app.reload();
      app.setViewMode('list');
      app.query('[data-douban-list-body]').lastElementChild.querySelector('button').focus();
      await app.loadMore();
    });
    assert.deepEqual(await highlighted(), ['entry-0', 'entry-0']);
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await highlighted(), ['last', 'last']);
    assert.equal(await page.evaluate(() => document.activeElement === app.query('[data-douban-list-body]').lastElementChild.querySelector('button')), true);
    await page.keyboard.press('Space');
    assert.equal(await page.locator('[data-douban-quicklook]').getAttribute('aria-hidden'), 'false');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { app.setViewMode('grid'); document.activeElement.blur(); });
    await page.keyboard.press('ArrowLeft');
    assert.deepEqual(await highlighted(), ['entry-319', 'entry-319']);
    await page.evaluate(() => { app.renderItems(); });
    assert.deepEqual(await highlighted(), ['entry-319', 'entry-319']);
    await page.evaluate(() => { app.state.items = app.state.items.slice(0, 2); app.renderItems(); });
    assert.deepEqual(await highlighted(), ['entry-0', 'entry-0']);
    await page.evaluate(() => { app.root.remove(); });
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => app.state.focusedId), 'entry-0');
    await page.evaluate(() => { app.destroy(); document.body.append(app.root); });
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await highlighted(), ['entry-0', 'entry-0']);
  });
  await check('豆瓣下一页失败后重试保留旧条目且继续请求同一页', async () => {
    await doubanFixture();
    await page.evaluate(async () => {
      app.state.hasMore = true; app.state.pageSize = 3;
      app.fetchList = async () => { throw new Error('offline fixture'); };
      await app.loadMore();
      window.retryPages = [];
      app.fetchList = async page => { retryPages.push(page); return { items: [{ spec: { id: 'four', name: '第四部' } }], total: 4 }; };
      app.onClick({ target: document.querySelector('[data-douban-retry]') });
    });
    await page.waitForFunction(() => retryPages.length > 0);
    assert.deepEqual(await page.evaluate(() => retryPages), [2]);
    assert.equal(await page.locator('[data-douban-grid] [data-douban-item-id="one"]').count(), 1);
    await page.evaluate(() => app.destroy());
  });
  await check('Steam 名称排序同步 DOM 与键盘顺序并保留节点', async () => {
    const result = await page.evaluate(() => {
      document.body.innerHTML = '<div data-app-root="steam"><div class="steam-library-grid"><a data-steam-game-card data-steam-game-name="Zulu" data-steam-app-id="1" href="#one"></a><a data-steam-game-card data-steam-game-name="Alpha" data-steam-app-id="2" href="#two"></a></div></div>';
      const app = catalogOwners.steamExplorer(); app.$root = document.querySelector('[data-app-root]'); app.readGames();
      const original = app.games[0].el; app.sortMode = 'name'; app.applyGameOrdering();
      return { order: [...app.$root.querySelectorAll('[data-steam-game-card]')].map(el => el.dataset.steamGameName), identity: app.$root.querySelector('[data-steam-app-id="1"]') === original };
    });
    assert.deepEqual(result.order, ['Alpha', 'Zulu']); assert.equal(result.identity, true);
  });
  await check('Steam 热力图失败可重试、日期可通过方向键读取', async () => {
    const result = await page.evaluate(async () => {
      document.body.innerHTML = '<div><section class="steam-heatmap-panel" data-steam-heatmap-days="28"><span data-steam-heatmap-summary></span><span data-steam-heatmap-detail></span><div data-steam-heatmap-grid></div></section></div>';
      const app = catalogOwners.steamExplorer(); app.$root = document.body.firstElementChild;
      window.fetch = async () => ({ ok: false, status: 503 }); await app.renderHeatmap();
      const failed = app.heatmapError;
      window.fetch = async () => ({ ok: true, json: async () => ({ page: 1, size: 28, total: 0, items: [] }) });
      await app.renderHeatmap();
      const grid = document.querySelector('[data-steam-heatmap-grid]');
      grid.addEventListener('keydown', event => app.focusHeatmapDay(event));
      grid.addEventListener('focusin', event => app.describeHeatmapDay(event));
      grid.querySelector('[tabindex="0"]').focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      return { failed, recovered: !app.heatmapError, focus: [...grid.children].indexOf(document.activeElement), stops: grid.querySelectorAll('[tabindex="0"]').length, detail: document.querySelector('[data-steam-heatmap-detail]').textContent };
    });
    assert.equal(result.failed, true); assert.equal(result.recovered, true); assert.equal(result.focus, 20); assert.equal(result.stops, 1); assert.match(result.detail, /无记录/);
  });
  await check('追番清除搜索后恢复列表并回焦搜索框', async () => {
    const result = await page.evaluate(() => {
      document.body.innerHTML = '<div><input class="bangumis-search"><div data-bangumi-card data-bangumi-title="海绵宝宝"></div><div data-bangumi-card data-bangumi-title="间谍过家家"></div></div>';
      const app = catalogOwners.bangumisExplorer(); app.$root = document.body.firstElementChild; app.searchQuery = '不存在'; app.$nextTick = fn => fn();
      const before = app.visibleCount(); app.clearSearch();
      return { before, after: app.visibleCount(), focused: document.activeElement.matches('.bangumis-search') };
    });
    assert.equal(result.before, 0); assert.equal(result.after, 2); assert.equal(result.focused, true);
  });
  await check('装备逐件导航保持边界且尊重减少动态效果', async () => {
    const result = await page.evaluate(async () => {
      document.body.innerHTML = '<div><div class="equipments-stage-scroller" style="height:100px;overflow:auto"><article data-equipment-card style="height:100px"></article><article data-equipment-card style="height:100px"></article></div></div>';
      const app = catalogOwners.equipmentsExplorer(); app.$root = document.body.firstElementChild; app.$nextTick = fn => fn();
      const calls = []; app.$root.querySelector('.equipments-stage-scroller').scrollTo = options => calls.push(options);
      app.readCards(); await app.stepEquipment(1); await app.stepEquipment(1); await app.stepEquipment(-1);
      return { calls, current: app.currentIndex, count: app.itemCount };
    });
    assert.equal(result.count, 2); assert.equal(result.current, 0); assert.equal(result.calls.length, 2); assert.ok(result.calls.every(call => call.behavior === 'auto'));
  });
  await check('装备平滑滚动中连续点下一件不会丢失目标，滚轮可重新接管', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    try {
      await page.evaluate(() => {
        document.body.innerHTML = '<main><button>下一件</button><div class="equipments-stage-scroller" style="position:relative;height:500px;overflow:auto">' + '<article data-equipment-card style="height:500px"></article>'.repeat(3) + '</div></main>';
        const app = catalogOwners.equipmentsExplorer(); app.$root = document.querySelector('main'); app.readCards(); app.installStageNavigation();
        document.querySelector('button').onclick = () => app.stepEquipment(1);
        window.equipmentApp = app;
      });
      const next = page.getByRole('button', { name: '下一件' }), scroller = page.locator('.equipments-stage-scroller');
      await next.click();
      await page.waitForFunction(() => document.querySelector('.equipments-stage-scroller').scrollTop > 0 && document.querySelector('.equipments-stage-scroller').scrollTop < 250);
      await next.click();
      await page.waitForFunction(() => window.equipmentApp.currentIndex === 2 && document.querySelector('.equipments-stage-scroller').scrollTop >= 999, null, { timeout: 2500 });
      await scroller.hover(); await page.mouse.wheel(0, -500);
      await page.waitForFunction(() => window.equipmentApp.currentIndex === 1, null, { timeout: 2500 });
    } finally {
      await page.emulateMedia({ reducedMotion: 'reduce' });
    }
  });
  await check('装备长列表滚动按实时中心选件，翻页和尺寸变化后仍限制每帧查询与测量', async () => {
    const result = await page.evaluate(async () => {
      document.body.innerHTML = '<main><div class="equipments-stage-scroller" style="position:relative;height:100px;overflow:auto;overflow-anchor:none"><div data-equipments-loadmore></div></div></main>';
      const root = document.querySelector('main'), stage = root.firstElementChild, loader = stage.firstElementChild;
      let queries = 0, reads = 0;
      for (const el of [root, stage]) {
        const query = el.querySelectorAll.bind(el);
        el.querySelectorAll = selector => { queries++; return query(selector); };
      }
      const makeCard = height => {
        const card = document.createElement('article');
        card.dataset.equipmentCard = '';
        card.style.height = height + 'px';
        for (const key of ['offsetTop', 'offsetHeight']) {
          const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key);
          Object.defineProperty(card, key, { get() { reads++; return get.call(this); } });
        }
        return card;
      };
      const cards = Array.from({ length: 1024 }, (_, i) => makeCard(i < 2 ? 100 : 100 + i % 7 * 20));
      loader.before(...cards);
      const app = catalogOwners.equipmentsExplorer();
      app.$root = root; app.$nextTick = fn => fn(); app.init();
      const samples = [];
      async function sample(top) {
        stage.scrollTop = top;
        queries = reads = 0;
        stage.dispatchEvent(new Event('scroll'));
        stage.dispatchEvent(new Event('scroll'));
        await new Promise(resolve => requestAnimationFrame(resolve));
        samples.push({ current: app.currentIndex, reads, queries });
      }
      await sample(50);
      await sample(51);
      await sample(cards[800].offsetTop);
      cards[12].style.height = '950px';
      stage.style.height = '140px';
      await sample(cards[600].offsetTop + 10);
      await sample(stage.scrollHeight);
      app.appendCards([makeCard(220)]);
      await sample(stage.scrollHeight);
      await sample(0);
      app.destroy();
      return samples;
    });
    assert.deepEqual(result.map(s => s.current), [0, 1, 800, 600, 1023, 1024, 0]);
    for (const sample of result) {
      assert.ok(sample.reads <= 28, JSON.stringify(sample));
      assert.equal(sample.queries, 0);
    }
  });
  await check('装备销毁重挂后旧帧与迟到的翻页导航不能接管新舞台', async () => {
    const result = await page.evaluate(async () => {
      document.body.innerHTML = '<main><div class="equipments-stage-scroller" style="position:relative;height:100px;overflow:auto"><article data-equipment-card style="height:100px"></article></div></main>';
      const app = catalogOwners.equipmentsExplorer(), stage = document.querySelector('main div');
      app.$root = stage.parentNode; app.$nextTick = fn => fn(); app.init();
      let resume, stale;
      app.hasMore = true;
      app.loadNext = () => new Promise(resolve => { resume = resolve; });
      const pending = app.stepEquipment(1);
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = callback => { stale = callback; return 0; };
      try { stage.dispatchEvent(new Event('scroll')); } finally { window.requestAnimationFrame = raf; }
      app.destroy();
      stage.append(stage.firstElementChild.cloneNode());
      app.init();
      stage.scrollTop = 100;
      stale();
      const afterFrame = app.currentIndex;
      resume(); await pending;
      const afterLoad = app.currentIndex;
      app.destroy();
      return { afterFrame, afterLoad };
    });
    assert.deepEqual(result, { afterFrame: 0, afterLoad: 0 });
  });
  await check('装备改为非顺序网格时仍按实际中心选择', async () => {
    const current = await page.evaluate(async () => {
      document.body.innerHTML = '<main><div class="equipments-stage-scroller" style="position:relative;height:100px;overflow:auto;display:grid;grid-auto-rows:100px">' +
        [3, 2, 1].map(row => `<article data-equipment-card style="grid-row:${row}"></article>`).join('') + '</div></main>';
      const app = catalogOwners.equipmentsExplorer();
      app.$root = document.querySelector('main'); app.$nextTick = fn => fn(); app.init();
      app.$root.firstElementChild.dispatchEvent(new Event('scroll'));
      await new Promise(resolve => requestAnimationFrame(resolve));
      app.destroy();
      return app.currentIndex;
    });
    assert.equal(current, 2);
  });
  await check('相册展廊保留滑块焦点和选中照片，旧出口失效，侧卡仅切换两项导航状态', async () => {
    const state = await page.evaluate(async () => {
      document.body.innerHTML = `<div class="photos-window">
        <button data-photos-coverflow-toggle>展廊</button><div data-photos-density-group><button tabindex="0">缩放</button></div>
        <main><div class="photos-grid-view"><div class="photos-grid-scroll"><div class="photos-grid"></div></div>
        <section tabindex="-1" data-photos-cf-container hidden></section></div></main></div><button id="other">其他</button>`;
      const life = window.__THEME_PAGE_APP_REGISTRY__.appLifecycles.photos;
      const root = document.querySelector('main'), grid = root.querySelector('.photos-grid');
      const toggle = document.querySelector('[data-photos-coverflow-toggle]'), stage = root.querySelector('section');
      const frame = () => new Promise(requestAnimationFrame);
      const card = i => `<a href="/photos/${i}" class="photo-card" data-photo-name="item-${i}"></a>`;
      grid.innerHTML = Array.from({ length: 60 }, (_, i) => card(i)).join('');
      life.hydrate(root);
      toggle.click();
      document.querySelector('#other').focus();
      await frame();
      const respected = document.activeElement.id === 'other';
      const oldExit = stage.querySelector('[data-photos-coverflow-exit]');
      const input = stage.querySelector('input');
      const slides = [...stage.querySelectorAll('[data-coverflow-item]')];
      let writes = 0;
      for (const el of slides) {
        const toggleAttr = el.toggleAttribute;
        el.toggleAttribute = function (name, ...args) {
          if (name === 'data-no-swup') writes++;
          return toggleAttr.call(this, name, ...args);
        };
      }
      input.focus();
      input.value = '8';
      input.dispatchEvent(new Event('input'));
      grid.insertAdjacentHTML('afterbegin', card(61));
      root.dispatchEvent(new CustomEvent('photos:cards-updated'));
      const retained = stage.querySelector('input') === document.activeElement && document.activeElement.value === '9';
      const centered = stage.querySelectorAll('[data-coverflow-item]:not([data-no-swup])');
      const href = centered.length === 1 && centered[0].getAttribute('href');
      oldExit.click();
      const open = !stage.hidden;
      stage.querySelector('[data-photos-coverflow-exit]')?.click();
      const restored = document.querySelector('[data-photos-density-group] button').getAttribute('tabindex');
      life.dispose(root);
      return { respected, writes, retained, href, open, restored };
    });
    assert.deepEqual(state, { respected: true, writes: 2, retained: true, href: '/photos/8', open: true, restored: '0' });
  });
  await check('商城展廊加载时 Esc 可退出，迟到结果与旧按钮不能影响新展廊', async () => {
    const state = await page.evaluate(async () => {
      document.body.innerHTML = `<main><div class="shop-home-featured"><button data-shop-coverflow-toggle>展廊</button>
        <a href="/shop/product/a" data-shop-home-product="a"></a><a href="/shop/product/b" data-shop-home-product="b"></a></div>
        <section data-shop-cf-container hidden tabindex="-1"></section></main><button id="other">其他</button>`;
      const life = window.__THEME_PAGE_APP_REGISTRY__.appLifecycles.shop;
      const root = document.querySelector('main'), stage = root.querySelector('section'), toggle = root.querySelector('button');
      const frame = () => new Promise(requestAnimationFrame);
      life.hydrate(root);
      toggle.focus();
      toggle.click();
      const loadingFocus = document.activeElement === stage;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
      await frame();
      const escaped = stage.hidden && document.activeElement === toggle;
      if (stage.hidden) toggle.click();
      await frame();
      const exit = stage.querySelector('[data-shop-coverflow-exit]');
      exit.click();
      toggle.click();
      document.querySelector('#other').focus();
      await frame();
      const keptFocus = document.activeElement.id === 'other';
      exit.click();
      const reopened = !stage.hidden;
      life.dispose(root);
      return { loadingFocus, escaped, keptFocus, reopened };
    });
    assert.deepEqual(state, { loadingFocus: true, escaped: true, keptFocus: true, reopened: true });
  });
  await check('装备分页追加的全息卡片可操作，旧卡不重绑，销毁后全部释放', async () => {
    const state = await page.evaluate(async () => {
      document.body.innerHTML = `<main><div class="equipments-stage-scroller">
        <article data-equipment-card data-showcase="holo-card"></article><div data-equipments-loadmore></div></div></main>`;
      const life = window.__THEME_PAGE_APP_REGISTRY__.appLifecycles.equipments;
      const root = document.querySelector('main'), first = root.querySelector('article');
      const app = Object.assign(catalogOwners.equipmentsExplorer(), { $root: root });
      const flip = card => card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      life.hydrate(root);
      await new Promise(requestAnimationFrame);
      flip(first);
      const incoming = new DOMParser().parseFromString('<article data-showcase="holo-card" data-equipment-card></article>', 'text/html').body.firstChild;
      app.appendCards([incoming]);
      await new Promise(requestAnimationFrame);
      const retained = first.dataset.flipped;
      flip(first);
      flip(incoming);
      const ready = [incoming.tabIndex, incoming.getAttribute('aria-pressed'), first.dataset.flipped];
      life.dispose(root);
      flip(first);
      flip(incoming);
      return { retained, ready, disposed: [first.dataset.flipped, incoming.dataset.flipped] };
    });
    assert.deepEqual(state, { retained: 'true', ready: [0, 'true', 'false'], disposed: ['false', 'true'] });
  });
} finally { await browser.close(); }
console.log(JSON.stringify(results, null, 2));
assert.ok(results.every(result => result.status === 'PASS'), `${results.filter(result => result.status === 'FAIL').length} catalog polish checks failed`);
