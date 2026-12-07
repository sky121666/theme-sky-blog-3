export function isAuthenticationResponse({ url, appId = '', pageMode = '' } = {}) {
  if (appId === 'auth' || pageMode === 'auth') {
    return true;
  }
  try {
    const pathname = new URL(url).pathname;
    return /^\/(?:login|logout|signup|password-reset|oauth2)(?:\/|$)/i.test(pathname);
  } catch {
    return false;
  }
}
