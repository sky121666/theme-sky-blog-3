import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildChromaticRimFilterMarkup,
  buildSuperellipseDisplacementPixels,
  computeRimThickness,
  computeSlabOffset,
  isChromiumDesktopForRefraction
} from '../src/design-system/materials/refraction-pool.ts';
import { evaluateTrimmedBackdropGrid } from '../src/design-system/materials/wallpaper-optics.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('010 thick-slab rim lens skips <32px surfaces, clamps rim to [4, 44], and folds inward monotonically', () => {
  assert.equal(computeRimThickness(28, 120), 0, 'surfaces under 32px must skip lens');
  assert.equal(computeRimThickness(120, 28), 0);
  assert.equal(computeRimThickness(32, 32), 32 / 3.5);
  assert.equal(computeRimThickness(400, 300), 44, 'rim capped at 44px');
  assert.ok(computeSlabOffset(0, 20) > computeSlabOffset(5, 20));
  assert.ok(computeSlabOffset(5, 20) > computeSlabOffset(15, 20));
  assert.equal(computeSlabOffset(20, 20), 0, 'interior beyond rim must stay flat');
  assert.equal(computeSlabOffset(30, 20), 0);
});

test('superellipse displacement map keeps flat (128,128) interior and encodes opposite inward bends on edges', () => {
  const { pixels, maxOffset } = buildSuperellipseDisplacementPixels(40, 40, 10, 8, true);
  assert.ok(maxOffset > 0);
  // Exact center (20, 20) must be flat (128, 128)
  const centerIdx = (20 * 40 + 20) * 4;
  assert.equal(pixels[centerIdx], 128);
  assert.equal(pixels[centerIdx + 1], 128);
  assert.equal(pixels[centerIdx + 3], 255);
  // Left edge (0, 20) bends rightward (R > 128); right edge (39, 20) bends leftward (R < 128)
  const leftIdx = (20 * 40 + 0) * 4;
  const rightIdx = (20 * 40 + 39) * 4;
  assert.ok(pixels[leftIdx] > 128, `left edge R=${pixels[leftIdx]} should bend inward (>128)`);
  assert.ok(pixels[rightIdx] < 128, `right edge R=${pixels[rightIdx]} should bend inward (<128)`);
  // Top edge (20, 0) bends downward (G > 128); bottom edge (20, 39) bends upward (G < 128)
  const topIdx = (0 * 40 + 20) * 4;
  const bottomIdx = (39 * 40 + 20) * 4;
  assert.ok(pixels[topIdx + 1] > 128);
  assert.ok(pixels[bottomIdx + 1] < 128);
});

test('3-pass RGB chromatic rim SVG filter separates R/G/B with screen blends and rejects Firefox', () => {
  const svg = buildChromaticRimFilterMarkup('sky-lg-rim-9', 'data:image/png;base64,AA==', 18, 16);
  assert.match(svg, /id="sky-lg-rim-9"/);
  assert.match(svg, /<feImage\b/);
  assert.equal((svg.match(/<feDisplacementMap\b/g) || []).length, 3, 'expected 3 RGB displacement passes');
  assert.equal((svg.match(/mode="screen"/g) || []).length, 2, 'expected screen blends to recombine R+G+B');

  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0',
    maxTouchPoints: 0,
    innerWidth: 1440,
    supportsBackdropUrl: true
  }), false, 'Firefox must always be skipped even if CSS.supports reports true');
  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 Chrome/136.0.0.0 Safari/537.36',
    maxTouchPoints: 0,
    innerWidth: 1440,
    supportsBackdropUrl: false
  }), false, 'must respect CSS.supports(backdrop-filter, url(#a)) === false');
});

test('5×3 trimmed backdrop grid drops 2 darkest & 2 brightest points and applies ±0.05 hysteresis', () => {
  // 11 mid-light points (~0.70), plus 2 pure black and 2 pure white outliers -> outliers MUST be dropped
  const mid = { r: 179, g: 179, b: 179 };
  const samples = [
    { r: 0, g: 0, b: 0 },
    { r: 2, g: 2, b: 2 },
    ...Array.from({ length: 11 }, () => mid),
    { r: 255, g: 255, b: 255 },
    { r: 254, g: 254, b: 254 }
  ];
  const res = evaluateTrimmedBackdropGrid(samples, null, false);
  assert.ok(Math.abs(res.luma - 179 / 255) < 0.01, `expected trimmed luma ~0.702, got ${res.luma}`);
  assert.equal(res.ink, 'dark');
  assert.ok(res.texture > 0.95);
  assert.ok(res.density >= 0 && res.density <= 1);
  assert.ok(res.satKeep >= 0.45 && res.satKeep <= 1);

  // Hysteresis band [0.45, 0.55]: luma = 0.48 keeps prevInk='dark' instead of flickering to 'light'
  const nearMid = Array.from({ length: 15 }, () => ({ r: 122, g: 122, b: 122 }));
  assert.equal(evaluateTrimmedBackdropGrid(nearMid, 'dark', false).ink, 'dark');
  assert.equal(evaluateTrimmedBackdropGrid(nearMid, 'light', false).ink, 'light');
  // Dark mode always outputs light ink regardless of bright samples
  assert.equal(evaluateTrimmedBackdropGrid(samples, 'dark', true).ink, 'light');
  // High chroma lowers satKeep but floors at 0.45
  const neon = Array.from({ length: 15 }, () => ({ r: 255, g: 0, b: 0 }));
  assert.equal(evaluateTrimmedBackdropGrid(neon, null, false).satKeep, 0.45);
});

test('liquid-glass.css puts SVG url() LAST in backdrop-filter, supports forced-colors, and registers dual tint @property', () => {
  const css = read('src/design-system/materials/liquid-glass.css');
  assert.match(css, /backdrop-filter:\s*var\(--_glass-filter\)\s+var\(--sky-refract-filter/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(css, /@media\s*\(prefers-reduced-transparency:\s*reduce\)/);
  const props = read('src/design-system/tokens/properties.css');
  for (const token of ['--sky-glass-tint-light', '--sky-glass-tint-dark', '--sky-glass-tint-scale', '--sky-glass-density', '--sky-glass-sat-keep']) {
    assert.ok(props.includes(`@property ${token}`), `missing @property ${token}`);
  }
  // Dock glass must NOT override refraction with backdrop-filter: ... !important or will-change
  const dockCss = read('src/shell/desktop-shell/styles/desktop/dock.css');
  assert.doesNotMatch(dockCss, /backdrop-filter:[^;]*!important/);
  assert.doesNotMatch(dockCss, /will-change:\s*backdrop-filter/);
});
