const EXCLUDED_PATH_PREFIX = /^\/(?:login|logout|signup|password-reset|challenges|oauth2|console|system|uc|apis|api|actuator|themes|plugins|upload)(?:\/|$)/i;
const ASSET_EXTENSION_PATTERN = /\.(?:zip|tar|gz|tgz|rar|7z|pdf|dmg|pkg|exe|apk|ipa|csv|xlsx?|docx?|pptx?|mp3|mp4|webm|ogg|wav|flac|avif|webp|png|jpe?g|gif|svg|ico|xml|json|rss|atom|txt)$/i;
export interface ElementLike {
  hasAttribute?: (name: string) => boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => ElementLike | null;
  target?: string;
  download?: string;
}
export interface IgnoreVisitOptions {
  currentUrl?: string;
  el?: ElementLike | null;
  event?: {
    defaultPrevented?: boolean;
    button?: number;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
  } | null;
  isDesktopEditing?: boolean;
}
function hasNoSwupMarker(el?: ElementLike | null): boolean {
  if (!el)
    return false;
  if (el.hasAttribute?.('data-no-swup') || el.hasAttribute?.('data-no-pjax') || el.hasAttribute?.('download')) {
    return true;
  }
  const hasExplicitTarget = Boolean(el.hasAttribute?.('target'));
  const inheritedBaseTarget = !hasExplicitTarget && typeof document !== 'undefined'
    ? document.querySelector?.('base[target]')?.getAttribute?.('target') || ''
    : '';
  const target = (hasExplicitTarget
    ? (el.getAttribute?.('target') ?? el.target ?? '')
    : (inheritedBaseTarget || el.target || '')).trim().toLowerCase();
  if (target && target !== '_self') {
    return true;
  }
  const rel = (el.getAttribute?.('rel') ?? '').toLowerCase();
  if (/\bexternal\b/.test(rel)) {
    return true;
  }
  if (el.closest?.('[data-no-swup], [data-no-pjax]')) {
    return true;
  }
  return false;
}
export function resolveCanonicalVisitUrl(rawUrl: string, baseOrigin?: string): string {
  const origin = baseOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
  try {
    const parsed = new URL(rawUrl, origin);
    return `${parsed.pathname}${parsed.search}`;
  }
  catch {
    return rawUrl;
  }
}
export function isExcludedNavigationPath(pathname: string): boolean { return EXCLUDED_PATH_PREFIX.test(pathname) || ASSET_EXTENSION_PATTERN.test(pathname); }
export function shouldIgnoreVisit(urlLike: string, options: IgnoreVisitOptions = {}): boolean {
  const { event, el } = options;
  if (event) {
    if (event.defaultPrevented)
      return true;
    if ((typeof event.button === 'number' && event.button !== 0) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
      return true;
    }
  }
  const isEditing = options.isDesktopEditing ?? (typeof document !== 'undefined' && Boolean(document.body?.classList?.contains('desktop-editing')));
  if (isEditing)
    return true;
  if (hasNoSwupMarker(el))
    return true;
  const raw = String(urlLike || '').trim();
  if (!raw || /^(?:mailto:|tel:|javascript:|blob:|data:)/i.test(raw)) {
    return true;
  }
  const currentHref = options.currentUrl ||
    (typeof window !== 'undefined' ? window.location.href : 'https://localhost/');
  try {
    const current = new URL(currentHref);
    const target = new URL(raw, current);
    if (!['http:', 'https:'].includes(target.protocol) || target.origin !== current.origin) {
      return true;
    }
    if (isExcludedNavigationPath(target.pathname)) {
      return true;
    }
    if (target.pathname === current.pathname && target.search === current.search && (target.hash !== '' || raw.startsWith('#'))) {
      return true;
    }
    return false;
  }
  catch {
    return true;
  }
}
