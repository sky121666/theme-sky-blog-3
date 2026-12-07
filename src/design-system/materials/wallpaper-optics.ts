export interface WallpaperOpticsSample { luma: number; isDarkBackdrop: boolean; }
const DEFAULT_LUMA = 0.45; const SAMPLE_W = 64; const SAMPLE_H = 36; const lumaCache = new Map<string, WallpaperOpticsSample>(); export function applyWallpaperLumaToRoot( luma: number,
  doc: { documentElement?: { style?: { setProperty?: (k: string, v: string) => void }; dataset?: Record<string, string | undefined> } } | undefined = typeof document !== 'undefined' ? document : undefined
): WallpaperOpticsSample { const safeLuma = Number.isFinite(luma) ? Math.min(1, Math.max(0, Number(luma.toFixed(3)))) : DEFAULT_LUMA; const isDarkBackdrop = safeLuma < 0.55;
  doc?.documentElement?.style?.setProperty?.('--sky-wallpaper-luma', String(safeLuma)); if (doc?.documentElement?.dataset) { doc.documentElement.dataset.wallpaperTone = isDarkBackdrop ? 'dark' : 'light'; }
  return { luma: safeLuma, isDarkBackdrop }; }
export async function sampleWallpaperOptics(imageUrl: string): Promise<WallpaperOpticsSample> { const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : ''; if (!trimmed) { return applyWallpaperLumaToRoot(DEFAULT_LUMA); }
  const cached = lumaCache.get(trimmed); if (cached) { return applyWallpaperLumaToRoot(cached.luma); }
  if (typeof Image === 'undefined') { return applyWallpaperLumaToRoot(DEFAULT_LUMA); }
  try { const img = await new Promise<HTMLImageElement>((resolve, reject) => { const el = new Image(); el.crossOrigin = 'anonymous'; el.decoding = 'async'; el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('wallpaper-load-failed')); el.src = trimmed; }); let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
    if (typeof OffscreenCanvas !== 'undefined') { const offscreen = new OffscreenCanvas(SAMPLE_W, SAMPLE_H); ctx = offscreen.getContext('2d', { willReadFrequently: true });
    } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') { const canvas = document.createElement('canvas'); canvas.width = SAMPLE_W; canvas.height = SAMPLE_H;
      ctx = canvas.getContext('2d', { willReadFrequently: true }); }
    if (!ctx) { return applyWallpaperLumaToRoot(DEFAULT_LUMA); }
    ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H); const { data } = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H); let sum = 0; let count = 0; for (let i = 0; i < data.length; i += 4) { const r = data[i] / 255;
      const g = data[i + 1] / 255; const b = data[i + 2] / 255; sum += 0.2126 * r + 0.7152 * g + 0.0722 * b; count += 1; }
    const sample = applyWallpaperLumaToRoot(count > 0 ? sum / count : DEFAULT_LUMA); if (lumaCache.size >= 24) { const oldest = lumaCache.keys().next().value; if (oldest !== undefined) lumaCache.delete(oldest); }
    lumaCache.set(trimmed, sample); return sample; } catch { return applyWallpaperLumaToRoot(DEFAULT_LUMA); } }
