import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
function walkFiles(dir, exts) {
  if (!fs.existsSync(dir))
    return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return walkFiles(full, exts);
    return exts.some((ext) => entry.name.endsWith(ext)) ? [full] : [];
  });
}
test('registers @property --sky-glass-clarity & --sky-wallpaper-luma, 5 concentric radii with superellipse(1.25), 6 easing curves, and 007 CJK typography', () => {
  for (const rel of [
    'src/design-system/tokens/properties.css', 'src/design-system/tokens/geometry-motion.css', 'src/design-system/tokens/typography-mobile.css', 'src/design-system/index.css'
  ]) {
    assert.equal(fs.existsSync(rel), true, `Missing design-system file: ${rel}`);
  }
  const propertiesCss = fs.readFileSync('src/design-system/tokens/properties.css', 'utf8');
  assert.match(propertiesCss, /@property\s+--sky-glass-clarity/);
  assert.match(propertiesCss, /@property\s+--sky-wallpaper-luma/);
  const geometryCss = fs.readFileSync('src/design-system/tokens/geometry-motion.css', 'utf8');
  for (const token of ['--radius-window: 18px',
    '--radius-panel: 12px', '--radius-card: 10px', '--radius-control: 7px', '--radius-badge: 5px', '--radius-pill: 9999px', '--ease-out:', '--ease-out-strong:', '--ease-in:', '--ease-in-out:', '--ease-overshoot:', '--ease-spring:']) {
    assert.ok(geometryCss.includes(token), `geometry-motion.css missing token: ${token}`);
  }
  assert.match(geometryCss, /@supports\s*\(\s*corner-shape:\s*superellipse\(1\.25\)\s*\)/);
  assert.match(geometryCss, /linear\(/, '--ease-spring must use multi-point linear() spring curve');
  assert.match(geometryCss, /prefers-reduced-motion:\s*reduce/);
  const typographyCss = fs.readFileSync('src/design-system/tokens/typography-mobile.css', 'utf8');
  assert.match(typographyCss, /text-wrap:\s*balance/);
  assert.match(typographyCss, /text-wrap:\s*pretty/);
  assert.match(typographyCss, /text-autospace/);
  assert.match(typographyCss, /text-spacing-trim/);
  assert.match(typographyCss, /tabular-nums/);
  assert.match(typographyCss, /100dvh/);
  assert.match(typographyCss, /safe-area-inset/);
});
test('enforces zero transition: all across all active CSS and Svelte sources in src/', () => {
  const files = walkFiles('src', ['.css', '.svelte']);
  const offenders = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (/(?:transition|--[a-z0-9-]+-transition)\s*:\s*all\b/i.test(content)) {
      offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `Found forbidden "transition: all" in: ${offenders.join(', ')}`);
});
