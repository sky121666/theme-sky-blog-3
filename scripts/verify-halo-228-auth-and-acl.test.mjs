import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { readCssBundleSync } from './lib/read-css-bundle.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const signup = read('templates/gateway_fragments/signup.html');
const templates = readdirSync(new URL('../templates/', import.meta.url), { recursive: true })
  .filter(path => !path.startsWith('assets/') && path.endsWith('.html'))
  .map(path => [path, read('templates/' + path)]);

test('agreement links allow only single-slash paths and HTTP(S)', () => {
  const pattern = signup.match(/page\.permalink\.toString\(\) matches '([^']+)'/)?.[1];
  assert.ok(pattern?.startsWith('(?i)'));
  // SpEL matches the entire string. Java uses an inline case flag.
  const allowed = new RegExp('^(?:' + pattern.slice(4) + ')$', 'iu');
  for (const value of ['/', '/terms?a=1', 'HTtPs://example.org/协议', 'http://example.org']) {
    assert.ok(allowed.test(value), value);
  }
  for (const value of ['', 'javascript:alert(1)', 'data:text/plain,b', '//example.org', '/\\evil',
    '/a b', '/a\tb', '/a\nb', '/a\u0000b', '/a\u00a0b', 'https://', 'https:///x', 'https://x\\evil']) {
    assert.ok(!allowed.test(value), value);
  }
  assert.ok(signup.includes('!#strings.isEmpty(page.permalink)'));
  assert.ok(signup.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(signup.includes('<span th:text="${page.title}"></span>'));
});

test('registration requires consent and trims only account names', () => {
  assert.ok(signup.includes('agreementPages != null and !agreementPages.isEmpty()'));
  assert.match(signup, /id="agreedToTerms" name="agreedToTerms" value="true" required[\s\S]+aria-describedby=[\s\S]+halo:captcha/);
  assert.ok(signup.includes("#fields.hasErrors('agreedToTerms')"));
  assert.ok(signup.includes('th:errors="*{agreedToTerms}"'));
  const agreement = new EventTarget();
  const attributes = new Map();
  agreement.setAttribute = (name, value) => attributes.set(name, value);
  agreement.removeAttribute = name => attributes.delete(name);
  const feedback = { hidden: true };
  const form = new EventTarget();
  const username = Object.assign(new EventTarget(), {
    value: ' user ', minLength: 4, reports: 0,
    setCustomValidity(message) { this.validationMessage = message; },
    reportValidity() { this.reports++; }
  });
  const fields = { '#username': username, '#displayName': { value: ' name ' }, '#password': { value: ' pass ' },
    '#agreedToTerms': agreement, '[data-agreement-error]': feedback };
  form.querySelector = key => fields[key];
  form.querySelectorAll = selector => selector.split(',').map(key => fields[key.trim()]);
  const docListeners = [];
  const otherForm = new EventTarget();
  const documentMock = {
    addEventListener(type, callback, options) {
      docListeners.push({ type, callback, capture: options === true || Boolean(options?.capture) });
    },
    querySelector: key => key === '#signup-form' && form
  };
  const script = [...signup.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .find(([, code]) => code.includes('setupPasswordConfirmation'))[1];
  vm.runInNewContext(script, {
    document: documentMock,
    setupPasswordConfirmation() {}
  });
  const domReady = docListeners.find(entry => entry.type === 'DOMContentLoaded');
  assert.ok(domReady);
  domReady.callback();
  const captureSubmit = docListeners.filter(entry => entry.type === 'submit' && entry.capture);
  assert.equal(captureSubmit.length, 1);

  agreement.dispatchEvent(new Event('invalid'));
  assert.equal(attributes.get('aria-invalid'), 'true');
  assert.equal(feedback.hidden, false);
  assert.match(feedback.textContent, /勾选/);
  agreement.checked = true;
  agreement.dispatchEvent(new Event('change'));
  assert.equal(attributes.has('aria-invalid'), false);
  assert.equal(feedback.textContent, '');

  let altchaCalls = 0;
  const dispatchSubmit = target => {
    let stopped = false;
    const event = {
      type: 'submit',
      target,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { stopped = true; },
      stopPropagation() { stopped = true; }
    };
    for (const entry of captureSubmit) entry.callback(event);
    if (!stopped && target === form) {
      altchaCalls++;
      event.preventDefault();
      event.stopPropagation();
    }
    assert.equal(stopped, target === form);
    return event;
  };

  dispatchSubmit(otherForm);
  assert.equal(fields['#username'].value, ' user ');
  assert.equal(fields['#displayName'].value, ' name ');

  for (const value of [' ab ', '    ']) {
    username.value = value;
    const before = username.reports;
    assert.equal(dispatchSubmit(form).defaultPrevented, true);
    assert.equal(username.value, value.trim());
    assert.equal(username.validationMessage, '用户名至少需要 4 个字符');
    assert.equal(username.reports, before + 1);
    assert.equal(altchaCalls, 0);
    username.dispatchEvent(new Event('input'));
    assert.equal(username.validationMessage, '');
  }
  username.value = ' user ';
  const blockedSubmit = dispatchSubmit(form);
  assert.equal(altchaCalls, 1);
  assert.equal(blockedSubmit.defaultPrevented, true);
  assert.equal(fields['#username'].value, 'user');
  assert.equal(fields['#displayName'].value, 'name');
  assert.equal(fields['#password'].value, ' pass ');
});

test('Halo Pro 2.28.1 templates read distinct dark logos directly', () => {
  for (const [path, html] of templates) {
    assert.doesNotMatch(html, /supportsDarkLogo|#halo\.matchVersion|site\.logo\.toString\(/, path);
  }
  for (const path of ['gateway_fragments/layout', 'modules/config/resolve', 'modules/links-app/list',
    'modules/moments-app/list', 'modules/shell/theme-settings']) {
    assert.ok(read('templates/' + path + '.html').includes('!#strings.isEmpty(site.darkLogo) and site.darkLogo != site.logo ? site.darkLogo : null'), path);
  }
});

test('author card cache varies with both site logos', async () => {
  const { widgetCacheKey } = await import('../src/shell/desktop-shell/runtime/widgets/render-runtime.js');
  const key = (logo, darkLogo) => widgetCacheKey({ widget: 'halo.author_card' }, {}, { siteProfile: { logo, darkLogo } });
  assert.notEqual(key('a', 'b'), key('a', 'c'));
  assert.notEqual(key('a', 'b'), key('c', 'b'));
});

test('templates avoid static method access and reflection', () => {
  assert.ok(templates.length > 0);
  for (const [path, html] of templates) {
    assert.doesNotMatch(html, /\bT\s*\(\s*java\.util\.Arrays\s*\)|\bT\s*\([^)]+\)\s*\.|\.\s*class\b|\bgetClass\s*\(|\bClass\s*\.\s*forName\b/, path);
  }
});

test('built-in gateway fragments have scoped tokens and alerts', () => {
  const css = readCssBundleSync(new URL('../src/entries/auth.css', import.meta.url));
  for (const key of ['color-text', 'color-border', 'color-link', 'color-primary', 'rounded-lg', 'text-sm', 'spacing-xs', 'spacing-lg']) {
    assert.ok(css.includes('--' + key + ':'), key);
  }
  assert.match(css, /body\.auth-gateway-page \.alert-warning/);
  assert.match(css, /body\.auth-gateway-page \.cancel-link/);
  assert.doesNotMatch(css, /transition\s*:\s*all\b/i);
});

test('phone changes invalidate pending sends and stale profile tokens', async () => {
  const common = read('templates/gateway_fragments/common.html');
  const script = [...common.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .find(([, code]) => code.includes('window.sendPhoneVerificationCode'))[1];
  const window = {};
  const phone = new EventTarget();
  const button = Object.assign(new EventTarget(), { isConnected: true, textContent: '发送' });
  const fields = { phoneToken: { value: 'old' }, phoneCode: { value: '123' } };
  const document = {
    addEventListener() {}, querySelectorAll: () => [phone], getElementById: id => fields[id],
    querySelector: () => null
  };
  vm.runInNewContext(script, { document, window, clearInterval, setInterval: () => 1 });
  const requests = [];
  window.sendPhoneVerificationCode(button, async current => { requests.push(current); });
  button.dispatchEvent(new Event('click'));
  button.dispatchEvent(new Event('click'));
  assert.equal(requests.length, 1);
  phone.dispatchEvent(new Event('input'));
  assert.equal(fields.phoneToken.value, '');
  assert.equal(fields.phoneCode.value, '');
  button.dispatchEvent(new Event('click'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[0](), false);
  assert.equal(requests[1](), true);
  assert.equal(button.disabled, true);
});

test('only site fallback avatars use the dark logo', async () => {
  const { normalizeDesktopWidgetSources } = await import('../src/shell/desktop-shell/runtime/widgets/protocol.js');
  const { renderWidget } = await import('../src/widgets/halo/author-card/render.js');
  const siteProfile = { logo: '/light.svg', darkLogo: '/dark.svg' };
  const render = data => renderWidget({ sources: normalizeDesktopWidgetSources({ siteProfile, ...data }), escapeHtml: String });
  assert.match(render({}), /dark:hidden![\s\S]+dark:block![\s\S]+dark\.svg/);
  assert.doesNotMatch(render({ currentUser: { authenticated: true, avatar: '/user.svg' } }), /dark\.svg/);
  assert.doesNotMatch(render({ latestPosts: [{ owner: { avatar: '/owner.svg' } }] }), /dark\.svg/);
});

test('unsupported Passkey actions block click and keyboard activation on both entry points', () => {
  const adapter = read('src/apps/auth/passkey.js').replace(/^export /, '');
  for (const direct of [false, true]) {
    const trigger = new EventTarget();
    trigger.setAttribute = (name, value) => { trigger[name] = value; };
    const warning = { style: {}, setAttribute() {} };
    const document = {
      querySelectorAll(selector) {
        assert.equal(selector, direct ? '#login-form button[type="submit"]' : 'a[href*="method=passkey"]');
        return [trigger];
      },
      querySelector: () => warning
    };
    const href = 'https://example.org/login' + (direct ? '?method=passkey' : '');
    vm.runInNewContext(adapter + '\ninitAuthPasskeyAdapter();', { document, window: { location: { href } }, URL });
    assert.equal(trigger['aria-disabled'], 'true');
    if (direct) {
      assert.equal(trigger.disabled, true);
      assert.equal(trigger.type, 'button');
    }
    assert.equal(warning.hidden, false);
    for (const key of ['', 'Enter', ' ']) {
      const event = Object.assign(new Event(key ? 'keydown' : 'click', { cancelable: true }), { key });
      assert.equal(trigger.dispatchEvent(event), false);
    }
  }
});

test('oauth2_select.html preserves Halo 2.28 agreementPages and agreedToTerms contract', () => {
  const oauth2 = read('templates/gateway_fragments/oauth2_select.html');
  assert.match(oauth2, /agreementPages/, 'oauth2_select.html must render agreementPages when configured');
  assert.match(oauth2, /name=["']agreedToTerms["']/, 'oauth2_select.html must submit agreedToTerms');
  assert.match(oauth2, /@halo-contract\s+plugin=plugin-oauth2/, 'oauth2_select.html must carry plugin-oauth2 contract stamp');
});

test('login.html and passkey.js satisfy auth-passkey 3.0.0 DOM hooks, @layer precedence, and 2.0.0 fallback', () => {
  const login = read('templates/gateway_fragments/login.html');
  assert.match(login, /contract-version:\s*3\.0\.0/, 'login.html must declare auth-passkey 3.0.0 contract-version');
  assert.match(login, /@halo-contract\s+plugin=auth-passkey\s+surface=login-template,auth-flow\s+contract=3\.0\.0/);
  assert.match(login, /class=["'][^"']*\bhalo-form\b/);
  assert.match(login, /class=["'][^"']*\bpill-items\b/);
  const form = login.match(/<form class="halo-form[\s\S]*?<\/form>/)?.[0] || '';
  assert.match(form, /th:unless="\$\{#strings\.endsWith\(fragmentTemplateName \?: '', 'login_passkey'\) or authProvider\?\.metadata\?\.name == 'passkey'\}"[^>]*id=["']passkey-error["']/);
  assert.match(form, /th:unless="\$\{#strings\.endsWith\(fragmentTemplateName \?: '', 'login_passkey'\) or authProvider\?\.metadata\?\.name == 'passkey'\}"[^>]*id=["']passkey-warn["']/);

  const authCss = readCssBundleSync(new URL('../src/entries/auth.css', import.meta.url));
  assert.match(authCss, /\.auth-btn,\s*\.halo-form button\[type="submit"\]\s*\{[\s\S]*?align-items:\s*center;[\s\S]*?display:\s*inline-flex;[\s\S]*?gap:\s*8px;[\s\S]*?justify-content:\s*center;/);

  const adapter = read('src/apps/auth/passkey.js').replace(/^export /, '');
  const runAdapter = ({ hasLayeredStyle = false, scriptSrc = null } = {}) => {
    let replaced = false;
    const button = { className: 'auth-btn', replaceWith() { replaced = true; } };
    const document = {
      querySelector: (selector) => selector === '#login-form button[type="submit"]' ? button : null,
      querySelectorAll: (selector) => {
        if (selector === '#login-form style') {
          return hasLayeredStyle ? [{ textContent: '@layer halo-plugins.auth-passkey { form:has(#passkey-error) button[type="submit"] { gap: 0.5rem; } }' }] : [];
        }
        if (selector === 'script[src*="/plugins/auth-passkey/"]') {
          return scriptSrc ? [{ getAttribute: (name) => name === 'src' ? scriptSrc : null }] : [];
        }
        return [];
      }
    };
    const fakeDoc = { createElement: () => ({ dataset: {} }) };
    vm.runInNewContext(adapter + '\ninitAuthPasskeyAdapter();', {
      document: Object.assign(fakeDoc, document),
      window: { location: { href: 'https://example.org/login?method=passkey' }, PublicKeyCredential: function () {} },
      URL
    });
    return replaced;
  };
  assert.equal(runAdapter({ hasLayeredStyle: true, scriptSrc: '/plugins/auth-passkey/assets/static/login-context.js?v=3.0.0' }), false, 'auth-passkey 3.0.0 with @layer style must preserve the native submit button');
  assert.equal(runAdapter({ hasLayeredStyle: false, scriptSrc: '/plugins/auth-passkey/assets/static/login-context.js?v=3.0.0' }), false, 'auth-passkey 3.0.0 without inline @layer style (strict CSP) must preserve the native submit button');
  assert.equal(runAdapter({ hasLayeredStyle: false, scriptSrc: '/plugins/auth-passkey/assets/static/login-context.js' }), false, 'unversioned auth-passkey script must default to preserving the native submit button');
  assert.equal(runAdapter({ hasLayeredStyle: false, scriptSrc: '/plugins/auth-passkey/assets/static/login-context.js?v=2.0.0' }), true, 'auth-passkey 2.0.0 without @layer style must keep the delegated link workaround');
  assert.equal(runAdapter({ hasLayeredStyle: true, scriptSrc: '/plugins/auth-passkey/assets/static/login-context.js?v=2.0.0' }), false, '@layer style presence must also keep the native submit button');

  let subtreeReplaced = false;
  const subtreeButton = { className: 'auth-btn', replaceWith() { subtreeReplaced = true; } };
  const ownerDoc = {
    querySelectorAll: (selector) => selector === 'script[src*="/plugins/auth-passkey/"]'
      ? [{ getAttribute: (name) => name === 'src' ? '/plugins/auth-passkey/assets/static/login-context.js?v=2.0.0' : null }]
      : []
  };
  const subtreeRoot = {
    ownerDocument: ownerDoc,
    querySelector: (selector) => selector === '#login-form button[type="submit"]' ? subtreeButton : null,
    querySelectorAll: () => []
  };
  vm.runInNewContext(adapter + '\ninitAuthPasskeyAdapter(subtreeRoot);', {
    subtreeRoot,
    document: { createElement: () => ({ dataset: {} }) },
    window: { location: { href: 'https://example.org/login?method=passkey' }, PublicKeyCredential: function () {} },
    URL
  });
  assert.equal(subtreeReplaced, true, 'passkey adapter must inspect ownerDocument scripts when passed a subtree root');
});

test('maintenance.html renders title, description, theme tokens, and contract stamp', () => {
  const maintenance = read('templates/maintenance.html');
  assert.match(maintenance, /\$\{[^}]*title[^}]*\}/, 'maintenance.html must consume title context variable');
  assert.match(maintenance, /\$\{[^}]*description[^}]*\}/, 'maintenance.html must consume description context variable');
  assert.match(maintenance, /@halo-contract\s+plugin=maintenance/, 'maintenance.html must carry maintenance contract stamp');
});

test('gateway layout and shared theme-mode keep color-scheme-dark and --mac-accent-rgb aligned in auto dark mode', async () => {
  const gatewayLayout = read('templates/gateway_fragments/layout.html');
  assert.match(gatewayLayout, /color-scheme-dark/, 'gateway layout must sync .color-scheme-dark in dark mode');
  assert.match(gatewayLayout, /data-color-scheme|colorScheme/, 'gateway layout must normalize data-color-scheme');
  assert.match(gatewayLayout, /--mac-accent-rgb/, 'gateway layout must inject --mac-accent-rgb for custom palette');

  const { applyRootThemeMode } = await import('../src/shared/theme-mode.js');
  const classes = new Set();
  const attrs = new Map();
  const root = {
    classList: {
      add: (...xs) => xs.forEach((x) => classes.add(x)),
      remove: (...xs) => xs.forEach((x) => classes.delete(x)),
      toggle: (x, on) => (on ? classes.add(x) : classes.delete(x)),
      contains: (x) => classes.has(x)
    },
    setAttribute: (k, v) => attrs.set(k, v),
    style: {}
  };
  applyRootThemeMode('system', { matches: true }, root);
  assert.equal(classes.has('dark'), true);
  assert.equal(classes.has('color-scheme-auto'), true);
  assert.equal(classes.has('color-scheme-dark'), true, 'system + OS dark must add .color-scheme-dark');
  assert.equal(attrs.get('data-color-scheme'), 'auto');
  assert.equal(attrs.get('data-theme'), 'dark');

  applyRootThemeMode('system', { matches: false }, root);
  assert.equal(classes.has('dark'), false);
  assert.equal(classes.has('color-scheme-dark'), false, 'system + OS light must remove .color-scheme-dark');
  assert.equal(attrs.get('data-theme'), 'light');
});
