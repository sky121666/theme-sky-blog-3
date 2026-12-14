/**
 * 010 thick-slab lens displacement maps & 3-pass RGB dispersion SVG markup.
 *
 * Kept out of the shell chunk: refraction-pool.ts imports this module on demand,
 * only once a qualifying surface actually needs refraction, so phones, WebKit,
 * reduced optics and disabled refraction never download these bytes.
 */

const SUPERELLIPSE_EXPONENT = 1.25;
const MAX_MAP_DIMENSION = 256;
const MAX_CACHE_ENTRIES = 28;

interface CachedMapEntry {
  dataUrl: string;
  decoded: Promise<boolean>;
}

const displacementMapCache = new Map<string, CachedMapEntry>();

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

export function createDisplacementMap(
  doc: Document,
  width: number,
  height: number,
  radius: number,
  rim: number,
  useSuperellipse: boolean
): CachedMapEntry | null {
  const maxSide = Math.max(width, height, 1);
  const downscale = maxSide > MAX_MAP_DIMENSION ? MAX_MAP_DIMENSION / maxSide : 1;
  const mw = Math.max(8, Math.round((width * downscale) / 4) * 4);
  const mh = Math.max(8, Math.round((height * downscale) / 4) * 4);
  const mr = Math.max(0, Math.round(radius * downscale));
  const mrim = Math.max(2, Math.round(rim * downscale));
  const key = `${mw}x${mh}:r${mr}:rim${mrim}:${useSuperellipse ? 'se' : 'circ'}`;

  const cached = displacementMapCache.get(key);
  if (cached) return cached;

  const canvas = doc.createElement('canvas');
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

  const entry: CachedMapEntry = { dataUrl, decoded };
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
