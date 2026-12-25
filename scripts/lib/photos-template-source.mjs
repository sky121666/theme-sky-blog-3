import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const photosModulesDir = path.join(repoRoot, 'templates/modules/photos-app');

function readPhotosModules() {
  if (!fs.existsSync(photosModulesDir)) return [];
  return fs.readdirSync(photosModulesDir)
    .filter((name) => name.endsWith('.html'))
    .sort()
    .map((name) => fs.readFileSync(path.join(photosModulesDir, name), 'utf8'));
}

export function readPhotosTemplateSource(entryRelPath = 'templates/photos.html') {
  const entryPath = path.isAbsolute(entryRelPath)
    ? entryRelPath
    : path.join(repoRoot, entryRelPath);
  let entryHtml = fs.readFileSync(entryPath, 'utf8');
  let modules = readPhotosModules();

  // Inline `th:fragment="comment (photo)"` into `th:replace="~{photo :: comment(...)}"`
  // so static DOM parsers preserve the enclosing `th:if="${haloCommentEnabled}"` ancestor.
  const commentFragRe = /<th:block\s+th:fragment="comment\s*\([^)]*\)"[^>]*>([\s\S]*?)<\/th:block>/;
  const commentReplaceRe = /<th:block\s+th:replace="~\{photo\s*::\s*comment\([^)]*\)\}"\s*\/>/;
  const match = entryHtml.match(commentFragRe);
  if (match && modules.some((m) => commentReplaceRe.test(m))) {
    const inner = match[1];
    entryHtml = entryHtml.replace(commentFragRe, '');
    modules = modules.map((m) => m.replace(commentReplaceRe, inner));
  }

  return [entryHtml, ...modules].join('\n');
}
