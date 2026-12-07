import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
function walk(dir, bucket = []) {
  if (!fs.existsSync(dir))
    return bucket;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full).split(path.sep).join('/');
    if (rel === 'templates/assets' || rel.startsWith('templates/assets/'))
      continue;
    if (entry.isDirectory()) {
      walk(full, bucket);
    }
    else if (/\.(?:js|ts|mjs|svelte|css|scss|html)$/.test(entry.name)) {
      bucket.push(rel);
    }
  }
  return bucket;
}
const DELETED_LEGACY_PATHS = ['src/shell/desktop-shell/runtime/desktop/pjax', 'src/shell/desktop-shell/styles/desktop/pjax.css', 'src/shared/swup-client.js', 'src/shared/docs-swup.js',
  'src/shared/docs-swup-loader.js'];
const FORBIDDEN_PATTERNS = [{ label: 'window.pjax', regex: /\bwindow\.pjax\b/ }, { label: 'pjax.loadUrl', regex: /\bpjax\??\.loadUrl\b/ },
{ label: 'pjax:* events', regex: /['"]pjax:(?:send|complete|success|error|same-variant[^'"]*)['"]/ }, { label: 'theme:pjax-* events', regex: /['"]theme:(?:pjax-ready|before-pjax-navigation)['"]/ },
{ label: 'data-pjax-target-url / pjaxTargetUrl', regex: /\b(?:data-pjax-target-url|pjaxTargetUrl)\b/ }, { label: 'data-pjax-app', regex: /\bdata-pjax-app\b/ },
{ label: 'pjax-link class', regex: /\bpjax-link\b/ }, { label: '#pjax-container / id="pjax-container"', regex: /(?:#pjax-container|\bid=["']pjax-container["']|\bcontainerId\s*=\s*['"]pjax-container['"])/ },
{ label: 'is-pjax-loading', regex: /\bis-pjax-loading\b/ }, { label: 'X-PJAX header', regex: /['"]x-pjax['"]/i }];
test('eliminates all 28 legacy PJAX files and removes all legacy PJAX globals, events, classes, and selectors from src/ and templates/', () => {
  const failures = [];
  for (const rel of DELETED_LEGACY_PATHS) {
    if (fs.existsSync(path.join(root, rel))) {
      failures.push(`Legacy path still exists: ${rel}`);
    }
  }
  const files = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'templates'))];
  for (const rel of files) {
    if (rel.startsWith('src/shell/desktop-shell/runtime/desktop/pjax/'))
      continue;
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const { label, regex } of FORBIDDEN_PATTERNS) {
      if (regex.test(content)) {
        failures.push(`${rel} still contains forbidden legacy PJAX token (${label})`);
      }
    }
  }
  assert.deepEqual(failures, [], `Found ${failures.length} legacy PJAX remnants:\n${failures.slice(0, 40).join('\n')}`);
});
