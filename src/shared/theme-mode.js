// @ts-check
/**
 * 共享主题模式（light / dark / system）读写与根节点同步
 * 同时供桌面壳层（theme.js）与独立认证页（entries/auth.js）复用。
 */

/**
 * @param {unknown} value
 * @param {'light' | 'dark' | 'system'} [fallback='system']
 * @returns {'light' | 'dark' | 'system'}
 */
export function normalizeThemeMode(value, fallback = 'system') {
  return value === 'light' || value === 'dark' || value === 'system' ? value : fallback;
}

/** @type {'light' | 'dark' | 'system' | null} */
let volatileThemeMode = null;

/**
 * @param {HTMLElement | null} [root]
 * @returns {'light' | 'dark' | 'system'}
 */
export function resolveThemeMode(root = typeof document !== 'undefined' ? document.documentElement : null) {
  const configured = root?.dataset?.defaultTheme ?? root?.getAttribute?.('data-default-theme');
  const defaultTheme = normalizeThemeMode(configured);
  if (volatileThemeMode !== null) return volatileThemeMode;
  try {
    return normalizeThemeMode(localStorage.getItem('theme'), defaultTheme);
  } catch (_error) {
    return defaultTheme;
  }
}

/**
 * @param {unknown} mode
 * @returns {'light' | 'dark' | 'system'}
 */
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

/**
 * @param {unknown} mode
 * @param {{ matches?: boolean } | null} [mediaQuery]
 * @returns {boolean}
 */
export function isDarkThemeMode(mode, mediaQuery) {
  const themeMode = normalizeThemeMode(mode);
  if (themeMode === 'dark') return true;
  if (themeMode !== 'system') return false;
  if (mediaQuery !== undefined) return Boolean(mediaQuery?.matches);
  return typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
}

/**
 * @param {unknown} mode
 * @param {{ matches?: boolean } | null} [mediaQuery]
 * @param {HTMLElement | null} [root]
 * @returns {boolean}
 */
export function applyRootThemeMode(mode, mediaQuery, root = typeof document !== 'undefined' ? document.documentElement : null) {
  const themeMode = normalizeThemeMode(mode);
  const isDark = isDarkThemeMode(themeMode, mediaQuery);
  if (!root) return isDark;

  root.classList.remove('dark', 'light', 'system', 'color-scheme-auto', 'color-scheme-dark', 'color-scheme-light');
  root.classList.add(themeMode === 'system' ? 'color-scheme-auto' : `color-scheme-${themeMode}`);
  root.classList.add(themeMode);
  root.setAttribute('data-color-scheme', themeMode === 'system' ? 'auto' : themeMode);
  root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  root.style.colorScheme = isDark ? 'dark' : 'light';

  if (isDark) {
    root.classList.add('dark', 'color-scheme-dark');
  } else {
    root.classList.remove('dark');
  }

  return isDark;
}
