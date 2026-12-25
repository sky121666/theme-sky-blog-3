import test from 'node:test';
import assert from 'node:assert/strict';
import { readCssBundleSync } from './lib/read-css-bundle.mjs';
test('declares container: windowframe / inline-size on window hosts and migrates all window apps to @container windowframe breakpoints', () => {
  const windowCss = readCssBundleSync('src/shell/desktop-shell/styles/desktop/window.css');
  assert.match(windowCss, /container:\s*windowframe\s*\/\s*inline-size/, '.window-body must establish windowframe container');
  const appStyles = ['src/apps/reader/styles/post.css',
    'src/apps/docsme/styles/index.css', 'src/apps/explorer/archives/styles.css', 'src/apps/explorer/categories/styles.css', 'src/apps/explorer/tags/styles.css', 'src/apps/explorer/author/styles.css',
    'src/apps/moments/styles/moment.css', 'src/apps/photos/styles/index.css', 'src/apps/links/styles/index.css', 'src/apps/douban/styles/index.css', 'src/apps/bangumis/styles/index.css',
    'src/apps/steam/styles/index.css', 'src/apps/equipments/styles/index.css', 'src/apps/shop/styles/index.css'];
  const missing = [];
  for (const file of appStyles) {
    const css = readCssBundleSync(file);
    if (!/@container\s+windowframe\b/.test(css)) {
      missing.push(file);
    }
  }
  assert.deepEqual(missing, [], `Window apps missing @container windowframe adaptation: ${missing.join(', ')}`);
});
