import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const source = (path) => readFile(new URL(path, root), 'utf8');

test('transaction SSR and components distinguish an explicit authenticated session', async () => {
  const template = await source('templates/modules/shop-app/transaction.html');
  for (const [file, tag] of [['Checkout', 'checkout'], ['Payments', 'payments']]) {
    const component = await source(`src/apps/shop/commerce-ui/pages/${file}.svelte`);
    assert.match(component, /authenticated:\s*\{[^}]*type:\s*'String'/, `${file} must not treat the string false as true`);
    assert.match(template, new RegExp(`<shop-page-${tag}[^>]*th:authenticated="\\$\\{authenticated\\}"`));
    assert.doesNotMatch(component, /storefrontApi|shippingApi/i);
  }
});

test('guest checkout collects email without querying or saving account addresses and coupons', async () => {
  const component = await source('src/apps/shop/commerce-ui/pages/Checkout.svelte');
  assert.match(component, /type="email"[\s\S]*?name="email"[\s\S]*?required/);
  assert.match(component, /isAuthenticated && contextQuery.data\?\.isShippingRequired/);
  assert.match(component, /user-addresses[\s\S]*?enabled: isAuthenticated/);
  assert.match(component, /coupons\/mine[\s\S]*?enabled: isAuthenticated/);
});

test('transaction transport uses storefront routes independently of authentication', async () => {
  const { createTransactionApi } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  for (const authenticated of ['true', 'false', undefined]) {
    const calls = [];
    const controller = new AbortController();
    const http = Object.fromEntries(['get', 'post'].map((method) => [method, (url, options) => {
      calls.push({ method, url, options });
      return { json: async () => ({ fixture: true }) };
    }]));
    const api = createTransactionApi({ authenticated, contextId: 'ctx-1', orderCode: 'order-1', csrfToken: 'fixture-csrf', http });
    await api.context(controller.signal);
    await api.order(controller.signal);
    await api.paymentMethods(controller.signal);
    await api.initiate({ paymentMethodId: 9 }, controller.signal);
    await api.status('session-1', controller.signal);
    await api.sendAccessLink('buyer@example.test', controller.signal);
    const expected = ['/shop/checkout/ctx-1/context', '/shop/order/order-1', '/shop/order/order-1/payment-methods', '/shop/order/order-1/initiate-payment', '/shop/order/order-1/payment-sessions/session-1/status'];
    assert.deepEqual(calls.map((call) => call.url), [...expected, '/shop/order/order-1/access-link']);
    assert.equal(api.orderUrl, authenticated === 'true' ? '/uc/shop/orders/order-1' : '/shop/order/order-1');
    for (const call of calls) {
      assert.equal(call.options.signal, controller.signal, 'every request must be cancellable on disposal');
      assert.equal(call.options.headers.Accept, 'application/json');
      if (call.method === 'post') {
        assert.equal(call.options.headers['X-XSRF-TOKEN'], 'fixture-csrf');
        assert.equal(call.options.retry, 0, 'transaction writes must not auto retry');
      }
    }
    assert.deepEqual(calls.at(-1).options.json, { email: 'buyer@example.test' });
  }
});


test('transaction transport has no legacy UC routes', async () => {
  assert.doesNotMatch(await source('src/apps/shop/commerce-ui/utils/transactions.js'), /UC_API|uc\.api\.ecommerce|shippingApi|storefrontApi/i);
});

test('authenticated visitors retain the frontend order access path after a guest-order payment', async () => {
  const { createTransactionApi } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  const options = { authenticated: 'true', orderCode: 'order-1' };
  for (const currentPath of ['/shop/order/order-1/payments', '/shop/order/order-1']) {
    assert.equal(createTransactionApi({ ...options, currentPath }).orderUrl, '/shop/order/order-1');
  }
  assert.equal(createTransactionApi({ ...options, currentPath: '/shop/payments/order-1' }).orderUrl, '/uc/shop/orders/order-1');
  assert.equal(createTransactionApi({ ...options, authenticated: 'false' }).orderUrl, '/shop/order/order-1');
});

test('phone H5 is selected only outside the WeChat webview; EasyPay stays QR', async () => {
  const { preferredPaymentResponse, paymentRedirectTarget } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  for (const mobile of ['Mozilla/5.0 iPhone', 'Mozilla/5.0 Android Mobile', 'Mozilla/5.0 iPad']) {
    assert.equal(preferredPaymentResponse('WECHAT_PAY', mobile), 'REDIRECT_URL');
    assert.equal(preferredPaymentResponse('WECHAT_PAY', `${mobile} MicroMessenger`), 'QRCODE_URL');
    assert.equal(preferredPaymentResponse('EASY_PAY', mobile), 'QRCODE_URL');
    assert.equal(paymentRedirectTarget(mobile), '_self');
  }
  assert.equal(preferredPaymentResponse('WECHAT_PAY', 'Mozilla/5.0 Macintosh'), 'QRCODE_URL');
  assert.equal(preferredPaymentResponse('ALIPAY', 'Mozilla/5.0 Macintosh'), 'REDIRECT_URL');
  assert.equal(paymentRedirectTarget('Mozilla/5.0 Macintosh'), '_blank');
});

test('order access errors give one recovery path and bounded polling stops on success or deadline', async () => {
  const { isOrderAccessLocked, paymentPollingInterval, PAYMENT_POLL_TIMEOUT_MS } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  for (const status of [401, 403, 404]) assert.equal(isOrderAccessLocked({ response: { status } }), true);
  for (const status of [400, 500, 503]) assert.equal(isOrderAccessLocked({ response: { status } }), false);
  assert.equal(paymentPollingInterval({ startedAt: 1000, now: 1000 + PAYMENT_POLL_TIMEOUT_MS - 1, status: 'PENDING' }), 2000);
  assert.equal(paymentPollingInterval({ startedAt: 1000, now: 1000 + PAYMENT_POLL_TIMEOUT_MS, status: 'PENDING' }), false);
  assert.equal(paymentPollingInterval({ startedAt: 1000, now: 2000, status: 'SUCCESS' }), false);
  assert.equal(paymentPollingInterval({ startedAt: 1000, now: 2000, active: false }), false);
});

// The payment status enum distinguishes pending/authorized
// from failed, expired and cancelled sessions; those sessions cannot succeed.
for (const status of ['FAILED', 'EXPIRED', 'CANCELLED']) {
  test(`terminal ${status} payment session stops polling before the five-minute deadline`, async () => {
    const { paymentPollingInterval } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
    assert.equal(paymentPollingInterval({ startedAt: 1000, now: 2000, status }), false);
  });
}

test('only the official terminal session states stop polling; authorized remains pending settlement', async () => {
  const { isPaymentSessionTerminal, paymentPollingInterval } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  for (const status of ['SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED']) assert.equal(isPaymentSessionTerminal(status), true);
  for (const status of ['PENDING', 'AUTHORIZED', undefined]) {
    assert.equal(isPaymentSessionTerminal(status), false);
    assert.equal(paymentPollingInterval({ startedAt: 1000, now: 2000, status }), 2000);
  }
});

test('payment initialization maps the official reentry code without masking cancellation', async () => {
  const { paymentInitiateError } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  const t = (key) => key;
  const reentry = await paymentInitiateError({ response: { json: async () => ({ code: 'WECHAT_PAY_REENTRY' }) } }, t);
  assert.equal(reentry.message, 'payments.wechatPayReentry');
  const detailed = await paymentInitiateError({ response: { json: async () => ({ detail: 'Unavailable fixture' }) } }, t);
  assert.equal(detailed.message, 'Unavailable fixture');
  const abort = new DOMException('Disposed', 'AbortError');
  assert.equal(await paymentInitiateError(abort, t), abort);
});


test('guest order SSR keeps access recovery, CSRF, fulfillment and native attachment downloads', async () => {
  const shell = await source('templates/shop/order.html');
  const detail = await source('templates/modules/shop-app/order-detail.html');
  assert.match(shell, /pageMode='browser-shop-order'/);
  assert.match(shell, /robots='noindex,nofollow'/);
  assert.match(detail, /th:if="\$\{locked\}"/);
  assert.match(detail, /th:unless="\$\{locked\}"/);
  assert.match(detail, /access-link/);
  assert.match(detail, /name="_csrf" th:value="\$\{_csrf.token\}"/);
  assert.match(detail, /th:if="\$\{canCancel\}"/);
  assert.match(detail, /th:each="fulfillment : \$\{fulfillments\}"/);
  assert.match(detail, /digital-resources[\s\S]*?download/);
  assert.equal(/<script[\s>]/.test(detail), false, 'SSR order must not install unmanaged page scripts');
});

test('2.28 shipping POSTs the address payload and forwards cancellation', async () => {
  const { createTransactionApi } = await import('../src/apps/shop/commerce-ui/utils/transactions.js');
  const requests = [];
  const http = { post(url, options) { requests.push({ url, options }); return { json: async () => ({ calculateResult: {} }) }; } };
  const params = { contextId: 'ctx/a', csrfToken: 'fixture', http };
  const api = createTransactionApi(params);
  const { signal } = new AbortController();
  for (const payload of [{ selectedAddressId: 3901 }, { provinceCode: '990000' }, {}]) {
    await api.recalculateShipping(payload, signal);
    const { url, options } = requests.at(-1);
    assert.equal(url, '/shop/checkout/ctx%2Fa/shipping');
    assert.deepEqual(options.json, payload);
    assert.equal(options.signal, signal);
    assert.equal(options.headers['X-XSRF-TOKEN'], params.csrfToken);
    assert.equal(options.retry, 0);
  }
});

test('shipping ignores late responses, blocks checkout until retry succeeds and cancels on disposal', async () => {
  const { parse } = await import('svelte/compiler');
  const { runInNewContext } = await import('node:vm');
  const component = await source('src/apps/shop/commerce-ui/pages/Checkout.svelte');
  const functions = parse(component).instance.content.body
    .filter(node => node.type === 'FunctionDeclaration' && ['cancelShipping', 'recalculateShipping'].includes(node.id.name))
    .map(node => component.slice(node.start, node.end)).join('\n');
  const requests = [], updates = [];
  const state = {
    AbortController, contextId: 'test', shippingSequence: 0, shippingController: undefined,
    shippingPending: false, shippingFailed: false, checkoutActionPending: false, lastShippingPayload: undefined,
    lifecycle: { isActive: () => true },
    queryClient: { setQueryData: (_, data) => updates.push(data) },
    transactionApi: { recalculateShipping(payload, signal) {
      return new Promise((resolve, reject) => requests.push({ payload, signal, resolve, reject }));
    } },
  };
  runInNewContext(functions, state);
  const stale = state.recalculateShipping({ selectedAddressId: 3901 });
  const current = state.recalculateShipping({ provinceCode: '990000' });
  assert.equal(requests[0].signal.aborted, true);
  assert.ok(state.shippingPending && state.checkoutActionPending);
  requests[1].reject(new Error('offline'));
  await current;
  assert.ok(!state.shippingPending && state.shippingFailed && state.checkoutActionPending);
  const retry = state.recalculateShipping(state.lastShippingPayload);
  assert.deepEqual(requests[2].payload, requests[1].payload);
  const data = { calculateResult: { shippingFeeAmount: 7 } };
  requests[2].resolve(data);
  await retry;
  requests[0].resolve({ calculateResult: { shippingFeeAmount: 99 } });
  await stale;
  assert.deepEqual(updates, [data]);
  assert.ok(!state.shippingPending && !state.shippingFailed && !state.checkoutActionPending);
  const leaving = state.recalculateShipping({});
  state.cancelShipping();
  assert.equal(requests[3].signal.aborted, true);
  requests[3].resolve(data);
  await leaving;
  assert.deepEqual(updates, [data]);
});

test('2.28 checkout success uses the shop shell and order details guard new fields', async () => {
  const page = await source('templates/shop/checkout-success.html');
  const content = await source('templates/modules/shop-app/checkout-success.html');
  const transaction = await source('templates/modules/shop-app/transaction.html');
  const order = await source('templates/modules/shop-app/order-detail.html');
  for (const token of ["pageMode='browser-shop-checkout-success'", "windowVariant='shop'", "pageApp='shop'", "robots='noindex,nofollow'"])
    assert.ok(page.includes(token));
  assert.match(await source('src/apps/shop/manifest.js'), /'browser-shop-checkout-success'/);
  assert.match(content, /href="\/shop\/products"/);
  assert.match(content, /th:if="\$\{authenticated\}" href="\/uc\/shop\/orders"/);
  for (const template of [transaction, order])
    assert.doesNotMatch(template, /shippingApi|storefrontApi|matchVersion/i);
  assert.match(order, /#vars\.shipmentsByLabelId != null/);
  assert.match(order, /order\.shippingDetails != null/);
  assert.match(order, /<details[^>]*shipment\.events/);
});

test('Commerce product cards and canonical use server permalinks only', async () => {
  for (const [file, count] of [['shop/product', 1], ['modules/shop-app/home', 4], ['modules/shop-app/products', 1]]) {
    const html = await source(`templates/${file}.html`);
    assert.doesNotMatch(html, /matchVersion|\/shop\/product\//);
    assert.equal(html.match(/\? (?:item|product)\.permalink : null/g)?.length, count);
  }
  for (const name of ['CartItem', 'CheckoutOrderItem', 'PaymentOrderItem']) {
    const item = await source(`src/apps/shop/commerce-ui/pages/components/${name}.svelte`);
    assert.match(item, /\{#if permalink\}\s*<a href=\{permalink\}[^]*?\{:else\}\s*<span/);
  }
});

test('payment QR images explicitly load eagerly', async () => {
  for (const name of ['WeChat', 'Alipay', 'PaymentQrcode', 'EasyPay']) {
    const qr = await source(`src/apps/shop/commerce-ui/pages/components/payment-methods/${name}.svelte`);
    assert.match(qr, /<img\b[^>]*loading="eager"/);
  }
});

test('shop CoverFlow only assigns image sources in the visible window and promotes the active slide', async () => {
  const { runInNewContext } = await import('node:vm');
  const code = await source('src/apps/shop/hydrate.js');
  const document = { createElement: () => ({
    dataset: {}, setAttribute() {}, addEventListener() {}, append() {}, replaceChildren() {},
    hasAttribute(key) { return key in this; },
  }) };
  const state = { document };
  runInNewContext(code.slice(code.indexOf('function hydrateShopCoverFlowImages'), code.indexOf('function attachShopCoverFlow')), state);
  const items = Array.from({ length: 20 }, (_, i) => ({ src: `/cover-${i}.jpg` }));
  const { images } = state.buildShopCoverFlowDom(document.createElement(), items);
  assert.ok(images.every((img, i) => !img.src && img.dataset.cfSrc === items[i].src));
  state.hydrateShopCoverFlowImages(images, 0, 0);
  assert.equal(images.filter(img => img.src).length, 6);
  assert.equal(images[0].loading, 'eager');
  state.hydrateShopCoverFlowImages(images, 12, 0);
  assert.equal(images[12].src, items[12].src);
  assert.ok(images.every((img, i) => img.loading === (i === 12 ? 'eager' : 'lazy')));
  assert.ok(!images[6].src && !images[18].src);
});
