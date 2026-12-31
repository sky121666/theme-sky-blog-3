/**
 * Desktop debug core helpers.
 */

export const DESKTOP_LAYOUT_STORAGE_SCHEMA_VERSION = 3;
export const DESKTOP_SHELL_VERSION = '20261207-v1';

export function setDesktopDebugAccess(enabled) {
  if (typeof window === 'undefined') return;
  window.__THEME_DESKTOP_DEBUG_ALLOWED__ = !!enabled;
}

export function isDesktopDebugEnabled() {
  if (typeof window === 'undefined') return false;
  return document.body?.dataset.debug === 'true'
    || window.__THEME_DESKTOP_DEBUG_ALLOWED__ === true;
}

export function desktopDebug(label, payload) {
  if (!isDesktopDebugEnabled()) return;

  if (payload === undefined) {
    console.info(`[desktop] ${label}`);
    return;
  }

  console.info(`[desktop] ${label}`, payload);
}

export function desktopDebugWarn(label, payload) {
  if (!isDesktopDebugEnabled()) return;

  if (payload === undefined) {
    console.warn(`[desktop] ${label}`);
    return;
  }

  console.warn(`[desktop] ${label}`, payload);
}
