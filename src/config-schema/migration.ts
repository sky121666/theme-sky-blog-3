import { resolveWallpaperPresetId } from './wallpaper-presets.ts';
import type { ActiveWidgetSources, ConfigFieldDescriptor, OptionalIconValue, PluginTabId, ResolvedThemeConfig } from './types.ts';
import { clampRange, computeActiveWidgetSources, EMPTY_ACTIVE_WIDGET_SOURCES, sanitizeCssColor, sanitizeHexColor, sanitizeSafeUrl } from './sanitize.ts';
import { ALL_CONFIG_FIELDS, ALL_PLUGIN_TABS, DEFAULT_DROPDOWN_DARK_BG, DEFAULT_DROPDOWN_LIGHT_BG, DEFAULT_ENABLED_PLUGIN_TABS } from './fields.ts';
import { generalGroup } from './groups/general.ts';
import { visualGroup } from './groups/visual.ts';
import { desktopGroup } from './groups/desktop.ts';
import { widgetsGroup } from './groups/widgets.ts';
import { pagesGroup } from './groups/pages.ts';
import { pluginsGroup } from './groups/plugins.ts';
export { ALL_CONFIG_FIELDS };
export const THEME_CONFIG_GROUPS = Object.freeze([generalGroup, visualGroup, desktopGroup, widgetsGroup, pagesGroup, pluginsGroup]);
const EXTRA_LEGACY_FALLBACKS: Readonly<Record<string, ReadonlyArray<string>>> = Object.freeze({
  'visual.color_scheme': ['appearance.color_scheme', 'header.theme.default_mode'],
  'visual.enable_frontend_setting': ['appearance.enable_frontend_setting', 'header.theme.enable_frontend_setting'], 'general.startup.mode': ['desktop.startup.mode', 'startup.mode'],
  'general.startup.frequency': ['desktop.startup.frequency', 'startup.frequency'], 'general.startup.logo_mode': ['desktop.startup.logo_mode', 'startup.logo_mode'],
  'general.startup.logo_url': ['desktop.startup.logo_url', 'startup.logo_url'], 'desktop.notification_center.title': ['sidebar.notification_center.title', 'notification_center.title'],
  'desktop.notification_center.guest_title': ['sidebar.notification_center.guest_title', 'notification_center.guest_title'],
  'desktop.notification_center.default_open': ['sidebar.notification_center.default_open', 'notification_center.default_open'], 'widgets.icons.custom_icons': ['desktop.icons.custom_icons', 'desktop_content.custom_icons'],
  'widgets.icons.categories': ['desktop.icons.categories', 'desktop_content.categories'], 'widgets.icons.tags': ['desktop.icons.tags', 'desktop_content.tags'], 'widgets.icons.posts': ['desktop.icons.posts', 'desktop_content.posts'],
  'widgets.icons.single_pages': ['desktop.icons.single_pages', 'desktop_content.single_pages'], 'plugins.shop.home.hero_product': ['shop.home.hero_product', 'shop.hero.product'],
  'plugins.shop.home.hero_image': ['shop.home.hero_image', 'shop.hero.image'], 'plugins.shop.home.hero_title': ['shop.home.hero_title', 'shop.hero.title'],
  'plugins.shop.home.hero_description': ['shop.home.hero_description', 'shop.hero.description']
});
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function deepClone<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object')
    return value; return JSON.parse(JSON.stringify(value)) as T;
}
export function unwrapConfigMapContainer(raw: unknown): Record<string, unknown> {
  if (!isPlainRecord(raw))
    return {};
  let base: Record<string, unknown> = raw;
  if (isPlainRecord(raw.spec) && isPlainRecord(raw.spec.value)) {
    base = raw.spec.value;
  }
  else if (isPlainRecord(raw.data)) {
    base = raw.data;
  }
  const normalized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(base)) {
    if (typeof val === 'string' && val.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(val);
        normalized[key] = isPlainRecord(parsed) ? parsed : val;
        continue;
      }
      catch { }
    }
    normalized[key] = val;
  }
  return normalized;
}
const FORBIDDEN_PATH_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function getNestedPath(source: unknown, dottedPath: string): unknown {
  if (!isPlainRecord(source) || !dottedPath)
    return undefined;
  let cursor: unknown = source;
  for (const part of dottedPath.split('.')) {
    if (FORBIDDEN_PATH_KEYS.has(part) || !isPlainRecord(cursor) || !Object.hasOwn(cursor, part)) {
      return undefined;
    }
    cursor = cursor[part];
  }
  return cursor;
}
export function setNestedPath(target: Record<string, unknown>, dottedPath: string, value: unknown): void {
  const parts = dottedPath.split('.').filter(Boolean);
  if (!parts.length || parts.some((p) => FORBIDDEN_PATH_KEYS.has(p)))
    return;
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (!Object.hasOwn(cursor, key) || !isPlainRecord(cursor[key])) {
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[parts[parts.length - 1]] = value;
}
function coerceBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean')
    return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true')
      return true;
    if (lower === 'false')
      return false;
  }
  return fallback;
}
function coerceIcon(value: unknown): OptionalIconValue {
  if (!isPlainRecord(value) || typeof value.value !== 'string' || !value.value.trim()) {
    return '';
  }
  if (value.value.length > 100000)
    return '';
  return {
    ...deepClone(value), value: value.value, name: String(value.name ?? ''), width: String(clampRange(value.width, 16, 64, 24, 1)),
    color: typeof value.color === 'string' ? sanitizeCssColor(value.color, '') : ''
  };
}
function sanitizeFieldValue(field: ConfigFieldDescriptor, rawValue: unknown): unknown {
  const fallback = deepClone(field.default);
  const eff = rawValue === undefined || rawValue === null ? fallback : rawValue;
  switch (field.type) {
    case 'boolean':
      return coerceBoolean(eff, Boolean(fallback));
    case 'number': return clampRange(eff, field.min ?? Number.MIN_SAFE_INTEGER, field.max ?? Number.MAX_SAFE_INTEGER, Number(fallback), field.step);
    case 'select': {
      if (field.v1Path === 'visual.background.preset') return resolveWallpaperPresetId(eff);
      if (typeof eff !== 'string' && typeof eff !== 'number')
        return fallback;
      const options = field.options || [];
      const matched = options.find((opt) => String(opt.value) === String(eff).trim());
      return matched ? matched.value : fallback;
    }
    case 'color': return sanitizeHexColor(eff, sanitizeHexColor(fallback, String(fallback)));
    case 'css-color': return sanitizeCssColor(eff, sanitizeCssColor(fallback, String(fallback)));
    case 'image':
    case 'url': return sanitizeSafeUrl(eff, String(fallback));
    case 'icon':
      return coerceIcon(eff);
    case 'custom-icons':
    case 'content-list':
    case 'category-appearances': return Array.isArray(eff) ? deepClone(eff) : fallback;
    case 'menu':
      return typeof eff === 'string' ? eff.trim() : String(fallback);
    case 'text':
    case 'textarea':
    case 'external-editor': return typeof eff === 'string' ? eff : String(eff ?? fallback);
    default: return eff;
  }
}
function buildDefaultConfig(): ResolvedThemeConfig {
  const base: Record<string, unknown> = {};
  for (const field of ALL_CONFIG_FIELDS) {
    setNestedPath(base, field.v1Path, deepClone(field.default));
  }
  const typed = base as unknown as ResolvedThemeConfig;
  typed.desktop.header_dropdown_light_bg = DEFAULT_DROPDOWN_LIGHT_BG;
  typed.desktop.header_dropdown_dark_bg = DEFAULT_DROPDOWN_DARK_BG;
  typed.desktop.dock_icon_size = typed.desktop.dock.icon_size;
  typed.widgets.active_sources = { ...EMPTY_ACTIVE_WIDGET_SOURCES };
  typed.plugins.enabled_plugin_tabs = [...DEFAULT_ENABLED_PLUGIN_TABS];
  typed.plugins.shop.hero = {
    product: '',
    image: '', title: '', description: ''
  };
  return typed;
}
export const DEFAULT_THEME_CONFIG: Readonly<ResolvedThemeConfig> = Object.freeze(buildDefaultConfig());
export function resolveThemeConfigWithLegacyFallback(rawConfigMap: Record<string, unknown> | null | undefined): ResolvedThemeConfig {
  const container = unwrapConfigMapContainer(rawConfigMap);
  const resolvedRecord: Record<string, unknown> = {};
  for (const field of ALL_CONFIG_FIELDS) {
    let candidate = getNestedPath(container, field.v1Path);
    if (candidate === undefined || candidate === null) {
      const fallbacks = EXTRA_LEGACY_FALLBACKS[field.v1Path] || (field.legacyPath ? [field.legacyPath] : []);
      for (const legacyPath of fallbacks) {
        const legacyVal = getNestedPath(container, legacyPath);
        if (legacyVal !== undefined && legacyVal !== null) {
          candidate = legacyVal;
          break;
        }
      }
    }
    setNestedPath(resolvedRecord, field.v1Path, sanitizeFieldValue(field, candidate));
  }
  const typed = resolvedRecord as unknown as ResolvedThemeConfig;
  const rawTabs = getNestedPath(container, 'plugins.enabled_plugin_tabs');
  const validTabSet = new Set<string>(ALL_PLUGIN_TABS.map((t) => t.id));
  if (Array.isArray(rawTabs)) {
    typed.plugins.enabled_plugin_tabs = rawTabs.filter((item): item is PluginTabId => typeof item === 'string' && validTabSet.has(item));
  }
  else {
    typed.plugins.enabled_plugin_tabs = [...DEFAULT_ENABLED_PLUGIN_TABS];
  }
  const storedActive = getNestedPath(container, 'widgets.active_sources');
  const computedFromLayout = computeActiveWidgetSources(typed.widgets.layout_json);
  if (isPlainRecord(storedActive) && !typed.widgets.layout_json) {
    const mergedActive: ActiveWidgetSources = { ...EMPTY_ACTIVE_WIDGET_SOURCES };
    for (const key of Object.keys(EMPTY_ACTIVE_WIDGET_SOURCES) as Array<keyof ActiveWidgetSources>) {
      mergedActive[key] = coerceBoolean(storedActive[key], false);
    }
    typed.widgets.active_sources = mergedActive;
  }
  else if (isPlainRecord(storedActive) && typed.widgets.layout_json) {
    const hasAnyTrueInStored = Object.values(storedActive).some((v) => v === true || v === 'true');
    const hasAnyTrueInComputed = Object.values(computedFromLayout).some(Boolean);
    if (hasAnyTrueInStored || !hasAnyTrueInComputed) {
      const mergedActive: ActiveWidgetSources = { ...computedFromLayout };
      for (const key of Object.keys(EMPTY_ACTIVE_WIDGET_SOURCES) as Array<keyof ActiveWidgetSources>) {
        if (storedActive[key] !== undefined) {
          mergedActive[key] = coerceBoolean(storedActive[key], computedFromLayout[key]);
        }
      }
      typed.widgets.active_sources = mergedActive;
    }
    else {
      typed.widgets.active_sources = computedFromLayout;
    }
  }
  else {
    typed.widgets.active_sources = computedFromLayout;
  }
  typed.desktop.header_dropdown_light_bg = typed.desktop.menubar.dropdown_light_bg;
  typed.desktop.header_dropdown_dark_bg = typed.desktop.menubar.dropdown_dark_bg;
  typed.desktop.dock_icon_size = typed.desktop.dock.icon_size;
  typed.plugins.shop.hero = { product: typed.plugins.shop.home.hero_product, image: typed.plugins.shop.home.hero_image, title: typed.plugins.shop.home.hero_title, description: typed.plugins.shop.home.hero_description };
  return typed;
}
function deepMergeRecords(target: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(target)) {
    if (!FORBIDDEN_PATH_KEYS.has(k))
      result[k] = v;
  }
  for (const [key, patchVal] of Object.entries(patch)) {
    if (patchVal === undefined || FORBIDDEN_PATH_KEYS.has(key))
      continue;
    const prevVal = Object.hasOwn(result, key) ? result[key] : undefined;
    if (isPlainRecord(prevVal) && isPlainRecord(patchVal)) {
      result[key] = deepMergeRecords(prevVal, patchVal);
    }
    else {
      result[key] = deepClone(patchVal);
    }
  }
  return result;
}
type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer U> ? Array<U> : T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};
export function mergeV1ConfigForSave(existingRaw: Record<string, unknown> | null | undefined, patch: DeepPartial<ResolvedThemeConfig> | Record<string, unknown>): Record<string, unknown> {
  const base = isPlainRecord(existingRaw) ? deepClone(existingRaw) : {};
  const isSpecEnvelope = isPlainRecord(base.spec) && isPlainRecord(base.spec.value);
  const isDataEnvelope = !isSpecEnvelope && isPlainRecord(base.data);
  const container = isSpecEnvelope
    ? (base.spec as Record<string, unknown>).value as Record<string, unknown>
    : isDataEnvelope
      ? (base.data as Record<string, unknown>)
      : base;
  const merged = deepMergeRecords(container, isPlainRecord(patch) ? patch : {});
  for (const field of ALL_CONFIG_FIELDS) {
    const current = getNestedPath(merged, field.v1Path);
    if (current !== undefined) {
      setNestedPath(merged, field.v1Path, sanitizeFieldValue(field, current));
    }
  }
  const patchedLayout = getNestedPath(patch, 'widgets.layout_json') ?? getNestedPath(patch, 'default_layout.layout_json');
  const effectiveLayout = patchedLayout ?? getNestedPath(merged, 'widgets.layout_json') ??
    getNestedPath(merged, 'default_layout.layout_json');
  if (typeof effectiveLayout === 'string') {
    if (!isPlainRecord(merged.widgets))
      merged.widgets = {};
    (merged.widgets as Record<string, unknown>).active_sources = computeActiveWidgetSources(effectiveLayout);
    if (typeof patchedLayout === 'string') {
      (merged.widgets as Record<string, unknown>).layout_json = patchedLayout;
    }
  }
  if (isSpecEnvelope) {
    (base.spec as Record<string, unknown>).value = merged;
    return base;
  }
  if (isDataEnvelope) {
    base.data = merged;
    return base;
  }
  return merged;
}
