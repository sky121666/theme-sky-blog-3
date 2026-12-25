import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IMPORT_RE = /^([ \t]*)@import\s+(?:url\(\s*)?(["'])(\.\.?\/[^"']+)\2(?:\s*\))?\s*;/gm;

function toFilePath(input) {
  if (input instanceof URL) {
    return fileURLToPath(input);
  }
  return path.resolve(String(input));
}

/**
 * Recursively inline relative `@import "./..."` / `@import "../..."` statements
 * in a CSS file so static contract checks and offline Playwright harnesses see
 * the full stylesheet in cascade order.
 */
export function readCssBundleSync(entryPath, seen = new Set()) {
  const fullPath = toFilePath(entryPath);
  if (seen.has(fullPath)) {
    return '';
  }
  seen.add(fullPath);

  const dir = path.dirname(fullPath);
  const content = fs.readFileSync(fullPath, 'utf8');
  return content.replace(IMPORT_RE, (_match, _indent, _quote, relPath) => {
    const targetPath = path.resolve(dir, relPath);
    return readCssBundleSync(targetPath, seen);
  });
}

export async function readCssBundle(entryPath) {
  return readCssBundleSync(entryPath);
}
