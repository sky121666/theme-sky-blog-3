import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const schemaModule = await import('../src/config-schema/index.ts').catch(() => null);
const generatorModule = await import('./generate-settings-yaml.mjs').catch(() => null);
test('resolves legacy v0.9.x 14-group ConfigMap seamlessly into v1.0 6-group config without data loss', () => {
  assert.ok(schemaModule, 'src/config-schema/index.ts must exist');
  const { resolveThemeConfigWithLegacyFallback } = schemaModule;
  const legacy = {
    appearance: { color_scheme: 'dark' }, navigation: { header: { menu_name: 'main-nav' }, dock: { menu_name: 'dock-nav' } }, header: {
      logo: { title: 'Sky Studio' }, dropdown: {
        light_bg: 'rgba(88, 92, 100, 0.66)',
        dark_bg: 'rgba(70, 74, 82, 0.72)'
      }, time: { enabled: false, hour_cycle: 24 }
    }, desktop: {
      startup: { mode: 'boot', frequency: 'every_reload' }, appearance: { mode: 'custom', accent_color: '#FF5500' },
      background: { mode: 'solid', solid_color: '#112233' }, icons: { categories: ['tech', 'design'] }
    }, dock: { appearance: { icon_size: 54, magnification_scale: 1.6 } },
    sidebar: { notification_center: { title: '消息中心', default_open: true } }, widgets: { behavior: { hide_on_mobile: true }, modules: { weather: { city_name: '杭州', refresh_minutes: 45 } } }, default_layout: {
      layout_json: JSON.stringify({
        version: 2, widgets: [{ type: 'system.weather' }, { type: 'plugin-moments.recent' }, { type: 'halo.author_card' }]
      })
    }, moments: { profile: { display_name: '生活瞬间' } }, douban: { style: { color_mode: 'theme' } },
    links: { profile: { display_name: '友人帐' } }, steam: { cover: { image_url: '/upload/steam-banner.webp' } }, equipments: { profile: { display_name: '生产力装备' } }, shop: {
      display: { dock_entry_enabled: true },
      home: { hero_title: 'Sky Store' }
    }, developer: { debug_mode: true }
  };
  const resolved = resolveThemeConfigWithLegacyFallback(legacy);
  assert.equal(resolved.general.logo.title, 'Sky Studio');
  assert.equal(resolved.general.navigation.header_menu_name, 'main-nav');
  assert.equal(resolved.general.navigation.dock_menu_name, 'dock-nav');
  assert.equal(resolved.general.startup.mode, 'boot');
  assert.equal(resolved.general.startup.frequency, 'every_reload');
  assert.equal(resolved.general.developer.debug_mode, true);
  assert.equal(resolved.visual.color_scheme, 'dark');
  assert.equal(resolved.visual.glass_clarity, 50);
  assert.equal(resolved.visual.glass_edge_refraction, true);
  assert.equal(resolved.visual.palette.mode, 'custom');
  assert.equal(resolved.visual.palette.accent_color, '#FF5500');
  assert.equal(resolved.visual.background.mode, 'solid');
  assert.equal(resolved.visual.background.solid_color, '#112233');
  assert.equal(resolved.desktop.header_dropdown_dark_bg, 'rgba(70, 74, 82, 0.72)');
  assert.equal(resolved.desktop.menubar.dropdown_dark_bg, 'rgba(70, 74, 82, 0.72)');
  assert.equal(resolved.desktop.menubar.time_enabled, false);
  assert.equal(resolved.desktop.menubar.time_hour_cycle, 24);
  assert.equal(resolved.desktop.dock_icon_size, 54);
  assert.equal(resolved.desktop.dock.icon_size, 54);
  assert.equal(resolved.desktop.dock.magnification_scale, 1.6);
  assert.equal(resolved.desktop.notification_center.title, '消息中心');
  assert.equal(resolved.desktop.notification_center.default_open, true);
  assert.equal(resolved.widgets.behavior.hide_on_mobile, true);
  assert.equal(resolved.widgets.weather.city_name, '杭州');
  assert.equal(resolved.widgets.weather.refresh_minutes, 45);
  assert.deepEqual(resolved.widgets.icons.categories, ['tech', 'design']);
  assert.equal(resolved.widgets.active_sources.has_weather, true);
  assert.equal(resolved.widgets.active_sources.has_moments, true);
  assert.equal(resolved.widgets.active_sources.has_author_card, true);
  assert.equal(resolved.widgets.active_sources.has_steam, false);
  assert.equal(resolved.plugins.moments.profile.display_name, '生活瞬间');
  assert.equal(resolved.plugins.douban.style.color_mode, 'theme');
  assert.equal(resolved.plugins.links.profile.display_name, '友人帐');
  assert.equal(resolved.plugins.steam.cover.image_url, '/upload/steam-banner.webp');
  assert.equal(resolved.plugins.equipments.profile.display_name, '生产力装备');
  assert.equal(resolved.plugins.shop.display.dock_entry_enabled, true);
  assert.equal(resolved.plugins.shop.home.hero_title, 'Sky Store');
  assert.equal(resolved.plugins.shop.hero.title, 'Sky Store');
});
test('sanitizes malicious CSS injection strings and clamps out-of-range slider numbers', () => {
  assert.ok(schemaModule, 'src/config-schema/index.ts must exist');
  const { sanitizeCssColor, sanitizeCssLength, clampRange, sanitizeSafeUrl, sanitizeCssTokenValue } = schemaModule;
  assert.equal(sanitizeCssColor('rgba(0,0,0,.5);background:url(//evil.example)', 'rgba(88, 92, 100, 0.66)'), 'rgba(88, 92, 100, 0.66)');
  assert.equal(sanitizeCssColor('"</style><script>alert(1)</script>', '#2E5FBD'), '#2E5FBD');
  assert.equal(sanitizeCssColor('rgba(70, 74, 82, 0.72)', '#000000'), 'rgba(70, 74, 82, 0.72)');
  assert.equal(sanitizeCssLength('18px; position:fixed', '12px'), '12px');
  assert.equal(sanitizeCssLength('48px', '36px'), '48px');
  assert.equal(clampRange(999, 0, 100, 50), 100);
  assert.equal(clampRange(-20, 0, 100, 50), 0);
  assert.equal(clampRange('not-a-number', 0, 100, 50), 50);
  assert.equal(sanitizeSafeUrl('javascript:alert(1)', ''), '');
  assert.equal(sanitizeSafeUrl('//evil.example/x.png', ''), '');
  assert.equal(sanitizeSafeUrl('/upload/wallpaper.webp', ''), '/upload/wallpaper.webp');
  assert.equal(sanitizeCssTokenValue('color', 'expression(alert(1))', '#2E5FBD'), '#2E5FBD');
});
test('merges v1.0 saves cleanly without dropping untouched plugin settings or unknown keys and syncs active_sources', () => {
  assert.ok(schemaModule, 'src/config-schema/index.ts must exist');
  const { mergeV1ConfigForSave } = schemaModule;
  const existing = { custom_plugin_config: { keep: 'yes' }, plugins: { moments: { profile: { display_name: '旧瞬间名', extra_note: 'keep-me' } } } };
  const saved = mergeV1ConfigForSave(existing, {
    visual: { glass_clarity: 72 }, widgets: {
      layout_json: JSON.stringify({ widgets: [{ type: 'plugin-photos.gallery' }, { type: 'plugin-steam.summary' }] })
    }
  });
  assert.equal(saved.visual.glass_clarity, 72);
  assert.deepEqual(saved.custom_plugin_config, { keep: 'yes' });
  assert.equal(saved.plugins.moments.profile.display_name, '旧瞬间名');
  assert.equal(saved.plugins.moments.profile.extra_note, 'keep-me');
  assert.equal(saved.widgets.active_sources.has_photos, true);
  assert.equal(saved.widgets.active_sources.has_steam, true);
  assert.equal(saved.widgets.active_sources.has_moments, false);
});
test('preserves the desktop icon arrangement direction through partial and full configuration saves', () => {
  const { buildSettingDocument, mergeV1ConfigForSave, resolveThemeConfigWithLegacyFallback } = schemaModule;
  const widgets = buildSettingDocument().spec.forms.find(({ group }) => group === 'widgets');
  const icons = widgets.formSchema.flatMap(({ children }) => children || []).find(({ id }) => id === 'widgets_icons_group');
  const direction = icons.children.find(({ name }) => name === 'arrange_direction');
  assert.equal(direction.$formkit, 'radio');
  assert.equal(direction.value, 'right');
  assert.deepEqual(direction.options.map(({ value }) => value), ['left', 'right']);
  const layoutJson = JSON.stringify({ columns: 12, icons: [{ key: 'home', x: 8, y: 2 }] });
  const config = { widgets: { icons: { categories: ['tech'] }, layout_json: layoutJson }, custom_config: { keep: true } };
  assert.equal(resolveThemeConfigWithLegacyFallback(config).widgets.icons.arrange_direction, 'right');
  for (const invalid of [null, '', 'center', ['left']]) {
    const raw = { widgets: { icons: { arrange_direction: invalid } } };
    assert.equal(resolveThemeConfigWithLegacyFallback(raw).widgets.icons.arrange_direction, 'right');
  }
  const patched = mergeV1ConfigForSave(config, { widgets: { icons: { arrange_direction: 'left' } } });
  assert.deepEqual(patched.widgets.icons, { categories: ['tech'], arrange_direction: 'left' });
  const fullSave = mergeV1ConfigForSave(patched, resolveThemeConfigWithLegacyFallback(patched));
  assert.equal(fullSave.widgets.icons.arrange_direction, 'left');
  assert.equal(fullSave.widgets.layout_json, layoutJson, 'saving the direction must preserve the existing layout');
  assert.deepEqual(fullSave.custom_config, { keep: true });
});
test('computes deterministic active_sources booleans and verifies generated settings.yaml has zero drift with 6 groups', () => {
  assert.ok(schemaModule && generatorModule, 'schema and generator modules must exist');
  const { computeActiveWidgetSources, THEME_CONFIG_GROUPS } = schemaModule;
  const { generateSettingsYaml } = generatorModule;
  const active = computeActiveWidgetSources(JSON.stringify({
    items: [{ widgetId: 'plugin-douban.showcase' },
    { widgetId: 'plugin-bangumis.recent' }, { widgetId: 'plugin-docsme.quick' }]
  }));
  assert.equal(active.has_douban, true);
  assert.equal(active.has_bangumis, true);
  assert.equal(active.has_docsme, true);
  assert.equal(active.has_shop, false);
  assert.deepEqual(THEME_CONFIG_GROUPS.map((g) => g.key), ['general', 'visual', 'desktop', 'widgets', 'pages', 'plugins']);
  const generated = generateSettingsYaml();
  const diskYaml = fs.readFileSync(path.resolve('settings.yaml'), 'utf8');
  assert.equal(generated, diskYaml, 'settings.yaml on disk must match generateSettingsYaml() with zero drift');
  const topGroups = [...generated.matchAll(/^    - group: ([a-z_]+)$/gm)].map((m) => m[1]);
  assert.deepEqual(topGroups, ['general', 'visual', 'desktop', 'widgets', 'pages', 'plugins']);
  assert.ok(!generated.includes('glass_light_color'), 'Must not contain ghost glass_light_color');
  assert.ok(!generated.includes('glass_dark_color'), 'Must not contain ghost glass_dark_color');
  assert.ok(generated.includes('$formkit: range'), 'Must use Halo 2.27 official $formkit: range');
  assert.ok(generated.includes('aspectRatio: "16/9"'), 'Must use Halo 2.27 16:9 attachment preview');
  assert.ok(generated.includes('$formkit: iconify'), 'Must use $formkit: iconify');
  assert.ok(generated.includes('$formkit: url'), 'Must use $formkit: url');
  assert.ok(generated.includes('SkyBlogSettingsFeedback'), 'Must mount SkyBlogSettingsFeedback in each group');
});

test('wallpapers resolve retired IDs in both configuration layouts and on save', async () => {
  const { WALLPAPER_PRESET_OPTIONS, resolveWallpaperPresetId } = await import('../src/config-schema/wallpaper-presets.ts');
  const aliases = { 'aurora-mint': 'deep-sea', 'coral-haze': 'sonoma-sunset', 'arctic-pearl': 'tahoe-dawn', 'midnight-indigo': 'graphite-night' };
  for (const [preset, expected] of Object.entries(aliases)) {
    for (const key of ['visual', 'desktop']) {
      const config = { [key]: { background: { preset } } };
      assert.equal(schemaModule.resolveThemeConfigWithLegacyFallback(config).visual.background.preset, expected);
    }
    assert.equal(schemaModule.mergeV1ConfigForSave({}, { visual: { background: { preset } } }).visual.background.preset, expected);
    for (const file of ['templates/modules/config/resolve.html', 'templates/gateway_fragments/layout.html'])
      assert.ok(fs.readFileSync(file, 'utf8').includes(`rawBgPreset == '${preset}' ? '${expected}'`));
  }
  assert.equal(resolveWallpaperPresetId('constructor'), 'tahoe-dawn');
  assert.equal(new Set(WALLPAPER_PRESET_OPTIONS.map(item => item.value)).size, 8);
  const pane = fs.readFileSync('templates/modules/shell/settings/wallpaper.html', 'utf8');
  const surface = fs.readFileSync('src/shell/desktop-shell/styles/desktop/surface.css', 'utf8');
  for (const { value, image, render, label } of WALLPAPER_PRESET_OPTIONS) {
    assert.equal(resolveWallpaperPresetId(value), value);
    assert.ok(surface.includes(image));
    assert.ok(pane.includes(label) && pane.includes(render.slice(render.indexOf('/images/'))));
    for (const url of [image, render]) {
      const data = fs.readFileSync(url.replace('/themes/theme-sky-blog-3/', 'templates/'));
      assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    }
  }
});
