// @ts-check
import { getKnownAppIds } from './app-manifests.js';

const BROWSER_VARIANT = 'browser';
const NONE_VARIANT = 'none';
const DEFAULT_THEME_ROUTES = Object.freeze({
  categoriesUri: '/categories',
  tagsUri: '/tags',
  archivesUri: '/archives'
});

/**
 * @param {unknown} value
 * @param {string} fallback
 */
function normalizeRoutePrefix(value, fallback) {
  let route = typeof value === 'string' ? value.trim() : '';
  if (!route) route = fallback;

  route = route.split('#')[0].split('?')[0].trim();
  if (!route.startsWith('/')) route = `/${route}`;
  if (route.length > 1) route = route.replace(/\/+$/, '');
  return route || fallback;
}

function getThemeRoutes() {
  const configured = /** @type {Record<string, any>} */ (globalThis.window || {}).__SKY_THEME_ROUTES__ || {};
  return {
    categoriesUri: normalizeRoutePrefix(configured.categoriesUri, DEFAULT_THEME_ROUTES.categoriesUri),
    tagsUri: normalizeRoutePrefix(configured.tagsUri, DEFAULT_THEME_ROUTES.tagsUri),
    archivesUri: normalizeRoutePrefix(configured.archivesUri, DEFAULT_THEME_ROUTES.archivesUri)
  };
}

/** @param {string} pathname */
function matchesArchiveRoute(pathname) {
  const routePrefix = getThemeRoutes().archivesUri;
  if (pathname === routePrefix || pathname === `${routePrefix}/`) return true;

  const archivePath = pathname.startsWith(`${routePrefix}/`)
    ? pathname.slice(routePrefix.length)
    : '';
  if (!archivePath) return false;

  return /^\/\d{4}(?:\/(?:0?[1-9]|1[0-2])(?:\/page\/[1-9]\d*)?)?\/?$/.test(archivePath);
}

/** @param {string} pathname */
function matchesCategoryRoute(pathname) {
  const routePrefix = getThemeRoutes().categoriesUri;
  if (pathname === routePrefix || pathname === `${routePrefix}/`) return true;

  const categoryPath = pathname.startsWith(`${routePrefix}/`)
    ? pathname.slice(routePrefix.length)
    : '';
  if (!categoryPath) return false;

  return /^\/[^/]+(?:\/page\/[1-9]\d*)?\/?$/.test(categoryPath);
}

/** @param {string} pathname */
function matchesTagRoute(pathname) {
  const routePrefix = getThemeRoutes().tagsUri;
  if (pathname === routePrefix || pathname === `${routePrefix}/`) return true;

  const tagPath = pathname.startsWith(`${routePrefix}/`)
    ? pathname.slice(routePrefix.length)
    : '';
  if (!tagPath) return false;

  return /^\/[^/]+(?:\/page\/[1-9]\d*)?\/?$/.test(tagPath);
}

/** @param {string} pathname */
function matchesDefaultReaderRoute(pathname) {
  if (!/^\/archives\/[^/]+\/?$/.test(pathname)) return false;
  return !matchesArchiveRoute(pathname);
}

/** @type {Array<{ id: string, appId: string, windowVariant: string, matches: (pathname: string) => boolean }>} */
const ROUTE_RULES = [
  {
    id: 'home',
    appId: '',
    windowVariant: NONE_VARIANT,
    matches: (pathname) => pathname === '/'
  },
  {
    id: 'moments',
    appId: 'moments',
    windowVariant: 'moments',
    matches: (pathname) => pathname === '/moments' || pathname === '/moments/' || /^\/moments\/[^/]+\/?$/.test(pathname)
  },
  {
    id: 'links',
    appId: 'links',
    windowVariant: 'links',
    matches: (pathname) => pathname === '/links' || pathname === '/links/'
  },
  {
    id: 'bangumis',
    appId: 'bangumis',
    windowVariant: 'bangumis',
    matches: (pathname) => pathname === '/bangumis' || pathname === '/bangumis/' || /^\/bangumis\/page\/[^/]+\/?$/.test(pathname)
  },
  {
    id: 'douban',
    appId: 'douban',
    windowVariant: 'douban',
    matches: (pathname) => pathname === '/douban' || pathname === '/douban/' || /^\/douban\/page\/[^/]+\/?$/.test(pathname)
  },
  {
    id: 'steam',
    appId: 'steam',
    windowVariant: 'steam',
    matches: (pathname) => pathname === '/steam' || pathname === '/steam/' || /^\/steam\/page\/[^/]+\/?$/.test(pathname)
  },
  {
    id: 'equipments',
    appId: 'equipments',
    windowVariant: 'equipments',
    matches: (pathname) => pathname === '/equipments' || pathname === '/equipments/' || /^\/equipments\/page\/[^/]+\/?$/.test(pathname)
  },
  {
    id: 'docsme',
    appId: 'docsme',
    windowVariant: 'docsme',
    matches: (pathname) => pathname === '/docs' || pathname === '/docs/' || /^\/docs\/.+/.test(pathname)
  },
  {
    id: 'photos',
    appId: 'photos',
    windowVariant: 'photos',
    matches: (pathname) => pathname === '/photos' || pathname === '/photos/' || /^\/photos\/(?:page\/)?[^/]+\/?$/.test(pathname)
  },
  {
    id: 'shop',
    appId: 'shop',
    windowVariant: 'shop',
    matches: (pathname) => /^\/shop(?:\/|$)/.test(pathname)
  },
  {
    id: 'auth',
    appId: 'auth',
    windowVariant: NONE_VARIANT,
    matches: (pathname) => /^\/(login|signup|logout)(\/|$)/.test(pathname) || /^\/password-reset(\/|$)/.test(pathname)
  },
  {
    id: 'explorer-archives',
    appId: 'explorer-archives',
    windowVariant: BROWSER_VARIANT,
    matches: (pathname) => matchesArchiveRoute(pathname)
  },
  {
    id: 'explorer-tags',
    appId: 'explorer-tags',
    windowVariant: BROWSER_VARIANT,
    matches: (pathname) => matchesTagRoute(pathname)
  },
  {
    id: 'explorer-categories',
    appId: 'explorer-categories',
    windowVariant: BROWSER_VARIANT,
    matches: (pathname) => matchesCategoryRoute(pathname)
  },
  {
    id: 'explorer-author',
    appId: 'explorer-author',
    windowVariant: BROWSER_VARIANT,
    matches: (pathname) => /^\/(author|authors)(\/|$)/.test(pathname)
  },
  {
    id: 'reader',
    appId: 'reader',
    windowVariant: BROWSER_VARIANT,
    matches: (pathname) => matchesDefaultReaderRoute(pathname)
  }
];

/** @param {string | URL} urlLike */
function normalizeUrlLike(urlLike) {
  try {
    return urlLike instanceof URL ? urlLike : new URL(urlLike, window.location.origin);
  } catch (_error) {
    return null;
  }
}

/** @param {string | URL} urlLike */
export function resolveRoute(urlLike) {
  const url = normalizeUrlLike(urlLike);
  if (!url || url.origin !== window.location.origin) return null;

  const pathname = url.pathname;
  const matched = ROUTE_RULES.find((rule) => rule.matches(pathname));
  if (!matched) return null;

  return {
    ...matched,
    pathname,
    search: url.search,
    hash: url.hash
  };
}

/** @param {string | URL} urlLike */
export function inferPageAppFromUrl(urlLike) {
  return resolveRoute(urlLike)?.appId ?? null;
}

/** @param {string | URL} urlLike */
export function inferWindowVariantFromUrl(urlLike) {
  return resolveRoute(urlLike)?.windowVariant ?? '';
}

export function getRoutableAppIds() {
  return getKnownAppIds().filter(Boolean);
}
