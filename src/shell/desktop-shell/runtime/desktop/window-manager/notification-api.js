import { withRequestDeadline } from '../../../../../shared/request-deadline.js';
import { isExcludedNavigationPath } from '../../../../../core/navigation/policy.ts';
import { getDesktopWidgetProtocol } from './header-time.js';

export const NOTIFICATION_PAGE_SIZE = 50;
export const NOTIFICATION_GROUP_PAGE_SIZE = 10;
export const NOTIFICATION_REQUEST_TIMEOUT_MS = 10000;
const HALO_ANONYMOUS_USERNAME = 'anonymousUser';
const USER_ENDPOINT = '/apis/uc.api.halo.run/v1alpha1/users/-';
const NOTIFICATION_ENDPOINT = '/apis/api.notification.halo.run/v1alpha1/userspaces/{username}/notifications';
const NOTIFICATION_MARK_READ_ENDPOINT = '/apis/api.notification.halo.run/v1alpha1/userspaces/{username}/notifications/{name}/mark-as-read';
const NOTIFICATION_DELETE_ENDPOINT = '/apis/api.notification.halo.run/v1alpha1/userspaces/{username}/notifications/{name}';

function stripHtml(value = '') {
  const template = document.createElement('template');
  template.innerHTML = String(value || '');
  return (template.content.textContent || '').replace(/\s+/g, ' ').trim();
}

function firstLinkFromHtml(value = '') {
  const template = document.createElement('template');
  template.innerHTML = String(value || '');
  return template.content.querySelector('a[href]')?.getAttribute('href') || '';
}

export function normalizeNotificationHref(value = '', baseOrigin = '', siteOrigin = '') {
  const raw = String(value || '').trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw))
    return '';
  try {
    const origin = new URL(baseOrigin || window.location.origin).origin;
    const url = new URL(raw, `${origin}/`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      return '';
    let siteHost = '';
    try {
      siteHost = siteOrigin ? new URL(siteOrigin, `${origin}/`).host : '';
    }
    catch (_error) {
      siteHost = '';
    }
    const belongsToCurrentSite = url.origin === origin || (siteHost && url.host === siteHost);
    return belongsToCurrentSite ? `${url.pathname}${url.search}${url.hash}` : url.href;
  }
  catch (_error) {
    return '';
  }
}

export function isNotificationPjaxHref(value = '', baseOrigin = '') {
  try {
    const origin = new URL(baseOrigin || window.location.origin).origin;
    const url = new URL(value, `${origin}/`);
    if (url.origin !== origin)
      return false;
    return !isExcludedNavigationPath(url.pathname);
  }
  catch (_error) {
    return false;
  }
}

export function formatNotificationTime(value, nowValue = Date.now()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    return '';
  const now = new Date(nowValue);
  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diffMs < minute)
    return '刚刚';
  if (diffMs < hour)
    return `${Math.floor(diffMs / minute)}分钟前`;
  if (diffMs < day)
    return `${Math.floor(diffMs / hour)}小时前`;
  if (diffMs < 7 * day)
    return `${Math.floor(diffMs / day)}天前`;
  if (date.getFullYear() !== now.getFullYear()) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function formatNotificationTimeTitle(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${hours}:${minutes}`;
}

export function isJsonResponse(response) {
  return (response.headers.get('content-type') || '').toLowerCase().includes('json');
}

export async function fetchNotificationWithTimeout(input, init = {}, timeoutMs = NOTIFICATION_REQUEST_TIMEOUT_MS) {
  return withRequestDeadline(async (signal) => {
    const response = await fetch(input, { ...init, signal });
    const body = await response.text();
    return { response, body };
  }, { signal: init.signal, timeoutMs });
}

export function assertNotificationMutationResponse(response) {
  if (response.redirected || response.status === 401 || response.status === 403) {
    const error = new Error('notification-auth-required');
    error.code = 'auth';
    error.status = response.status;
    throw error;
  }
  if (response.status === 404)
    return;
  if (!response.ok && response.status !== 404) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const contentType = response.headers.get('content-type') || '';
  if (response.status !== 204 && contentType && !isJsonResponse(response)) {
    const error = new Error('notification-mutation-non-json');
    error.code = 'invalid-response';
    error.status = response.status;
    throw error;
  }
}

export function formatNotificationActionFailure(error, action = '更新通知') {
  if (error?.name === 'TimeoutError')
    return `${action}超时，请稍后重试`;
  if (error?.code === 'auth' || error?.status === 401 || error?.status === 403) {
    return '登录状态已失效，请重新登录后再操作';
  }
  if (Number(error?.status || 0) >= 500)
    return `${action}失败，通知服务暂时不可用`;
  return `${action}失败，请稍后重试`;
}

export async function resolveCurrentUsername(signal) {
  const { response, body } = await fetchNotificationWithTimeout(new URL(USER_ENDPOINT, window.location.origin), {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal
  });
  if (response.status === 401 || response.status === 403 || response.redirected) {
    return { status: 'unauthenticated' };
  }
  if (!response.ok || !isJsonResponse(response)) {
    return { status: response.status === 404 ? 'unsupported' : 'error' };
  }
  const data = JSON.parse(body);
  const username = data?.user?.metadata?.name || data?.metadata?.name || '';
  if (!username || username === HALO_ANONYMOUS_USERNAME || (data?.user ?? data)?.spec?.disabled === true) {
    return { status: 'unauthenticated' };
  }
  return { status: 'authenticated', username };
}

export function buildUserNotificationUrl(username, { unreadOnly = false, page = 1, pageSize = NOTIFICATION_PAGE_SIZE } = {}) {
  const path = NOTIFICATION_ENDPOINT.replace('{username}', encodeURIComponent(username));
  const url = new URL(path, window.location.origin);
  url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
  url.searchParams.set('size', String(pageSize));
  if (unreadOnly) {
    url.searchParams.set('fieldSelector', 'spec.unread=true');
  }
  url.searchParams.append('sort', 'metadata.creationTimestamp,desc');
  return url;
}

export function buildMarkNotificationReadUrl(username, notificationName) {
  const path = NOTIFICATION_MARK_READ_ENDPOINT
    .replace('{username}', encodeURIComponent(username))
    .replace('{name}', encodeURIComponent(notificationName));
  return new URL(path, window.location.origin);
}

export function buildDeleteNotificationUrl(username, notificationName) {
  const path = NOTIFICATION_DELETE_ENDPOINT
    .replace('{username}', encodeURIComponent(username))
    .replace('{name}', encodeURIComponent(notificationName));
  return new URL(path, window.location.origin);
}

function normalizeNotificationType(item = {}) {
  const spec = item.spec || {};
  const rawType = spec.reasonType
    || spec.reason?.type
    || item.reasonType
    || item.reason?.type
    || '';
  const source = `${rawType} ${spec.title || ''} ${stripHtml(spec.rawContent || '')} ${stripHtml(spec.htmlContent || '')}`.toLowerCase();
  if (/moment|瞬间/.test(source))
    return { key: 'moments', label: '瞬间互动', icon: 'icon-[lucide--message-circle]' };
  if (/comment|reply|review|评论|回复|留言|审核/.test(source))
    return { key: 'comments', label: '评论回复', icon: 'icon-[lucide--messages-square]' };
  if (/post|article|content|文章|内容|发布|投稿/.test(source))
    return { key: 'content', label: '内容动态', icon: 'icon-[lucide--newspaper]' };
  if (/user|auth|login|account|用户|登录|账户|账号/.test(source))
    return { key: 'account', label: '账号通知', icon: 'icon-[lucide--user-round]' };
  if (/system|console|系统|后台/.test(source))
    return { key: 'system', label: '系统通知', icon: 'icon-[lucide--bell]' };
  if (/plugin|extension|插件|扩展/.test(source))
    return { key: 'plugin', label: '插件通知', icon: 'icon-[lucide--blocks]' };
  return { key: 'other', label: '其他通知', icon: 'icon-[lucide--inbox]' };
}

function compactAccountNotificationBody(text, title) {
  const titleStem = String(title || '').replace(/\s+/g, ' ').trim().replace(/\s*上登录[。.]?$/u, '');
  let detail = String(text || '').replace(/\s+/g, ' ').trim();
  if (titleStem && detail.startsWith(titleStem)) {
    detail = detail.slice(titleStem.length).replace(/^\s*的\s*/u, '').trim();
  }
  const client = detail.match(/^(.+?)\s*上登录(?:[：:。.]|\s|$)/u)?.[1]?.trim() || '';
  const timeText = detail.match(/时间\s*[：:]\s*(.+?)(?=\s+IP\s*地址\s*[：:]|$)/iu)?.[1]?.trim() || '';
  const compactTimeMatch = timeText.match(/\d{4}-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/u);
  const compactTime = compactTimeMatch
    ? `${compactTimeMatch[1]}/${compactTimeMatch[2]} ${compactTimeMatch[3]}`
    : timeText;
  const ipAddress = detail.match(/IP\s*地址\s*[：:]\s*([^\s，,。]+)/iu)?.[1]?.trim() || '';
  const summary = [client, compactTime, ipAddress].filter(Boolean);
  return summary.length > 0 ? summary.join(' · ') : detail;
}

function compactNotificationBody(text, title = '', typeKey = '') {
  let normalized = String(text || '').replace(/\s+/g, ' ').trim();
  normalized = normalized.replace(/^@?\S+\s*你好[：:]\s*/u, '').trim();
  const normalizedTitle = String(title || '').replace(/\s+/g, ' ').trim();
  if (typeKey === 'account') {
    normalized = compactAccountNotificationBody(normalized, normalizedTitle);
  }
  if (normalizedTitle && normalized.startsWith(normalizedTitle)) {
    normalized = normalized.slice(normalizedTitle.length).replace(/^[，,。.\s：:]+/, '').trim();
  }
  return normalized === normalizedTitle ? '' : normalized;
}

export function normalizeNotification(item = {}) {
  const spec = item.spec || {};
  const html = spec.htmlContent || '';
  const raw = spec.rawContent || '';
  const type = normalizeNotificationType(item);
  const text = stripHtml(html) || stripHtml(raw) || spec.title || '通知';
  const title = spec.title || type.label;
  const createdAt = item.metadata?.creationTimestamp || '';
  const createdAtMs = Date.parse(createdAt) || 0;
  return {
    id: item.metadata?.name || '',
    key: item.metadata?.name || `notification-${Math.random().toString(36).slice(2)}`,
    typeKey: type.key,
    typeLabel: type.label,
    icon: type.icon,
    title,
    body: compactNotificationBody(text, title, type.key),
    href: normalizeNotificationHref(firstLinkFromHtml(html), window.location.origin, getDesktopWidgetProtocol().siteUrl),
    unread: spec.unread === true,
    dismissed: false,
    createdAt,
    createdAtMs,
    time: formatNotificationTime(createdAt),
    timeTitle: formatNotificationTimeTitle(createdAt)
  };
}

export function groupNotifications(items) {
  const groups = new Map();
  items.forEach((item) => {
    if (!groups.has(item.typeKey)) {
      groups.set(item.typeKey, {
        key: item.typeKey,
        label: item.typeLabel,
        icon: item.icon,
        unreadCount: 0,
        latestAtMs: 0,
        items: []
      });
    }
    const group = groups.get(item.typeKey);
    group.items.push(item);
    group.latestAtMs = Math.max(group.latestAtMs, item.createdAtMs || 0);
    if (item.unread)
      group.unreadCount += 1;
  });
  return Array.from(groups.values()).map((group) => ({
    ...group,
    items: group.items.sort((left, right) => (
      Number(right.unread) - Number(left.unread)
      || (right.createdAtMs || 0) - (left.createdAtMs || 0)
    ))
  })).sort((left, right) => (
    right.unreadCount - left.unreadCount
    || (right.latestAtMs || 0) - (left.latestAtMs || 0)
    || left.label.localeCompare(right.label, 'zh-CN')
  ));
}
