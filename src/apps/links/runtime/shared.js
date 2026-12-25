import { normalizeUrl, sanitizePlainText } from '../site-text.js';

export const SITE_METADATA_TIMEOUT_MS = 8000;
export const CAPABILITY_TIMEOUT_MS = 6000;
export const LINK_FEED_PAGE_SIZE = 20;
export const HALO_ANONYMOUS_USERNAME = 'anonymousUser';

export function normalizeText(value) {
  return String(value || '').trim().toLowerCase();
}

export function textValue(value, maxLength = 0) {
  const text = sanitizePlainText(value);
  return maxLength > 0 ? text.slice(0, maxLength) : text;
}

export function buildLinkApplicationPayload(form, challengeId, captchaCode) {
  const rssUrl = normalizeUrl(form.rssUrl);
  return {
    url: normalizeUrl(form.url),
    displayName: String(form.displayName || '').trim(),
    logo: normalizeUrl(form.logo),
    description: String(form.description || '').trim(),
    email: String(form.email || '').trim(),
    feedUrls: rssUrl ? [rssUrl] : [],
    challengeId,
    captchaCode: String(captchaCode || '').trim()
  };
}

export function buildCsrfHeaders(cookie = globalThis.document?.cookie || '') {
  const match = String(cookie).match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
  if (!match?.[1])
    return {};
  let token = match[1];
  try {
    token = decodeURIComponent(token);
  }
  catch { }
  return { 'X-XSRF-TOKEN': token };
}

export function readableHost(value) {
  try {
    const host = new URL(String(value || '').trim()).hostname || '';
    return host.startsWith('www.') ? host.slice(4) : host;
  }
  catch {
    return String(value || '').trim();
  }
}

export function isJsonResponse(response) {
  return String(response?.headers?.get?.('content-type') || '').toLowerCase().includes('json');
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'readonly');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  }
  finally {
    textarea.remove();
  }
  return copied;
}

export async function readErrorMessage(response) {
  try {
    const payload = await response.clone().json();
    return String(payload?.detail || payload?.message || payload?.title || '').trim();
  }
  catch {
    try {
      return String(await response.text() || '').trim();
    }
    catch {
      return '';
    }
  }
}

export function statusError(response, message = '') {
  const error = new Error(String(message || '').trim() || `HTTP ${response?.status || 0}`);
  error.status = Number(response?.status || 0);
  return error;
}

export function abortError() {
  return new DOMException('操作已取消', 'AbortError');
}

export function throwIfAborted(signal) {
  if (signal?.aborted)
    throw signal.reason || abortError();
}

export function withTimeout(controller, timeoutMs) {
  return globalThis.setTimeout(() => {
    controller.abort(new DOMException('请求超时', 'TimeoutError'));
  }, timeoutMs);
}

export function normalizeCursor(value) {
  return String(value || '').trim();
}

export function createLinkFeedApiUrlBuilder({ feedApi, feedConsoleApi, pageSize = LINK_FEED_PAGE_SIZE }) {
  return function buildLinkFeedApiUrl(
    { groupName = '', linkName = '', scope = 'all', protectedMode = false, beforePublishedAt = '', beforeId = '', limit = pageSize } = {},
    baseUrl = globalThis.location?.origin || 'http://localhost'
  ) {
    const url = new URL(protectedMode ? feedConsoleApi : feedApi, baseUrl);
    const resolvedGroup = String(groupName || '').trim();
    const resolvedLink = resolvedGroup ? '' : String(linkName || '').trim();
    const resolvedScope = ['unread', 'favorite', 'later'].includes(scope) ? scope : 'all';
    const resolvedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || pageSize));
    if (resolvedGroup)
      url.searchParams.set('groupName', resolvedGroup);
    if (resolvedLink)
      url.searchParams.set('linkName', resolvedLink);
    if (protectedMode && resolvedScope === 'unread')
      url.searchParams.set('read', 'false');
    if (protectedMode && resolvedScope === 'favorite')
      url.searchParams.set('favorite', 'true');
    if (protectedMode && resolvedScope === 'later')
      url.searchParams.set('readLater', 'true');
    if (beforePublishedAt)
      url.searchParams.set('beforePublishedAt', normalizeCursor(beforePublishedAt));
    if (beforeId)
      url.searchParams.set('beforeId', normalizeCursor(beforeId));
    url.searchParams.set('limit', String(resolvedLimit));
    return url;
  };
}

export function normalizeLinkFeedPage(payload) {
  const items = (Array.isArray(payload?.items) ? payload.items : []).map((item) => ({
    id: String(item?.id || '').trim(),
    linkName: String(item?.linkName || '').trim(),
    url: normalizeUrl(item?.url),
    title: textValue(item?.title, 300),
    summary: textValue(item?.summary, 2000),
    author: textValue(item?.author, 160),
    authorUrl: normalizeUrl(item?.authorUrl),
    authorLogo: normalizeUrl(item?.authorLogo),
    publishedAt: String(item?.publishedAt || '').trim(),
    fetchedAt: String(item?.fetchedAt || '').trim(),
    updatedAt: String(item?.updatedAt || '').trim(),
    read: item?.read === true,
    favorite: item?.favorite === true,
    readLater: item?.readLater === true
  })).filter((item) => item.url);
  const nextBeforePublishedAt = normalizeCursor(payload?.nextBeforePublishedAt);
  const nextBeforeId = normalizeCursor(payload?.nextBeforeId);
  return {
    items,
    nextBeforePublishedAt,
    nextBeforeId,
    hasNext: payload?.hasNext === true && Boolean(nextBeforePublishedAt || nextBeforeId)
  };
}

export function formatFeedFailure(response, message = '') {
  const status = Number(response?.status || response || 0);
  const detail = sanitizePlainText(message);
  if (status === 404)
    return '站点尚未在 PluginLinks 设置中开启“公开 RSS 订阅动态”。';
  if (status === 400)
    return detail || '朋友圈筛选参数无效，请回到全部动态后重试。';
  if (status === 429)
    return '朋友圈请求过于频繁，请稍后重试。';
  if (status >= 500)
    return '朋友圈服务暂时不可用，请稍后重试。';
  return detail || '朋友圈加载失败，请检查网络后重试。';
}

export function formatCreateFailure(error) {
  const status = Number(error?.status || 0);
  const detail = sanitizePlainText(error?.message || '');
  if (status === 401)
    return '登录状态已失效，不能直接添加友链。';
  if (status === 403)
    return '当前账号没有创建链接的权限。';
  if (status === 400 || status === 422)
    return detail && !/^HTTP\s/i.test(detail)
      ? `链接内容未通过校验：${detail}`
      : '链接内容未通过校验，请检查网址、名称、Logo、分组和 RSS 地址。';
  if (status === 409)
    return '该网址或链接资源已经存在，请改用修改申请。';
  if (status === 429)
    return '创建请求过于频繁，请稍后再试。';
  if (status >= 500)
    return '链接管理服务暂时异常，请稍后再试。';
  return detail && !/^HTTP\s/i.test(detail) ? detail : '直接添加友链失败，请稍后重试。';
}

export function buildPluginLinkPayload(form = {}) {
  const url = normalizeUrl(form.url);
  const logo = normalizeUrl(form.logo);
  const rssUrl = normalizeUrl(form.rssUrl);
  const spec = {
    url,
    displayName: textValue(form.displayName, 120),
    description: textValue(form.description, 500)
  };
  const groupName = String(form.groupName || '').trim();
  if (logo)
    spec.logo = logo;
  if (groupName)
    spec.groupName = groupName;
  if (rssUrl) {
    spec.rss = {
      enabled: true,
      feedUrls: [rssUrl]
    };
  }
  return {
    apiVersion: 'core.halo.run/v1alpha1',
    kind: 'Link',
    metadata: { name: '', generateName: 'link-', annotations: {} },
    spec
  };
}

export function formatFeedTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime()))
    return '';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const valueOf = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${valueOf('year')}年${valueOf('month')}月${valueOf('day')}日 ${valueOf('hour')}:${valueOf('minute')}`;
}

export function currentFilterKey(groupName = '', linkName = '', scope = 'all', protectedMode = false) {
  const mode = protectedMode ? 'console' : 'public';
  const resolvedScope = ['unread', 'favorite', 'later'].includes(scope) ? scope : 'all';
  if (groupName)
    return `${mode}:group:${groupName}`;
  if (linkName)
    return `${mode}:link:${linkName}`;
  return `${mode}:${resolvedScope}`;
}

export function normalizeLinkCapabilities(payload = {}, user = null) {
  const uiPermissions = new Set(
    (Array.isArray(payload?.uiPermissions) ? payload.uiPermissions : [])
      .map((permission) => String(permission || '').trim())
      .filter(Boolean)
  );
  const resolvedRoleNames = new Set(
    (Array.isArray(payload?.permissions) ? payload.permissions : [])
      .map((role) => String(role?.metadata?.name || role?.name || '').trim())
      .filter(Boolean)
  );
  const canManage = uiPermissions.has('plugin:links:manage')
    || resolvedRoleNames.has('role-template-link-manage');
  const canReadFeed = canManage
    || uiPermissions.has('plugin:links:view')
    || resolvedRoleNames.has('role-template-link-view');
  return {
    authenticated: Boolean(user),
    username: String(user?.metadata?.name || '').trim(),
    canReadFeed,
    canManage
  };
}

export function createOfficialLinkDetailFetcher({ detailApi, discoveryApi }) {
  return async function fetchOfficialLinkDetail(url, signal) {
    const detailUrl = new URL(detailApi, window.location.origin);
    detailUrl.searchParams.set('url', url);
    const discoveryUrl = new URL(discoveryApi, window.location.origin);
    discoveryUrl.searchParams.set('url', url);
    const fetchOfficial = async (requestUrl) => {
      const response = await fetch(requestUrl, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal
      });
      if (!response.ok)
        throw statusError(response, await readErrorMessage(response));
      if (!isJsonResponse(response))
        throw statusError(response, '官方接口没有返回 JSON');
      return response.json();
    };
    const [detailResult, discoveryResult] = await Promise.allSettled([
      fetchOfficial(detailUrl),
      fetchOfficial(discoveryUrl)
    ]);
    throwIfAborted(signal);
    if (detailResult.status === 'rejected')
      throw detailResult.reason;
    const detail = detailResult.value || {};
    const feedUrls = discoveryResult.status === 'fulfilled' && Array.isArray(discoveryResult.value?.feedUrls)
      ? discoveryResult.value.feedUrls.map(normalizeUrl).filter(Boolean)
      : [];
    return {
      title: textValue(detail.title, 120),
      description: textValue(detail.description, 500),
      logo: normalizeUrl(detail.icon) || normalizeUrl(detail.image),
      rssUrl: feedUrls[0] || '',
      platform: 'PluginLinks 官方识别',
      discoveryError: discoveryResult.status === 'rejected' ? discoveryResult.reason : null
    };
  };
}
