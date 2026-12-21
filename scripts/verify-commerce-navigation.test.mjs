import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute } from '../src/shell-core/runtime/route-manifest.js';
import { getAppManifest, getAppEntryPaths, getEntryJsPath, getEntryCssPath, isContentSwitchAllowed, supportsSameVariantContentSwitch } from '../src/shell-core/runtime/app-manifests.js';
import { requiresCommerceDocumentNavigation } from '../src/shared/commerce-navigation.js';
import { createNavigationController, shouldIgnoreVisit } from '../src/core/navigation/index.ts';
const origin = 'https://theme.test';
globalThis.window = { location: { origin } };
test('shop routes share an independent App and support same-app Swup content visits', () => {
  for (const pathname of ['/shop', '/shop/', '/shop/products?category=demo&page=2',
    '/shop/product/demo', '/shop/products/demo', '/shop/cart', '/shop/checkout/demo', '/shop/order/demo/payments', '/shop/order/demo', '/shop/future-scene']) {
    const route = resolveRoute(`${origin}${pathname}`);
    assert.equal(route?.appId, 'shop', pathname);
    assert.equal(route?.windowVariant, 'shop', pathname);
  }
  assert.equal(supportsSameVariantContentSwitch('shop'), true);
  for (const mode of ['browser-shop-products', 'browser-shop-product', 'browser-shop-cart', 'browser-shop-checkout', 'browser-shop-checkout-success', 'browser-shop-payments', 'browser-shop-order']) {
    assert.equal(isContentSwitchAllowed('shop', mode), true, mode);
  }
  assert.equal(isContentSwitchAllowed('shop', 'browser-shop-orders'), false);
});
test('shop asset registration exposes a separate entry and output directory', () => {
  assert.equal(getAppManifest('shop')?.windowVariant, 'shop');
  assert.equal(getAppEntryPaths().shop, 'src/apps/shop/entry.js');
  assert.equal(getEntryJsPath('shop'), 'js/apps/shop/index.js');
  assert.equal(getEntryCssPath('shop'), 'css/apps/shop/index.css');
});
test('shop route boundaries leave customer center and similarly named paths outside the App', () => {
  for (const pathname of ['/shopper', '/shopping/cart', '/uc', '/uc/orders', '/Shop/products']) {
    assert.equal(resolveRoute(`${origin}${pathname}`), null, pathname);
  }
  assert.equal(resolveRoute('https://outside.test/shop/products'), null);
});
const cases = [
  ['desktop to shop root', `${origin}/`, '/shop', false],
  ['blog to product with query and hash', `${origin}/archives/example`, '/shop/products/item?sku=blue#gallery', false],
  ['shop list to cart', `${origin}/shop/products?page=2`, '/shop/cart', false],
  ['shop to desktop', `${origin}/shop/product/item`, '/', false],
  ['shop to blog through relative path', `${origin}/shop/products/`, '../../archives/example', false],
  ['desktop to customer center', `${origin}/`, '/uc', true],
  ['blog to customer orders', `${origin}/archives/example`, '/uc/orders?status=pending', true],
  ['customer center to shop', `${origin}/uc/orders`, '/shop/cart', true],
  ['customer center to desktop', `${origin}/uc`, '/', true],
  ['customer center internal navigation', `${origin}/uc`, '/uc/orders', true],
  ['same-origin http shop', 'http://theme.test/links', 'http://theme.test/shop/order/demo/payments', false],
  ['same-origin http customer center', 'http://theme.test/links', 'http://theme.test/uc/orders', true],
  ['ordinary blog navigation', `${origin}/links`, '/archives/example', false],
  ['shopper is not shop', `${origin}/shopper`, '/shopper/cart', false],
  ['customer prefix lookalike is ordinary', `${origin}/`, '/ucenter', false],
  ['customer source prefix lookalike is ordinary', `${origin}/ucenter`, '/shop', false],
  ['query alone does not mark a commerce route', `${origin}/archives/example`, '/links?next=/shop', false],
  ['external commerce target', `${origin}/shop`, 'https://other.test/shop/cart', false],
  ['external commerce source', 'https://other.test/shop', `${origin}/links`, false],
  ['external customer center target', `${origin}/uc`, 'https://other.test/uc/orders', false],
  ['external customer center source', 'https://other.test/uc', `${origin}/links`, false],
  ['different port is external', `${origin}/shop`, 'https://theme.test:8443/shop', false],
  ['different protocol is external', `${origin}/shop`, 'http://theme.test/shop', false],
  ['non-web target', `${origin}/shop`, 'javascript:void(0)', false],
  ['non-web source', 'file:///shop', 'file:///archives/example', false],
  ['invalid current URL', 'broken', '/shop', false],
  ['invalid target URL', `${origin}/shop`, 'http://[broken', false],
  ['empty target', `${origin}/shop`, '', false],
  ['null target', `${origin}/shop`, null, false],
  ['missing current URL', undefined, '/shop', false],
  ['case-sensitive route boundary', `${origin}/links`, '/Shop', false],
  ['shop URL objects', new URL(`${origin}/shop`), new URL(`${origin}/archives/example`), false],
  ['customer center URL objects', new URL(`${origin}/uc`), new URL(`${origin}/archives/example`), true]
];
for (const [name, current, target, expected] of cases) {
  test(name, () => { assert.equal(requiresCommerceDocumentNavigation(current, target), expected); });
}
function makeShopDoc(pathname, mode = 'browser-shop-products') {
  return `<!doctype html><html><head><title>Shop</title></head>
    <body data-page-mode="${mode}" data-window-variant="shop" data-app-id="shop">
      <div id="window-frame-root"><div data-window-content-root>${pathname}</div></div>
    </body></html>`;
}
test('Pure Swup 4 navigation controller routes Shop transitions in-place and hands off /uc to native document navigation', async () => {
  assert.equal(shouldIgnoreVisit(`${origin}/uc/shop/orders`, { currentUrl: `${origin}/shop/products` }), true);
  assert.equal(shouldIgnoreVisit(`${origin}/shop/cart`, { currentUrl: `${origin}/shop/products` }), false);
  const scopes = [];
  const nativeAssigned = [];
  const nav = createNavigationController({
    initialUrl: `${origin}/shop/products`,
    initialHtml: makeShopDoc('/shop/products', 'browser-shop-products'), fetchPage: async (url) => {
      const path = new URL(url).pathname;
      if (path.startsWith('/uc')) {
        return {
          status: 200,
          url: `${origin}/uc/shop/orders`,
          html: '<!doctype html><html><head><title>UC</title></head><body>UC</body></html>'
        };
      }
      return { status: 200, url, html: makeShopDoc(path, path.includes('cart') ? 'browser-shop-cart' : 'browser-shop-product') };
    }, onNativeAssign: (url) => nativeAssigned.push(url)
  });
  nav.onVisitReady((d) => scopes.push(d.scope));
  const ok = await nav.navigate(`${origin}/shop/product/demo`);
  assert.equal(ok, true);
  assert.deepEqual(scopes, ['content']);
  const cartOk = await nav.navigate(`${origin}/shop/cart`);
  assert.equal(cartOk, true);
  assert.deepEqual(scopes, ['content', 'content']);
  assert.deepEqual(nativeAssigned, []);
});
