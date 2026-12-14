import { resolveWallpaperPresetId } from '../../../../config-schema/wallpaper-presets.ts';
import { SETTINGS_FIELDS, SETTINGS_PANES } from './settings-model/schema.js';
import { normalizeCategoryAppearances, validateCategoryAppearances } from './settings-model/category-appearances.js';
import { computeActiveWidgetSources } from '../../../../config-schema/sanitize.ts';
export { SETTINGS_FIELDS, SETTINGS_PANES };
const FIELD_BY_PATH = new Map();
for (const field of SETTINGS_FIELDS) {
  FIELD_BY_PATH.set(field.path, field);
  if (field.v1Path && field.v1Path !== field.path) {
    FIELD_BY_PATH.set(field.v1Path, field);
  }
}
const EXTRA_FALLBACK_PATHS = Object.freeze({
  'visual.color_scheme': ['appearance.color_scheme', 'header.theme.default_mode'],
  'visual.enable_frontend_setting': ['appearance.enable_frontend_setting', 'header.theme.enable_frontend_setting'], 'general.startup.mode': ['desktop.startup.mode', 'startup.mode'],
  'general.startup.frequency': ['desktop.startup.frequency', 'startup.frequency'], 'general.startup.logo_mode': ['desktop.startup.logo_mode', 'startup.logo_mode'],
  'general.startup.logo_url': ['desktop.startup.logo_url', 'startup.logo_url'], 'desktop.notification_center.title': ['sidebar.notification_center.title', 'notification_center.title'],
  'desktop.notification_center.guest_title': ['sidebar.notification_center.guest_title', 'notification_center.guest_title'],
  'desktop.notification_center.default_open': ['sidebar.notification_center.default_open', 'notification_center.default_open'],
  'widgets.icons.custom_icons': ['desktop.icons.custom_icons', 'desktop_content.custom_icons'], 'widgets.icons.categories': ['desktop.icons.categories', 'desktop_content.categories'],
  'widgets.icons.tags': ['desktop.icons.tags', 'desktop_content.tags'], 'widgets.icons.posts': ['desktop.icons.posts', 'desktop_content.posts'],
  'widgets.icons.single_pages': ['desktop.icons.single_pages', 'desktop_content.single_pages'], 'plugins.shop.home.hero_product': ['shop.home.hero_product', 'shop.hero.product'],
  'plugins.shop.home.hero_image': ['shop.home.hero_image', 'shop.hero.image'], 'plugins.shop.home.hero_title': ['shop.home.hero_title', 'shop.hero.title'],
  'plugins.shop.home.hero_description': ['shop.home.hero_description', 'shop.hero.description']
});
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_DRAFT = {};
SETTINGS_FIELDS.forEach((field) => setPathValue(DEFAULT_DRAFT, field.path, cloneThemeSettingsValue(field.default)));
export const THEME_SETTINGS_WRITABLE_PATHS = Object.freeze(SETTINGS_FIELDS.filter((field) => field.writable && !field.consoleOnly).map((field) => field.path));
export const THEME_SETTINGS_ICON_FIELDS = Object.freeze(SETTINGS_FIELDS.filter((field) => field.type === 'icon'));
export const THEME_SETTINGS_IMAGE_FIELDS = Object.freeze(SETTINGS_FIELDS.filter((field) => field.type === 'image'));
const WRITABLE_PATHS = new Set();
for (const field of SETTINGS_FIELDS) {
  if (!field.writable || field.consoleOnly)
    continue;
  WRITABLE_PATHS.add(field.path);
  if (field.v1Path)
    WRITABLE_PATHS.add(field.v1Path);
}
export function cloneThemeSettingsValue(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    }
    catch (_error) { }
  }
  return JSON.parse(JSON.stringify(value));
}
export function resolveThemeConfigContainer(config) {
  if (config?.spec?.value && typeof config.spec.value === 'object' && !Array.isArray(config.spec.value)) {
    return config.spec.value;
  }
  if (config?.data && typeof config.data === 'object' && !Array.isArray(config.data)) {
    return config.data;
  }
  return config && typeof config === 'object' && !Array.isArray(config) ? config : {};
}
function getPathValue(source, path, fallback = undefined) {
  if (!source || typeof source !== 'object')
    return fallback;
  let current = source;
  for (const key of String(path || '').split('.').filter(Boolean)) {
    if (FORBIDDEN_KEYS.has(key) || !current || typeof current !== 'object' || !Object.hasOwn(current, key)) {
      return fallback;
    }
    current = current[key];
  }
  return current === undefined || current === null ? fallback : current;
}
function setPathValue(target, path, value) {
  const parts = String(path || '').split('.').filter(Boolean);
  if (parts.length === 0 || parts.some((p) => FORBIDDEN_KEYS.has(p)))
    return;
  let cursor = target;
  parts.slice(0, -1).forEach((key) => {
    if (!Object.hasOwn(cursor, key) || !cursor[key] || typeof cursor[key] !== 'object' || Array.isArray(cursor[key])) {
      cursor[key] = {};
    }
    cursor = cursor[key];
  });
  cursor[parts.at(-1)] = value;
}
function normalizeBoolean(value, fallback) {
  if (typeof value === 'boolean')
    return value;
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true')
      return true;
    if (value.toLowerCase() === 'false')
      return false;
  }
  return fallback;
}
function normalizeNumber(value, fallback, min, max, step = null) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean')
    return fallback;
  const numeric = Number(value);
  if (!Number.isFinite(numeric))
    return fallback;
  const clamped = Math.min(max, Math.max(min, numeric));
  if (!Number.isFinite(step) || step <= 0)
    return clamped === 0 ? 0 : clamped;
  const stepped = Math.round(clamped / step) * step;
  const rounded = Number(stepped.toFixed(step < 1 ? 2 : 0));
  return rounded === 0 ? 0 : rounded;
}
function normalizeHexColor(value, fallback) {
  const candidate = String(value || '').trim();
  if (!/^#[0-9a-f]{6}$/i.test(candidate))
    return fallback;
  const lowerFallback = typeof fallback === 'string' && fallback === fallback.toLowerCase();
  return lowerFallback && candidate.toLowerCase() === fallback ? fallback : candidate.toUpperCase();
}
function normalizeCssColor(value, fallback) {
  if (typeof value !== 'string')
    return fallback;
  const candidate = value.trim();
  if (!candidate || /[;{}<>'"\\]/.test(candidate))
    return fallback;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(candidate)) {
    return candidate.toUpperCase();
  }
  const functionalMatch = candidate.match(/^(rgba?)\(([^()]+)\)$/i);
  if (!functionalMatch)
    return fallback;
  const channels = functionalMatch[2].split(',').map((part) => part.trim());
  const expectsAlpha = functionalMatch[1].toLowerCase() === 'rgba';
  if (channels.length !== (expectsAlpha ? 4 : 3))
    return fallback;
  const isPct = (ch) => /^\d{1,3}%$/.test(ch) && Number(ch.slice(0, -1)) <= 100;
  const isByte = (ch) => /^\d{1,3}$/.test(ch) && Number(ch) <= 255;
  const rgbSlice = channels.slice(0, 3);
  if (!(rgbSlice.every(isPct) || rgbSlice.every(isByte)))
    return fallback;
  if (expectsAlpha) {
    const alpha = channels[3];
    const alphaValid = /^\d{1,3}%$/.test(alpha)
      ? Number(alpha.slice(0, -1)) <= 100
      : /^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(alpha);
    if (!alphaValid)
      return fallback;
  }
  return `${functionalMatch[1].toLowerCase()}(${channels.join(', ')})`;
}
export function isValidThemeCssColor(value) { return normalizeCssColor(value, null) !== null; }
export function isThemeImageUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f<>'"\\]/.test(value))
    return false;
  if (!/^https?:\/\//i.test(value) && !/^\/(?!\/)/.test(value))
    return false;
  try {
    const url = new URL(value, 'https://theme.invalid');
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  }
  catch (_error) {
    return false;
  }
}
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function validateThemeSettingValue(field, value) {
  if (field.type === 'category-appearances')
    validateCategoryAppearances(value);
  if ((field.type === 'image' || field.type === 'url') && value && (typeof value !== 'string' || !isThemeImageUrl(value.trim()))) {
    throw new Error(field.type === 'url' ? '请输入有效的链接（HTTP、HTTPS 或站内路径）' : '请输入有效的图片地址（HTTP、HTTPS 或站内路径）');
  }
  if (field.type === 'icon') {
    if (value !== '' && (!isRecord(value) || typeof value.value !== 'string')) {
      throw new Error('请选择有效的图标');
    }
    if (value?.value?.length > 100000)
      throw new Error('图标数据过大，请选择更简洁的图标');
  }
  if (field.type === 'custom-icons' || field.type === 'content-list') {
    if (!Array.isArray(value))
      throw new Error('桌面图标配置必须是数组');
    const valid = value.every((item) => {
      if (field.type === 'content-list') {
        return typeof item === 'string' || (isRecord(item)
          && typeof (item.name ?? item.metadata?.name ?? item.value) === 'string');
      }
      return isRecord(item) && typeof item.name === 'string' && typeof item.href === 'string'
        && (item.type === undefined || ['folder', 'document', 'link'].includes(item.type))
        && (item.external === undefined || typeof item.external === 'boolean');
    });
    if (!valid)
      throw new Error('桌面图标配置包含无效的项目');
  }
}
export function normalizeThemeSettingValue(path, value, fallback = undefined) {
  const field = FIELD_BY_PATH.get(path);
  if (!field)
    return value;
  const defaultValue = fallback === undefined ? field.default : fallback;
  switch (field.type) {
    case 'category-appearances': return normalizeCategoryAppearances(value);
    case 'icon':
      if (!isRecord(value) || typeof value.value !== 'string')
        return '';
      return {
        ...cloneThemeSettingsValue(value), value: value.value, name: String(value.name ?? ''),
        width: String(normalizeNumber(value.width, 24, 16, 64, 1)), color: String(value.color ?? '')
      };
    case 'image':
    case 'url': {
      const url = typeof value === 'string' ? value.trim() : '';
      return !url || isThemeImageUrl(url) ? url : '';
    }
    case 'boolean': return normalizeBoolean(value, defaultValue);
    case 'select': {
      if (field.v1Path === 'visual.background.preset') return resolveWallpaperPresetId(value);
      if (typeof value !== 'string' && typeof value !== 'number') return defaultValue;
      const selected = (field.options || []).find((option) => String(option.value) === String(value).trim());
      return selected ? selected.value : defaultValue;
    }
    case 'number': return normalizeNumber(value, defaultValue, field.min, field.max, field.step);
    case 'color': return normalizeHexColor(value, defaultValue);
    case 'css-color':
      return normalizeCssColor(value, defaultValue);
    case 'custom-icons':
    case 'content-list': return cloneThemeSettingsValue(Array.isArray(value) ? value : defaultValue);
    case 'text':
    case 'textarea':
    case 'external-editor':
      return String(value ?? defaultValue);
    case 'menu': return String(value ?? defaultValue).trim();
    default: return value;
  }
}
export function buildThemeSettingsDraft(config) {
  const container = resolveThemeConfigContainer(config);
  const draft = cloneThemeSettingsValue(DEFAULT_DRAFT);
  SETTINGS_FIELDS.forEach((field) => {
    let sourceValue = getPathValue(container, field.v1Path);
    if (sourceValue === undefined) {
      const fallbacks = EXTRA_FALLBACK_PATHS[field.v1Path] || (field.path !== field.v1Path ? [field.path] : []);
      for (const candidatePath of fallbacks) {
        const candidate = getPathValue(container, candidatePath);
        if (candidate !== undefined) {
          sourceValue = candidate;
          break;
        }
      }
    }
    if (sourceValue === undefined)
      return;
    const keepText = ['text', 'textarea', 'menu', 'external-editor', 'url'].includes(field.type)
      && typeof sourceValue === 'string';
    setPathValue(draft, field.path, keepText ? sourceValue
      : normalizeThemeSettingValue(field.path, sourceValue, field.default));
  });
  return draft;
}
export function updateThemeSettingsDraft(draft, path, value) {
  if (!WRITABLE_PATHS.has(path)) {
    throw new Error(`Theme settings path is not writable: ${path}`);
  }
  const field = FIELD_BY_PATH.get(path);
  validateThemeSettingValue(field, value);
  const next = cloneThemeSettingsValue(draft || DEFAULT_DRAFT);
  const fallback = getPathValue(next, field.path, getPathValue(DEFAULT_DRAFT, field.path));
  setPathValue(next, field.path, normalizeThemeSettingValue(field.path, value, fallback));
  return next;
}
export function rebaseThemeSettingsDraftAfterSave(savedBaseline, currentDraft, candidatePaths = []) {
  const baseline = cloneThemeSettingsValue(savedBaseline || DEFAULT_DRAFT);
  const current = cloneThemeSettingsValue(currentDraft || baseline);
  const dirtyPaths = Array.from(new Set(candidatePaths)).filter((path) => WRITABLE_PATHS.has(path))
    .filter((path) => JSON.stringify(themeSettingsValueAt(current, path)) !== JSON.stringify(themeSettingsValueAt(baseline, path)));
  let draft = cloneThemeSettingsValue(baseline);
  dirtyPaths.forEach((path) => {
    draft = updateThemeSettingsDraft(draft, path, themeSettingsValueAt(current, path));
  });
  return { draft, dirtyPaths };
}
export function applyThemeSettingsDraftToConfig(config, draft, changedPaths = []) {
  const nextConfig = cloneThemeSettingsValue(config || {});
  const container = resolveThemeConfigContainer(nextConfig);
  const uniquePaths = Array.from(new Set(changedPaths)).filter((path) => WRITABLE_PATHS.has(path));
  uniquePaths.forEach((requestedPath) => {
    const field = FIELD_BY_PATH.get(requestedPath);
    const fallback = getPathValue(DEFAULT_DRAFT, field.path);
    const value = themeSettingsValueAt(draft, field.path, fallback);
    validateThemeSettingValue(field, value);
    const normalized = normalizeThemeSettingValue(field.path, value, fallback);
    if (!field.v1Path || field.v1Path === field.path) {
      setPathValue(container, field.path, normalized);
      return;
    }
    const v1Top = field.v1Path.split('.')[0];
    const legacyTop = field.path.split('.')[0];
    const hasV1Value = getPathValue(container, field.v1Path) !== undefined;
    const hasLegacyValue = getPathValue(container, field.path) !== undefined;
    const preferV1 = requestedPath === field.v1Path || hasV1Value || (!hasLegacyValue && container[legacyTop] === undefined && container[v1Top] !== undefined);
    if (preferV1) {
      setPathValue(container, field.v1Path, normalized);
      if (hasLegacyValue)
        setPathValue(container, field.path, normalized);
    }
    else {
      setPathValue(container, field.path, normalized);
    }
  });
  const layoutJson = getPathValue(container, 'widgets.layout_json') ?? getPathValue(container, 'default_layout.layout_json');
  if (typeof layoutJson === 'string' && isRecord(container.widgets) && isRecord(container.widgets.active_sources)) {
    container.widgets.active_sources = computeActiveWidgetSources(layoutJson);
  }
  return nextConfig;
}
export function themeSettingsValueAt(source, path, fallback = undefined) {
  const direct = getPathValue(source, path);
  if (direct !== undefined)
    return direct;
  const field = FIELD_BY_PATH.get(path);
  if (field && field.path !== path) {
    return getPathValue(source, field.path, fallback);
  }
  return fallback;
}
