/**
 * 010 Liquid Glass thick-slab rim lens & 3-pass RGB chromatic dispersion pool.
 *
 * - Generates cached feImage displacement maps per quantized (w, h, radius, rim, superellipse)
 * - Uses inward edge fold: offset = 1.1 * rim * (1 - d / rim)^2.6; flat center (128, 128)
 * - Matches CSS corner-shape: superellipse(1.25) when supported, otherwise circular rounded-rect
 * - Gives every qualifying surface its own <svg> + <filter> after the map image decodes
 * - Applies 3-pass RGB chromatic split (R +15%, G 0%, B -15%, softened on wide rims) via screen blend
 * - Strictly Chromium desktop idle only; skips Firefox, Safari, touch, < 32px, and will-change layers
 */

export interface RefractionEnv {
  userAgent: string;
  maxTouchPoints: number;
  innerWidth: number;
  supportsBackdropUrl?: boolean;
}

export interface RefractionPoolHandle {
  setWindowInteracting(active: boolean): void;
  refresh(): void;
  destroy(): void;
}

const FILTER_SVG_ID = 'sky-macos27-refraction-svg';
const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_LENS_SIDE = 32;
const MAX_RIM_WIDTH = 44;
const MIN_RIM_WIDTH = 4;
const MAX_MAP_DIMENSION = 256;
const MAX_CACHE_ENTRIES = 28;
const SUPERELLIPSE_EXPONENT = 1.25;

interface CachedMapEntry {
  dataUrl: string;
  maxOffset: number;
  decoded: Promise<boolean>;
}

const displacementMapCache = new Map<string, CachedMapEntry>();
let nextFilterSeq = 1;

export function computeRimThickness(width: number, height: number): number {
  const shortSide = Math.max(0, Math.min(Number(width) || 0, Number(height) || 0));
  if (shortSide < MIN_LENS_SIDE) return 0;
  return Math.max(MIN_RIM_WIDTH, Math.min(MAX_RIM_WIDTH, shortSide / 3.5));
}

export function computeSlabOffset(distanceFromEdge: number, rim: number): number {
  if (rim <= 0 || distanceFromEdge >= rim) return 0;
  const clamped = Math.max(0, distanceFromEdge);
  const t = 1 - clamped / rim;
  return 1.1 * rim * Math.pow(t, 2.6);
}

/**
 * Signed distance (positive inside, 0 at border) for a rounded box whose corners
 * follow |dx|^p + |dy|^p = r^p (p = 2 for circle, p = 2 * 1.25 = 2.5 for superellipse(1.25)).
 */
function insideDistanceAndNormal(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  cornerPower: number
): { dist: number; nx: number; ny: number } {
  const halfW = width / 2;
  const halfH = height / 2;
  const px = x - halfW;
  const py = y - halfH;
  const sx = px < 0 ? -1 : 1;
  const sy = py < 0 ? -1 : 1;
  const ax = Math.abs(px);
  const ay = Math.abs(py);
  const r = Math.max(0, Math.min(radius, halfW, halfH));
  const innerX = halfW - r;
  const innerY = halfH - r;

  if (r > 0.5 && ax > innerX && ay > innerY) {
    const cx = ax - innerX;
    const cy = ay - innerY;
    const lp = Math.pow(Math.pow(cx, cornerPower) + Math.pow(cy, cornerPower), 1 / cornerPower);
    const dist = Math.max(0, r - lp);
    if (lp > 1e-4) {
      // Gradient of Lp norm points outward; negate for inward lens normal.
      const gx = Math.pow(cx, cornerPower - 1) * sx;
      const gy = Math.pow(cy, cornerPower - 1) * sy;
      const glen = Math.hypot(gx, gy) || 1;
      return { dist, nx: -gx / glen, ny: -gy / glen };
    }
    return { dist, nx: -sx * Math.SQRT1_2, ny: -sy * Math.SQRT1_2 };
  }

  const dx = halfW - ax;
  const dy = halfH - ay;
  if (dx < dy) {
    return { dist: Math.max(0, dx), nx: -sx, ny: 0 };
  }
  return { dist: Math.max(0, dy), nx: 0, ny: -sy };
}

/**
 * Pure RGBA displacement pixel builder (128 = zero displacement).
 * Red encodes horizontal bend, green encodes vertical bend.
 */
export function buildSuperellipseDisplacementPixels(
  width: number,
  height: number,
  radius: number,
  rim: number,
  useSuperellipse = true
): { pixels: Uint8ClampedArray; maxOffset: number } {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const pixels = new Uint8ClampedArray(w * h * 4);
  const maxOffset = Math.max(1, computeSlabOffset(0, rim));
  const cornerPower = useSuperellipse ? 2 * SUPERELLIPSE_EXPONENT : 2;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const { dist, nx, ny } = insideDistanceAndNormal(x + 0.5, y + 0.5, w, h, radius, cornerPower);
      if (dist >= rim || rim <= 0) {
        pixels[idx] = 128;
        pixels[idx + 1] = 128;
        pixels[idx + 2] = 128;
        pixels[idx + 3] = 255;
        continue;
      }
      const mag = computeSlabOffset(dist, rim) / maxOffset;
      const rx = Math.round(128 + nx * mag * 127);
      const gy = Math.round(128 + ny * mag * 127);
      pixels[idx] = Math.max(0, Math.min(255, rx));
      pixels[idx + 1] = Math.max(0, Math.min(255, gy));
      pixels[idx + 2] = 128;
      pixels[idx + 3] = 255;
    }
  }
  return { pixels, maxOffset };
}

function getOrCreateDisplacementMap(
  width: number,
  height: number,
  radius: number,
  rim: number,
  useSuperellipse: boolean
): CachedMapEntry | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const maxSide = Math.max(width, height, 1);
  const downscale = maxSide > MAX_MAP_DIMENSION ? MAX_MAP_DIMENSION / maxSide : 1;
  const mw = Math.max(8, Math.round((width * downscale) / 4) * 4);
  const mh = Math.max(8, Math.round((height * downscale) / 4) * 4);
  const mr = Math.max(0, Math.round(radius * downscale));
  const mrim = Math.max(2, Math.round(rim * downscale));
  const key = `${mw}x${mh}:r${mr}:rim${mrim}:${useSuperellipse ? 'se' : 'circ'}`;

  const cached = displacementMapCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = mw;
  canvas.height = mh;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;

  const { pixels } = buildSuperellipseDisplacementPixels(mw, mh, mr, mrim, useSuperellipse);
  const imageData = ctx.createImageData(mw, mh);
  imageData.data.set(pixels);
  ctx.putImageData(imageData, 0, 0);

  let dataUrl = '';
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch {
    return null;
  }

  const realMaxOffset = computeSlabOffset(0, rim);
  const decoded = typeof Image === 'function'
    ? new Promise<boolean>((resolve) => {
        const probe = new Image();
        probe.onload = () => {
          if (typeof probe.decode === 'function') {
            probe.decode().then(() => resolve(true), () => resolve(true));
          } else {
            resolve(true);
          }
        };
        probe.onerror = () => resolve(false);
        probe.src = dataUrl;
      })
    : Promise.resolve(true);

  const entry: CachedMapEntry = { dataUrl, maxOffset: realMaxOffset, decoded };
  if (displacementMapCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = displacementMapCache.keys().next().value;
    if (oldest !== undefined) displacementMapCache.delete(oldest);
  }
  displacementMapCache.set(key, entry);
  return entry;
}

export function buildChromaticRimFilterMarkup(
  filterId: string,
  dataUrl: string,
  maxOffset: number,
  rimWidth: number
): string {
  // Subtle physical scale capped for crisp legibility; softer chromatic split on wide rims.
  const baseScale = Math.min(28, Math.max(4, Number((maxOffset * 0.42).toFixed(2))));
  const splitRatio = rimWidth > 26 ? 0.09 : 0.15;
  const scaleR = Number((baseScale * (1 + splitRatio)).toFixed(2));
  const scaleG = baseScale;
  const scaleB = Number((baseScale * (1 - splitRatio)).toFixed(2));
  const escapedUrl = dataUrl.replace(/"/g, '&quot;');

  return `<defs>
  <filter id="${filterId}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB" primitiveUnits="userSpaceOnUse">
    <feImage href="${escapedUrl}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="skyRimMap" />
    <feDisplacementMap in="SourceGraphic" in2="skyRimMap" scale="${scaleR}" xChannelSelector="R" yChannelSelector="G" result="dispR" />
    <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanR" />
    <feDisplacementMap in="SourceGraphic" in2="skyRimMap" scale="${scaleG}" xChannelSelector="R" yChannelSelector="G" result="dispG" />
    <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanG" />
    <feDisplacementMap in="SourceGraphic" in2="skyRimMap" scale="${scaleB}" xChannelSelector="R" yChannelSelector="G" result="dispB" />
    <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="chanB" />
    <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
    <feBlend in="rg" in2="chanB" mode="screen" />
  </filter>
</defs>`;
}

export function isChromiumDesktopForRefraction(env?: Partial<RefractionEnv>): boolean {
  const ua = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints = env?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);
  const width = env?.innerWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  if (!ua || width < 768 || touchPoints > 1) return false;
  if (/Mobile|Android|iPhone|iPad|iPod|Firefox\//i.test(ua)) return false;
  const isChromium = /(?:Chrome|Chromium|Edg)\/\d+/i.test(ua);
  const isPureSafari = /Safari\/\d+/i.test(ua) && !isChromium;
  if (!isChromium || isPureSafari) return false;
  if (typeof env?.supportsBackdropUrl === 'boolean') return env.supportsBackdropUrl;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('backdrop-filter', 'url(#a)');
  }
  return true;
}

function hasBlockingWillChange(el: HTMLElement): boolean {
  if (typeof getComputedStyle !== 'function') return false;
  const wc = (getComputedStyle(el).willChange || 'auto').trim().toLowerCase();
  return wc !== 'auto' && wc !== '';
}

export function initRefractionPool(options?: {
  doc?: any;
  env?: Partial<RefractionEnv>;
}): RefractionPoolHandle {
  const doc = options?.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || !doc.documentElement || !doc.body) {
    return {
      setWindowInteracting() {},
      refresh() {},
      destroy() {}
    };
  }

  const supported = isChromiumDesktopForRefraction(options?.env);
  let fallbackSvg: any = null;
  let interactionCount = 0;
  let destroyed = false;
  const surfaceRecords = new Map<HTMLElement, { filterId: string; svg: SVGSVGElement; mapKey: string; generation: number }>();
  let resizeObserver: ResizeObserver | null = null;
  let mutationObserver: MutationObserver | null = null;
  let refreshTimer: number | null = null;

  const useSuperellipse = typeof CSS !== 'undefined'
    && typeof CSS.supports === 'function'
    && CSS.supports('corner-shape', `superellipse(${SUPERELLIPSE_EXPONENT})`);

  const detachSurface = (el: HTMLElement) => {
    const record = surfaceRecords.get(el);
    if (!record) return;
    record.generation += 1;
    record.svg?.remove?.();
    surfaceRecords.delete(el);
    delete el.dataset.refractReady;
    el.style?.removeProperty?.('--sky-refract-filter');
  };

  const syncSurface = (el: HTMLElement) => {
    if (destroyed || !el.isConnected) {
      detachSurface(el);
      return;
    }
    const rect = el.getBoundingClientRect?.();
    if (!rect || rect.width < MIN_LENS_SIDE || rect.height < MIN_LENS_SIDE || hasBlockingWillChange(el)) {
      detachSurface(el);
      return;
    }
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    const rawRadius = Number.parseFloat(cs?.borderTopLeftRadius || '16') || 16;
    const radius = Math.min(rawRadius, rect.width / 2, rect.height / 2);
    const rim = computeRimThickness(rect.width, rect.height);
    if (rim <= 0) {
      detachSurface(el);
      return;
    }

    const qKey = `${Math.round(rect.width / 8) * 8}x${Math.round(rect.height / 8) * 8}:r${Math.round(radius / 2) * 2}`;
    let record = surfaceRecords.get(el);
    if (record && record.mapKey === qKey) {
      // Update filter primitive size cleanly without rebuilding the displacement map.
      const feImg = record.svg.querySelector('feImage');
      if (feImg) {
        feImg.setAttribute('width', String(Math.round(rect.width)));
        feImg.setAttribute('height', String(Math.round(rect.height)));
      }
      return;
    }

    const mapEntry = getOrCreateDisplacementMap(rect.width, rect.height, radius, rim, useSuperellipse);
    if (!mapEntry) return;

    if (!record) {
      const filterId = `sky-lg-rim-${nextFilterSeq++}`;
      const svg = doc.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.dataset.skyRefractSurface = filterId;
      svg.style.position = 'fixed';
      svg.style.width = '0';
      svg.style.height = '0';
      svg.style.pointerEvents = 'none';
      svg.style.overflow = 'hidden';
      doc.body.appendChild(svg);
      record = { filterId, svg, mapKey: '', generation: 0 };
      surfaceRecords.set(el, record);
    }

    const gen = ++record.generation;
    record.mapKey = qKey;
    const widthPx = Math.round(rect.width);
    const heightPx = Math.round(rect.height);

    void mapEntry.decoded.then((ok) => {
      if (destroyed || !ok || !el.isConnected || surfaceRecords.get(el)?.generation !== gen) return;
      record!.svg.innerHTML = buildChromaticRimFilterMarkup(record!.filterId, mapEntry.dataUrl, mapEntry.maxOffset, rim);
      const feImg = record!.svg.querySelector('feImage');
      if (feImg) {
        feImg.setAttribute('width', String(widthPx));
        feImg.setAttribute('height', String(heightPx));
      }
      el.style.setProperty('--sky-refract-filter', `url(#${record!.filterId})`);
      el.dataset.refractReady = 'true';
    });
  };

  const scanAllSurfaces = () => {
    if (destroyed || !supported || typeof doc.querySelectorAll !== 'function') return;
    const found = new Set<HTMLElement>(Array.from(doc.querySelectorAll('.surface-liquid-glass--refract')));
    for (const existing of [...surfaceRecords.keys()]) {
      if (!found.has(existing)) {
        resizeObserver?.unobserve?.(existing);
        detachSurface(existing);
      }
    }
    for (const el of found) {
      resizeObserver?.observe?.(el);
      syncSurface(el);
    }
  };

  const scheduleScan = () => {
    if (destroyed || refreshTimer !== null) return;
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        scanAllSurfaces();
      }, 60);
    } else {
      scanAllSurfaces();
    }
  };

  if (supported) {
    fallbackSvg = doc.getElementById?.(FILTER_SVG_ID) || null;
    if (!fallbackSvg && typeof doc.createElementNS === 'function') {
      fallbackSvg = doc.createElementNS(SVG_NS, 'svg');
      fallbackSvg.setAttribute('id', FILTER_SVG_ID);
      fallbackSvg.setAttribute('width', '0');
      fallbackSvg.setAttribute('height', '0');
      fallbackSvg.setAttribute('aria-hidden', 'true');
      if (fallbackSvg.style) {
        fallbackSvg.style.position = 'fixed';
        fallbackSvg.style.pointerEvents = 'none';
      }
      fallbackSvg.innerHTML = `<defs><filter id="sky-macos27-edge-refraction" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB"><feOffset dx="0" dy="0" /></filter></defs>`;
      doc.body.appendChild(fallbackSvg);
    }
    if (doc.documentElement.dataset) {
      doc.documentElement.dataset.refractionReady = 'true';
    }
    if (typeof ResizeObserver === 'function' && typeof doc.querySelectorAll === 'function') {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target instanceof HTMLElement) {
            syncSurface(entry.target);
          }
        }
      });
    }
    if (typeof MutationObserver === 'function' && typeof doc.body?.nodeType === 'number') {
      mutationObserver = new MutationObserver((records) => {
        for (const rec of records) {
          if (rec.addedNodes.length || rec.removedNodes.length) {
            scheduleScan();
            return;
          }
        }
      });
      mutationObserver.observe(doc.body, { childList: true, subtree: true });
    }
    scanAllSurfaces();
  }

  return {
    setWindowInteracting(active: boolean) {
      if (!doc.documentElement?.dataset) return;
      if (active) {
        interactionCount += 1;
        doc.documentElement.dataset.windowInteracting = 'true';
      } else {
        interactionCount = Math.max(0, interactionCount - 1);
        if (interactionCount === 0) {
          delete doc.documentElement.dataset.windowInteracting;
        }
      }
    },
    refresh() {
      scanAllSurfaces();
    },
    destroy() {
      destroyed = true;
      interactionCount = 0;
      if (refreshTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(refreshTimer);
        refreshTimer = null;
      }
      resizeObserver?.disconnect?.();
      resizeObserver = null;
      mutationObserver?.disconnect?.();
      mutationObserver = null;
      for (const el of [...surfaceRecords.keys()]) {
        detachSurface(el);
      }
      if (doc.documentElement?.dataset) {
        delete doc.documentElement.dataset.refractionReady;
        delete doc.documentElement.dataset.windowInteracting;
      }
      fallbackSvg?.remove?.();
      fallbackSvg = null;
    }
  };
}
