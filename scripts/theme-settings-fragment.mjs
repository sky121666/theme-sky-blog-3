import fs from 'node:fs';
import path from 'node:path';
function stripThymeleafWrapper(source) {
  let output = source.trim();
  if (/^<th:block\b[^>]*>/i.test(output) && /<\/th:block>\s*$/i.test(output)) {
    output = output.replace(/^<th:block\b[^>]*>/i, '').replace(/<\/th:block>\s*$/i, '').trim();
  }
  return output.replace(/\s+xmlns:th="https:\/\/www\.thymeleaf\.org"/g, '').replace(/\s+th:fragment="[^"]*"/g, '');
}
function expandFragmentIncludes(html, rootDir, depth = 0) {
  if (depth > 6) {
    throw new Error('Exceeded maximum Thymeleaf fragment recursion depth in theme-settings');
  }
  return html.replace(/<th:block\s+th:replace="~\{([^}:]+?)\s*::\s*[^}]+\}"\s*(?:\/>|><\/th:block>)/g, (_match, relTemplate) => {
    const filePath = path.resolve(rootDir, 'templates', `${relTemplate.trim()}.html`);
    const child = stripThymeleafWrapper(fs.readFileSync(filePath, 'utf8'));
    return expandFragmentIncludes(child, rootDir, depth + 1);
  });
}
export function compileThemeSettingsWindowHtml({ rootDir, themeAssetBase, buildVersionQuery }) {
  const entryFile = path.resolve(rootDir, 'templates/modules/shell/theme-settings.html');
  const raw = fs.readFileSync(entryFile, 'utf8');
  const windowMatch = raw.match(/<div\b[^>]*class="theme-settings-layer"[\s\S]*<\/div>\s*(?=<\/th:block>\s*$)/);
  if (!windowMatch) {
    throw new Error('Unable to locate .theme-settings-layer root in templates/modules/shell/theme-settings.html');
  }
  let html = expandFragmentIncludes(windowMatch[0], rootDir);
  html = html.replace(/\s+th:if="\$\{authenticated\}"/g, '').replace(/\bth:src="\$\{#theme\.assets\('([^']+)'\)\}"/g, (_match, assetRel) => {
    const cleanRel = String(assetRel).replace(/^\/+/, '');
    const suffix = buildVersionQuery ? `?${buildVersionQuery}` : '';
    return `src="${themeAssetBase}${cleanRel}${suffix}"`;
  });
  if (/\bth:[a-z-]+=/i.test(html)) {
    const leftover = html.match(/\bth:[a-z-]+="[^"]*"/i)?.[0] || 'th:*';
    throw new Error(`Unresolved Thymeleaf attribute in compiled theme-settings HTML: ${leftover}`);
  }
  return html;
}
