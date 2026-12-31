import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { sanitizeWallpaperUrl } from '../../src/config-schema/sanitize.ts';
import * as core from '../../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';
import { mergeSettingsChanges } from '../../src/shell/desktop-shell/runtime/desktop/settings-model/save.js';

const root = process.cwd();
const source = fs.readFileSync(path.join(root, 'src/shell/desktop-shell/runtime/desktop/theme-settings.js'), 'utf8');
const moduleStart = source.indexOf('const SETTINGS_CLOSE_DELAY');
assert.ok(moduleStart > 0, 'Settings runtime module body missing');
const supportingSource = ['category-appearances', 'color-controls', 'preview', 'panels', 'startup']
  .map((name) => fs.readFileSync(path.join(root, `src/shell/desktop-shell/runtime/desktop/settings-model/${name}.js`), 'utf8')
    .replace(/^import .*?;\n/gm, '')
    .replace(/export (function|const) /g, '$1 '))
  .join('\n');
const runtimeSource = (supportingSource + '\n' + source.slice(moduleStart))
  .replace('export function registerThemeSettings', 'function registerThemeSettings')
  .concat('\nregisterThemeSettings.previewApi = { captureRuntimeSnapshot, restoreBodyRuntime, restoreDockRuntime, restoreHeaderIcons, restoreStoredTheme, restoreDesktopViewport, applyBodyPreview, applyDockPreview, applyMenubarPreview, applyWidgetPreview, applyHeaderIconPreview }; registerThemeSettings;');

function createStyle() {
  const properties = new Map();
  return {
    background: '', backgroundColor: '', backgroundImage: '', backgroundPosition: '', backgroundSize: '', backgroundRepeat: '',
    setProperty(name, value) { properties.set(name, String(value)); },
    getPropertyValue(name) { return properties.get(name) || ''; },
    removeProperty(name) { properties.delete(name); }
  };
}

function createClassList() {
  const values = new Set();
  return {
    add(value) { values.add(value); },
    remove(value) { values.delete(value); },
    contains(value) { return values.has(value); },
    [Symbol.iterator]() { return values[Symbol.iterator](); }
  };
}

export function createSettingsPreviewHarness(config = {}) {
  let navigationGuard;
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
  class FixtureElement {}
  class FixtureCustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  }

  const body = { dataset: {}, classList: createClassList(), style: createStyle() };
  const dock = { dataset: {}, style: createStyle(), querySelectorAll() { return []; }, dispatchEvent(event) { dockEvents.push(event); } };
  const menubar = { dataset: { siteTitle: 'Fixture Site', siteFallbackTitle: 'Fixture Site' } };
  const gridShell = { isConnected: true, scrollTop: 210, scrollLeft: 12 };
  const document = {
    body,
    activeElement: new FixtureElement(),
    querySelector(selector) {
      if (selector === '.dock-container') return dock;
      if (selector === '.menubar') return menubar;
      if (selector === '.desktop-surface .desktop-widgets-grid-shell') return gridShell;
      return null;
    },
    querySelectorAll() { return []; }
  };
  const window = {
    removeEventListener() {},
    requestAnimationFrame(callback) {
      const id = ++nextAnimationFrame;
      animationFrames.set(id, callback);
      queueMicrotask(() => {
        if (!animationFrames.has(id)) return;
        animationFrames.delete(id);
        callback();
      });
      return id;
    },
    cancelAnimationFrame(id) { animationFrames.delete(id); },
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    dispatchEvent(event) { events.push(event); }
  };
  const localStorage = {
    getItem(key) { return stored.has(key) ? stored.get(key) : null; },
    setItem(key, value) { stored.set(key, String(value)); },
    removeItem(key) { stored.delete(key); }
  };
  const themeStore = { setMode(mode) { stored.set('theme', mode); }, refresh() {} };
  const stores = new Map([['theme', themeStore]]);
  const Alpine = {
    store(name, value) {
      if (arguments.length > 1) stores.set(name, value);
      return stores.get(name);
    }
  };

  const registerThemeSettings = vm.runInNewContext(runtimeSource, {
    ...core,
    sanitizeWallpaperUrl,
    loadSettingsSave: async () => ({ mergeSettingsChanges }),
    document,
    window,
    localStorage,
    Image: FixtureImage,
    HTMLElement: FixtureElement,
    CustomEvent: FixtureCustomEvent,
    loadThemeConfigClient: async () => ({
      mutateThemeConfig: async (endpoint, mutate) => {
        assert.equal(endpoint, '/fixture');
        await mutationGate;
        latestConfig = mutate(latestConfig);
        return { config: latestConfig };
      }
    }),
    registerLeaveGuard: (guard) => { navigationGuard = guard; return () => {}; },
    registerThemeSettingsAssetPicker: () => {},
    sanitizeIconSvg: () => '',
    isCoveredNativeBeforeUnload: () => false
  }, { filename: 'theme-settings.js' });

  registerThemeSettings(Alpine, registerThemeSettings.previewApi);
  const store = Alpine.store('themeSettings');
  store.endpoint = '/fixture';
  store.themeName = 'fixture';
  store.canOpen = true;
  store.baseline = core.buildThemeSettingsDraft(config);
  store.draft = core.cloneThemeSettingsValue(store.baseline);

  return {
    guard: () => navigationGuard,
    stores,
    store,
    body,
    dock,
    gridShell,
    images,
    events,
    dockEvents,
    stored,
    timers,
    saved: () => latestConfig,
    async open() { await store.openWindow(); },
    timer(delay) {
      const entry = [...timers.values()].find((item) => item.delay === delay);
      assert.ok(entry, `Missing ${delay} ms timer`);
      return entry.callback;
    },
    fire(delay) {
      const [id, entry] = [...timers.entries()].find(([, item]) => item.delay === delay) || [];
      assert.ok(entry, `Missing ${delay} ms timer`);
      timers.delete(id);
      entry.callback();
    },
    holdMutation() {
      let release;
      mutationGate = new Promise((resolve) => { release = resolve; });
      return release;
    }
  };
}
