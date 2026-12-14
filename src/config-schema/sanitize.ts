import type { ActiveWidgetSources } from './types.ts';
export const EMPTY_ACTIVE_WIDGET_SOURCES: Readonly<ActiveWidgetSources> = Object.freeze({
  has_author_card: false, has_latest_posts: false, has_popular_posts: false, has_site_stats: false, has_weather: false,
  has_moments: false, has_photos: false, has_douban: false, has_bangumis: false, has_steam: false, has_docsme: false, has_shop: false, has_links: false, has_categories: false, has_tags: false
});
export function sanitizeHexColor(input: unknown, fallback: string): string {
  const candidate = String(input ?? '').trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(candidate)) {
    return candidate.toUpperCase();
  }
  return fallback;
}
export function sanitizeCssColor(input: unknown, fallback: string): string {
  if (typeof input !== 'string')
    return fallback;
  const candidate = input.trim();
  if (!candidate || /[;{}<>'"\\]/.test(candidate))
    return fallback;
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(candidate)) {
    return candidate.toUpperCase();
  }
  const match = candidate.match(/^(rgba?)\(([^()]+)\)$/i);
  if (!match)
    return fallback;
  const fn = match[1].toLowerCase();
  const channels = match[2].split(',').map((part) => part.trim());
  const expectsAlpha = fn === 'rgba';
  if (channels.length !== (expectsAlpha ? 4 : 3))
    return fallback;
  const isPercentChannel = (ch: string) => /^\d{1,3}%$/.test(ch) && Number(ch.slice(0, -1)) <= 100;
  const isByteChannel = (ch: string) => /^\d{1,3}$/.test(ch) && Number(ch) <= 255;
  const rgbSlice = channels.slice(0, 3);
  const rgbValid = rgbSlice.every(isPercentChannel) || rgbSlice.every(isByteChannel);
  if (!rgbValid)
    return fallback;
  if (expectsAlpha) {
    const alpha = channels[3];
    const alphaValid = /^\d{1,3}%$/.test(alpha)
      ? Number(alpha.slice(0, -1)) <= 100
      : /^(?:0(?:\.\d+)?|\.\d+|1(?:\.0+)?)$/.test(alpha);
    if (!alphaValid)
      return fallback;
  }
  return `${fn}(${channels.join(', ')})`;
}
export function sanitizeCssLength(input: unknown, fallback: string): string {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 2000) {
    return `${input}px`;
  }
  if (typeof input !== 'string')
    return fallback;
  const candidate = input.trim();
  if (!candidate || /[;{}<>'"\\]/.test(candidate))
    return fallback;
  if (/^(?:0|\d{1,4}(?:\.\d{1,3})?(?:px|rem|em|%))$/i.test(candidate)) {
    return candidate.toLowerCase();
  }
  return fallback;
}
export function clampRange(input: unknown, min: number, max: number, fallback: number, step?: number): number {
  if (input === '' || input === null || input === undefined || typeof input === 'boolean') {
    return fallback;
  }
  const numeric = Number(input);
  if (!Number.isFinite(numeric))
    return fallback;
  const clamped = Math.min(max, Math.max(min, numeric));
  if (typeof step === 'number' && Number.isFinite(step) && step > 0) {
    const stepped = Math.round(clamped / step) * step;
    const decimals = step < 1 ? String(step).split('.')[1]?.length || 2 : 0;
    const rounded = Number(stepped.toFixed(decimals));
    return rounded === 0 ? 0 : rounded;
  }
  return clamped === 0 ? 0 : clamped;
}
export function sanitizeSafeUrl(input: unknown, fallback = ''): string {
  if (typeof input !== 'string')
    return fallback;
  const candidate = input.trim();
  if (!candidate)
    return '';
  if (candidate.length > 2048 || /[\u0000-\u0020\u007f<>'"\\]/.test(candidate)) {
    return fallback;
  }
  if (/^\/(?!\/)/.test(candidate)) {
    return candidate;
  }
  if (!/^https?:\/\//i.test(candidate)) {
    return fallback;
  }
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      return fallback;
    }
    return candidate;
  }
  catch {
    return fallback;
  }
}
export function sanitizeCssTokenValue(kind: 'color' | 'hex' | 'length' | 'url' | 'unit-ratio', input: unknown, fallback: string): string {
  switch (kind) {
    case 'color': return sanitizeCssColor(input, fallback);
    case 'hex':
      return sanitizeHexColor(input, fallback);
    case 'length': return sanitizeCssLength(input, fallback);
    case 'url':
      return sanitizeSafeUrl(input, fallback);
    case 'unit-ratio': {
      const pct = clampRange(input, 0, 100, Number(fallback) * 100 || 50);
      return String(Number((pct / 100).toFixed(4)));
    }
    default: return fallback;
  }
}
function collectWidgetIdsFromUnknown(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== 'object')
    return;
  if (Array.isArray(node)) {
    for (const item of node)
      collectWidgetIdsFromUnknown(item, out);
    return;
  }
  const record = node as Record<string, unknown>;
  for (const key of ['type', 'widgetId', 'widgetType', 'widget', 'source']) {
    const val = record[key];
    if (typeof val === 'string' && val.trim()) {
      out.add(val.trim());
    }
  }
  for (const [k, child] of Object.entries(record)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype')
      continue;
    if (child && typeof child === 'object') {
      collectWidgetIdsFromUnknown(child, out);
    }
  }
}
export function computeActiveWidgetSources(desktopLayoutJson: unknown): ActiveWidgetSources {
  if (typeof desktopLayoutJson !== 'string' || !desktopLayoutJson.trim()) {
    return { ...EMPTY_ACTIVE_WIDGET_SOURCES };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(desktopLayoutJson);
  }
  catch {
    return { ...EMPTY_ACTIVE_WIDGET_SOURCES };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ...EMPTY_ACTIVE_WIDGET_SOURCES };
  }
  const ids = new Set<string>();
  collectWidgetIdsFromUnknown(parsed, ids);
  const hasPrefixOrExact = (needle: string) => {
    for (const item of ids) {
      if (item === needle || item.startsWith(`${needle}.`) || item.startsWith(`${needle}:`)) {
        return true;
      }
    }
    return false;
  };
  return {
    has_author_card: hasPrefixOrExact('halo.author_card'), has_latest_posts: hasPrefixOrExact('halo.latest_posts'), has_popular_posts: hasPrefixOrExact('halo.popular_posts'),
    has_site_stats: hasPrefixOrExact('halo.site_stats'), has_weather: hasPrefixOrExact('system.weather'), has_moments: hasPrefixOrExact('plugin-moments'), has_photos: hasPrefixOrExact('plugin-photos'),
    has_douban: hasPrefixOrExact('plugin-douban'), has_bangumis: hasPrefixOrExact('plugin-bangumis'), has_steam: hasPrefixOrExact('plugin-steam'), has_docsme: hasPrefixOrExact('plugin-docsme'),
    has_shop: hasPrefixOrExact('plugin-shop') || hasPrefixOrExact('plugin-ecommerce'), has_links: hasPrefixOrExact('plugin-links'), has_categories: hasPrefixOrExact('halo.categories'),
    has_tags: hasPrefixOrExact('halo.random_tags') || hasPrefixOrExact('halo.tags')
  };
}

export function sanitizeWallpaperUrl(input: unknown): string {
  const url = sanitizeSafeUrl(input);
  return /[;()]/.test(url) ? '' : url;
}
