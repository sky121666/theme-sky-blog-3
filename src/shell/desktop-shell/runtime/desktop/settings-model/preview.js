import { sanitizeWallpaperUrl } from '../../../../../config-schema/sanitize.ts';
import { themeSettingsValueAt } from '../theme-settings-core.js';
import { sanitizeIconSvg } from '../settings-assets/icon-svg.js';
import { applyMenubarForegroundFromBody } from './color-controls.js';
const SCHEME_CLASS_PREFIX = 'scheme-';
const WALLPAPER_CLASS_PREFIX = 'wallpaper-';
const DOCK_RUNTIME_SYNC_EVENT = 'theme:dock-settings-change';
const MENUBAR_RUNTIME_SYNC_EVENT = 'theme:menubar-settings-change';
const WIDGET_RUNTIME_SYNC_EVENT = 'theme:widget-settings-change';
const HEADER_ICON_SELECTORS = Object.freeze({
  'general.logo.icon': '.menubar-brand-icon', 'desktop.menubar.icons.mobile_menu': '.menubar-mobile-trigger',
  'desktop.menubar.icons.search': '.menubar-search-btn', 'desktop.menubar.icons.auth': '.menubar-auth-btn--icon', 'desktop.menubar.icons.theme_light': '.menubar-theme-icon-slot:first-child', 'desktop.menubar.icons.theme_dark': '.menubar-theme-icon-slot:last-child'
});
function captureHeaderIcons() { return Object.fromEntries(Object.entries(HEADER_ICON_SELECTORS).map(([path, selector]) => [path, document.querySelector(selector)?.innerHTML])); }
export function restoreHeaderIcons(snapshot) {
  if (!snapshot)
    return;
  for (const [path, selector] of Object.entries(HEADER_ICON_SELECTORS)) {
    const target = document.querySelector(selector);
    if (target && typeof snapshot[path] === 'string')
      target.innerHTML = snapshot[path];
  }
}
export function applyHeaderIconPreview(draft) {
  for (const [path, selector] of Object.entries(HEADER_ICON_SELECTORS)) {
    const target = document.querySelector(selector);
    if (!target)
      continue;
    const value = themeSettingsValueAt(draft, path);
    const svg = sanitizeIconSvg(value?.value || '');
    const fallback = document.getElementById('theme-header-icon-defaults')?.content?.querySelector(`[data-icon-path="${path}"]`)?.innerHTML;
    if (svg)
      target.innerHTML = path === 'general.logo.icon' ? `<span class="menubar-brand-glyph">${svg}</span>` : svg;
    else if (fallback !== undefined)
      target.innerHTML = fallback;
  }
}
const APPEARANCE_PRESET_ACCENTS = Object.freeze({ blue: '#2e5fbd', purple: '#6555b5', pink: '#bd557c', red: '#b0525b', orange: '#ad7339', yellow: '#948041', green: '#427e59', graphite: '#656c75' });
const BODY_CUSTOM_PROPERTIES = [
  '--mac-accent', '--mac-accent-rgb', '--theme-accent-contrast', '--mac-selection', '--mac-folder1', '--mac-folder2', '--mac-folder3'
];
const ROOT_GLASS_PROPERTIES = ['--sky-glass-clarity', '--sky-glass-tint-light', '--sky-glass-tint-dark'];
const MENUBAR_CUSTOM_PROPERTIES = [
  '--mac-header-dropdown-light-bg', '--mac-header-dropdown-dark-bg', '--mac-header-dropdown-light-fg', '--mac-header-dropdown-dark-fg', '--mac-header-dropdown-light-outline', '--mac-header-dropdown-dark-outline'
];
// SSR also sets these on body. Restoring :root alone leaves the preview in the cascade.
const BODY_RUNTIME_CUSTOM_PROPERTIES = [...BODY_CUSTOM_PROPERTIES, ...MENUBAR_CUSTOM_PROPERTIES, ...ROOT_GLASS_PROPERTIES];
const DOCK_DATASET_FIELDS = ['settingsEnabled', 'showLabels', 'magnification', 'dockIconSize', 'dockIconGap', 'dockPadding',
  'dockMagScale', 'dockGlassBlur', 'dockGlassOpacity'];
const DOCK_CUSTOM_PROPERTIES = ['--dock-icon-size', '--dock-gap', '--dock-padding', '--dock-glass-height', '--dock-bar-height', '--dock-blur', '--dock-opacity', '--dock-icon-radius'
];
function classNamesWithPrefix(element, prefix) {
  if (!element)
    return []; return Array.from(element.classList).filter((className) => className.startsWith(prefix));
}
function captureBodyRuntime() {
  const body = document.body;
  const rootEl = document.documentElement;
  if (!body)
    return null;
  return {
    cjkAutospace: body.dataset?.cjkAutospace, tabularNums: body.dataset?.tabularNums,
    schemeClasses: classNamesWithPrefix(body, SCHEME_CLASS_PREFIX),
    wallpaperClasses: classNamesWithPrefix(body, WALLPAPER_CLASS_PREFIX), background: body.style.background, backgroundColor: body.style.backgroundColor, backgroundImage: body.style.backgroundImage,
    backgroundPosition: body.style.backgroundPosition, backgroundSize: body.style.backgroundSize, backgroundRepeat: body.style.backgroundRepeat, glassRefraction: rootEl?.dataset?.glassRefraction, rootProperties: Object.fromEntries(ROOT_GLASS_PROPERTIES.map((property) => [property, rootEl?.style?.getPropertyValue?.(property) || ''])), customProperties: Object.fromEntries(BODY_RUNTIME_CUSTOM_PROPERTIES.map((property) => [property, body.style.getPropertyValue(property)]))
  };
}
export function restoreBodyRuntime(snapshot) {
  const body = document.body;
  const rootEl = document.documentElement;
  if (!body || !snapshot)
    return;
  classNamesWithPrefix(body, SCHEME_CLASS_PREFIX).forEach((className) => body.classList.remove(className));
  classNamesWithPrefix(body, WALLPAPER_CLASS_PREFIX).forEach((className) => body.classList.remove(className));
  snapshot.schemeClasses.forEach((className) => body.classList.add(className));
  snapshot.wallpaperClasses.forEach((className) => body.classList.add(className));
  if (body.dataset) {
    for (const key of ['cjkAutospace', 'tabularNums']) {
      if (snapshot[key] === undefined) delete body.dataset[key];
      else body.dataset[key] = snapshot[key];
    }
  }
  body.style.background = snapshot.background;
  body.style.backgroundColor = snapshot.backgroundColor;
  body.style.backgroundImage = snapshot.backgroundImage;
  body.style.backgroundPosition = snapshot.backgroundPosition;
  body.style.backgroundSize = snapshot.backgroundSize;
  body.style.backgroundRepeat = snapshot.backgroundRepeat;
  if (rootEl?.dataset) {
    if (snapshot.glassRefraction === undefined)
      delete rootEl.dataset.glassRefraction;
    else
      rootEl.dataset.glassRefraction = snapshot.glassRefraction;
  }
  if (snapshot.rootProperties && rootEl?.style) {
    ROOT_GLASS_PROPERTIES.forEach((property) => {
      const val = snapshot.rootProperties[property] || '';
      if (val)
        rootEl.style.setProperty(property, val);
      else
        rootEl.style.removeProperty?.(property);
    });
  }
  BODY_RUNTIME_CUSTOM_PROPERTIES.forEach((property) => { body.style.setProperty(property, snapshot.customProperties[property] || ''); });
}
function captureDockRuntime() {
  const dock = document.querySelector('.dock-container');
  if (!dock)
    return null;
  return {
    dataset: Object.fromEntries(DOCK_DATASET_FIELDS.map((field) => [field, dock.dataset[field]])),
    customProperties: Object.fromEntries(DOCK_CUSTOM_PROPERTIES.map((property) => [property, dock.style.getPropertyValue(property)]))
  };
}
export function restoreDockRuntime(snapshot) {
  const dock = document.querySelector('.dock-container');
  if (!dock || !snapshot)
    return;
  DOCK_DATASET_FIELDS.forEach((field) => {
    const value = snapshot.dataset[field];
    if (value === undefined) {
      delete dock.dataset[field];
    }
    else {
      dock.dataset[field] = value;
    }
  });
  DOCK_CUSTOM_PROPERTIES.forEach((property) => { dock.style.setProperty(property, snapshot.customProperties[property] || ''); });
  dock.dispatchEvent(new CustomEvent(DOCK_RUNTIME_SYNC_EVENT));
}
export function captureRuntimeSnapshot() {
  const viewport = document.querySelector('.desktop-surface .desktop-widgets-grid-shell');
  return {
    body: captureBodyRuntime(), dock: captureDockRuntime(), icons: captureHeaderIcons(),
    desktopViewport: viewport ? { element: viewport, scrollTop: viewport.scrollTop, scrollLeft: viewport.scrollLeft } : null, storedTheme: localStorage.getItem('theme')
  };
}
export function restoreDesktopViewport(snapshot) {
  if (!snapshot?.element)
    return null;
  let frame = window.requestAnimationFrame(() => {
    frame = window.requestAnimationFrame(() => {
      frame = null;
      const viewport = snapshot.element;
      if (!viewport.isConnected
        || document.querySelector('.desktop-surface .desktop-widgets-grid-shell') !== viewport)
        return;
      viewport.scrollTop = snapshot.scrollTop;
      viewport.scrollLeft = snapshot.scrollLeft;
    });
  });
  return () => {
    if (frame !== null)
      window.cancelAnimationFrame(frame);
  };
}
export function restoreStoredTheme(snapshot, Alpine) {
  if (!snapshot)
    return;
  if (snapshot.storedTheme === null) {
    localStorage.removeItem('theme');
  }
  else {
    localStorage.setItem('theme', snapshot.storedTheme);
  }
  Alpine.store('theme')?.refresh?.();
}
function hexToRgbTriplet(value) {
  const m = String(value || '').trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!m) return '';
  const hex = m[1].length === 3 ? m[1].replace(/(.)/g, '$1$1') : m[1].slice(0, 6);
  return [0, 2, 4].map((o) => Number.parseInt(hex.slice(o, o + 2), 16)).join(', ');
}
function readableTextOnColor(value) {
  const match = String(value || '').match(/^#([0-9a-f]{6})$/i);
  if (!match)
    return '#ffffff';
  const channels = [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16) / 255);
  const luminance = channels.map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)).reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
  return luminance > 0.18 ? '#17181a' : '#ffffff';
}
export function applyBodyPreview(draft, { remoteImageReady = true } = {}) {
  const body = document.body;
  const rootEl = document.documentElement;
  if (body?.dataset) {
    body.dataset.cjkAutospace = String(themeSettingsValueAt(draft, 'visual.typography.cjk_autospace', true));
    body.dataset.tabularNums = String(themeSettingsValueAt(draft, 'visual.typography.tabular_nums', true));
  }
  const rawClarity = Number(themeSettingsValueAt(draft, 'visual.glass_clarity', 50));
  const clampedClarity = Math.min(100, Math.max(0, Number.isFinite(rawClarity) ? rawClarity : 50));
  const clarityRatio = String(Number((clampedClarity / 100).toFixed(4)));
  const rawTintLight = Number(themeSettingsValueAt(draft, 'visual.glass_tint_light', 1));
  const tintLight = String(Number(Math.min(1.5, Math.max(0, Number.isFinite(rawTintLight) ? rawTintLight : 1)).toFixed(2)));
  const rawTintDark = Number(themeSettingsValueAt(draft, 'visual.glass_tint_dark', 1));
  const tintDark = String(Number(Math.min(1.5, Math.max(0, Number.isFinite(rawTintDark) ? rawTintDark : 1)).toFixed(2)));
  const edgeRefraction = Boolean(themeSettingsValueAt(draft, 'visual.glass_edge_refraction', true));
  rootEl?.style?.setProperty?.('--sky-glass-clarity', clarityRatio);
  rootEl?.style?.setProperty?.('--sky-glass-tint-light', tintLight);
  rootEl?.style?.setProperty?.('--sky-glass-tint-dark', tintDark);
  if (rootEl?.dataset)
    rootEl.dataset.glassRefraction = String(edgeRefraction);
  if (!body)
    return;
  body.style.setProperty?.('--sky-glass-clarity', clarityRatio);
  body.style.setProperty?.('--sky-glass-tint-light', tintLight);
  body.style.setProperty?.('--sky-glass-tint-dark', tintDark);
  const appearance = draft.visual.palette;
  const background = draft.visual.background;
  classNamesWithPrefix(body, SCHEME_CLASS_PREFIX).forEach((className) => body.classList.remove(className));
  if (appearance.mode === 'custom') {
    body.classList.add('scheme-custom');
    body.style.setProperty('--mac-accent', appearance.accent_color);
    const accentRgb = hexToRgbTriplet(appearance.accent_color);
    if (accentRgb) body.style.setProperty('--mac-accent-rgb', accentRgb);
    else body.style.removeProperty('--mac-accent-rgb');
    body.style.setProperty('--theme-accent-contrast', readableTextOnColor(appearance.accent_color));
    body.style.setProperty('--mac-selection', appearance.selection_color);
    body.style.setProperty('--mac-folder1', appearance.folder_color1);
    body.style.setProperty('--mac-folder2', appearance.folder_color2);
    body.style.setProperty('--mac-folder3', appearance.folder_color3);
  }
  else {
    body.classList.add(`${SCHEME_CLASS_PREFIX}${appearance.preset}`);
    BODY_CUSTOM_PROPERTIES.forEach((property) => body.style.removeProperty(property));
    body.style.setProperty('--theme-accent-contrast', readableTextOnColor(APPEARANCE_PRESET_ACCENTS[appearance.preset] || APPEARANCE_PRESET_ACCENTS.blue));
  }
  classNamesWithPrefix(body, WALLPAPER_CLASS_PREFIX).forEach((className) => body.classList.remove(className));
  body.style.background = '';
  body.style.backgroundImage = '';
  body.style.backgroundPosition = '';
  body.style.backgroundSize = '';
  body.style.backgroundRepeat = '';
  const imageUrl = sanitizeWallpaperUrl(background.image_url);
  if (background.mode === 'preset' || (background.mode === 'image' && !imageUrl)) {
    body.style.backgroundColor = '';
    body.classList.add(`${WALLPAPER_CLASS_PREFIX}${background.preset}`);
    if (background.flow !== false)
      body.classList.add('wallpaper-flow');
  }
  else if (background.mode === 'solid') {
    body.style.backgroundColor = background.solid_color;
  }
  else if (background.mode === 'image') {
    body.style.backgroundColor = '#0f172a';
    if (imageUrl && remoteImageReady) {
      body.style.background = `url("${imageUrl}") center / cover no-repeat`;
    }
  }
}
export function applyDockPreview(draft) {
  const dock = document.querySelector('.dock-container');
  if (!dock)
    return;
  const appearance = draft.desktop.dock;
  dock.dataset.settingsEnabled = String(appearance.settings_enabled);
  dock.dataset.showLabels = String(appearance.show_labels);
  dock.dataset.magnification = String(appearance.magnification);
  dock.dataset.dockIconSize = String(appearance.icon_size);
  dock.dataset.dockIconGap = String(appearance.icon_gap);
  dock.dataset.dockPadding = String(appearance.dock_padding);
  dock.dataset.dockMagScale = String(appearance.magnification_scale);
  dock.dataset.dockGlassBlur = String(appearance.glass_blur);
  dock.dataset.dockGlassOpacity = String(appearance.glass_opacity);
  dock.dispatchEvent(new CustomEvent(DOCK_RUNTIME_SYNC_EVENT));
}
export function applyMenubarPreview(draft) {
  const menubar = document.querySelector('.menubar');
  const body = document.body;
  if (!menubar || !draft?.desktop?.menubar || !draft?.desktop?.notification_center)
    return;
  const fallbackTitle = String(menubar.dataset.siteFallbackTitle
    || menubar.dataset.siteTitle
    || '').trim();
  const configuredTitle = String(draft.general?.logo?.title || '').trim();
  const loginLabel = String(draft.desktop.menubar.login_label || '').trim() || '登录';
  const notification = draft.desktop.notification_center;
  const menubarConf = draft.desktop.menubar;
  const enableFrontendSetting = draft.visual?.enable_frontend_setting;
  const effectiveTitle = configuredTitle || fallbackTitle;
  menubar.dataset.siteTitle = effectiveTitle;
  menubar.dataset.themeSettingEnabled = String(enableFrontendSetting);
  menubar.dataset.searchEnabled = String(menubarConf.search_enabled);
  menubar.dataset.authEnabled = String(menubarConf.auth_enabled);
  menubar.dataset.mobileMenuEnabled = String(menubarConf.mobile_menu_enabled);
  menubar.dataset.timeEnabled = String(menubarConf.time_enabled);
  menubar.dataset.timeDesktopPreset = String(menubarConf.time_desktop_preset);
  menubar.dataset.timeMobilePreset = String(menubarConf.time_mobile_preset);
  menubar.dataset.timeHourCycle = String(menubarConf.time_hour_cycle);
  menubar.dataset.loginLabel = loginLabel;
  menubar.dataset.notificationCenterTitle = String(notification.title);
  menubar.dataset.notificationCenterGuestTitle = String(notification.guest_title);
  menubar.dataset.notificationCenterDefaultOpen = String(notification.default_open);
  if (body) {
    body.style.setProperty('--mac-header-dropdown-light-bg', menubarConf.dropdown_light_bg);
    body.style.setProperty('--mac-header-dropdown-dark-bg', menubarConf.dropdown_dark_bg);
    applyMenubarForegroundFromBody(body);
  }
  window.dispatchEvent(new CustomEvent(MENUBAR_RUNTIME_SYNC_EVENT, {
    detail: {
      appName: effectiveTitle, themeSettingEnabled: enableFrontendSetting, searchEnabled: menubarConf.search_enabled,
      authEnabled: menubarConf.auth_enabled, mobileMenuEnabled: menubarConf.mobile_menu_enabled, timeEnabled: menubarConf.time_enabled, timeDesktopPreset: menubarConf.time_desktop_preset,
      timeMobilePreset: menubarConf.time_mobile_preset, timeHourCycle: menubarConf.time_hour_cycle, loginLabel, notificationCenterTitle: notification.title, notificationCenterGuestTitle: notification.guest_title,
      notificationCenterDefaultOpen: notification.default_open
    }
  }));
}
export function applyWidgetPreview(draft, changedPath = '') {
  const behavior = draft?.widgets?.behavior;
  const weather = draft?.widgets?.weather;
  if (!behavior || !weather)
    return;
  window.dispatchEvent(new CustomEvent(WIDGET_RUNTIME_SYNC_EVENT, {
    detail: {
      changedPath, enabled: behavior.enabled, hideOnMobile: behavior.hide_on_mobile, editEnabled: behavior.edit_enabled, fallbackCover: behavior.fallback_cover,
      weather: { cityName: weather.city_name, refreshMinutes: weather.refresh_minutes }
    }
  }));
}
