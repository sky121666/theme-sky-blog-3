import httpClient from './http.js';

export const PAYMENT_POLL_TIMEOUT_MS = 5 * 60 * 1000;

export function createTransactionApi({ authenticated, contextId, orderCode, csrfToken, currentPath = '', http = httpClient }) {
  const signedIn = authenticated === 'true';
  const context = encodeURIComponent(contextId ?? '');
  const order = encodeURIComponent(orderCode ?? '');
  const storefrontOrder = `/shop/order/${order}`;
  // A login does not turn an email-access guest order into an account-owned order.
  const retainStorefrontAccess = currentPath.startsWith('/shop/order/');
  const headers = { Accept: 'application/json' };
  const read = (url, signal) => http.get(url, { signal, headers }).json();
  const write = (url, json, signal) => http.post(url, {
    signal, json, retry: 0,
    headers: { ...headers, 'X-XSRF-TOKEN': csrfToken },
  });
  return {
    recalculateShipping: (payload, signal) => {
      return write(`/shop/checkout/${context}/shipping`, payload, signal).json();
    },
    orderUrl: signedIn && !retainStorefrontAccess ? `/uc/shop/orders/${order}` : storefrontOrder,
    context: (signal) => read(`/shop/checkout/${context}/context`, signal),
    order: (signal) => read(storefrontOrder, signal),
    paymentMethods: (signal) => read(`${storefrontOrder}/payment-methods`, signal),
    initiate: (payload, signal) => write(`${storefrontOrder}/initiate-payment`, payload, signal).json(),
    status: (sessionCode, signal) => read(
      `${storefrontOrder}/payment-sessions/${encodeURIComponent(sessionCode)}/status`, signal),
    sendAccessLink: (email, signal) => {
      return write(`${storefrontOrder}/access-link`, { email }, signal);
    },
  };
}

function isMobile(userAgent) {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent ?? '');
}

export function preferredPaymentResponse(provider, userAgent = '') {
  const wechatH5 = provider === 'WECHAT_PAY' && isMobile(userAgent) && !/MicroMessenger/i.test(userAgent);
  return !wechatH5 && (provider === 'WECHAT_PAY' || provider === 'EASY_PAY') ? 'QRCODE_URL' : 'REDIRECT_URL';
}

export function paymentRedirectTarget(userAgent = '') {
  return isMobile(userAgent) ? '_self' : '_blank';
}

export function isOrderAccessLocked(error) {
  return [401, 403, 404].includes(error?.response?.status);
}

export function isPaymentSessionTerminal(status) {
  return ['SUCCESS', 'FAILED', 'EXPIRED', 'CANCELLED'].includes(status);
}

export function paymentPollingInterval({ startedAt, now = Date.now(), status, active = true }) {
  if (!active || isPaymentSessionTerminal(status) || (startedAt != null && now - startedAt >= PAYMENT_POLL_TIMEOUT_MS)) return false;
  return 2000;
}

export async function readHttpErrorBody(error) {
  if (error?.data !== undefined) {
    if (typeof error.data === 'object' && error.data !== null) return error.data;
    if (typeof error.data === 'string') {
      try {
        return JSON.parse(error.data);
      } catch {
        return null;
      }
    }
    return null;
  }
  if (error?.response && !error.response.bodyUsed && typeof error.response.json === 'function') {
    return await error.response.json();
  }
  return null;
}

export async function paymentInitiateError(error, translate) {
  if (error?.name === 'AbortError') return error;
  try {
    const body = await readHttpErrorBody(error);
    if (body?.code === 'WECHAT_PAY_REENTRY') return new Error(translate('payments.wechatPayReentry'));
    if (body?.detail) return new Error(body.detail);
  } catch {
    // A network or non-JSON failure uses the same localized retryable message.
  }
  return new Error(translate('payments.loadPaymentResponseFailed'));
}
