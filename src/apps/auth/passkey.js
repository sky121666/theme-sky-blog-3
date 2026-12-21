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
