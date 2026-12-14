import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
function walkCssFiles(dir) {
  if (!fs.existsSync(dir))
    return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return walkCssFiles(full);
    return entry.name.endsWith('.css') || entry.name.endsWith('.svelte') ? [full] : [];
  });
}
test('defines 4-tier macOS 27 optical materials, forbids raw backdrop-filter in src/apps/** and src/widgets/**, and prevents nested glass-on-glass', () => {
  for (const rel of ['src/design-system/materials/liquid-glass.css',
    'src/design-system/materials/vibrancy-and-canvas.css', 'src/design-system/materials/wallpaper-optics.ts', 'src/design-system/materials/refraction-pool.ts']) {
    assert.equal(fs.existsSync(rel), true, `Missing macOS 27 material module: ${rel}`);
  }
  const liquidCss = fs.readFileSync('src/design-system/materials/liquid-glass.css', 'utf8');
  assert.match(liquidCss, /\.surface-liquid-glass\b/);
  assert.match(liquidCss, /--sky-glass-clarity/);
  assert.match(liquidCss, /\.surface-liquid-glass\s+\.surface-liquid-glass[\s\S]*?backdrop-filter:\s*none/);
  assert.match(liquidCss, /prefers-reduced-transparency:\s*reduce/);
  const canvasCss = fs.readFileSync('src/design-system/materials/vibrancy-and-canvas.css', 'utf8');
  assert.match(canvasCss, /\.surface-vibrancy-sidebar\b/);
  assert.match(canvasCss, /\.surface-grounded-canvas\b[\s\S]*?backdrop-filter:\s*none/);
  assert.match(canvasCss, /\.icon-macos27-layered\b/);
  for (const color of ['blue', 'purple', 'pink', 'orange', 'green', 'teal', 'amber', 'slate']) {
    assert.ok(canvasCss.includes(`.sky-sidebar-icon--${color}`), `Missing macOS 27 semantic icon tint: ${color}`);
  }
  const appAndWidgetFiles = [...walkCssFiles('src/apps'), ...walkCssFiles('src/widgets')];
  const rawBackdropOffenders = [];
  for (const file of appAndWidgetFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const matches = [...content.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;}\n]+)/gi)];
    if (matches.some((m) => m[1].trim().toLowerCase() !== 'none')) {
      rawBackdropOffenders.push(file);
    }
  }
  assert.deepEqual(rawBackdropOffenders, [], `Raw backdrop-filter forbidden in src/apps/** and src/widgets/** (consume .surface-liquid-glass / .surface-vibrancy-sidebar): ${rawBackdropOffenders.join(', ')}`);
});
test('falls back silently to luma 0.45 when OffscreenCanvas is tainted or cross-origin wallpaper fails to load', async () => {
  const { sampleWallpaperOptics } = await import('../src/design-system/materials/wallpaper-optics.ts');
  const res = await sampleWallpaperOptics('https://cross-origin-broken.invalid/wallpaper.webp');
  assert.equal(res.luma, 0.45);
  assert.equal(res.isDarkBackdrop, true);
});

test('dynamic edge lighting stays on the existing Dock and desktop menu and leaves the blur kernel alone', () => {
  const css = fs.readFileSync('src/design-system/materials/liquid-glass.css', 'utf8');
  const dock = fs.readFileSync('templates/modules/shell/window-host.html', 'utf8');
  const menu = fs.readFileSync('templates/modules/shell/header.html', 'utf8');
  assert.match(dock, /class="dock-container"[^>]*>\s*<div class="dock-glass [^"]*surface-liquid-glass--refract" data-glass-adaptive="dock"/);
  assert.match(menu, /class="menubar-dropdown surface-liquid-glass sky-popover-menu"/);
  assert.match(menu, /class="menubar-dropdown-item"/);
  assert.match(css, /\.dock-container:has\(> \.dock-glass[^{}]*\{\s*filter: none/);
  assert.match(css, /\.dock-container > \.dock-glass\.surface-liquid-glass\s*\{\s*filter: drop-shadow/);
  assert.match(css, /\.dock-glass\.surface-liquid-glass\[data-rim-active\]::before/);
  assert.match(css, /var\(--sky-rim-client-x\) - 50vw\) \/ var\(--dock-fit-scale/);
  assert.match(css, /\.menubar \.menubar-dropdown\.surface-liquid-glass:not\(\[hidden\]\)/);
  assert.match(css, /:not\(:has\(:focus-visible\)\) > \.menubar-dropdown-item:hover/);
  assert.match(css, /\.menubar-dropdown-item:focus-visible/);
  const highlights = css.slice(css.indexOf('.dock-glass.surface-liquid-glass[data-rim-active]'), css.indexOf('@media (prefers-reduced-transparency'));
  assert.doesNotMatch(highlights, /(?:backdrop-)?filter:|\bblur\(|will-change:|animation:|transform:|\.surface-grounded-canvas/);
  assert.match(css, /prefers-contrast: more/);
});

test('enables SVG edge refraction only on Chromium desktop when idle and bypasses during window interaction or on Safari/mobile', async () => {
  const { initRefractionPool, isChromiumDesktopForRefraction } = await import('../src/design-system/materials/refraction-pool.ts');
  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', maxTouchPoints: 0, innerWidth: 1440
  }), false, 'Safari must not receive Chromium SVG backdrop displacement filter');
  assert.equal(isChromiumDesktopForRefraction({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5, innerWidth: 390 }), false, 'Mobile touch devices must bypass SVG displacement filter');
  assert.equal(isChromiumDesktopForRefraction({ userAgent: 'Chrome/131.0', maxTouchPoints: 1, innerWidth: 1440 }), false, 'a single touch point still counts as touch');
  assert.equal(isChromiumDesktopForRefraction({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    maxTouchPoints: 0, innerWidth: 1440
  }), true);
  const appended = [];
  const fakeDoc = {
    documentElement: { dataset: { glassRefraction: 'true' } }, body: {
      appendChild(node) {
        appended.push(node);
        node.remove = () => {
          const idx = appended.indexOf(node);
          if (idx >= 0)
            appended.splice(idx, 1);
        };
      }
    }, getElementById: () => null, createElementNS(_ns, tag) {
      return { tagName: tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, innerHTML: '', style: {} };
    }
  };
  const pool = initRefractionPool({
    doc: fakeDoc, env: {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', maxTouchPoints: 0, innerWidth: 1440
    }
  });
  assert.equal(fakeDoc.documentElement.dataset.refractionReady, 'true');
  assert.equal(appended.length, 1);
  pool.setWindowInteracting(true);
  assert.equal(fakeDoc.documentElement.dataset.windowInteracting, 'true');
  pool.setWindowInteracting(false);
  assert.equal(fakeDoc.documentElement.dataset.windowInteracting, undefined);
  pool.destroy();
  assert.equal(appended.length, 0);
  assert.equal(fakeDoc.documentElement.dataset.refractionReady, undefined);
});
