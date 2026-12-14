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

interface StyleLike {
  getPropertyValue?: (key: string) => string;
  setProperty?: (key: string, value: string) => void;
}

/** Write only when the inline value actually changes, so repeated syncs are mutation-free. */
function setStyleValue(style: StyleLike | undefined, key: string, value: string): void {
  if (style?.getPropertyValue?.(key) !== value) style?.setProperty?.(key, value);
}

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

interface WallpaperGrid {
  luma: number;
  aspect: number;
  data: Uint8ClampedArray;
}

// Keep each reduced grid with its own luma, including on A → B → A changes.
const lumaCache = new Map<string, WallpaperGrid>();
let activeWallpaperPixels: WallpaperGrid | null = null;
let sampleGeneration = 0;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function round3(value: number): number {
  return Number(value.toFixed(3));
}

function readStoredInkMap(): Record<string, GlassInk> {
  try {
    const raw = globalThis.localStorage?.getItem(INK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredInkMap(map: Record<string, GlassInk>): void {
  try {
    globalThis.localStorage?.setItem(INK_STORAGE_KEY, JSON.stringify(map));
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
  buffer: WallpaperGrid,
  rect: { left: number; top: number; width: number; height: number },
  viewportW: number,
  viewportH: number
): RgbSample[] {
  // The shell uses background-position: center and background-size: cover.
  const width = Math.max(viewportW, viewportH * buffer.aspect);
  const height = width / buffer.aspect;
  const left = rect.left + (width - viewportW) / 2;
  const top = rect.top + (height - viewportH) / 2;
  const out: RgbSample[] = [];
  for (let row = 0; row < 3; row += 1) {
    const ry = top + rect.height * ((row + 0.5) / 3);
    const py = Math.min(SAMPLE_H - 1, Math.max(0, Math.floor((ry / height) * SAMPLE_H)));
    for (let col = 0; col < 5; col += 1) {
      const rx = left + rect.width * ((col + 0.5) / 5);
      const px = Math.min(SAMPLE_W - 1, Math.max(0, Math.floor((rx / width) * SAMPLE_W)));
      const idx = (py * SAMPLE_W + px) * 4;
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

function fallbackWallpaperLuma(doc: Document): number {
  // Solid wallpaper is an inline color serialized by CSSOM. Do not sample the
  // fallback paint behind a failed or unreadable image as the wallpaper itself.
  const style = doc.body?.style;
  const solid = !style?.backgroundImage && style?.backgroundColor?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (solid) {
    const luma = (0.299 * Number(solid[1]) + 0.587 * Number(solid[2]) + 0.114 * Number(solid[3])) / 255;
    return applyWallpaperLumaToRoot(luma, doc).luma;
  }
  const value = Number.parseFloat(doc.documentElement?.style?.getPropertyValue('--sky-wallpaper-luma') || '');
  return Number.isFinite(value) ? clamp01(value) : DEFAULT_LUMA;
}

export function syncAdaptiveGlassSurfaces(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (!doc?.querySelectorAll || typeof window === 'undefined') return;
  const surfaces = Array.from(doc.querySelectorAll<HTMLElement>('[data-glass-adaptive]'));
  if (!surfaces.length) return;

  const isDark = doc.documentElement?.classList?.contains('dark') || doc.documentElement?.getAttribute('data-theme') === 'dark';
  const vw = window.innerWidth || 1440;
  const vh = window.innerHeight || 900;
  const stored = readStoredInkMap();
  const fallbackLuma = activeWallpaperPixels ? DEFAULT_LUMA : fallbackWallpaperLuma(doc);
  const rowGroups = new Map<string | HTMLElement, Array<{ el: HTMLElement; key: string; result: SurfaceOpticsResult; visible: boolean }>>();
  let storedDirty = false;

  for (const el of surfaces) {
    const key = el.dataset.glassAdaptive || el.id || '';
    const prevInk = (el.dataset.glassInk === 'light' || el.dataset.glassInk === 'dark')
      ? el.dataset.glassInk
      : (key && (stored[key] === 'light' || stored[key] === 'dark') ? stored[key] : null);

    let result: SurfaceOpticsResult;
    let visible = true;
    if (activeWallpaperPixels) {
      const rect = el.getBoundingClientRect();
      visible = rect.width > 0 && rect.height > 0;
      const samples = visible ? sample5x3FromBuffer(activeWallpaperPixels, rect, vw, vh) : [];
      result = evaluateTrimmedBackdropGrid(samples, prevInk, isDark);
    } else {
      result = {
        luma: fallbackLuma,
        texture: 0.15,
        chroma: 0.12,
        ink: isDark ? 'light' : (fallbackLuma < INK_THRESHOLD - INK_HYSTERESIS ? 'light' : 'dark'),
        density: DEFAULT_FALLBACK_DENSITY,
        satKeep: 0.9
      };
    }

    // Finish all geometry reads before changing any glass styles.
    const rowKey = el.dataset.glassRow || el;
    const list = rowGroups.get(rowKey) || [];
    list.push({ el, key, result, visible });
    rowGroups.set(rowKey, list);
  }

  for (const [row, items] of rowGroups) {
    // Hidden zero-size surfaces keep an ink but must not skew the shared row vote.
    const voters = items.filter((item) => item.visible);
    const lead = voters[0] || items[0];
    let sharedInk = lead.result.ink;
    if (typeof row === 'string' && !isDark && voters.length) {
      const meanLuma = voters.reduce((sum, item) => sum + item.result.luma, 0) / voters.length;
      const previous = lead.el.dataset.glassInk;
      sharedInk = (previous === 'light' || previous === 'dark') && Math.abs(meanLuma - INK_THRESHOLD) <= INK_HYSTERESIS
        ? previous
        : (meanLuma < INK_THRESHOLD ? 'light' : 'dark');
    }
    for (const { el, key, result } of items) {
      if (el.dataset.glassInk !== sharedInk) el.dataset.glassInk = sharedInk;
      setStyleValue(el.style, '--sky-glass-luma', String(result.luma));
      // Configured Dock opacity must still track live settings.
      setStyleValue(el.style, '--sky-glass-density', key === 'dock'
        ? `var(--dock-opacity, ${result.density})`
        : String(result.density));
      setStyleValue(el.style, '--sky-glass-sat-keep', String(result.satKeep));
      if (key && !isDark && stored[key] !== sharedInk) {
        stored[key] = sharedInk;
        storedDirty = true;
      }
    }
  }

  if (storedDirty) writeStoredInkMap(stored);
}

export function applyWallpaperLumaToRoot(
  luma: number,
  doc: {
    documentElement?: {
      style?: StyleLike;
      dataset?: Record<string, string | undefined>;
    };
  } | undefined = typeof document !== 'undefined' ? document : undefined
): WallpaperOpticsSample {
  const safeLuma = Number.isFinite(luma) ? clamp01(round3(luma)) : DEFAULT_LUMA;
  const isDarkBackdrop = safeLuma < 0.55;
  const tone = isDarkBackdrop ? 'dark' : 'light';
  const root = doc?.documentElement;
  setStyleValue(root?.style, '--sky-wallpaper-luma', String(safeLuma));
  if (root?.dataset && root.dataset.wallpaperTone !== tone) root.dataset.wallpaperTone = tone;
  return { luma: safeLuma, isDarkBackdrop };
}

export function presetWallpaperUrl(background: string, origin: string): string {
  const url = background.match(/^url\(["']?([^"')]+)["']?\)$/i)?.[1];
  if (!url) return '';
  try {
    const image = new URL(url, origin);
    return image.origin === origin ? image.href : '';
  } catch {
    return '';
  }
}

function wallpaperFillLuma(): number {
  const body = globalThis.document?.body;
  if (!body) return DEFAULT_LUMA;
  // Use the measured Dock region while a built-in image decodes.
  const rgb = body.style.backgroundColor?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (rgb) return (0.299 * +rgb[1] + 0.587 * +rgb[2] + 0.114 * +rgb[3]) / 255;
  const preset = Number.parseFloat(globalThis.getComputedStyle?.(body).getPropertyValue('--sky-preset-luma'));
  return Number.isFinite(preset) ? preset : DEFAULT_LUMA;
}

export async function sampleWallpaperOptics(imageUrl: string, preset = false): Promise<WallpaperOpticsSample> {
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const generation = ++sampleGeneration;
  const apply = (grid: WallpaperGrid | null) => {
    const luma = grid?.luma ?? (trimmed && !preset ? DEFAULT_LUMA : wallpaperFillLuma());
    if (generation !== sampleGeneration) return { luma, isDarkBackdrop: luma < 0.55 };
    activeWallpaperPixels = grid;
    const applied = applyWallpaperLumaToRoot(luma);
    syncAdaptiveGlassSurfaces();
    return applied;
  };
  if (!trimmed) return apply(null);
  const cached = lumaCache.get(trimmed);
  if (cached) return apply(cached);
  if (typeof Image === 'undefined') return apply(null);
  if (preset) apply(null);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('wallpaper-load-failed'));
      el.src = trimmed;
    });
    // A fast A → B switch must not paint or read back a decode that already lost.
    if (generation !== sampleGeneration) return apply(null);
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
    if (!ctx) return apply(null);
    ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
    const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);

    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
      count += 1;
    }
    const aspect = img.naturalWidth / img.naturalHeight;
    const grid = {
      luma: count > 0 ? round3(sum / count) : DEFAULT_LUMA,
      aspect: Number.isFinite(aspect) && aspect > 0 ? aspect : SAMPLE_W / SAMPLE_H,
      data
    };
    if (lumaCache.size >= 8) {
      const oldest = lumaCache.keys().next().value;
      if (oldest !== undefined) lumaCache.delete(oldest);
    }
    lumaCache.set(trimmed, grid);
    return apply(grid);
  } catch {
    return apply(null);
  }
}
