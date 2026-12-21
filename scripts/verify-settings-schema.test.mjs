import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as core from '../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';
function backendFields() {
  const lines = fs.readFileSync(new URL('../settings.yaml', import.meta.url), 'utf8').split('\n');
  const fields = [];
  const parents = [];
  let group = '';
  const scalar = (value) => {
    if (value === undefined)
      return undefined;
    if (/^(true|false|\[\]|-?\d+(?:\.\d+)?|".*")$/.test(value))
      return JSON.parse(value);
    if (/^'.*'$/.test(value))
      return value.slice(1, -1).replace(/''/g, "'");
    return value;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const root = lines[index].match(/^    - group: (.+)$/);
    if (root) {
      group = root[1];
      parents.length = 0;
    }
    // A sibling disclosure can end the previous group before its first input.
    const start = lines[index].match(/^(\s*)- \$(formkit|el|cmp): (.+)$/);
    if (!start)
      continue;
    const indent = start[1].length;
    while (parents.length && parents.at(-1).indent >= indent)
      parents.pop();
    if (start[2] !== 'formkit')
      continue;
    const node = { indent, formkit: scalar(start[3]), options: [], accepts: [] };
    let section = '';
    for (let next = index + 1; next < lines.length; next += 1) {
      if (lines[next].trim() && lines[next].search(/\S/) <= indent)
        break;
      const property = lines[next].match(/^(\s*)([\w-]+):(?: (.*))?$/);
      if (property && property[1].length === indent + 2) {
        section = property[2];
        node[section] = scalar(property[3]);
        if (section === 'options' || section === 'accepts')
          node[section] = [];
      }
      else if (section === 'options') {
        const option = lines[next].match(/^\s+(?:-\s+)?value: (.+)$/);
        if (option)
          node.options.push(scalar(option[1]));
      }
      else if (section === 'accepts') {
        const accept = lines[next].match(/^\s+- (.+)$/);
        if (accept)
          node.accepts.push(scalar(accept[1]));
      }
    }
    if (!node.name || String(node.name).startsWith('sky_'))
      continue;
    node.v1Path = [group, ...parents.map((parent) => parent.name), node.name].join('.');
    if (node.v1Path === 'widgets.active_sources' ||
      node.v1Path.startsWith('widgets.active_sources.') || node.v1Path === 'plugins.enabled_plugin_tabs') {
      parents.push(node);
      continue;
    }
    if (node.formkit !== 'group' && parents.every((parent) => parent.formkit === 'group'))
      fields.push(node);
    if (node.formkit === 'group' || node.formkit === 'array')
      parents.push(node);
  }
  return fields;
}
test('frontend schema covers all v1.0 6-group backend paths with identical defaults and input constraints', () => {
  const backend = backendFields();
  assert.ok(backend.length >= 100, `expected >= 100 v1.0 schema fields, got ${backend.length}`);
  assert.ok(Array.isArray(core.SETTINGS_FIELDS), 'core exposes the shared settings registry');
  assert.deepEqual(core.SETTINGS_PANES.map(({ id }) => id), [
    'appearance', 'wallpaper', 'desktop-dock', 'menu-control', 'navigation', 'widgets', 'notifications', 'startup', 'apps', 'advanced'
  ]);
  assert.equal(new Set(core.SETTINGS_FIELDS.map(({ v1Path }) => v1Path)).size, backend.length);
  assert.deepEqual(core.SETTINGS_FIELDS.map(({ v1Path }) => v1Path).sort(), backend.map(({ v1Path }) => v1Path).sort());
  const draft = core.buildThemeSettingsDraft({});
  for (const field of backend) {
    const registered = core.SETTINGS_FIELDS.find(({ v1Path }) => v1Path === field.v1Path);
    assert.ok(core.SETTINGS_PANES.some(({ id }) => id === registered.pane), field.v1Path);
    assert.deepEqual(registered.default, field.value ?? '', `${field.v1Path} backend default`);
    assert.deepEqual(core.themeSettingsValueAt(draft, field.v1Path), field.value ?? '', `${field.v1Path} draft v1Path default`);
    assert.deepEqual(core.themeSettingsValueAt(draft, registered.path), field.value ?? '', `${registered.path} draft path default`);
    assert.deepEqual(registered.options?.map(({ value }) => value) ?? [], field.options, `${field.v1Path} options`);
    assert.deepEqual(registered.accepts ?? [], field.accepts, `${field.v1Path} attachment types`);
    for (const bound of ['min', 'max', 'step']) {
      if (field[bound] !== undefined)
        assert.equal(registered[bound], field[bound], `${field.v1Path} ${bound}`);
    }
  }
  assert.equal(core.SETTINGS_FIELDS.find(({ path }) => path === 'widgets.layout_json').type, 'external-editor');
  assert.equal(core.SETTINGS_FIELDS.find(({ path }) => path === 'widgets.layout_json').editor, 'desktop-layout');
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'widgets.layout_json', '{}'));
});
test('Dock、时间与玻璃在后台与前台搜索中同名，条件性隐藏保留原配置', () => {
  const fields = backendFields();
  for (const field of fields) {
    if (/^(desktop\.dock\.|desktop\.menubar\.time_|visual\.glass_|general\.navigation\.|widgets\.behavior\.(enabled|edit_enabled|hide_on_mobile)$)/.test(field.v1Path))
      assert.equal(field.label, core.SETTINGS_FIELDS.find((entry) => entry.v1Path === field.v1Path)?.label, field.v1Path);
  }
  for (const key of ['desktop.dock.magnification_scale', 'desktop.menubar.login_label', 'desktop.menubar.time_desktop_preset',
    'desktop.menubar.time_mobile_preset', 'desktop.menubar.time_hour_cycle', 'widgets.behavior.hide_on_mobile',
    'widgets.behavior.edit_enabled', 'visual.background.flow']) {
    const field = fields.find((entry) => entry.v1Path === key);
    assert.ok(field.if, key);
    assert.equal(field.preserve, true, key);
  }
  assert.ok(fields.some((entry) => entry.v1Path === 'widgets.layout_json'));
});
test('shop settings default to visible descriptions and a disabled Dock entry', () => {
  const draft = core.buildThemeSettingsDraft({});
  assert.equal(core.themeSettingsValueAt(draft, 'plugins.shop.display.show_description'), true);
  assert.equal(core.themeSettingsValueAt(draft, 'plugins.shop.display.dock_entry_enabled'), false);
  assert.deepEqual(core.themeSettingsValueAt(draft, 'plugins.shop.navigation.sidebar_categories'), []);
});
test('商城侧栏使用 Halo 商城分类多选，默认留空并允许清空和排序', () => {
  const backend = backendFields().find(({ v1Path }) => v1Path === 'plugins.shop.navigation.sidebar_categories');
  assert.ok(backend);
  assert.equal(backend.formkit, 'ecommerceProductCategorySelect');
  assert.equal(backend.multiple, true);
  assert.equal(backend.sortable, true);
  assert.equal(backend.clearable, true);
  assert.equal(backend.searchable, true);
  assert.equal(backend.allowCreate, false);
  assert.deepEqual(backend.value, []);
  const frontend = core.SETTINGS_FIELDS.find(({ v1Path }) => v1Path === backend.v1Path);
  assert.equal(frontend.type, 'content-list');
  assert.equal(frontend.source, 'shopCategories');
});
test('首页使用真实商城商品选择器，单选与排序多选保持值类型一致', () => {
  for (const name of ['hero_product', 'featured_products', 'compact_products', 'preview_products']) {
    const backend = backendFields().find(({ v1Path }) => v1Path === `plugins.shop.home.${name}`);
    assert.equal(backend.formkit, 'ecommerceProductSelect');
    assert.equal(backend.multiple, name !== 'hero_product');
    assert.equal(backend.clearable, true);
    assert.equal(backend.allowCreate, false);
    assert.deepEqual(backend.value, name === 'hero_product' ? '' : []);
    if (name !== 'hero_product')
      assert.equal(backend.sortable, true);
    if (name === 'featured_products')
      assert.equal(backend.maxCount, 2);
  }
});
test('shop settings round-trip through every config envelope while preserving future values', () => {
  const updates = { 'plugins.shop.display.show_description': false, 'plugins.shop.display.dock_entry_enabled': true, 'plugins.shop.navigation.sidebar_categories': ['12', '18'] };
  for (const wrap of [(value) => value, (value) => ({ spec: { value }, metadata: { resourceVersion: '7' } }), (data) => ({ data })]) {
    const config = wrap({
      plugins: { shop: { display: { show_description: 'true', dock_entry_enabled: 'false', future_flag: 'kept' }, navigation: { sidebar_categories: ['24'], future_flag: 'keep' }, future_group: { value: 42 } } }, custom: { untouched: 42 }
    });
    let draft = core.buildThemeSettingsDraft(config);
    assert.equal(core.themeSettingsValueAt(draft, 'plugins.shop.display.show_description'), true);
    assert.equal(core.themeSettingsValueAt(draft, 'plugins.shop.display.dock_entry_enabled'), false);
    for (const [path, value] of Object.entries(updates))
      draft = core.updateThemeSettingsDraft(draft, path, value);
    const saved = core.applyThemeSettingsDraftToConfig(config, draft, Object.keys(updates));
    const reloaded = core.buildThemeSettingsDraft(saved);
    for (const [path, value] of Object.entries(updates))
      assert.deepEqual(core.themeSettingsValueAt(reloaded, path), value, path);
    assert.equal(core.resolveThemeConfigContainer(saved).plugins.shop.display.future_flag, 'kept');
    assert.deepEqual(core.resolveThemeConfigContainer(saved).plugins.shop.future_group, { value: 42 });
    assert.equal(core.resolveThemeConfigContainer(saved).plugins.shop.navigation.future_flag, 'keep');
    assert.equal(core.resolveThemeConfigContainer(saved).custom.untouched, 42);
    assert.equal(core.resolveThemeConfigContainer(config).plugins.shop.display.show_description, 'true');
    assert.equal(core.resolveThemeConfigContainer(config).plugins.shop.display.dock_entry_enabled, 'false');
    assert.deepEqual(core.resolveThemeConfigContainer(config).plugins.shop.navigation.sidebar_categories, ['24']);
  }
});
test('商城侧栏分类只更新所选字段，清空后保留未来导航配置', () => {
  const original = { plugins: { shop: { navigation: { sidebar_categories: ['12'], future: { keep: true } } } } };
  const draft = core.buildThemeSettingsDraft(original);
  const cleared = core.updateThemeSettingsDraft(draft, 'plugins.shop.navigation.sidebar_categories', []);
  assert.deepEqual(core.applyThemeSettingsDraftToConfig(original, cleared, ['plugins.shop.navigation.sidebar_categories']), {
    plugins: { shop: { navigation: { sidebar_categories: [], future: { keep: true } } } }
  });
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'plugins.shop.navigation.sidebar_categories', '12'));
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'plugins.shop.navigation.sidebar_categories', [12]));
});
test('startup settings default to direct and round-trip only the changed paths', () => {
  const original = { general: { startup: { frequency: 'every_reload', future_flag: 'keep' } } };
  let draft = core.buildThemeSettingsDraft(original);
  assert.equal(draft.general.startup.mode, 'direct');
  assert.equal(draft.general.startup.frequency, 'every_reload');
  assert.equal(draft.general.startup.logo_mode, 'apple');
  assert.equal(draft.general.startup.logo_url, '');
  draft = core.updateThemeSettingsDraft(draft, 'general.startup.mode', 'boot');
  draft = core.updateThemeSettingsDraft(draft, 'general.startup.logo_mode', 'custom');
  draft = core.updateThemeSettingsDraft(draft, 'general.startup.logo_url', '/upload/boot.webp');
  const saved = core.applyThemeSettingsDraftToConfig(original, draft, ['general.startup.mode', 'general.startup.logo_mode', 'general.startup.logo_url']);
  assert.equal(saved.general.startup.mode, 'boot');
  assert.equal(saved.general.startup.frequency, 'every_reload');
  assert.equal(saved.general.startup.logo_url, '/upload/boot.webp');
  assert.equal(saved.general.startup.future_flag, 'keep');
  assert.equal(original.general.startup.mode, undefined);
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'general.startup.logo_url', 'javascript:alert(1)'), /图片地址/);
});
test('Dock settings entry defaults on and round-trips without altering menu or appearance values', () => {
  assert.equal(core.buildThemeSettingsDraft({}).desktop.dock.settings_enabled, true);
  const original = { desktop: { dock: { settings_enabled: 'false', future_flag: 'keep' } }, general: { navigation: { dock_menu_name: 'existing-menu' } } };
  const draft = core.buildThemeSettingsDraft(original);
  assert.equal(draft.desktop.dock.settings_enabled, false);
  const enabled = core.updateThemeSettingsDraft(draft, 'desktop.dock.settings_enabled', true);
  const saved = core.applyThemeSettingsDraftToConfig(original, enabled, ['desktop.dock.settings_enabled']);
  assert.equal(saved.desktop.dock.settings_enabled, true);
  assert.equal(saved.desktop.dock.future_flag, 'keep');
  assert.equal(saved.general.navigation.dock_menu_name, 'existing-menu');
  assert.equal(original.desktop.dock.settings_enabled, 'false');
});
test('previously missing application and navigation settings round-trip through every config envelope', () => {
  const updates = {
    'general.navigation.header_menu_name': 'site-navigation', 'general.navigation.dock_menu_name': 'quick-launch',
    'plugins.moments.cover.image_url': '/upload/moments.webp', 'plugins.moments.profile.display_name': '我的瞬间', 'plugins.moments.profile.subtitle': '生活片段', 'plugins.moments.style.color_mode': 'theme', 'plugins.moments.publish.enabled': false, 'plugins.moments.publish.image_upload': false,
    'plugins.moments.publish.video_upload': false, 'plugins.moments.publish.audio_upload': false, 'plugins.douban.profile.display_name': '书影音', 'plugins.douban.profile.subtitle': '阅读记录', 'plugins.douban.style.color_mode': 'theme',
    'plugins.links.profile.display_name': '朋友们', 'plugins.steam.cover.image_url': 'https://example.com/steam.webp',
    'plugins.equipments.profile.display_name': '常用装备', 'plugins.equipments.profile.subtitle': '设备说明', 'general.developer.debug_mode': true
  };
  for (const wrap of [(value) => value, (value) => ({ spec: { value }, metadata: { resourceVersion: '7' } }), (data) => ({ data })]) {
    const config = wrap({ plugins: { moments: { publish: { enabled: true, future_flag: 'kept' } } }, custom: { untouched: 42 } });
    let draft = core.buildThemeSettingsDraft(config);
    for (const [path, value] of Object.entries(updates))
      draft = core.updateThemeSettingsDraft(draft, path, value);
    const saved = core.applyThemeSettingsDraftToConfig(config, draft, Object.keys(updates));
    const reloaded = core.buildThemeSettingsDraft(saved);
    for (const [path, value] of Object.entries(updates))
      assert.deepEqual(core.themeSettingsValueAt(reloaded, path), value, path);
    assert.equal(core.resolveThemeConfigContainer(saved).plugins.moments.publish.future_flag, 'kept');
    assert.equal(core.resolveThemeConfigContainer(saved).custom.untouched, 42);
    assert.equal(core.resolveThemeConfigContainer(config).plugins.moments.publish.enabled, true);
  }
});
test('long existing text, multiline application descriptions, and icon metadata remain intact', () => {
  const longText = `段落一\n${'完整内容'.repeat(500)}\n段落二`;
  const icon = { value: '<svg viewBox="0 0 24 24"><path d="M1 1h2"/></svg>', name: 'lucide:book', width: '24', color: '', custom: { source: 'console' } };
  const config = {
    general: { logo: { title: longText } }, desktop: { menubar: { login_label: longText } },
    plugins: { douban: { profile: { subtitle: longText, icon } }, equipments: { profile: { subtitle: longText } } },
    widgets: { layout_json: '{"version":2,"icons":[],"custom":"kept"}' }
  };
  const draft = core.buildThemeSettingsDraft(config);
  assert.equal(draft.general.logo.title, longText);
  assert.equal(draft.desktop.menubar.login_label, longText);
  assert.equal(draft.plugins.douban.profile.subtitle, longText);
  assert.deepEqual(draft.plugins.douban.profile.icon, icon);
  assert.equal(draft.widgets.layout_json, config.widgets.layout_json);
  const edited = core.updateThemeSettingsDraft(draft, 'plugins.equipments.profile.subtitle', `${longText}\n新增段落`);
  const saved = core.applyThemeSettingsDraftToConfig(config, edited, ['plugins.equipments.profile.subtitle']);
  assert.equal(saved.plugins.equipments.profile.subtitle, `${longText}\n新增段落`);
  assert.deepEqual(saved.general, config.general);
  assert.deepEqual(saved.desktop, config.desktop);
  assert.deepEqual(saved.plugins.douban, config.plugins.douban);
  assert.deepEqual(saved.widgets, config.widgets);
  const iconDraft = core.updateThemeSettingsDraft(draft, 'plugins.douban.profile.icon', { ...icon, name: 'lucide:film' });
  assert.deepEqual(core.applyThemeSettingsDraftToConfig(config, iconDraft, ['plugins.douban.profile.icon']).plugins.douban.profile.icon, { ...icon, name: 'lucide:film' });
});
test('desktop collections preserve typed values and unknown item metadata without layout migration', () => {
  const icons = {
    custom_icons: [{ name: '工具', href: '/tools', type: 'folder', external: false, custom: { order: 7 } }],
    categories: ['cat-1', { name: 'cat-2', label: '分类二', custom: { source: 'console' } }], tags: ['tag-1'], posts: ['post-1'], single_pages: ['page-1']
  };
  const layout = '{"version":2,"icons":[{"id":"keep"}]}';
  const config = { widgets: { icons, layout_json: layout } };
  const draft = core.buildThemeSettingsDraft(config);
  assert.deepEqual(draft.widgets.icons, { arrange_direction: 'right', ...icons });
  for (const [key, value] of Object.entries(icons)) {
    const path = `widgets.icons.${key}`;
    const edited = core.updateThemeSettingsDraft(draft, path, value);
    const saved = core.applyThemeSettingsDraftToConfig(config, edited, [path]);
    assert.deepEqual(saved.widgets.icons, icons);
    assert.equal(saved.widgets.layout_json, layout);
    assert.throws(() => core.updateThemeSettingsDraft(draft, path, 'not-an-array'));
    assert.throws(() => core.updateThemeSettingsDraft(draft, path, [null]));
  }
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'widgets.icons.custom_icons', [{ name: 'Bad', href: 12 }]));
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'widgets.icons.categories', [42]));
});
test('new image and icon fields validate user edits while unrelated saves preserve source values', () => {
  const draft = core.buildThemeSettingsDraft({});
  for (const path of ['plugins.moments.cover.image_url', 'plugins.steam.cover.image_url']) {
    assert.throws(() => core.updateThemeSettingsDraft(draft, path, 'javascript:alert(1)'));
    assert.throws(() => core.updateThemeSettingsDraft(draft, path, '//example.com/image.png'));
    assert.equal(core.themeSettingsValueAt(core.updateThemeSettingsDraft(draft, path, ''), path), '');
  }
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'plugins.douban.profile.icon', { value: 'x'.repeat(100001) }));
  assert.throws(() => core.updateThemeSettingsDraft(draft, 'plugins.douban.profile.icon', 'lucide:book'));
  assert.equal(core.updateThemeSettingsDraft(draft, 'plugins.douban.profile.icon', '').plugins.douban.profile.icon, '');
});
