import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
test('eliminates ghost glass_*_color fields, 12x desktopLayoutJson substring scans, and defaults drift in modularized shell templates', () => {
  const layout = fs.readFileSync('templates/modules/shell/layout.html', 'utf8');
  assert.ok(!layout.includes('glass_light_color') && !layout.includes('glass_dark_color'), 'layout.html must not contain ghost glass_light_color / glass_dark_color fields');
  assert.ok(!layout.includes('rgba(53, 53, 56, 0.82)') && !layout.includes('rgba(40, 40, 42, 0.9)'), 'layout.html must not retain drifted hardcoded dropdown colors');
  assert.ok(layout.split(/\r?\n/).length <= 350, `layout.html must be modularized to <= 350 lines (actual: ${layout.split(/\r?\n/).length})`);
  for (const modPath of ['templates/modules/config/resolve.html', 'templates/modules/shell/head-meta.html', 'templates/modules/shell/css-vars.html', 'templates/modules/shell/desktop-stage.html',
    'templates/modules/shell/window-host.html']) {
    assert.equal(fs.existsSync(modPath), true, `Missing extracted SSR module: ${modPath}`);
  }
  const resolveHtml = fs.readFileSync('templates/modules/config/resolve.html', 'utf8');
  assert.ok(resolveHtml.includes('active_sources'), 'resolve.html must consume precomputed widgets.active_sources');
  assert.ok(!resolveHtml.includes('glass_light_color') && !resolveHtml.includes('glass_dark_color'));
  const cssVarsHtml = fs.readFileSync('templates/modules/shell/css-vars.html', 'utf8');
  assert.ok(cssVarsHtml.includes('--sky-glass-clarity'), 'css-vars.html must emit sanitized --sky-glass-clarity');
  assert.ok(cssVarsHtml.includes('rgba(88, 92, 100, 0.66)'), 'css-vars.html must use unified light dropdown default');
  assert.ok(cssVarsHtml.includes('rgba(70, 74, 82, 0.72)'), 'css-vars.html must use unified dark dropdown default');
  const postHtml = fs.readFileSync('templates/modules/browser-reader/post.html', 'utf8');
  assert.ok(postHtml.includes('creation_type') && postHtml.includes('ai_disclosure_note'), 'Reader post.html must wire Post copyright & AI annotations');
  const equipmentsHtml = fs.readFileSync('templates/modules/equipments-app/list.html', 'utf8');
  assert.ok(equipmentsHtml.includes('data-card-finish') && equipmentsHtml.includes('card_back_specs'), 'Equipments list.html must wire 7-finish 3D card annotations');
});
test('syncs frontend theme-settings model with config-schema including live --sky-glass-clarity slider and active_sources persistence', async () => {
  const core = await import('../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js');
  const preview = await import('../src/shell/desktop-shell/runtime/desktop/settings-model/preview.js');
  const persistenceWrite = await import('../src/shell/desktop-shell/runtime/widgets/persistence-write.js');
  const v1Loaded = core.buildThemeSettingsDraft({
    visual: {
      color_scheme: 'dark', glass_clarity: 75, glass_edge_refraction: false,
      palette: { mode: 'custom', accent_color: '#FF453A' }
    }, plugins: { shop: { display: { dock_entry_enabled: true } } }
  });
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'visual.glass_clarity'), 75);
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'visual.glass_edge_refraction'), false);
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'visual.color_scheme'), 'dark');
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'visual.palette.accent_color'), '#FF453A');
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'plugins.shop.display.dock_entry_enabled'), true);
  assert.equal(core.themeSettingsValueAt(v1Loaded, 'header.theme.default_mode'), undefined);
  const rootProps = new Map();
  const bodyProps = new Map();
  const prevDoc = globalThis.document;
  globalThis.document = {
    documentElement: {
      dataset: {}, style: {
        setProperty: (k, v) => rootProps.set(k, String(v)), getPropertyValue: (k) => rootProps.get(k) || '',
        removeProperty: (k) => rootProps.delete(k)
      }
    }, body: {
      classList: { add() { }, remove() { }, [Symbol.iterator]: function*() { } }, style: {
        setProperty: (k, v) => bodyProps.set(k, String(v)),
        getPropertyValue: (k) => bodyProps.get(k) || '', removeProperty: (k) => bodyProps.delete(k)
      }
    }
  };
  try {
    const edited = core.updateThemeSettingsDraft(v1Loaded, 'visual.glass_clarity', 75);
    preview.applyBodyPreview(edited);
    assert.equal(rootProps.get('--sky-glass-clarity'), '0.75');
  }
  finally {
    globalThis.document = prevDoc;
  }
  const layoutPayload = JSON.stringify({ version: 3, layoutVersion: 'v1', hasFullIconDefs: true, icons: [], instances: [{ type: 'system.weather' }, { type: 'plugin-moments.recent' }] });
  const savedLayoutCfg = persistenceWrite.applyDesktopLayoutJsonToThemeConfig({ custom_plugin: { keep: 1 } }, layoutPayload);
  assert.deepEqual(savedLayoutCfg.custom_plugin, { keep: 1 });
  assert.equal(savedLayoutCfg.widgets.active_sources.has_weather, true);
  assert.equal(savedLayoutCfg.widgets.active_sources.has_moments, true);
  assert.equal(savedLayoutCfg.widgets.active_sources.has_steam, false);
});

test('wallpaper preview uses the actual solid color or the preset without loading another image', async (t) => {
  const { sampleWallpaperOptics } = await import('../src/design-system/materials/wallpaper-optics.ts');
  const body = { style: { backgroundColor: 'rgb(0, 0, 0)' } };
  const previous = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.document = { body };
  globalThis.getComputedStyle = () => ({ getPropertyValue: (key) => key === '--sky-preset-luma' ? '0.21' : '' });
  assert.equal((await sampleWallpaperOptics('')).luma, 0);
  body.style.backgroundColor = 'rgb(255, 255, 255)';
  assert.equal((await sampleWallpaperOptics('')).luma, 1);
  body.style.backgroundColor = '';
  assert.equal((await sampleWallpaperOptics('')).luma, 0.21);
});

test('gateway uses v1 settings exclusively and shares the desktop image guard and preset fallback', () => {
  const desktop = fs.readFileSync('templates/modules/config/resolve.html', 'utf8');
  const gateway = fs.readFileSync('templates/gateway_fragments/layout.html', 'utf8');
  for (const current of ['visual?.background', 'visual?.palette', 'visual?.color_scheme', 'general?.logo?.title', 'general?.logo?.icon']) {
    assert.ok(gateway.includes(current), current);
  }
  for (const legacy of ['desktop?.background', 'desktop?.appearance', 'header?.theme?.default_mode', 'header?.logo?.title', 'header?.logo?.icon']) {
    assert.ok(!gateway.includes(legacy), `gateway must not retain ${legacy}`);
  }
  for (const key of ['rawBgPreset','bgPreset','rawBgImage','bgImageTrim','bgImageAllowed','bgImageUrl','bgMode','bgSolidColor','wallpaperClass']) {
    const rule = desktop.split('\n').find(line => line.trimStart().startsWith(key + ' =')).trim();
    assert.ok(gateway.includes(rule), key);
  }
  assert.match(desktop, /bgMode = .*mode == 'image' and bgImageUrl != null .*: 'preset'/);
  assert.match(gateway, /bgConf\?\.flow == false .* wallpaper-flow/);
  assert.match(gateway, /class="desktop-wallpaper"/);
});

test('reader defaults to no declaration and keeps legacy fields separate from explicit inherit and hide', async () => {
  const { PAGES_FIELDS } = await import('../src/config-schema/fields.ts');
  assert.equal(PAGES_FIELDS.find((f) => f.v1Path === 'pages.reader.show_copyright').default, false);
  const settings = fs.readFileSync('settings.yaml', 'utf8');
  assert.match(settings, /show_copyright: false/);
  assert.match(settings, /name: show_copyright\n\s+label: 默认显示版权声明卡\n\s+help: .+\n\s+value: false/);
  const post = fs.readFileSync('templates/modules/browser-reader/post.html', 'utf8');
  assert.match(post, /readerConf\?\.show_copyright == true/);
  assert.match(post, /copyrightMode == 'custom' or copyrightMode == ''/);
  assert.match(post, /copyrightMode != 'hide'/);
  assert.match(post, /postLicenseType != 'none' and \(customCopyright or showReaderCopyright\)/);
  assert.match(post, /creationLabel != '' or licenseName != '' or licenseUrl != ''/);
  assert.match(post, /showReaderAiDisclosure and \(postCreationType == 'ai-assisted' or/);
  assert.doesNotMatch(post, /'creation_type', 'original'|CC BY-NC-SA|人工审定/);
});

test('source and license links share a bounded HTTP(S) pattern and escaped output', () => {
  const post = fs.readFileSync('templates/modules/browser-reader/post.html', 'utf8');
  const pattern = post.match(/httpPattern=\$\{'([^']+)'\}/)[1];
  // Java Matcher.matches() covers the entire input.
  const url = new RegExp('^' + pattern.replace('(?i:https?://)', 'https?://') + '$', 'i');
  for (const value of ['https://example.org/a?x=1&y=2', 'HTTP://localhost:8090/中文', 'https://example.com#license']) {
    assert.ok(url.test(value), value);
  }
  for (const value of ['//example.org', 'javascript:alert(1)', 'https://', 'http:///a', 'https://a..b', 'https://a:65536', 'https://a/ b', 'https://a/\\b', 'https://a/"']) {
    assert.ok(!url.test(value), value);
  }
  for (const field of ['sourceUrl', 'postLicenseUrl', 'defaultLicenseUrl']) {
    assert.ok(post.includes('#strings.length(' + field + ') &lt;= 2048 and ' + field + ' matches httpPattern'));
  }
  assert.match(post, /th:href="\$\{licenseUrl\}" target="_blank" rel="noopener noreferrer" th:text="\$\{licenseText\}"/);
  assert.match(post, /th:href="\$\{safeSourceUrl\}" target="_blank" rel="noopener noreferrer"/);
  assert.match(post, /th:text="\$\{'原作者 \/ 来源：' \+ sourceAuthor\}"/);
});
