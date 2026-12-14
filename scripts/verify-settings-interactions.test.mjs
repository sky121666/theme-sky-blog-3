import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium, webkit } from 'playwright';
import { registerThemeSettings } from '../src/shell/desktop-shell/runtime/desktop/theme-settings.js';
import { buildThemeSettingsDraft } from '../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';
import { createSettingsPanelMethods } from '../src/shell/desktop-shell/runtime/desktop/settings-model/panels.js';

function fixture(config = {}) {
  const stores = new Map();
  registerThemeSettings({ store(name, value) { if (value) stores.set(name, value); return stores.get(name); } });
  const store = stores.get('themeSettings');
  store.baseline = buildThemeSettingsDraft(config);
  store.draft = structuredClone(store.baseline);
  store.applyRuntimePreview = () => {};
  store.resetCloseArm = () => {};
  globalThis.window = { requestAnimationFrame() {}, clearTimeout() {} };
  return store;
}

test('清除未使用的墙纸引用保留纯色背景与其他字段', () => {
  const s = fixture({ desktop: { background: { mode: 'solid', solid_color: '#123456', image_url: '/old.png' } } });
  s.setImage('desktop.background.image_url', '');
  assert.equal(s.value('desktop.background.mode'), 'solid');
  assert.equal(s.value('desktop.background.solid_color'), '#123456');
  assert.deepEqual(s.dirtyPaths, ['desktop.background.image_url']);
});

test('应用瞬间封面只修改瞬间封面，不能改变桌面背景', () => {
  const s = fixture();
  s.setImage('moments.cover.image_url', '/moment.png');
  assert.equal(s.value('moments.cover.image_url'), '/moment.png');
  assert.deepEqual(s.dirtyPaths, ['moments.cover.image_url']);
});

test('明确使用墙纸同时更新图片引用与模式，保留内置选择', () => {
  const s = fixture({ desktop: { background: { mode: 'preset', preset: 'deep-sea' } } });
  s.setImage('desktop.background.image_url', '/wallpaper.png');
  assert.equal(s.value('desktop.background.mode'), 'image');
  assert.equal(s.value('desktop.background.preset'), 'deep-sea');
  assert.deepEqual(s.dirtyPaths.sort(), ['desktop.background.image_url', 'desktop.background.mode']);
});

test('无图片时切到图片模式不会打开选择器或写入无效草稿', () => {
  const s = fixture();
  s.setBackgroundMode('image');
  assert.equal(s.value('desktop.background.mode'), 'preset');
  assert.deepEqual(s.dirtyPaths, []);
});

test('搜索依据真实字段定位应用设置', () => {
  const s = fixture();
  assert.equal(typeof s.searchResults, 'function');
  s.query = 'Steam';
  assert.ok(s.searchResults().some((item) => item.path === 'steam.cover.image_url' && item.pane === 'apps'));
});

test('自定义图标字段编辑保留稳定名称和未知元数据', () => {
  const s = fixture({ desktop: { icons: { custom_icons: [{ name: 'stable', href: '/old', type: 'folder', external: false, future: 42 }] } } });
  assert.equal(typeof s.updateCustomIcon, 'function');
  s.updateCustomIcon(0, 'href', '/new');
  assert.equal(s.value('desktop.icons.custom_icons')[0].name, 'stable');
  assert.equal(s.value('desktop.icons.custom_icons')[0].future, 42);
  assert.deepEqual(s.dirtyPaths, ['desktop.icons.custom_icons']);
});

test('旧对象形式的资源选择按身份匹配，取消不会留下重复项', () => {
  const s = fixture({ desktop: { icons: { categories: [{ name: 'cat', future: 42 }] } } });
  assert.equal(s.resourceSelected('desktop.icons.categories', 'cat'), true);
  assert.equal(s.resourceOptions('categories')[0].name, 'cat');
  s.toggleResource('desktop.icons.categories', 'cat');
  assert.deepEqual(s.value('desktop.icons.categories'), []);
});

test('新图标不能改成已存在的名称，失败后仍能继续编辑', () => {
  const s = fixture({ desktop: { icons: { custom_icons: [{ name: 'stable', href: '/' }] } } });
  s.addCustomIcon();
  s.updateCustomIcon(1, 'name', 'stable');
  assert.notEqual(s.value('desktop.icons.custom_icons')[1].name, 'stable');
  assert.equal(s.customIconNameLocked(1), false);
  assert.ok(s.validationError('desktop.icons.custom_icons'));
  s.updateCustomIcon(1, 'name', 'unique');
  assert.equal(s.validationError('desktop.icons.custom_icons'), '');
});

test('布局编辑器异步加载期间的新设置草稿不能被强制关闭丢弃', async () => {
  let resolve;
  const desktop = { isEditing: false, hasUnsavedDesktopChanges: () => false,
    openWidgetEditorFromDesktopMenu: () => new Promise((done) => { resolve = () => { desktop.isEditing = true; done(); }; }),
    exitEditMode: async () => { desktop.isEditing = false; } };
  const previous = globalThis.document;
  globalThis.document = { querySelector: () => ({}) };
  try {
    let dirty = false;
    let closed = false;
    const s = { ...createSettingsPanelMethods({ $data: () => desktop }), hasDirtyChanges: () => dirty, close: () => { closed = true; } };
    const opening = s.openLayoutEditor();
    dirty = true;
    resolve();
    await opening;
    assert.equal(closed, false);
    assert.equal(desktop.isEditing, false);
    assert.equal(s.statusTone, 'warning');
  } finally { globalThis.document = previous; }
});
test('文字即时编辑保留空格，未完成的颜色输入也进入关闭保护', () => {
  const s = fixture();
  s.update('header.logo.title', 'New ');
  assert.equal(s.value('header.logo.title'), 'New ');
  s.dirtyPaths = [];
  s.updateCssColor('header.dropdown.light_bg', 'rgba(');
  assert.equal(s.hasDirtyChanges(), true);
});

test('桌面图标应用后必须刷新再进入布局编辑器', async () => {
  const s = fixture();
  s.desktopLayoutReloadRequired = true;
  assert.equal(await s.openLayoutEditor(), false);
  assert.match(s.statusMessage, /刷新/);
});

test('启动草稿只登记修改，不执行桌面即时预览', () => {
  const s = fixture();
  let previews = 0;
  s.applyRuntimePreview = () => { previews += 1; };
  s.update('desktop.startup.mode', 'boot');
  s.update('desktop.startup.logo_mode', 'custom');
  s.setImage('desktop.startup.logo_url', '/upload/boot.webp');
  assert.equal(s.value('desktop.startup.mode'), 'boot');
  assert.equal(s.value('desktop.startup.logo_url'), '/upload/boot.webp');
  assert.equal(previews, 0);
  assert.deepEqual(s.dirtyPaths.sort(), ['desktop.startup.logo_mode', 'desktop.startup.logo_url', 'desktop.startup.mode']);
});

test('切出自定义开机图片后隐藏字段不阻止应用，已有图片保留', () => {
  const s = fixture({ desktop: { startup: { mode: 'boot', logo_mode: 'custom', logo_url: '/old.webp' } } });
  s.setImage('desktop.startup.logo_url', 'javascript:alert(1)');
  assert.equal(s.hasValidationErrors(), true);
  s.update('desktop.startup.logo_mode', 'apple');
  assert.equal(s.hasValidationErrors(), false);
  assert.equal(s.value('desktop.startup.logo_url'), '/old.webp');
  s.update('desktop.startup.logo_mode', 'custom');
  s.setImage('desktop.startup.logo_url', 'invalid');
  s.update('desktop.startup.mode', 'direct');
  assert.equal(s.hasValidationErrors(), false);
});

test('启动演示使用当前草稿并保持配置与脏字段；取消阻止迟到的模块播放', async () => {
  const module = await import('../src/shell/desktop-shell/runtime/desktop/settings-model/startup.js').catch(() => null);
  assert.equal(typeof module?.createStartupSettingsMethods, 'function', '启动设置需要独立演示生命周期');
  const s = fixture({ desktop: { startup: { mode: 'boot', frequency: 'every_reload', logo_mode: 'site' } } });
  let received;
  let finish;
  let cancelled = 0;
  const bridge = { previewStartup(config) { received = config; return new Promise((resolve) => { finish = resolve; }); }, cancelStartupPreview() { cancelled += 1; finish?.(); } };
  Object.assign(s, module.createStartupSettingsMethods(() => Promise.resolve(bridge)));
  s.visible = true;
  s.siteLogo = '/site.png';
  const before = structuredClone({ draft: s.draft, baseline: s.baseline, dirtyPaths: s.dirtyPaths });
  const playing = s.previewStartup();
  await Promise.resolve();
  assert.deepEqual(received, { mode: 'boot', frequency: 'every_reload', logoMode: 'site', logoUrl: '', siteLogo: '/site.png', scene: 'desktop' });
  assert.equal(s.startupPreviewing, true);
  s.cancelStartupPreview();
  await playing;
  assert.equal(cancelled, 1);
  assert.equal(s.startupPreviewing, false);
  assert.deepEqual({ draft: s.draft, baseline: s.baseline, dirtyPaths: s.dirtyPaths }, before);
  let resolveLoad;
  received = undefined;
  Object.assign(s, module.createStartupSettingsMethods(() => new Promise((resolve) => { resolveLoad = resolve; })));
  const late = s.previewStartup();
  s.cancelStartupPreview();
  resolveLoad(bridge);
  await late;
  assert.equal(received, undefined);
});

test('演示结束在按钮恢复可用后还原触发焦点，关闭窗口后的取消不抢焦点', async () => {
  const { createStartupSettingsMethods } = await import('../src/shell/desktop-shell/runtime/desktop/settings-model/startup.js');
  const s = fixture({ desktop: { startup: { mode: 'boot' } } });
  const previousDocument = globalThis.document;
  const frames = [];
  const target = { isConnected: true, calls: 0, focus() { assert.equal(s.startupPreviewing, false); this.calls += 1; } };
  globalThis.document = { activeElement: target };
  globalThis.window.requestAnimationFrame = (callback) => { frames.push(callback); };
  let finish;
  Object.assign(s, createStartupSettingsMethods(() => Promise.resolve({
    previewStartup: () => new Promise((resolve) => { finish = resolve; }),
    cancelStartupPreview: () => finish?.()
  })));
  s.visible = true;
  s.open = true;
  try {
    const playing = s.previewStartup();
    await Promise.resolve();
    finish();
    await playing;
    assert.equal(target.calls, 0);
    frames.splice(0).forEach((callback) => callback());
    assert.equal(target.calls, 1);
    const cancelled = s.previewStartup();
    await Promise.resolve();
    s.cancelStartupPreview();
    s.open = false;
    await cancelled;
    frames.splice(0).forEach((callback) => callback());
    assert.equal(target.calls, 1);
  } finally { globalThis.document = previousDocument; }
});

async function settingsControls(t, engine = chromium) {
  const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const styles = 'src/shell/desktop-shell/styles/desktop';
  // The contract runner detects chromium.launch to share its existing browser.
  const browser = await (engine === webkit ? webkit.launch() : chromium.launch());
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, reducedMotion: 'no-preference' });
  const css = await source(`${styles}/theme-settings.css`);
  const controls = await source(`${styles}/theme-settings-controls.css`);
  const menu = await source('templates/modules/shell/settings/menu-control.html');
  await page.setContent(`<style>${controls}\n${css.replace(/^@import .*$/gm, '')}</style>
    <div class="theme-settings-layer"><main style="pointer-events:auto">${menu}</main></div>`);
  await page.evaluate(() => {
    document.querySelector('main').replaceChildren(
      document.querySelector('[data-setting-path="header.time.hour_cycle"]'),
      document.querySelector('[data-setting-path="header.time.enabled"]'),
    );
  });
  return page;
}

test('小时制高光贴合原按钮，快速反向从途中继续，未初始化和降级时不生成高光', (t) => checkHourHighlight(t, chromium));
test('WebKit 切换小时制时维持同一个高光过渡', {
  skip: !existsSync(webkit.executablePath()) && '未安装当前 Playwright 对应的 WebKit'
}, (t) => checkHourHighlight(t, webkit));

async function checkHourHighlight(t, engine) {
  const page = await settingsControls(t, engine);
  const group = page.getByRole('radiogroup');
  const result = await group.evaluate((el) => {
    const [first, last] = el.children;
    const highlight = getComputedStyle(el, '::after');
    const left = () => parseFloat(highlight.left);
    const transitions = () => el.getAnimations({ subtree: true });
    const select = (target) => {
      for (const button of el.children) {
        button.classList.toggle('is-selected', button === target);
        button.setAttribute('aria-checked', String(button === target));
        button.tabIndex = button === target ? 0 : -1;
      }
    };
    const empty = highlight.content;
    select(last);
    const start = left();
    const initial = transitions().length;
    const bounds = last.getBoundingClientRect();
    const width = parseFloat(highlight.width);
    select(first);
    // Seek within the same frame so a busy CI runner cannot skip the reversal.
    const forward = transitions();
    for (const animation of forward) animation.currentTime = 60;
    const midway = left();
    select(last);
    const reversed = left();
    const back = transitions();
    for (const animation of back) animation.finish();
    const end = left();
    last.disabled = true;
    return { empty, initial, start, width, expectedLeft: bounds.left - el.getBoundingClientRect().left,
      expectedWidth: bounds.width, durations: forward.map((a) => a.effect.getTiming().duration),
      midway, reversed, count: back.length, end, disabled: highlight.content, background: getComputedStyle(last).backgroundColor };
  });
  assert.equal(result.empty, 'none');
  assert.equal(result.initial, 0);
  assert.ok(Math.abs(result.start - result.expectedLeft) < 0.02);
  assert.ok(Math.abs(result.width - result.expectedWidth) < 0.02);
  assert.deepEqual(result.durations, [180, 180]);
  assert.ok(result.midway > 2 && result.midway < result.start);
  assert.ok(Math.abs(result.reversed - result.midway) < 0.02);
  assert.equal(result.count, 2);
  assert.equal(result.end, result.start);
  assert.equal(result.disabled, 'none');
  assert.equal(result.background, 'rgb(255, 255, 255)');

  await group.evaluate((el) => {
    el.lastElementChild.disabled = false;
    document.body.classList.add('dark');
  });
  const tab = engine === webkit && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  const shadow = () => group.evaluate((el) => getComputedStyle(el, '::after').boxShadow);
  const resting = await shadow();
  await page.keyboard.press(tab);
  assert.equal(await group.evaluate((el) => el.lastElementChild.matches(':focus-visible')), true);
  assert.notEqual(await shadow(), resting);
  await group.getByRole('radio').first().focus();
  assert.equal(await shadow(), resting, '焦点临时离开选中按钮时不要绘制第二个焦点环');
  await group.getByRole('radio').last().focus();
  const row = page.locator('[data-setting-path="header.time.hour_cycle"]');
  const focused = await row.screenshot({ animations: 'disabled' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await group.evaluate((el) => getComputedStyle(el, '::after').content), 'none');
  assert.ok(focused.equals(await row.screenshot({ animations: 'disabled' })), '深色键盘焦点与原选中样式一致');
}

test('开关仅按压时向内伸长，取消、键盘、禁用和减少动态效果保持原生状态', async (t) => {
  const page = await settingsControls(t);
  const input = page.getByRole('checkbox');
  const thumb = () => input.evaluate((el) => {
    const track = el.nextElementSibling;
    for (const animation of track.getAnimations({ subtree: true })) animation.finish();
    const style = getComputedStyle(track, '::after');
    return [el.checked, track.offsetWidth, track.offsetHeight, parseFloat(style.width), parseFloat(style.height),
      style.transform === 'none' ? 0 : new DOMMatrix(style.transform).m41];
  });
  const off = [false, 32, 18, 14, 14, 0];
  const on = [true, 32, 18, 14, 14, 14];
  await page.locator('label').hover();
  assert.deepEqual(await thumb(), off);
  await page.mouse.down();
  assert.deepEqual(await thumb(), [false, 32, 18, 16, 14, 0]);
  await page.mouse.move(1, 1);
  await page.mouse.up();
  assert.deepEqual(await thumb(), off);
  await page.locator('.theme-settings-switch').click();
  assert.deepEqual(await thumb(), on);
  await input.focus();
  await page.keyboard.down('Space');
  assert.deepEqual(await thumb(), [true, 32, 18, 16, 14, 12]);
  await page.keyboard.up('Space');
  assert.deepEqual(await thumb(), off);
  await input.evaluate((el) => { el.disabled = true; });
  await page.mouse.down();
  assert.deepEqual(await thumb(), off);
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await input.evaluate((el) => { el.disabled = false; });
  await page.mouse.down();
  assert.deepEqual(await thumb(), off);
  await page.mouse.up();
  assert.equal(await page.locator('.theme-settings-switch').evaluate((el) => getComputedStyle(el, '::after').transitionProperty), 'none');
  assert.deepEqual(await thumb(), on);
});

test('纯 v1 设置按搜索结果进入真实面板并聚焦、编辑对应控件', async t => {
  const { build } = await import('esbuild');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 800 } });
  const panes = await Promise.all(['apps', 'appearance', 'widgets'].map(name =>
    readFile(`templates/modules/shell/settings/${name}.html`, 'utf8')));
  await page.setContent(`<main data-theme-settings-window x-data>${panes.join('')}</main>`);
  const bundle = await build({ write: false, bundle: true, format: 'iife', stdin: {
    resolveDir: process.cwd(), contents: `
      import Alpine from 'alpinejs';
      import { registerThemeSettings } from './src/shell/desktop-shell/runtime/desktop/theme-settings.js';
      import { SETTINGS_FIELDS, buildThemeSettingsDraft } from './src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';
      registerThemeSettings(Alpine);
      const store = window.settings = Alpine.store('themeSettings');
      Object.assign(store, { visible: true, open: true, baseline: buildThemeSettingsDraft({}), draft: buildThemeSettingsDraft({}),
        loadResources() {}, applyRuntimePreview() {} });
      window.fields = SETTINGS_FIELDS.filter(f => !f.legacyPath && !f.path.startsWith('visual.glass_'));
      Alpine.start();
    `
  } });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const fields = await page.evaluate(() => window.fields);
  assert.equal(fields.length, 19);
  for (const term of ['排版', '整理方向', '时光机', '版权', '锁屏', '图库', '书架', '追番', '卡面材质', 'CoverFlow']) {
    assert.ok(await page.evaluate(term => {
      settings.query = term;
      return settings.searchResults().some(result => fields.some(field => field.path === result.path));
    }, term), term);
  }
  for (const field of fields) {
    await page.evaluate(key => {
      settings.query = key;
      settings.focusSetting(settings.searchResults()[0].path);
    }, field.path);
    await page.waitForFunction(key => document.activeElement.closest('[data-setting-path]')?.dataset.settingPath === key,
      field.path, { timeout: 2000 });
    const control = page.locator(`[data-setting-path="${field.path}"] :is(input, select)`);
    assert.equal(await control.count(), 1);
    if (field.options) {
      assert.deepEqual(await control.locator('option').evaluateAll(opts => opts.map(o => o.value)), field.options.map(o => o.value));
      await control.selectOption(field.options.find(o => o.value !== field.default).value);
    } else if (field.type === 'boolean') {
      assert.equal(await control.isChecked(), field.default, field.path);
      await control.setChecked(!field.default);
    } else await control.fill(field.type === 'url' ? 'https://example.test/license' : 'CC BY');
    assert.ok(await page.evaluate(key => settings.dirtyPaths.includes(key), field.path), field.path);
  }
});

test('旧站点墙纸在打开设置时与选中项同步', () => {
  for (const [preset, current] of Object.entries({
    'aurora-mint': 'deep-sea', 'coral-haze': 'sonoma-sunset',
    'arctic-pearl': 'tahoe-dawn', 'midnight-indigo': 'graphite-night'
  })) {
    for (const key of ['visual', 'desktop']) {
      const store = fixture({ [key]: { background: { preset } } });
      assert.equal(store.previewWallpaperPreset(), current);
      assert.equal(store.value('desktop.background.preset'), current);
    }
  }
});
