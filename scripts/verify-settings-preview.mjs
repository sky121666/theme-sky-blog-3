import { sanitizeWallpaperUrl } from '../src/config-schema/sanitize.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { mergeSettingsChanges } from '../src/shell/desktop-shell/runtime/desktop/settings-model/save.js';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const core = await import(pathToFileURL(path.join(root, 'src/shell/desktop-shell/runtime/desktop/theme-settings-core.js')).href);
const source = fs.readFileSync(path.join(root, 'src/shell/desktop-shell/runtime/desktop/theme-settings.js'), 'utf8');
const moduleStart = source.indexOf('const SETTINGS_CLOSE_DELAY');
assert.ok(moduleStart > 0, 'Settings runtime module body missing');
const supportingSource = ['category-appearances', 'color-controls', 'preview', 'panels', 'startup'].map((name) => fs.readFileSync(path.join(root, `src/shell/desktop-shell/runtime/desktop/settings-model/${name}.js`), 'utf8').replace(/^import .*?;\n/gm, '').replace(/export (function|const) /g, '$1 ')).join('\n');
const runtimeSource = (supportingSource + '\n' + source.slice(moduleStart)).replace('export function registerThemeSettings', 'function registerThemeSettings')
  .concat('\nregisterThemeSettings.previewApi = { captureRuntimeSnapshot, restoreBodyRuntime, restoreDockRuntime, restoreHeaderIcons, restoreStoredTheme, restoreDesktopViewport, applyBodyPreview, applyDockPreview, applyMenubarPreview, applyWidgetPreview, applyHeaderIconPreview }; registerThemeSettings;');
function createStyle() {
  const properties = new Map();
  return {
    background: '', backgroundColor: '', backgroundImage: '', backgroundPosition: '', backgroundSize: '', backgroundRepeat: '',
    setProperty(name, value) { properties.set(name, String(value)); }, getPropertyValue(name) { return properties.get(name) || ''; }, removeProperty(name) { properties.delete(name); }
  };
}
function createClassList() {
  const values = new Set();
  return {
    add(value) { values.add(value); }, remove(value) { values.delete(value); }, contains(value) { return values.has(value); },
    [Symbol.iterator]() { return values[Symbol.iterator](); }
  };
}
function createHarness(config = {}) {
  const timers = new Map();
  const images = [];
  const events = [];
  const dockEvents = [];
  const animationFrames = new Map();
  let nextAnimationFrame = 0;
  const stored = new Map([['theme', 'dark']]);
  let nextTimer = 0;
  let mutationGate = Promise.resolve();
  let latestConfig = config;
  class FixtureImage {
    constructor() { images.push(this); }
    set src(value) { this.url = value; }
    get src() { return this.url; }
    load() { this.onload?.(); }
    fail() { this.onerror?.(); }
  }
  class FixtureElement {
  }
  class FixtureCustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  }
  const body = { dataset: {}, classList: createClassList(), style: createStyle() };
  const dock = { dataset: {}, style: createStyle(), querySelectorAll() { return []; }, dispatchEvent(event) { dockEvents.push(event); } };
  const menubar = { dataset: { siteTitle: 'Fixture Site', siteFallbackTitle: 'Fixture Site' } };
  const gridShell = { isConnected: true, scrollTop: 210, scrollLeft: 12 };
  const document = {
    body, activeElement: new FixtureElement(),
    querySelector(selector) {
      if (selector === '.dock-container')
        return dock; if (selector === '.menubar')
        return menubar; if (selector === '.desktop-surface .desktop-widgets-grid-shell')
        return gridShell; return null;
    },
    querySelectorAll() { return []; }
  };
  const window = {
    requestAnimationFrame(callback) {
      const id = ++nextAnimationFrame;
      animationFrames.set(id, callback);
      queueMicrotask(() => {
        if (!animationFrames.has(id))
          return;
        animationFrames.delete(id);
        callback();
      });
      return id;
    }, cancelAnimationFrame(id) { animationFrames.delete(id); }, setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }, dispatchEvent(event) { events.push(event); }
  };
  const localStorage = {
    getItem(key) { return stored.has(key) ? stored.get(key) : null; }, setItem(key, value) { stored.set(key, String(value)); },
    removeItem(key) { stored.delete(key); }
  };
  const themeStore = { setMode(mode) { stored.set('theme', mode); }, refresh() { } };
  const stores = new Map([['theme', themeStore]]);
  const Alpine = {
    store(name, value) {
      if (arguments.length > 1)
        stores.set(name, value);
      return stores.get(name);
    }
  };
  const registerThemeSettings = vm.runInNewContext(runtimeSource, {
    ...core, sanitizeWallpaperUrl, loadSettingsSave: async () => ({ mergeSettingsChanges }),
    document, window, localStorage, Image: FixtureImage, HTMLElement: FixtureElement, CustomEvent: FixtureCustomEvent, loadThemeConfigClient: async () => ({
      mutateThemeConfig: async (endpoint, mutate) => {
        assert.equal(endpoint, '/fixture');
        await mutationGate;
        latestConfig = mutate(latestConfig);
        return { config: latestConfig };
      }
    }), registerLeaveGuard: () => () => { }, registerThemeSettingsAssetPicker: () => { },
    sanitizeIconSvg: () => '', isCoveredNativeBeforeUnload: () => false
  }, { filename: 'theme-settings.js' });
  registerThemeSettings(Alpine, registerThemeSettings.previewApi);
  const store = Alpine.store('themeSettings');
  store.endpoint = '/fixture';
  store.themeName = 'fixture';
  store.canOpen = true;
  store.baseline = core.buildThemeSettingsDraft(config);
  store.draft = core.cloneThemeSettingsValue(store.baseline);
  return {
    stores, store, body, dock, gridShell, images, events, dockEvents, stored, timers, saved: () => latestConfig, async open() { await store.openWindow(); }, timer(delay) {
      const entry = [...timers.values()].find((item) => item.delay === delay);
      assert.ok(entry, `Missing ${delay} ms timer`);
      return entry.callback;
    }, fire(delay) {
      const [id, entry] = [...timers.entries()].find(([, item]) => item.delay === delay) || [];
      assert.ok(entry, `Missing ${delay} ms timer`);
      timers.delete(id);
      entry.callback();
    }, holdMutation() { let release; mutationGate = new Promise((resolve) => { release = resolve; }); return release; }
  };
}
test('editing and restoring cancel an armed close callback', async () => {
  const fixture = createHarness();
  const { store } = fixture;
  await fixture.open();
  store.update('desktop.dock.icon_size', 60);
  store.close();
  const staleAfterEdit = fixture.timer(3200);
  store.update('desktop.dock.icon_size', 64);
  staleAfterEdit();
  assert.equal(store.statusMessage, '设置已修改，尚未应用。');
  store.close();
  const staleAfterRestore = fixture.timer(3200);
  store.restoreDraft();
  staleAfterRestore();
  assert.equal(store.statusTone, 'success');
  assert.equal(store.statusMessage, '已撤销本次未应用的修改。');
});
test('saving or closing cancels an armed close callback', async () => {
  const fixture = createHarness();
  const { store } = fixture;
  await fixture.open();
  store.update('desktop.dock.icon_size', 60);
  store.close();
  const staleAfterSave = fixture.timer(3200);
  assert.equal(await store.save(), true);
  staleAfterSave();
  assert.equal(store.statusTone, 'success');
  assert.match(store.statusMessage, /主题设置已保存/);
  store.update('desktop.dock.icon_size', 62);
  store.close();
  const staleAfterClose = fixture.timer(3200);
  store.close();
  fixture.fire(240);
  const messageAfterClose = store.statusMessage;
  staleAfterClose();
  assert.equal(store.statusMessage, messageAfterClose);
  assert.equal(store.visible, false);
});
test('flow follows built-in wallpaper previews only and cancel restores the saved preset', async () => {
  const fixture = createHarness({ visual: { background: { mode: 'preset', preset: 'alpine-lilac' } } });
  const { store, body } = fixture;
  body.classList.add('wallpaper-alpine-lilac');
  body.classList.add('wallpaper-flow');
  await fixture.open();
  const flow = () => body.classList.contains('wallpaper-flow');
  assert.equal(store.value('visual.background.flow'), true);
  store.update('visual.background.flow', false);
  assert.equal(flow(), false);
  assert.ok(body.classList.contains('wallpaper-alpine-lilac'));
  store.selectWallpaperPreset('deep-sea');
  assert.equal(flow(), false);
  store.update('visual.background.flow', true);
  assert.equal(flow(), true);
  store.setBackgroundMode('solid');
  assert.equal(flow(), false);
  store.setImage('visual.background.image_url', '/sample.webp');
  assert.equal(flow(), false);
  fixture.images.at(-1).load();
  assert.equal(flow(), false);
  store.close(true);
  fixture.fire(240);
  assert.equal(flow(), true);
  assert.ok(body.classList.contains('wallpaper-alpine-lilac'));
  assert.ok(!body.classList.contains('wallpaper-deep-sea'));
});
test('explicitly disabled wallpaper flow survives saving and reopening settings', async () => {
  const fixture = createHarness({ visual: { background: { mode: 'preset', preset: 'graphite-night' } } });
  const { store, body } = fixture;
  await fixture.open();
  store.update('visual.background.flow', false);
  assert.equal(await store.save(), true);
  store.close(true);
  fixture.fire(240);
  await fixture.open();
  assert.equal(store.value('visual.background.flow'), false);
  store.update('visual.background.flow', true);
  store.restoreDraft();
  assert.equal(body.classList.contains('wallpaper-flow'), false);
  assert.ok(body.classList.contains('wallpaper-graphite-night'));
});
test('slow saved wallpaper has a stable restore snapshot and keeps a newer draft', async () => {
  const url = 'https://example.test/saved-wallpaper.webp';
  const fixture = createHarness({ visual: { background: { mode: 'preset', image_url: url } } });
  const { store, body } = fixture;
  await fixture.open();
  store.update('visual.background.mode', 'image');
  assert.equal(body.style.backgroundColor, '#0f172a', 'pending image needs a usable fallback');
  const release = fixture.holdMutation();
  const saving = store.save();
  await Promise.resolve();
  store.update('desktop.dock.icon_size', 64);
  release();
  assert.equal(await saving, true);
  assert.match(store.runtimeSnapshot.body.background, /saved-wallpaper\.webp/);
  assert.equal(store.draft.desktop.dock.icon_size, 64);
  assert.ok(store.dirtyPaths.includes('desktop.dock.icon_size'));
  assert.equal(fixture.stored.get('theme'), 'dark', 'save should preserve user theme preference');
  store.close(true);
  fixture.fire(240);
  assert.match(body.style.background, /saved-wallpaper\.webp/, 'cancel should restore saved wallpaper');
  for (const image of fixture.images)
    image.load();
  assert.match(body.style.background, /saved-wallpaper\.webp/, 'late callbacks must not alter closed settings');
  assert.equal(store.readyWallpaperUrl, '', 'late callbacks must not mark a closed preview ready');
});
test('stale wallpaper URL and failed loading cannot replace the current preview', async () => {
  const fixture = createHarness();
  const { store, body } = fixture;
  await fixture.open();
  store.draft.visual.background.mode = 'image';
  store.draft.visual.background.image_url = 'https://example.test/old.webp';
  store.applyRuntimePreview('visual.background.image_url');
  const oldImage = fixture.images.at(-1);
  store.draft.visual.background.image_url = 'https://example.test/new.webp';
  oldImage.load();
  assert.equal(store.readyWallpaperUrl, '');
  assert.doesNotMatch(body.style.background, /new\.webp/, 'new URL must wait for its own load');
  store.applyRuntimePreview('visual.background.image_url');
  fixture.images.at(-1).fail();
  assert.equal(body.style.backgroundColor, '#0f172a');
  assert.equal(store.statusTone, 'error');
  store.close(true);
  fixture.fire(240);
  assert.equal(body.style.background, '');
});
test('cancelling glass preview restores the SSR values inherited by floating controls', async () => {
  const fixture = createHarness();
  const { store, body } = fixture;
  body.style.setProperty('--sky-glass-clarity', '0.32');
  body.style.setProperty('--sky-glass-tint-light', '0.81');
  await fixture.open();
  store.update('visual.glass_clarity', 78);
  store.update('visual.glass_tint_light', 1.2);
  store.update('visual.glass_tint_dark', 0.7);
  assert.equal(body.style.getPropertyValue('--sky-glass-clarity'), '0.78');
  assert.equal(body.style.getPropertyValue('--sky-glass-tint-light'), '1.2');
  assert.equal(body.style.getPropertyValue('--sky-glass-tint-dark'), '0.7');
  store.close(true);
  fixture.fire(240);
  assert.equal(body.style.getPropertyValue('--sky-glass-clarity'), '0.32');
  assert.equal(body.style.getPropertyValue('--sky-glass-tint-light'), '0.81');
  assert.equal(body.style.getPropertyValue('--sky-glass-tint-dark'), '');
});
test('Dock preview does not broadcast widget or menubar changes', async () => {
  const fixture = createHarness();
  const { store } = fixture;
  await fixture.open();
  store.update('desktop.dock.icon_size', 60);
  assert.equal(fixture.dockEvents.length, 1);
  assert.equal(fixture.events.filter((event) => event.type === 'theme:widget-settings-change').length, 0);
  assert.equal(fixture.events.filter((event) => event.type === 'theme:menubar-settings-change').length, 0);
  store.update('widgets.weather.city_name', '上海');
  assert.equal(fixture.dockEvents.length, 1, 'weather edit must not resync Dock');
  assert.equal(fixture.events.filter((event) => event.type === 'theme:widget-settings-change').length, 1);
  store.applyRuntimePreview();
  assert.equal(fixture.dockEvents.length, 2, 'empty path should refresh all groups');
  assert.equal(fixture.events.filter((event) => event.type === 'theme:menubar-settings-change').length, 1);
  store.close(true);
  fixture.fire(240);
  assert.equal(fixture.dockEvents.length, 3, 'cancel should restore Dock completely');
  assert.equal(fixture.events.filter((event) => event.type === 'theme:widget-settings-change').length, 3, 'full preview and cancel should both update widgets');
});
test('cancel restores the desktop scroll context captured before Dock preview', async () => {
  const { store, gridShell } = createHarness();
  await store.openWindow();
  store.update('desktop.dock.icon_size', 64);
  gridShell.scrollTop = 20;
  gridShell.scrollLeft = 0;
  store.restoreDraft();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gridShell.scrollTop, 210);
  assert.equal(gridShell.scrollLeft, 12);
  assert.equal(store.hasDirtyChanges(), false);
});
test('菜单背景预览计算前景色，取消后同时恢复背景和前景变量', async () => {
  const fixture = createHarness({ desktop: { menubar: { dropdown_light_bg: 'rgba(20, 30, 40, 0.8)' } } });
  const { store, body } = fixture;
  body.style.setProperty('--mac-header-dropdown-light-bg', 'rgba(20, 30, 40, 0.8)');
  body.style.setProperty('--mac-header-dropdown-light-fg', '#FFFFFF');
  await fixture.open();
  store.update('desktop.menubar.dropdown_light_bg', '#ffffff');
  assert.equal(body.style.getPropertyValue('--mac-header-dropdown-light-bg'), '#FFFFFF');
  assert.equal(body.style.getPropertyValue('--mac-header-dropdown-light-fg'), '#17212F');
  store.close(true);
  fixture.fire(240);
  assert.equal(body.style.getPropertyValue('--mac-header-dropdown-light-bg'), 'rgba(20, 30, 40, 0.8)');
  assert.equal(body.style.getPropertyValue('--mac-header-dropdown-light-fg'), '#FFFFFF');
});
test('discarding on close restores the same connected desktop viewport', async () => {
  const { store, gridShell } = createHarness();
  await store.openWindow();
  store.update('desktop.dock.icon_size', 64);
  gridShell.scrollTop = 20;
  store.close(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gridShell.scrollTop, 210);
});
test('a new preview cancels a queued scroll restoration', async () => {
  const { store, gridShell } = createHarness();
  await store.openWindow();
  store.update('desktop.dock.icon_size', 64);
  store.restoreDraft();
  store.update('desktop.dock.icon_size', 60);
  gridShell.scrollTop = 10;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gridShell.scrollTop, 10);
});
test('scroll restoration never writes to a detached desktop', async () => {
  const { store, gridShell } = createHarness();
  await store.openWindow();
  store.update('desktop.dock.icon_size', 64);
  gridShell.scrollTop = 20;
  gridShell.isConnected = false;
  store.restoreDraft();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gridShell.scrollTop, 20);
});

const PURE_V1_FIELD_PATHS = new Set([
  'visual.typography.cjk_autospace', 'visual.typography.tabular_nums', 'widgets.icons.arrange_direction',
  'pages.reader.show_toc', 'pages.reader.show_copyright', 'pages.reader.default_license',
  'pages.reader.default_license_url', 'pages.reader.show_ai_disclosure', 'pages.archives.default_view',
  'pages.archives.enable_time_machine', 'pages.auth.lockscreen_clock', 'pages.auth.lockscreen_glass_card',
  'plugins.photos.enable_coverflow', 'plugins.photos.default_layout', 'plugins.docsme.enable_3d_bookshelf',
  'plugins.douban.enable_3d_books', 'plugins.bangumis.default_tab', 'plugins.equipments.default_card_finish',
  'plugins.shop.enable_coverflow'
]);

test('19 个纯 v1 控件支持预览、撤销、冲突保护及增量保存回读', async () => {
  const original = { data: { plugins: { future: 7 }, widgets: { icons: { future: true } }, pages: { reader: { future: 'keep' } } } };
  const fixture = createHarness(original);
  const { store, body } = fixture;
  Object.assign(body.dataset, { cjkAutospace: 'true', tabularNums: 'true' });
  await fixture.open();
  const fields = core.SETTINGS_FIELDS.filter(f => PURE_V1_FIELD_PATHS.has(f.path));
  assert.equal(fields.length, 19);
  const edits = fields.map(f => [f.path, f.type === 'boolean' ? !f.default : f.options?.find(o => o.value !== f.default)?.value
    ?? (f.type === 'url' ? 'https://example.test/license' : 'CC BY')]);
  const edit = () => edits.forEach(([key, value]) => store.update(key, value));
  edit();
  assert.equal(store.dirtyPaths.length, 19);
  assert.deepEqual(body.dataset, { cjkAutospace: 'false', tabularNums: 'false' });
  store.restoreDraft();
  assert.equal(store.dirtyPaths.length, 0);
  assert.deepEqual(body.dataset, { cjkAutospace: 'true', tabularNums: 'true' });
  edit();
  assert.throws(() => mergeSettingsChanges({ plugins: { bangumis: { default_tab: 'done' } } },
    store.draft, store.dirtyPaths, { baseline: store.baseline }), /其他位置修改/);
  assert.equal(await store.save(), true);
  assert.equal(store.dirtyPaths.length, 0);
  const saved = fixture.saved();
  const reloaded = core.buildThemeSettingsDraft(saved);
  for (const [key, value] of edits) {
    assert.equal(core.themeSettingsValueAt(saved.data, key), value, key);
    assert.equal(core.themeSettingsValueAt(reloaded, key), value, key);
  }
  assert.equal(saved.data.plugins.future, 7);
  assert.equal(saved.data.pages.reader.future, 'keep');
  assert.deepEqual(saved.data.widgets, { icons: { future: true, arrange_direction: 'left' } });
});

test('empty and unsafe image drafts retain the selected preset and open the picker on request', async () => {
  const fixture = createHarness();
  const { stores, store, body, images } = fixture;
  await fixture.open();
  let opened;
  stores.set('themeAssets', { openImage: path => { opened = path; } });
  store.selectWallpaperPreset('deep-sea');
  assert.equal(store.setBackgroundMode('image'), false);
  assert.equal(opened, 'visual.background.image_url');
  assert.equal(store.value('visual.background.mode'), 'preset');
  for (const image_url of ['', '  ', '//example.org/path', 'file:///tmp/a', '/bad(image).png']) {
    Object.assign(store.draft.visual.background, { mode: 'image', image_url, flow: true });
    store.applyRuntimePreview();
    assert.ok(body.classList.contains('wallpaper-deep-sea'));
    assert.ok(body.classList.contains('wallpaper-flow'));
    assert.equal(images.length, 0);
  }
  store.update('visual.background.flow', false);
  assert.equal(body.classList.contains('wallpaper-flow'), false);
});
