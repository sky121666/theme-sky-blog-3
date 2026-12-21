import assert from 'node:assert/strict';
import test from 'node:test';
import { buildThemeSettingsDraft, updateThemeSettingsDraft, applyThemeSettingsDraftToConfig } from '../src/shell/desktop-shell/runtime/desktop/theme-settings-core.js';

test('valid weather precision is preserved through unrelated edits', () => {
  const config = { widgets: { weather: { refresh_minutes: 31 } } };
  const draft = buildThemeSettingsDraft(config);
  assert.equal(draft.widgets.weather.refresh_minutes, 31);
  const next = updateThemeSettingsDraft(draft, 'desktop.dock.icon_size', 54);
  assert.equal(applyThemeSettingsDraftToConfig(config, next, ['desktop.dock.icon_size']).widgets.weather.refresh_minutes, 31);
});

test('approved image fields are writable, reversible, and merged selectively', () => {
  const config = { visual: { background: { image_url: '/upload/old.webp' } }, widgets: { icons: { custom_icons: [{ name: 'kept' }] } } };
  let draft = buildThemeSettingsDraft(config);
  draft = updateThemeSettingsDraft(draft, 'visual.background.image_url', '/upload/new.webp');
  draft = updateThemeSettingsDraft(draft, 'widgets.behavior.fallback_cover', 'https://example.com/cover.png');
  const saved = applyThemeSettingsDraftToConfig(config, draft, ['visual.background.image_url', 'widgets.behavior.fallback_cover']);
  assert.equal(saved.visual.background.image_url, '/upload/new.webp');
  assert.equal(saved.widgets.behavior.fallback_cover, 'https://example.com/cover.png');
  assert.deepEqual(saved.widgets.icons, config.widgets.icons);
  assert.equal(updateThemeSettingsDraft(draft, 'visual.background.image_url', '').visual.background.image_url, '');
  assert.throws(() => updateThemeSettingsDraft(draft, 'visual.background.image_url', 'javascript:alert(1)'));
  assert.throws(() => updateThemeSettingsDraft(draft, 'visual.background.image_url', '//example.com/a.png'));
});

test('header icons retain Console metadata without changing other icons', () => {
  const icon = { value: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h2"/></svg>', name: 'lucide:search', width: '24', color: '#123456' };
  const config = { desktop: { menubar: { icons: { auth: { ...icon, name: 'lucide:user' } } } } };
  const draft = updateThemeSettingsDraft(buildThemeSettingsDraft(config), 'desktop.menubar.icons.search', icon);
  const saved = applyThemeSettingsDraftToConfig(config, draft, ['desktop.menubar.icons.search']);
  assert.deepEqual(saved.desktop.menubar.icons.search, icon);
  assert.deepEqual(saved.desktop.menubar.icons.auth, config.desktop.menubar.icons.auth);
  assert.equal(updateThemeSettingsDraft(draft, 'desktop.menubar.icons.search', '').desktop.menubar.icons.search, '');
  assert.throws(() => updateThemeSettingsDraft(draft, 'desktop.menubar.icons.unknown', icon));
});

test('valid large SVG is not truncated and oversize new input is rejected', () => {
  const value = `<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 ${'L1 1 '.repeat(11_000)}"/></svg>`;
  const icon = { value, name: 'lucide:example', width: '24', color: '' };
  const draft = updateThemeSettingsDraft(buildThemeSettingsDraft({}), 'general.logo.icon', icon);
  assert.equal(draft.general.logo.icon.value, value);
  assert.equal(applyThemeSettingsDraftToConfig({}, draft, ['general.logo.icon']).general.logo.icon.value, value);
  assert.throws(() => updateThemeSettingsDraft(draft, 'general.logo.icon', { ...icon, value: 'x'.repeat(100_001) }));
});
