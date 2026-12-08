/**
 * 010 Liquid Glass adaptive backdrop optics sampler.
 *
 * - Samples a 5×3 grid (15 points) beneath each [data-glass-adaptive] surface
 * - Drops the 2 darkest & 2 brightest samples, then averages BT.601 luma, texture & chroma
 * - Switches ink at luma 0.5 with ±0.05 hysteresis (dark mode always keeps light ink)
 * - Shares a single ink decision across neighbours sharing the same [data-glass-row]
 * - Persists the last ink decision in localStorage for flicker-free cold loads
 * - Falls back cleanly to theme ink + dense tint when backdrop is cross-origin / unreadable
 */

export type GlassInk = 'light' | 'dark';

export interface WallpaperOpticsSample {
  luma: number;
  isDarkBackdrop: boolean;
}

export interface RgbSample {
  r: number;
  g: number;
  b: number;
}

export interface SurfaceOpticsResult {
  luma: number;
  texture: number;
  chroma: number;
  ink: GlassInk;
  density: number;
  satKeep: number;
}

const DEFAULT_LUMA = 0.45;
const DEFAULT_FALLBACK_DENSITY = 0.72;
const SAMPLE_W = 96;
const SAMPLE_H = 54;
const INK_THRESHOLD = 0.5;
const INK_HYSTERESIS = 0.05;
const INK_STORAGE_KEY = 'sky-glass-ink-v1';

const lumaCache = new Map<string, WallpaperOpticsSample>();
let activeWallpaperPixels: { width: number; height: number; data: Uint8ClampedArray } | null = null;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

function readStoredInkMap(): Record<string, GlassInk> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(INK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredInkMap(map: Record<string, GlassInk>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(INK_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota / privacy errors */
  }
}

/**
 * Pure 010 trimmed-grid evaluator:
 * Drops the 2 darkest and 2 brightest points (when >= 6 points), averages luma/chroma,
 * computes texture = max - min, applies ±0.05 hysteresis, and derives density & satKeep.
 */
export function evaluateTrimmedBackdropGrid(
  samples: RgbSample[],
  prevInk: GlassInk | null = null,
  isDarkTheme = false
): SurfaceOpticsResult {
  if (!Array.isArray(samples) || samples.length === 0) {
    return {
      luma: DEFAULT_LUMA,
      texture: 0,
      chroma: 0,
      ink: isDarkTheme ? 'light' : (prevInk || 'dark'),
      density: DEFAULT_FALLBACK_DENSITY,
      satKeep: 1
    };
  }

  const scored = samples.map(({ r, g, b }) => {
    const cr = Math.min(255, Math.max(0, r));
    const cg = Math.min(255, Math.max(0, g));
    const cb = Math.min(255, Math.max(0, b));
    const luma = (0.299 * cr + 0.587 * cg + 0.114 * cb) / 255;
    const chroma = (Math.max(cr, cg, cb) - Math.min(cr, cg, cb)) / 255;
    return { luma, chroma };
  }).sort((a, b) => a.luma - b.luma);

  const trim = scored.length >= 6 ? 2 : 0;
  const trimmed = scored.slice(trim, scored.length - trim);
  const avgLuma = trimmed.reduce((sum, s) => sum + s.luma, 0) / trimmed.length;
  const avgChroma = trimmed.reduce((sum, s) => sum + s.chroma, 0) / trimmed.length;
  const texture = clamp01(scored[scored.length - 1].luma - scored[0].luma);

  let ink: GlassInk;
  if (isDarkTheme) {
    ink = 'light';
  } else if (prevInk && Math.abs(avgLuma - INK_THRESHOLD) <= INK_HYSTERESIS) {
    ink = prevInk;
  } else {
    ink = avgLuma < INK_THRESHOLD ? 'light' : 'dark';
  }

  const inkLuma = ink === 'light' ? 0.96 : 0.08;
  const proximity = 1 - Math.abs(avgLuma - inkLuma);
  const density = clamp01(0.55 * proximity + 0.7 * texture + 0.3 * avgChroma);
  const satKeep = Math.max(0.45, 1 - 0.75 * avgChroma);

  return {
    luma: round3(avgLuma),
    texture: round3(texture),
    chroma: round3(avgChroma),
    ink,
    density: round3(density),
    satKeep: round3(satKeep)
  };
}

function sample5x3FromBuffer(
  buffer: { width: number; height: number; data: Uint8ClampedArray },
  rect: { left: number; top: number; width: number; height: number },
  viewportW: number,
  viewportH: number
): RgbSample[] {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);
  const out: RgbSample[] = [];
  for (let row = 0; row < 3; row += 1) {
    const ry = rect.top + rect.height * ((row + 0.5) / 3);
    const py = Math.min(buffer.height - 1, Math.max(0, Math.floor((ry / vh) * buffer.height)));
    for (let col = 0; col < 5; col += 1) {
      const rx = rect.left + rect.width * ((col + 0.5) / 5);
      const px = Math.min(buffer.width - 1, Math.max(0, Math.floor((rx / vw) * buffer.width)));
      const idx = (py * buffer.width + px) * 4;
      out.push({ r: buffer.data[idx], g: buffer.data[idx + 1], b: buffer.data[idx + 2] });
    }
  }
  return out;
}

export function restoreCachedGlassInk(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (!doc?.querySelectorAll) return;
  const isDark = doc.documentElement?.classList?.contains('dark') || doc.documentElement?.getAttribute('data-theme') === 'dark';
  const stored = readStoredInkMap();
  doc.querySelectorAll<HTMLElement>('[data-glass-adaptive]').forEach((el) => {
    const key = el.dataset.glassAdaptive || el.id || '';
    if (isDark) {
      el.dataset.glassInk = 'light';
    } else if (key && (stored[key] === 'light' || stored[key] === 'dark')) {
      el.dataset.glassInk = stored[key];
    }
  });
}

export function syncAdaptiveGlassSurfaces(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (!doc?.querySelectorAll || typeof window === 'undefined') return;
  const surfaces = Array.from(doc.querySelectorAll<HTMLElement>('[data-glass-adaptive]'));
  if (!surfaces.length) return;

  const isDark = doc.documentElement?.classList?.contains('dark') || doc.documentElement?.getAttribute('data-theme') === 'dark';
  const vw = window.innerWidth || 1440;
  const vh = window.innerHeight || 900;
  const stored = readStoredInkMap();
  const rowGroups = new Map<string, Array<{ el: HTMLElement; key: string; result: SurfaceOpticsResult }>>();

  for (const el of surfaces) {
    const key = el.dataset.glassAdaptive || el.id || '';
    const prevInk = (el.dataset.glassInk === 'light' || el.dataset.glassInk === 'dark')
      ? el.dataset.glassInk
      : (key && (stored[key] === 'light' || stored[key] === 'dark') ? stored[key] : null);

    let result: SurfaceOpticsResult;
    if (activeWallpaperPixels) {
      const rect = el.getBoundingClientRect();
      const samples = rect.width > 0 && rect.height > 0
        ? sample5x3FromBuffer(activeWallpaperPixels, rect, vw, vh)
        : [];
      result = evaluateTrimmedBackdropGrid(samples, prevInk, isDark);
    } else {
      const fallbackLuma = Number.parseFloat(doc.documentElement?.style?.getPropertyValue('--sky-wallpaper-luma') || '') || DEFAULT_LUMA;
      result = {
        luma: fallbackLuma,
        texture: 0.15,
        chroma: 0.12,
        ink: isDark ? 'light' : (fallbackLuma < INK_THRESHOLD - INK_HYSTERESIS ? 'light' : 'dark'),
        density: DEFAULT_FALLBACK_DENSITY,
        satKeep: 0.9
      };
    }

    const rowKey = el.dataset.glassRow || '';
    if (rowKey) {
      const list = rowGroups.get(rowKey) || [];
      list.push({ el, key, result });
      rowGroups.set(rowKey, list);
    } else {
      el.dataset.glassInk = result.ink;
      el.style.setProperty('--sky-glass-density', String(result.density));
      el.style.setProperty('--sky-glass-sat-keep', String(result.satKeep));
      if (key && !isDark) stored[key] = result.ink;
    }
  }

  for (const items of rowGroups.values()) {
    const meanLuma = items.reduce((sum, item) => sum + item.result.luma, 0) / items.length;
    const prevRowInk = items[0].el.dataset.glassInk === 'light' || items[0].el.dataset.glassInk === 'dark'
      ? items[0].el.dataset.glassInk
      : null;
    const sharedInk: GlassInk = isDark
      ? 'light'
      : (prevRowInk && Math.abs(meanLuma - INK_THRESHOLD) <= INK_HYSTERESIS
          ? prevRowInk
          : (meanLuma < INK_THRESHOLD ? 'light' : 'dark'));
    for (const { el, key, result } of items) {
      el.dataset.glassInk = sharedInk;
      el.style.setProperty('--sky-glass-density', String(result.density));
      el.style.setProperty('--sky-glass-sat-keep', String(result.satKeep));
      if (key && !isDark) stored[key] = sharedInk;
    }
  }

  if (!isDark) writeStoredInkMap(stored);
}

export function applyWallpaperLumaToRoot(
  luma: number,
  doc: {
    documentElement?: {
      style?: { setProperty?: (k: string, v: string) => void };
      dataset?: Record<string, string | undefined>;
    };
  } | undefined = typeof document !== 'undefined' ? document : undefined
): WallpaperOpticsSample {
  const safeLuma = Number.isFinite(luma) ? clamp01(round3(luma)) : DEFAULT_LUMA;
  const isDarkBackdrop = safeLuma < 0.55;
  doc?.documentElement?.style?.setProperty?.('--sky-wallpaper-luma', String(safeLuma));
  if (doc?.documentElement?.dataset) {
    doc.documentElement.dataset.wallpaperTone = isDarkBackdrop ? 'dark' : 'light';
  }
  return { luma: safeLuma, isDarkBackdrop };
}

export async function sampleWallpaperOptics(imageUrl: string): Promise<WallpaperOpticsSample> {
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  if (!trimmed) {
    activeWallpaperPixels = null;
    const fallback = applyWallpaperLumaToRoot(DEFAULT_LUMA);
    syncAdaptiveGlassSurfaces();
    return fallback;
  }
  const cached = lumaCache.get(trimmed);
  if (cached && activeWallpaperPixels) {
    const applied = applyWallpaperLumaToRoot(cached.luma);
    syncAdaptiveGlassSurfaces();
    return applied;
  }
  if (typeof Image === 'undefined') {
    return applyWallpaperLumaToRoot(DEFAULT_LUMA);
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('wallpaper-load-failed'));
      el.src = trimmed;
    });
    let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
    if (typeof OffscreenCanvas !== 'undefined') {
      const offscreen = new OffscreenCanvas(SAMPLE_W, SAMPLE_H);
      ctx = offscreen.getContext('2d', { willReadFrequently: true });
    } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      canvas.width = SAMPLE_W;
      canvas.height = SAMPLE_H;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx) {
      activeWallpaperPixels = null;
      return applyWallpaperLumaToRoot(DEFAULT_LUMA);
    }
    ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
    const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
    activeWallpaperPixels = { width: SAMPLE_W, height: SAMPLE_H, data };

    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      count += 1;
    }
    const sample = applyWallpaperLumaToRoot(count > 0 ? sum / count : DEFAULT_LUMA);
    if (lumaCache.size >= 24) {
      const oldest = lumaCache.keys().next().value;
      if (oldest !== undefined) lumaCache.delete(oldest);
    }
    lumaCache.set(trimmed, sample);
    syncAdaptiveGlassSurfaces();
    return sample;
  } catch {
    activeWallpaperPixels = null;
    const fallback = applyWallpaperLumaToRoot(DEFAULT_LUMA);
    syncAdaptiveGlassSurfaces();
    return fallback;
  }
}
