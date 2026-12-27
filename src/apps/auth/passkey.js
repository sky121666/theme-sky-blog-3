export function initAuthPasskeyAdapter(root = document) {
  const supported = typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function';
  const url = new URL(window.location.href);
  const direct = url.searchParams.get('method') === 'passkey';
  if (!supported) {
    const triggers = root.querySelectorAll(direct ? '#login-form button[type="submit"]' : 'a[href*="method=passkey"]');
    if (!triggers.length) return;
    let warning = root.querySelector('#passkey-warn');
    if (!warning) {
      warning = document.createElement('div');
      warning.id = 'passkey-warn';
      warning.className = 'auth-alert auth-alert-info';
      (root.querySelector('#login-form') || triggers[0].parentElement).prepend(warning);
    }
    warning.setAttribute('role', 'alert');
    warning.textContent = '当前浏览器不支持通行密钥，请使用其他登录方式。';
    warning.hidden = false;
    warning.style.display = 'block';
    const block = (event) => {
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    for (const trigger of triggers) {
      trigger.setAttribute('aria-disabled', 'true');
      if (direct) {
        trigger.disabled = true;
        trigger.type = 'button';
      }
      trigger.addEventListener('click', block, true);
      trigger.addEventListener('keydown', block, true);
    }
    return;
  }
  if (!direct) return;

  const button = root.querySelector('#login-form button[type="submit"]');
  if (!button) return;

  // auth-passkey 3.0.0 fixes the direct button listener and scopes its inline
  // style inside @layer halo-plugins.auth-passkey; keep the native submit button.
  // Note: upstream 3.0.0's PasskeyLoginContextWebFilter still emits ?v=2.0.0,
  // so check the layered style first and use !isLegacyV2Script to keep future
  // 3.x+/unversioned scripts and strict CSP (no inline <style>) native.
  const scriptScope = root?.ownerDocument || root;
  const isLegacyV2Script = Array.from(scriptScope.querySelectorAll('script[src*="/plugins/auth-passkey/"]')).some((script) => {
    try {
      const version = new URL(script.getAttribute('src') || '', url.origin).searchParams.get('v') || '';
      return /^2(?:\.|$)/.test(version);
    } catch {
      return false;
    }
  });
  const hasLayeredPasskeyStyle = Array.from(root.querySelectorAll('#login-form style'))
    .some((node) => node.textContent?.includes('@layer halo-plugins.auth-passkey'));
  if (hasLayeredPasskeyStyle || !isLegacyV2Script) return;

  // The 2.0.0 legacy button listener passes an Event to a function expecting an
  // element. Use the plugin's supported delegated link, removing that listener
  // with the old node even when the plugin initialized before this app.
  const link = document.createElement('a');
  link.className = button.className;
  link.href = url.pathname + url.search + url.hash;
  link.textContent = '使用通行密钥登录';
  link.dataset.authPasskeyAction = 'true';
  button.replaceWith(link);
}
