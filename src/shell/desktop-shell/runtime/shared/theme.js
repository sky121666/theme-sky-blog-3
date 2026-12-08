/**
 * 主题外观模式管理
 */

export function normalizeThemeMode(value, fallback = 'system') {
  return ['light', 'dark', 'system'].includes(value) ? value : fallback;
}

let volatileThemeMode = null;

export function resolveThemeMode() {
  const root = document.documentElement;
  const defaultTheme = normalizeThemeMode(root?.dataset?.defaultTheme);
  if (volatileThemeMode !== null) return volatileThemeMode;
  try {
    return normalizeThemeMode(localStorage.getItem('theme'), defaultTheme);
  } catch (_error) {
    return defaultTheme;
  }
}

export function persistThemeMode(mode) {
  const themeMode = normalizeThemeMode(mode);
  // Keep this tab usable when storage is denied or full, including after PJAX.
  volatileThemeMode = themeMode;
  try {
    localStorage.setItem('theme', themeMode);
    volatileThemeMode = null;
  } catch (_error) {
    // The active page can still apply the selected mode without persistence.
  }
  return themeMode;
}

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
  const isDark = themeMode === 'dark' || (themeMode === 'system' && !!mediaQuery?.matches);

  root.classList.remove('dark', 'light', 'system', 'color-scheme-auto', 'color-scheme-dark', 'color-scheme-light');
  root.classList.add(themeMode === 'system' ? 'color-scheme-auto' : `color-scheme-${themeMode}`);
  root.classList.add(themeMode);
  root.setAttribute('data-color-scheme', themeMode === 'system' ? 'auto' : themeMode);
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.style.colorScheme = isDark ? 'dark' : 'light';

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  return isDark;
}
