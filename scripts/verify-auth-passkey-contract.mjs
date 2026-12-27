import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

// Exercise the installed plugin's real browser code without credentials or Halo writes.
const root = fileURLToPath(new URL('../', import.meta.url));
const jarCandidates = [
  process.env.PASSKEY_PLUGIN_JAR,
  path.resolve(root, '../../plugins/auth-passkey-3.0.0.jar'),
  path.resolve(root, '../../plugins/auth-passkey-2.0.0.jar')
].filter(Boolean);
const jar = jarCandidates.find(candidate => existsSync(candidate)) || jarCandidates[0];
const rawPluginScript = process.env.PASSKEY_PLUGIN_SCRIPT
  ? await fs.readFile(process.env.PASSKEY_PLUGIN_SCRIPT, 'utf8')
  : execFileSync('unzip', ['-p', jar, 'static/login-context.js'], { encoding: 'utf8' });
const template = await fs.readFile(path.join(root, 'templates/gateway_fragments/login.html'), 'utf8');
const form = template.match(/<form class="halo-form[\s\S]*?<\/form>/)?.[0];
const providers = template.match(/<div[^>]*th:fragment="formAuthProviders"[\s\S]*$/)?.[0];
const adapter = await fs.readFile(path.join(root, 'src/apps/auth/passkey.js'), 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
});
assert.ok(form && providers, 'login fragments must exist');
assert.match(template, /class=["'][^"']*\bhalo-form\b/, 'login.html must preserve .halo-form');
assert.match(template, /class=["'][^"']*\bpill-items\b/, 'login.html must preserve .pill-items');
assert.match(form, /th:unless="\$\{#strings\.endsWith\(fragmentTemplateName \?: '', 'login_passkey'\) or authProvider\?\.metadata\?\.name == 'passkey'\}"[^>]*id=["']passkey-error["']/, 'login.html must provide the #passkey-error mount inside <form> guarded for non-passkey fragments');
assert.match(form, /th:unless="\$\{#strings\.endsWith\(fragmentTemplateName \?: '', 'login_passkey'\) or authProvider\?\.metadata\?\.name == 'passkey'\}"[^>]*id=["']passkey-warn["']/, 'login.html must provide the #passkey-warn mount inside <form> guarded for non-passkey fragments');
const v2Binding = 'button.addEventListener("click", authenticate);';
const v3Binding = 'button.addEventListener("click", function (event) { authenticate(button, event); });';
const v3BindingRe = /button\.addEventListener\("click",\s*function\s*\(event\)\s*\{\s*authenticate\(button,\s*event\);\s*\}\);/;
const isV3Source = v3BindingRe.test(rawPluginScript);
const pluginScriptV3 = isV3Source ? rawPluginScript : rawPluginScript.replace(v2Binding, v3Binding);
const pluginScript = isV3Source ? rawPluginScript.replace(v3BindingRe, v2Binding) : rawPluginScript;
assert.notEqual(pluginScriptV3, pluginScript, 'fixture must distinguish auth-passkey 2.0.0 and 3.0.0 direct button bindings');
const continueTo = '/oauth2/authorize?client_id=fixture&redirect_uri=https%3A%2F%2Fclient.test%2Fcallback%3Fa%3D1%26b%3D2&state=a%2Bb';
const origin = 'http://localhost:31997';
const browser = await chromium.launch({ headless: true });

async function fixture({ method = 'local', remember = true, unsupported = false, success = false, credentialSuccess = success, adapterFirst = false, pluginVersion = '2.0.0', scriptQueryVersion = pluginVersion, includeLayeredStyle = pluginVersion === '3.0.0' } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  const navigations = [];
  let releaseScript;
  const scriptGate = adapterFirst ? new Promise(resolve => { releaseScript = resolve; }) : Promise.resolve();
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest()) {
      navigations.push(url.pathname + url.search);
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><body>${form}${providers}</body></html>` });
    }
    if (url.pathname === '/plugins/auth-passkey/assets/static/login-context.js') {
      await scriptGate;
      const body = pluginVersion === '3.0.0' ? pluginScriptV3 : pluginScript;
      return route.fulfill({ contentType: 'application/javascript', body });
    }
    requests.push({ path: url.pathname, search: url.search, method: request.method(), body: request.postDataJSON() });
    if (url.pathname.endsWith('/authentication/options')) {
      return route.fulfill({ json: { challenge: 'AQID', rpId: 'localhost', timeout: 60000, userVerification: 'preferred', sessionId: 'fixture-session', allowCredentials: [] } });
    }
    if (url.pathname.endsWith('/authentication/verify')) return route.fulfill({ status: success ? 200 : 401, json: success ? {} : { message: 'fixture rejected' } });
    throw new Error(`Unexpected request: ${request.method()} ${url.pathname}`);
  });
  const url = new URL('/login', origin);
  url.searchParams.set('method', method);
  url.searchParams.set('redirect_uri', continueTo);
  url.searchParams.set('remember-me', String(remember));
  await page.goto(url.href);
  // Resolve only the two relevant server-side branches; keep the production form/wrappers.
  await page.evaluate(({ method, unsupported, credentialSuccess, includeLayeredStyle }) => {
    for (const node of document.querySelectorAll('*')) {
      const condition = node.getAttribute('th:if');
      const unless = node.getAttribute('th:unless');
      const isPasskeyExpr = (expr) => expr && (expr.includes("login_passkey") || expr.includes("authProvider?.metadata?.name == 'passkey'"));
      if ((isPasskeyExpr(condition) && method !== 'passkey') || (isPasskeyExpr(unless) && method === 'passkey')) node.remove();
    }
    for (const node of document.querySelectorAll('[th\\:replace]')) {
      if (node.getAttribute('th:replace').includes('loginProviderSection')) {
        node.outerHTML = `<div class="auth-provider-section"><div class="auth-provider-grid auth-provider-grid-icons"><a class="auth-provider-btn" href="/login?method=${method === 'passkey' ? 'local' : 'passkey'}">${method === 'passkey' ? '密码登录' : '使用通行密钥'}</a></div></div>`;
      } else {
        const layeredStyle = includeLayeredStyle
          ? '<style>@layer halo-plugins.auth-passkey { form:has(#passkey-error) button[type="submit"] { display: flex; align-items: center; justify-content: center; gap: 0.5rem; } }</style>'
          : '';
        node.outerHTML = method === 'passkey'
          ? `${layeredStyle}<div id="passkey-error" style="display:none"></div><div id="passkey-warn" style="display:none"></div>`
          : '<input id="username" value="fixture"><input id="password" type="password">';
      }
    }
    for (const node of document.querySelectorAll('[th\\:remove="tag"]')) node.replaceWith(...node.childNodes);
    document.querySelector('#login-form').action = '/login';
    document.querySelector('#login-form').method = 'post';
    window.fixtureCredentialCalls = 0;
    Object.defineProperty(window, 'PublicKeyCredential', { configurable: true, value: unsupported ? undefined : function () {} });
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
      async get() {
        window.fixtureCredentialCalls++;
        await new Promise(resolve => setTimeout(resolve, 50));
        if (!credentialSuccess) throw new DOMException('fixture cancellation', 'NotAllowedError');
        return { rawId: new Uint8Array([1]).buffer, response: { authenticatorData: new Uint8Array([2]).buffer, clientDataJSON: new Uint8Array([3]).buffer, signature: new Uint8Array([4]).buffer, userHandle: null } };
      }
    } });
  }, { method, unsupported, credentialSuccess, includeLayeredStyle });
  const adapt = () => adapter ? page.addScriptTag({ content: `${adapter.replace(/^export /gm, '')}\ninitAuthPasskeyAdapter();` }) : Promise.resolve();
  const pluginSrc = `/plugins/auth-passkey/assets/static/login-context.js?v=${scriptQueryVersion}`;
  if (adapterFirst) {
    // Keep the SSR <script src> tag present while pausing execution until after adapt().
    const loaded = page.evaluate((src) => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    }), pluginSrc);
    await page.waitForSelector(`script[src="${pluginSrc}"]`, { state: 'attached' });
    await adapt();
    releaseScript();
    await loaded;
  } else {
    await page.addScriptTag({ url: pluginSrc });
    await adapt();
  }
  return { page, context, errors, requests, navigations, url };
}

try {
  for (const remember of [true, false]) {
    const f = await fixture({ remember });
    await f.page.locator('a[href*="method=passkey"]').click();
    await f.page.waitForFunction(() => window.fixtureCredentialCalls > 0, null, { timeout: 1500 }).catch(() => {});
    assert.equal(await f.page.evaluate(() => window.fixtureCredentialCalls), 1, 'Passkey provider must open WebAuthn on the original login page');
    await f.page.locator('#passkey-error').waitFor({ state: 'visible' });
    assert.equal(f.navigations.length, 1, 'Passkey cancellation must not navigate to a separate login page');
    const providerUrl = new URL(await f.page.locator('a[href*="method=passkey"]').getAttribute('href'), origin);
    assert.equal(providerUrl.searchParams.get('redirect_uri'), continueTo, 'nested OIDC continuation must keep its encoding');
    assert.equal(providerUrl.searchParams.get('remember-me'), String(remember));
    assert.equal(await f.page.locator('#password').count(), 1, 'cancellation keeps the password fallback');
    assert.equal(f.requests.some(r => r.path.endsWith('/verify')), false, 'cancellation must not send a verification request');
    assert.deepEqual(f.errors, []);
    await f.context.close();
  }

  for (const [method, adapterFirst, remember] of [['local', false, false], ['local', false, true], ['passkey', false, false], ['passkey', true, false]]) {
    const f = await fixture({ method, success: true, adapterFirst });
    await f.page.locator('#remember-me').setChecked(remember);
    const trigger = method === 'local' ? f.page.locator('a[href*="method=passkey"]') : f.page.locator('#login-form .auth-btn-primary');
    await trigger.focus();
    await trigger.press('Enter');
    await f.page.waitForURL(url => url.pathname === '/oauth2/authorize', { timeout: 2500 });
    assert.equal(f.navigations.at(-1), continueTo, 'Passkey success returns to the original OIDC authorization request');
    const verify = f.requests.filter(r => r.path.endsWith('/authentication/verify'));
    assert.equal(verify.length, 1, 'one activation must submit exactly one assertion');
    assert.equal(new URLSearchParams(verify[0].search).get('remember-me'), String(remember), 'current remember-me state must reach verification');
    assert.equal(verify[0].body.sessionId, 'fixture-session');
    assert.deepEqual(f.errors, []);
    await f.context.close();
  }

  const rejected = await fixture({ credentialSuccess: true });
  await rejected.page.locator('a[href*="method=passkey"]').click();
  await rejected.page.locator('#passkey-error').waitFor({ state: 'visible' });
  assert.equal(await rejected.page.locator('#passkey-error').textContent(), 'fixture rejected');
  assert.equal(rejected.navigations.length, 1);
  assert.equal(await rejected.page.locator('a[href*="method=passkey"]').getAttribute('aria-disabled'), 'false');
  assert.equal(await rejected.page.locator('#password').count(), 1);
  assert.deepEqual(rejected.errors, []);
  await rejected.context.close();

  for (const method of ['local', 'passkey']) {
    const f = await fixture({ method, unsupported: true });
    const direct = method === 'passkey';
    const trigger = f.page.locator(direct ? '#login-form .auth-btn-primary' : 'a[href*="method=passkey"]');
    assert.equal(await trigger.getAttribute('aria-disabled'), 'true');
    if (direct) {
      assert.equal(await trigger.getAttribute('type'), 'button');
      assert.equal(await trigger.evaluate(node => node.disabled), true);
    } else {
      assert.equal(await f.page.locator('#password').count(), 1);
      await trigger.press('Enter');
      await trigger.press('Space');
    }
    await trigger.dispatchEvent('click');
    assert.ok(await f.page.locator('#passkey-warn').isVisible());
    assert.equal(f.navigations.length, 1);
    assert.equal(f.requests.length, 0);
    assert.equal(await f.page.evaluate(() => window.fixtureCredentialCalls), 0);
    assert.deepEqual(f.errors, []);
    await f.context.close();
  }
  for (const [adapterFirst, remember] of [[false, false], [true, true]]) {
    const f = await fixture({ method: 'passkey', success: true, adapterFirst, remember, pluginVersion: '3.0.0' });
    assert.equal(await f.page.locator('#passkey-error').count(), 1, '3.0.0 direct login must keep exactly one #passkey-error');
    assert.equal(await f.page.locator('#passkey-warn').count(), 1, '3.0.0 direct login must keep exactly one #passkey-warn');
    assert.equal(await f.page.locator('a[data-auth-passkey-action]').count(), 0, '3.0.0 must keep native submit button instead of replacing with link');
    const button = f.page.locator('#login-form button[type="submit"]');
    assert.equal(await button.count(), 1);
    await f.page.locator('#remember-me').setChecked(remember);
    await button.focus();
    await button.press('Enter');
    await f.page.waitForURL(url => url.pathname === '/oauth2/authorize', { timeout: 2500 });
    assert.equal(f.navigations.at(-1), continueTo);
    const verify = f.requests.filter(r => r.path.endsWith('/authentication/verify'));
    assert.equal(verify.length, 1);
    assert.equal(new URLSearchParams(verify[0].search).get('remember-me'), String(remember));
    assert.deepEqual(f.errors, []);
    await f.context.close();
  }

  const v3Cancel = await fixture({ method: 'passkey', credentialSuccess: false, pluginVersion: '3.0.0' });
  assert.equal(await v3Cancel.page.locator('a[data-auth-passkey-action]').count(), 0);
  await v3Cancel.page.locator('#login-form button[type="submit"]').click();
  await v3Cancel.page.locator('#passkey-error').waitFor({ state: 'visible' });
  assert.equal(v3Cancel.navigations.length, 1);
  assert.equal(v3Cancel.requests.some(r => r.path.endsWith('/verify')), false);
  assert.deepEqual(v3Cancel.errors, []);
  await v3Cancel.context.close();

  const v3NoInlineStyle = await fixture({ method: 'passkey', success: true, pluginVersion: '3.0.0', scriptQueryVersion: '3.0.0', includeLayeredStyle: false });
  assert.equal(await v3NoInlineStyle.page.locator('#login-form style').count(), 0, 'strict CSP simulation omits inline style');
  assert.equal(await v3NoInlineStyle.page.locator('a[data-auth-passkey-action]').count(), 0, '3.0.0 without inline @layer style must still preserve native submit button');
  await v3NoInlineStyle.page.locator('#login-form button[type="submit"]').click();
  await v3NoInlineStyle.page.waitForURL(url => url.pathname === '/oauth2/authorize', { timeout: 2500 });
  assert.equal(v3NoInlineStyle.navigations.at(-1), continueTo);
  assert.equal(v3NoInlineStyle.requests.filter(r => r.path.endsWith('/authentication/verify')).length, 1);
  assert.deepEqual(v3NoInlineStyle.errors, []);
  await v3NoInlineStyle.context.close();

  const v3RealQueryV2 = await fixture({ method: 'passkey', success: true, pluginVersion: '3.0.0', scriptQueryVersion: '2.0.0', includeLayeredStyle: true });
  assert.equal(await v3RealQueryV2.page.locator('a[data-auth-passkey-action]').count(), 0, 'real 3.0.0 emitting ?v=2.0.0 with @layer style must preserve native submit button');
  await v3RealQueryV2.page.locator('#login-form button[type="submit"]').click();
  await v3RealQueryV2.page.waitForURL(url => url.pathname === '/oauth2/authorize', { timeout: 2500 });
  assert.equal(v3RealQueryV2.navigations.at(-1), continueTo);
  assert.equal(v3RealQueryV2.requests.filter(r => r.path.endsWith('/authentication/verify')).length, 1);
  assert.deepEqual(v3RealQueryV2.errors, []);
  await v3RealQueryV2.context.close();

  console.log('verify-auth-passkey-contract passed: original-page WebAuthn, cancel/fallback, OIDC, remember-me, 2.0.0 fallback & 3.0.0 native button (incl. ?v=2.0.0 with @layer & no inline style), keyboard and unsupported browser; no real authentication requests');
} finally {
  await browser.close();
}
