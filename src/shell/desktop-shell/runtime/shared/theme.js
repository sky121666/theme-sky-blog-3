/**
 * 主题外观模式管理
 */

import {
  normalizeThemeMode,
  resolveThemeMode,
  persistThemeMode,
  applyRootThemeMode
} from '../../../../shared/theme-mode.js';

export { normalizeThemeMode, resolveThemeMode, persistThemeMode };

export function prefersReducedThemeMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

let themeTransitionCleanupTimer = 0;

export function runThemeTransition(apply) {
  const root = document.documentElement;

  if (typeof apply !== 'function' || prefersReducedThemeMotion()) {
    apply?.();
    return;
  }

  if (themeTransitionCleanupTimer) {
    window.clearTimeout(themeTransitionCleanupTimer);
    themeTransitionCleanupTimer = 0;
  }

  root.classList.add('theme-transitioning');
  const cleanup = (delay = 0) => {
    themeTransitionCleanupTimer = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      themeTransitionCleanupTimer = 0;
    }, delay);
  };

  if (typeof document.startViewTransition === 'function') {
    const transition = document.startViewTransition(() => {
      apply();
    });
    transition.finished.then(cleanup, cleanup);
    return;
  }

  apply();
  cleanup(280);
}

export function applyRootThemeState(mode, mediaQuery) {
  const root = document.documentElement;
  const themeMode = normalizeThemeMode(mode);
  const isDark = applyRootThemeMode(themeMode, mediaQuery, root);
  root.setAttribute('data-color-scheme', themeMode === 'system' ? 'auto' : themeMode);
  return isDark;
}
