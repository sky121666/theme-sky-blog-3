import { resolveThemeMode, persistThemeMode, applyRootThemeState, runThemeTransition } from '../shared/theme.js';
import { openSearchWidget } from './search.js';
import { runGenieAnimation } from './window.js';
import { cancelWindowMorph } from '../../../../core/motion/continuity.ts';
import { createLogger } from '../shared/debug.js';
import { parseDesktopLayoutPayload, mergeDesktopWidgetLayout } from '../widgets/persistence-read.js';
import { getWidgetCatalogEntry, normalizeWidgetAppearance, normalizeWidgetInstance } from '../widgets/catalog-core.js';
import { ensureWidgetRendererRuntime, renderWidgetBodyWithHost, renderWidgetLoadingMarkup, retryBangumiWidgetDataWithHost, retryRandomTagsWidgetDataWithHost, retryFinderWidgetDataWithHost } from '../widgets/render-runtime.js';
import { disposeLatestPostsSources } from '../widgets/latest-posts-runtime.js';
import { ensureDesktopWidgetData } from '../widgets/data-loader.js';
import { registerDock } from './dock.js';
import { openLazyPanel } from '../../../lazy-panels/loader.ts';
import { applyMenubarForegroundFromBody } from './settings-model/color-controls.js';
import { enhanceDoubanShowcaseWidgets } from '../../../../widgets/plugin/douban-showcase/runtime.js';
import { withRequestDeadline } from '../../../../shared/request-deadline.js';
import { classifyLinkClick } from '../../../../shared/navigation-link-policy.js';
import { isNavigationReady, navigate, SKY_VISIT_READY_EVENT, SKY_VISIT_START_EVENT } from '../../../../core/navigation/client.js';
import { isExcludedNavigationPath } from '../../../../core/navigation/policy.ts';
import { computeAnchoredPosition, createHoverDelayGroup, isPointerInsideSafeTriangle, openOverlay } from '../../../../core/overlay/index.ts';
import { registerNcmMenubarPlayer } from './ncm-menubar-player.js';
import { createFlipReorderController } from '../../../../core/motion/flip-reorder.ts';
const { log: wmLog } = createLogger('window');
const HEADER_MOBILE_BREAKPOINT = 640;
const MENUBAR_RUNTIME_SYNC_EVENT = 'theme:menubar-settings-change';
const LOCAL_NOTIFICATION_WIDGETS = new Set(['system.clock', 'system.calendar', 'system.weather']);
const HEADER_TIME_PRESETS = new Set(['time-only', 'time-seconds', 'date-time', 'weekday-date-time', 'month-day-weekday-time']);
function parseBooleanData(value, fallback = false) {
  if (value === 'true')
    return true; if (value === 'false')
    return false; return fallback;
}
function normalizeHourCycle(value) { return String(value) === '24' ? '24' : '12'; }
function normalizeTimePreset(value, fallback = 'time-only') { return HEADER_TIME_PRESETS.has(value) ? value : fallback; }
function formatDayPeriod(hours) { return hours < 12 ? '上午' : '下午'; }
function formatHeaderTime(date, preset, hourCycle) {
  const now = date instanceof Date ? date : new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const is24Hour = hourCycle === '24';
  const rawHours = now.getHours();
  const hourNumber = is24Hour ? rawHours : (rawHours % 12 || 12);
  const hourText = is24Hour ? String(hourNumber).padStart(2, '0') : String(hourNumber);
  const dayPeriod = is24Hour ? '' : `${formatDayPeriod(rawHours)} `;
  const timeText = `${dayPeriod}${hourText}:${minutes}`;
  const timeWithSecondsText = `${timeText}:${seconds}`;
  const dateText = `${month}月${day}日`;
  switch (preset) {
    case 'time-seconds': return timeWithSecondsText;
    case 'date-time':
      return `${dateText} ${timeText}`;
    case 'weekday-date-time':
      return `${weekday} ${dateText} ${timeText}`;
    case 'month-day-weekday-time':
      return `${dateText} ${weekday} ${timeText}`;
    case 'time-only':
    default: return timeText;
  }
}
function getDesktopWidgetProtocol() { return window.__THEME_DESKTOP_PROTOCOL__?.widgets || window.__THEME_WIDGETS__ || {}; }
function normalizeWeatherCityName(value) { return String(value || '').trim(); }
function notificationWeatherEntryKey(cityName) { return normalizeWeatherCityName(cityName).toLowerCase(); }
const NOTIFICATION_PAGE_SIZE = 50;
const NOTIFICATION_GROUP_PAGE_SIZE = 10;
const NOTIFICATION_REQUEST_TIMEOUT_MS = 10000;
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
function firstLinkFromHtml(value = '') { const template = document.createElement('template'); template.innerHTML = String(value || ''); return template.content.querySelector('a[href]')?.getAttribute('href') || ''; }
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
function isJsonResponse(response) { return (response.headers.get('content-type') || '').toLowerCase().includes('json'); }
async function fetchNotificationWithTimeout(input, init = {}, timeoutMs = NOTIFICATION_REQUEST_TIMEOUT_MS) {
  return withRequestDeadline(async (signal) => {
    const response = await fetch(input, { ...init, signal });
    const body = await response.text();
    return { response, body };
  }, { signal: init.signal, timeoutMs });
}
function assertNotificationMutationResponse(response) {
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
async function resolveCurrentUsername(signal) {
  const { response, body } = await fetchNotificationWithTimeout(new URL(USER_ENDPOINT, window.location.origin), { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal });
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
function buildMarkNotificationReadUrl(username, notificationName) {
  const path = NOTIFICATION_MARK_READ_ENDPOINT.replace('{username}', encodeURIComponent(username)).replace('{name}', encodeURIComponent(notificationName));
  return new URL(path, window.location.origin);
}
function buildDeleteNotificationUrl(username, notificationName) {
  const path = NOTIFICATION_DELETE_ENDPOINT.replace('{username}', encodeURIComponent(username)).replace('{name}', encodeURIComponent(notificationName));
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
function normalizeNotification(item = {}) {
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
    typeKey: type.key, typeLabel: type.label, icon: type.icon, title, body: compactNotificationBody(text, title, type.key), href: normalizeNotificationHref(firstLinkFromHtml(html), window.location.origin, getDesktopWidgetProtocol().siteUrl), unread: spec.unread === true, dismissed: false, createdAt, createdAtMs, time: formatNotificationTime(createdAt), timeTitle: formatNotificationTimeTitle(createdAt)
  };
}
function groupNotifications(items) {
  const groups = new Map();
  items.forEach((item) => {
    if (!groups.has(item.typeKey)) {
      groups.set(item.typeKey, {
        key: item.typeKey, label: item.typeLabel, icon: item.icon, unreadCount: 0, latestAtMs: 0,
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
    ...group, items: group.items.sort((left, right) => (Number(right.unread) - Number(left.unread)
      || (right.createdAtMs || 0) - (left.createdAtMs || 0)))
  })).sort((left, right) => (right.unreadCount - left.unreadCount
    || (right.latestAtMs || 0) - (left.latestAtMs || 0)
    || left.label.localeCompare(right.label, 'zh-CN')));
}
function normalizeNotificationCenterWidgets(widgets = []) {
  return widgets.filter((widget) => !widget.hidden && widget.surface === 'notification-center').sort((left, right) => (left.order || 0) - (right.order || 0))
    .map((widget, index) => normalizeWidgetInstance(widget, index));
}
function resolveNotificationWidgets(sourceWidgets = null) {
  if (Array.isArray(sourceWidgets)) {
    return normalizeNotificationCenterWidgets(sourceWidgets);
  }
  const protocol = getDesktopWidgetProtocol();
  const layout = parseDesktopLayoutPayload(protocol.serverLayoutJson, protocol.layoutVersion || 'v1', 'server');
  const widgets = layout ? mergeDesktopWidgetLayout([], layout) : [];
  return normalizeNotificationCenterWidgets(widgets);
}
function focusMenuItem(item) {
  if (!item) return;
  item.focus({ preventScroll: true });
  item.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

function menuPressPoint(event) {
  return event?.detail > 0 ? { x: event.clientX, y: event.clientY } : null;
}

// Alpine runs this effect after removing hidden, before the first paint. A reversing
// transition can still scale the painted rect, so use layout dimensions throughout.
function positionMenuPanel(panel, trigger, point, desktop) {
  const rect = trigger.getBoundingClientRect();
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  if (!width || !height) return;
  panel.scrollTop = 0;
  let left = panel.offsetLeft;
  let top = panel.offsetTop;
  if (desktop) {
    const group = panel.offsetParent.getBoundingClientRect();
    const anchored = computeAnchoredPosition({
      triggerRect: rect,
      floatingSize: { width, height },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      preferredPlacement: 'bottom-start', offsetPx: 4, marginPx: 8
    });
    left = anchored.x;
    top += group.top;
    panel.style.left = `${left - group.left}px`;
  }
  const hit = point && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;
  const x = hit ? point.x : rect.left + rect.width / 2;
  const y = hit ? point.y : rect.top + rect.height / 2;
  panel.style.setProperty('--popover-origin', `${x - left}px ${y - top}px`);
}

// Alpine merges the data stack into a fresh proxy for every event handler and
// every Alpine.$data() call, so a component can never be keyed by identity.
// Track one stable token per menu element and keep only its newest proxy.
function createMenubarEnvironmentGuard() {
  const members = new Map();
  let win = null;
  const abort = () => {
    for (const member of [...members.values()])
      member.abortMenubarInteraction?.();
  };
  const release = () => {
    if (!win)
      return;
    win.removeEventListener?.('blur', abort);
    win.removeEventListener?.('pagehide', abort);
    document.removeEventListener?.('pointercancel', abort);
    win = null;
  };
  return {
    arm(token, member) {
      members.set(token, member);
      if (win)
        return;
      win = window;
      win.addEventListener?.('blur', abort);
      win.addEventListener?.('pagehide', abort);
      document.addEventListener?.('pointercancel', abort);
    },
    disarm(token) {
      if (!members.delete(token) || members.size)
        return;
      release();
    }
  };
}

export function registerWindowManager(Alpine) {
  const menubarHoverGroup = createHoverDelayGroup({ openDelayMs: 90, warmWindowMs: 320 });
  const menubarEnvironmentGuard = createMenubarEnvironmentGuard();
  Alpine.store('theme', {
    mode: 'system', isDark: false, init() {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      this.mediaQuery.addEventListener('change', () => {
        if (this.mode === 'system') {
          this.applyTheme();
        }
      });
      this.refresh();
      window.addEventListener('pageshow', () => { this.refresh(); });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.refresh();
        }
      });
      document.addEventListener(SKY_VISIT_READY_EVENT, () => { this.refresh(); });
    }, setMode(newMode) {
      this.mode = persistThemeMode(newMode);
      runThemeTransition(() => {
        this.applyTheme();
      });
    }, refresh() { this.mode = resolveThemeMode(); this.applyTheme(); }, applyTheme() { this.isDark = applyRootThemeState(this.mode, this.mediaQuery); }
  });
  registerNcmMenubarPlayer(Alpine);
  Alpine.data('desktopMenu', () => {
    // One token per menu element: it outlives every merged proxy Alpine builds
    // for this element, so arm/disarm always balance and a replaced proxy can
    // unload without the previous instance detaching the environment guard.
    const guardToken = {};
    return {
      open: false,
      instantMenu: false,
      menuPoint: null,
      hoverOpened: false,
      focusGeneration: 0,
      typeahead: '',
      typeaheadAt: 0,
      _overlayHandle: null,
      _hoverOpenTimer: null,
      _safeLeaveTimer: null,
      _lastPointer: null,
      _lastPointerAt: 0,
      // A click can bind Alpine's $el to the trigger or a link inside the panel.
      menuItems() {
        return Array.from(this.$root.querySelectorAll('.menubar-dropdown-item')).filter((item) => (item.getAttribute('aria-disabled') !== 'true' && item.getClientRects().length > 0));
      },
      positionMenu(panel) {
        positionMenuPanel(panel, this.$refs.trigger, this.menuPoint, true);
      },
      clearMenuTimers() {
        if (this._hoverOpenTimer) {
          window.clearTimeout(this._hoverOpenTimer);
          this._hoverOpenTimer = null;
        }
        if (this._safeLeaveTimer) {
          window.clearTimeout(this._safeLeaveTimer);
          this._safeLeaveTimer = null;
        }
      },
      openMenu({ focus = '', roaming = false, point = null } = {}) {
        this.clearMenuTimers();
        const wasOpen = this.open;
        if (!wasOpen) {
          this.instantMenu = roaming;
          this.menuPoint = point;
        }
        const generation = ++this.focusGeneration;
        const siblings = this.$root.parentElement?.querySelectorAll('.menubar-menu-group') || [];
        for (const group of siblings) {
          if (group !== this.$root)
            Alpine.$data(group)?.closeMenu({ immediate: true });
        }
        this.open = true;
        if (!wasOpen) {
          menubarHoverGroup.notifyOpened();
        }
        if (!this._overlayHandle?.isOpen?.()) {
          this._overlayHandle = openOverlay({
            id: 'desktop-menu',
            triggerEl: this.$refs.trigger || null,
            restoreFocus: true,
            onClose: () => {
              if (this.open)
                this.closeMenu({ restoreFocus: false });
            }
          });
        }
        this.syncMenubarLifecycle();
        if (!focus)
          return;
        this.hoverOpened = false;
        this.$nextTick(() => {
          if (!this.open || generation !== this.focusGeneration)
            return;
          const items = this.menuItems();
          focusMenuItem(focus === 'last' ? items.at(-1) : items[0]);
        });
      },
      closeMenu({ restoreFocus = false, immediate = false } = {}) {
        this.clearMenuTimers();
        const wasOpen = this.open;
        if (wasOpen || immediate) this.instantMenu = immediate;
        this.focusGeneration += 1;
        this.open = false;
        this.hoverOpened = false;
        this.typeahead = '';
        const handle = this._overlayHandle;
        this._overlayHandle = null;
        handle?.close({ restoreFocus: false });
        if (wasOpen) {
          menubarHoverGroup.notifyClosed();
        }
        if (restoreFocus)
          this.$refs.trigger?.focus({ preventScroll: true });
        else if (wasOpen && document.activeElement !== this.$refs.trigger && this.$root.contains(document.activeElement))
          document.activeElement.blur();
        this.syncMenubarLifecycle();
      },
      syncMenubarLifecycle() {
        if (this.open || this._hoverOpenTimer)
          menubarEnvironmentGuard.arm(guardToken, this);
        else
          menubarEnvironmentGuard.disarm(guardToken);
      },
      abortMenubarInteraction() {
        this.closeMenu({ immediate: this.open });
      },
      destroy() { this.closeMenu({ immediate: true }); },
      openOnHover(event) {
        if (event.pointerType !== 'mouse' || !window.matchMedia?.('(hover: hover) and (pointer: fine)').matches)
          return;
        if (typeof event.clientX === 'number' && typeof event.clientY === 'number') {
          this._lastPointer = { x: event.clientX, y: event.clientY };
          this._lastPointerAt = Date.now();
        }
        if (this._safeLeaveTimer) {
          window.clearTimeout(this._safeLeaveTimer);
          this._safeLeaveTimer = null;
        }
        if (event.buttons > 0) {
          if (this._hoverOpenTimer) {
            window.clearTimeout(this._hoverOpenTimer);
            this._hoverOpenTimer = null;
          }
          this.syncMenubarLifecycle();
          return;
        }
        if (!this.$refs.trigger || this.open)
          return;
        const delay = menubarHoverGroup.resolveDelay();
        if (delay <= 0) {
          this.hoverOpened = true;
          this.openMenu({ roaming: true, point: this._lastPointer });
          return;
        }
        if (this._hoverOpenTimer) {
          window.clearTimeout(this._hoverOpenTimer);
        }
        this._hoverOpenTimer = window.setTimeout(() => {
          this._hoverOpenTimer = null;
          if (!this.$refs.trigger || this.open) {
            this.syncMenubarLifecycle();
            return;
          }
          this.hoverOpened = true;
          this.openMenu({ point: this._lastPointer });
        }, delay);
        this.syncMenubarLifecycle();
      },
      closeOnLeave(event) {
        if (this._hoverOpenTimer) {
          window.clearTimeout(this._hoverOpenTimer);
          this._hoverOpenTimer = null;
        }
        this.syncMenubarLifecycle();
        if (this.$root.contains(document.activeElement))
          return;
        const panel = this.$root.querySelector?.('.menubar-dropdown') || null;
        if (this.open && this._lastPointer && typeof event?.clientX === 'number' && typeof event?.clientY === 'number' && panel?.getBoundingClientRect) {
          const rect = panel.getBoundingClientRect();
          const curr = { x: event.clientX, y: event.clientY };
          const insideSafe = isPointerInsideSafeTriangle(this._lastPointer, curr, rect, Date.now() - this._lastPointerAt, 180);
          this._lastPointer = curr;
          this._lastPointerAt = Date.now();
          if (insideSafe) {
            if (this._safeLeaveTimer)
              window.clearTimeout(this._safeLeaveTimer);
            this._safeLeaveTimer = window.setTimeout(() => {
              this._safeLeaveTimer = null;
              if (this.open && !this.$root.matches?.(':hover') && !this.$root.contains(document.activeElement)) {
                this.closeMenu();
              }
            }, 180);
            return;
          }
        }
        this.closeMenu();
      }, toggleMenu(event) {
        if (this.open && this.hoverOpened && event.detail > 0) {
          this.hoverOpened = false;
          return;
        }
        this.hoverOpened = false;
        if (this.open)
          this.closeMenu({ restoreFocus: true });
        else
          this.openMenu({ focus: event.detail === 0 ? 'first' : '', point: menuPressPoint(event) });
      }, moveToSiblingMenu(direction) {
        const groups = Array.from(this.$root.parentElement.querySelectorAll('.menubar-menu-group'));
        const index = groups.indexOf(this.$root);
        if (index < 0 || groups.length < 2)
          return;
        const nextGroup = groups[(index + direction + groups.length) % groups.length];
        const trigger = nextGroup.querySelector('.menubar-item--desktop');
        this.closeMenu({ immediate: true });
        trigger?.focus({ preventScroll: true });
        const nextMenu = Alpine.$data(nextGroup);
        if (nextMenu?.$refs?.trigger)
          nextMenu.openMenu({ focus: 'first', roaming: true });
      }, handleMenuKeydown(event) {
        if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing)
          return;
        const key = event.key;
        if (key === 'Escape') {
          if (!this.open)
            return;
          event.preventDefault();
          event.stopPropagation();
          this.closeMenu({ restoreFocus: true });
          return;
        }
        if (key === 'Tab') {
          if (this.open)
            this.closeMenu({ restoreFocus: true });
          return;
        }
        if (key === 'ArrowRight' || key === 'ArrowLeft') {
          event.preventDefault();
          this.moveToSiblingMenu(key === 'ArrowRight' ? 1 : -1);
          return;
        }
        if (!this.$refs.trigger)
          return;
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
          event.preventDefault();
          if (!this.open || document.activeElement === this.$refs.trigger) {
            this.openMenu({ focus: key === 'ArrowUp' || key === 'End' ? 'last' : 'first' });
            return;
          }
          const items = this.menuItems();
          if (!items.length)
            return;
          const index = items.indexOf(document.activeElement);
          const nextIndex = key === 'Home' ? 0 : key === 'End' ? items.length - 1
            : (index + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          focusMenuItem(items[nextIndex]);
          return;
        }
        if (this.open && key.length === 1 && key.trim()) {
          const now = Date.now();
          this.typeahead = now - this.typeaheadAt < 600 ? this.typeahead + key.toLocaleLowerCase() : key.toLocaleLowerCase();
          this.typeaheadAt = now;
          const items = this.menuItems();
          const index = items.indexOf(document.activeElement);
          const ordered = items.slice(index + 1).concat(items.slice(0, index + 1));
          const query = Array.from(this.typeahead).every((letter) => letter === this.typeahead[0])
            ? this.typeahead[0] : this.typeahead;
          const match = ordered.find((item) => item.textContent.trim().toLocaleLowerCase().startsWith(query));
          if (match) {
            event.preventDefault();
            focusMenuItem(match);
          }
        }
      }
    };
  });
  Alpine.data('menuBar', () => ({
    timeStr: '', appName: '', themeSettingEnabled: true, searchAvailable: false, searchEnabled: true, authEnabled: true, loginLabel: '登录', mobileMenuAvailable: false, mobileMenuEnabled: true,
    instantMobileMenu: false, mobileMenuPoint: null, mobileFocusGeneration: 0,
    mobileMenuOpen: false, timeEnabled: true, timeDesktopPreset: 'month-day-weekday-time', timeMobilePreset: 'time-only', timeHourCycle: '12', notificationCenterTitle: '通知中心', notificationCenterGuestTitle: '小组件',
    notificationCenterDefaultOpen: false, notificationCenterDefaultOpenConsumed: false, notificationCenterAuthenticated: false, notificationCenterAuthResolved: false, notificationCenterOpen: false, notificationCenterVisible: false,
    notificationCenterAnimating: false, notificationCenterMotionPhase: 'idle', notificationMotionToken: 0, notificationMotion: null, notificationMotionPromise: null, notificationStatus: 'idle', notificationStatusText: '', notificationActionMessage: '',
    notificationActionMessageTimer: null, notificationLoading: false, notificationLoadingStatusTimer: null, notificationLoaded: false, notificationController: null, notificationMoreController: null, notificationUsername: '',
    notificationItems: [], notificationGroups: [], notificationExpandedGroupKey: '', notificationGroupDisplayLimits: {}, notificationGroupMenuKey: '', notificationGroupConfirmKey: '', notificationGroupActionBusyKey: '',
    notificationLoadedCount: 0, notificationHasMore: false, notificationNextPage: 2, notificationLoadingMore: false, notificationLoadMoreError: '', notificationUnreadCount: 0, notificationTotalCount: 0, notificationShowRead: false,
    notificationFilterSwitching: false, notificationFilterMotionToken: 0, notificationGroupMotionToken: 0, notificationMarkingAllRead: false, notificationOpenGeneration: 0, notificationOpenScrollPending: false,
    notificationCenterRestoreFocusEl: null, notificationNavigationClosePromise: null, notificationWidgets: [], draggingWidgetKey: null, notificationWidgetDraftWidgets: null, notificationWidgetRenderers: {},
    notificationWidgetRendererPromises: {}, notificationWidgetRenderVersions: {}, notificationWidgetRendererErrors: {}, notificationWidgetHtmlCache: new Map(), notificationWidgetRenderTick: 0, notificationCalendarDayKey: '',
    notificationWidgetDataStatus: 'idle', notificationWidgetDataPromise: null, notificationWidgetDataController: null, notificationWidgetEnhanceScheduled: false, notificationWidgetEnhanceRafId: 0, notificationWidgetDropPreview: {
      active: false, top: 0, left: 0, width: 0, height: 0
    }, notificationWeatherRuntimePromise: null, notificationWeatherDefaults: null, notificationWeatherRefreshTimer: null, notificationWeatherRequestId: 0,
    notificationWeatherRequestTargets: '', notificationWidgetsDisposed: false, notificationWeatherState: { loading: false, error: '', data: null, entries: {} }, init() {
      const dataset = this.$el?.dataset || {};
      applyMenubarForegroundFromBody();
      this.appName = dataset.siteTitle || '';
      this.themeSettingEnabled = parseBooleanData(dataset.themeSettingEnabled, true);
      this.searchAvailable = parseBooleanData(dataset.searchAvailable, false);
      this.searchEnabled = parseBooleanData(dataset.searchEnabled, true);
      this.authEnabled = parseBooleanData(dataset.authEnabled, true);
      this.loginLabel = String(dataset.loginLabel || '').trim() || '登录';
      this.mobileMenuAvailable = parseBooleanData(dataset.hasMenu, false);
      this.mobileMenuEnabled = parseBooleanData(dataset.mobileMenuEnabled, true);
      this.timeEnabled = parseBooleanData(dataset.timeEnabled, true);
      this.timeDesktopPreset = normalizeTimePreset(dataset.timeDesktopPreset, 'month-day-weekday-time');
      this.timeMobilePreset = normalizeTimePreset(dataset.timeMobilePreset, 'time-only');
      this.timeHourCycle = normalizeHourCycle(dataset.timeHourCycle);
      this.notificationCenterTitle = String(dataset.notificationCenterTitle || '').trim() || '通知中心';
      this.notificationCenterGuestTitle = String(dataset.notificationCenterGuestTitle || '').trim() || '小组件';
      this.notificationCenterDefaultOpen = parseBooleanData(dataset.notificationCenterDefaultOpen, false);
      this.notificationCenterAuthenticated = parseBooleanData(dataset.notificationCenterAuthenticated, false);
      this.notificationCenterAuthResolved = true;
      this.notificationWidgetDataStatus = getDesktopWidgetProtocol().sources?.hydrated === true ? 'ready' : 'idle';
      let timer, deadline, pageHidden = false;
      const syncClock = this.syncClock = (event) => {
        if (event)
          pageHidden = event.type === 'pagehide';
        const visible = !pageHidden && !this.notificationWidgetsDisposed && document.visibilityState === 'visible';
        const next = visible && this.tick();
        if (timer !== undefined) {
          if (next === deadline)
            return;
          window.clearTimeout(timer);
          timer = undefined;
        }
        if (!next)
          return;
        deadline = next;
        const id = timer = window.setTimeout(() => {
          if (timer !== id)
            return;
          timer = undefined;
          syncClock();
        }, Math.max(0, next - Date.now()));
      };
      window.addEventListener('pagehide', syncClock);
      window.addEventListener('pageshow', syncClock);
      syncClock();
      this.syncNotificationWidgets();
      this.handleResize = () => {
        syncClock();
        if (window.innerWidth > HEADER_MOBILE_BREAKPOINT) {
          this.closeMobileMenu({ immediate: true });
        }
      };
      this.handleVisitStart = () => this.dismissMenus();
      this.handlePjaxReady = () => {
        this.closeMobileMenu({ immediate: true });
        if (getDesktopWidgetProtocol().sources?.hydrated === true) {
          this.notificationWidgetDataStatus = 'ready';
        }
        this.syncNotificationWidgets();
        syncClock();
      };
      this.handleWidgetVisibilityChange = () => {
        syncClock();
        if (document.visibilityState !== 'visible')
          return;
        if (this.notificationCenterVisible)
          this.scheduleNotificationWidgetEnhancement();
      };
      this.handleMenubarClose = () => { this.dismissMenus(); this.closeNotificationCenter(); };
      this.handleNotificationWidgetsChange = (event) => {
        const beforeRects = this.captureNotificationWidgetRects();
        this.notificationWidgetHtmlCache.clear();
        this.notificationWidgetRenderTick += 1;
        this.notificationWeatherDefaults = event.detail?.modules?.weather || null;
        if (getDesktopWidgetProtocol().sources?.hydrated === true) {
          this.notificationWidgetDataStatus = 'ready';
        }
        this.syncNotificationWidgets(event.detail?.widgets, { beforeRects });
      };
      this.handleNotificationCenterOpen = () => { this.openNotificationCenter(); };
      this.handleMenubarSettingsChange = (event) => {
        const detail = event.detail || {};
        applyMenubarForegroundFromBody();
        this.appName = String(detail.appName || '').trim();
        this.themeSettingEnabled = detail.themeSettingEnabled !== false;
        this.searchEnabled = detail.searchEnabled !== false;
        this.authEnabled = detail.authEnabled !== false;
        this.loginLabel = String(detail.loginLabel || '').trim() || '登录';
        this.mobileMenuEnabled = detail.mobileMenuEnabled !== false;
        this.timeEnabled = detail.timeEnabled !== false;
        this.timeDesktopPreset = normalizeTimePreset(detail.timeDesktopPreset, this.timeDesktopPreset);
        this.timeMobilePreset = normalizeTimePreset(detail.timeMobilePreset, this.timeMobilePreset);
        this.timeHourCycle = normalizeHourCycle(detail.timeHourCycle);
        this.notificationCenterTitle = String(detail.notificationCenterTitle || '').trim() || '通知中心';
        this.notificationCenterGuestTitle = String(detail.notificationCenterGuestTitle || '').trim() || '小组件';
        this.notificationCenterDefaultOpen = detail.notificationCenterDefaultOpen === true;
        if (!this.mobileMenuEnabled) {
          this.closeMobileMenu({ immediate: true });
        }
        syncClock();
      };
      this.handleNotificationDropState = (event) => {
        const active = event.detail?.active === true;
        this.notificationWidgetDropPreview = {
          active,
          top: Number.isFinite(Number(event.detail?.top)) ? Number(event.detail.top) : 0, left: Number.isFinite(Number(event.detail?.left)) ? Number(event.detail.left) : 0,
          width: Number.isFinite(Number(event.detail?.width)) ? Number(event.detail.width) : 0, height: Number.isFinite(Number(event.detail?.height)) ? Number(event.detail.height) : 0
        };
        this.notificationMotion?.setDropActive(this.$refs.notificationCenterPanel, active);
      };
      this.handleWidgetDragState = (event) => { const active = event.detail?.active === true; this.draggingWidgetKey = active ? event.detail?.key || null : null; };
      this.handleEscape = (event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          this.closeMobileMenu({ restoreFocus: true });
          if (this.notificationGroupMenuKey) {
            this.closeNotificationGroupMenu();
            return;
          }
          this.closeNotificationCenter();
        }
      };
      this.handleNotificationWidgetDragStart = (event) => { this.draggingWidgetKey = event.detail?.widget?.key; };
      this.handleNotificationWidgetDragEnd = () => { this.draggingWidgetKey = null; };
      window.addEventListener('resize', this.handleResize);
      document.addEventListener(SKY_VISIT_START_EVENT, this.handleVisitStart);
      document.addEventListener(SKY_VISIT_READY_EVENT, this.handlePjaxReady);
      document.addEventListener('visibilitychange', this.handleWidgetVisibilityChange);
      window.addEventListener('theme-menubar-close', this.handleMenubarClose);
      window.addEventListener('theme-notification-widgets-change', this.handleNotificationWidgetsChange);
      window.addEventListener('theme-notification-center-open', this.handleNotificationCenterOpen);
      window.addEventListener(MENUBAR_RUNTIME_SYNC_EVENT, this.handleMenubarSettingsChange);
      window.addEventListener('theme-notification-widget-drop-state', this.handleNotificationDropState);
      window.addEventListener('theme-notification-widget-drag-start', this.handleNotificationWidgetDragStart);
      window.addEventListener('theme-notification-widget-drag-end', this.handleNotificationWidgetDragEnd);
      window.addEventListener('theme-widget-drag-state', this.handleWidgetDragState);
      window.addEventListener('keydown', this.handleEscape);
      this.$nextTick(() => {
        if (this.notificationWidgetsDisposed || !this.notificationCenterDefaultOpen || this.notificationCenterDefaultOpenConsumed)
          return;
        this.notificationCenterDefaultOpenConsumed = true;
        void this.openNotificationCenter({ defaultOpen: true });
      });
    }, destroy() {
      this.closeMobileMenu({ immediate: true });
      this.notificationWidgetsDisposed = true;
      this.notificationMotionToken += 1;
      this.notificationCenterOpen = false;
      this.notificationCenterVisible = false;
      this.notificationCenterAnimating = false;
      this.notificationCenterMotionPhase = 'idle';
      this.notificationCenterRestoreFocusEl = null;
      this._notificationOverlayHandle?.close({ restoreFocus: false });
      this._notificationOverlayHandle = null;
      this.notificationMotionPromise = null;
      this.notificationWeatherRequestId += 1;
      disposeLatestPostsSources({ widgetRenderVersions: this.notificationWidgetRenderVersions });
      this.notificationOpenGeneration += 1;
      window.removeEventListener('resize', this.handleResize);
      document.removeEventListener(SKY_VISIT_START_EVENT, this.handleVisitStart);
      document.removeEventListener(SKY_VISIT_READY_EVENT, this.handlePjaxReady);
      document.removeEventListener('visibilitychange', this.handleWidgetVisibilityChange);
      window.removeEventListener('theme-menubar-close', this.handleMenubarClose);
      window.removeEventListener('theme-notification-widgets-change', this.handleNotificationWidgetsChange);
      window.removeEventListener('theme-notification-center-open', this.handleNotificationCenterOpen);
      window.removeEventListener(MENUBAR_RUNTIME_SYNC_EVENT, this.handleMenubarSettingsChange);
      window.removeEventListener('theme-notification-widget-drop-state', this.handleNotificationDropState);
      window.removeEventListener('theme-notification-widget-drag-start', this.handleNotificationWidgetDragStart);
      window.removeEventListener('theme-notification-widget-drag-end', this.handleNotificationWidgetDragEnd);
      window.removeEventListener('theme-widget-drag-state', this.handleWidgetDragState);
      window.removeEventListener('keydown', this.handleEscape);
      window.removeEventListener('pagehide', this.syncClock);
      window.removeEventListener('pageshow', this.syncClock);
      this.syncClock?.();
      if (this.notificationWidgetEnhanceRafId) {
        window.cancelAnimationFrame(this.notificationWidgetEnhanceRafId);
      }
      if (this.notificationActionMessageTimer) {
        window.clearTimeout(this.notificationActionMessageTimer);
      }
      if (this.notificationWeatherRefreshTimer) {
        window.clearTimeout(this.notificationWeatherRefreshTimer);
      }
      this.notificationController?.abort();
      this.notificationMoreController?.abort();
      this.notificationWidgetDataController?.abort();
      this.notificationMotion?.destroy?.();
      this.notificationMotion = null;
      document.body.classList.remove('notification-center-open');
    },
    dismissMenus() {
      for (const group of this.$root?.querySelectorAll('.menubar-menu-group') || [])
        Alpine.$data(group)?.closeMenu({ immediate: true });
      menubarHoverGroup.reset();
      this.closeMobileMenu({ immediate: true });
    },
    openSearch() {
      if (!this.searchEnabled || typeof window.SearchWidget?.open !== 'function')
        return false;
      this.dismissMenus();
      void this.closeNotificationCenter({ restoreFocus: false });
      return openSearchWidget();
    }, positionMobileMenu(panel) {
      positionMenuPanel(panel, this.$refs.mobileMenuTrigger, this.mobileMenuPoint, false);
    }, toggleMobileMenu(event) {
      if (!this.mobileMenuEnabled)
        return;
      if (this.mobileMenuOpen) {
        this.closeMobileMenu({ restoreFocus: true });
        return;
      }
      void this.closeNotificationCenter({ restoreFocus: false });
      this.instantMobileMenu = false;
      this.mobileMenuPoint = menuPressPoint(event);
      this.mobileMenuOpen = true;
      if (event?.detail !== 0) return;
      const generation = ++this.mobileFocusGeneration;
      this.$nextTick(() => {
        const panel = this.$refs.mobileMenuPanel;
        if (this.mobileMenuOpen && generation === this.mobileFocusGeneration && panel)
          focusMenuItem(panel.querySelector('a[href]'));
      });
    }, closeMobileMenu({ restoreFocus = false, immediate = false } = {}) {
      if (this.mobileMenuOpen || immediate) this.instantMobileMenu = immediate;
      if (!this.mobileMenuOpen) return;
      this.mobileFocusGeneration++;
      this.mobileMenuOpen = false;
      if (!this.$refs.mobileMenuPanel?.contains(document.activeElement)) return;
      if (restoreFocus)
        this.$refs.mobileMenuTrigger?.focus({ preventScroll: true });
      else
        document.activeElement.blur();
    },
    handleMobileMenuKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeMobileMenu({ restoreFocus: true });
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
        return;
      const items = Array.from(this.$refs.mobileMenuPanel?.querySelectorAll('a[href]') || []).filter((item) => item.getClientRects().length > 0);
      if (!items.length)
        return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      focusMenuItem(items[nextIndex]);
    }, toggleNotificationCenter() {
      if (this.notificationCenterOpen) {
        void this.closeNotificationCenter();
        return;
      }
      void this.openNotificationCenter();
    }, resetNotificationCollection() {
      this.notificationMoreController?.abort();
      this.notificationItems = [];
      this.notificationGroups = [];
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationLoadedCount = 0;
      this.notificationHasMore = false;
      this.notificationNextPage = 2;
      this.notificationLoadingMore = false;
      this.notificationLoadMoreError = '';
      this.notificationUnreadCount = 0;
      this.notificationTotalCount = 0;
    },
    loadNotificationPanel() {
      return openLazyPanel('notification-center');
    },
    loadNotificationMotion() {
      return import('./notification-center-motion.js');
    },
    async openNotificationCenter(_options = {}) {
      if (this.notificationWidgetsDisposed) return;
      this.dismissMenus();
      const alreadyOpen = this.notificationCenterOpen && this.notificationCenterVisible;
      this.notificationCenterOpen = true;
      if (alreadyOpen) {
        this.syncNotificationWidgets();
        void this.ensureNotificationWidgetData();
        if (this.notificationCenterAuthenticated) {
          void this.loadNotifications();
        }
        return;
      }
      const activeElement = document.activeElement;
      this.notificationCenterRestoreFocusEl = activeElement && activeElement !== document.body
        && !this.$refs.notificationCenterPanel?.contains(activeElement)
        ? activeElement
        : this.notificationCenterRestoreFocusEl || this.$refs.notificationCenterTrigger || this.$refs.notificationCenterFallbackTrigger || null;
      const token = ++this.notificationMotionToken;
      if (!this.notificationMotion && !this.notificationMotionPromise) {
        this.notificationMotionPromise = this.loadNotificationMotion().catch((error) => {
          wmLog('notification motion unavailable', error?.message);
          this.notificationMotionPromise = null;
          return null;
        });
      }
      const motion = this.notificationMotionPromise;
      try {
        await this.loadNotificationPanel();
      }
      catch (error) {
        if (token !== this.notificationMotionToken) return;
        wmLog('notification panel unavailable', error?.message);
        this.notificationCenterOpen = false;
        this.notificationCenterRestoreFocusEl = null;
        this.notificationCenterAnimating = false;
        this.notificationCenterMotionPhase = 'idle';
        return;
      }
      if (token !== this.notificationMotionToken) return;
      if (motion && !this.notificationMotion) {
        const ready = motion.then((module) => {
          if (module && token === this.notificationMotionToken && !this.notificationMotion) {
            this.notificationMotion = module.createNotificationCenterMotion();
          }
        }).catch((error) => wmLog('notification motion initialization failed', error?.message));
        // Give the parallel import a short head start without blocking on a slow network.
        let timer;
        await Promise.race([ready, new Promise((resolve) => { timer = window.setTimeout(resolve, 50); })]);
        window.clearTimeout(timer);
        if (token !== this.notificationMotionToken) return;
      }
      this.syncNotificationWidgets();
      void this.ensureNotificationWidgetData();
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationOpenScrollPending = true;
      this.notificationCenterVisible = true;
      if (!this._notificationOverlayHandle?.isOpen?.()) {
        this._notificationOverlayHandle = openOverlay({
          id: 'notification-center',
          triggerEl: this.notificationCenterRestoreFocusEl || null,
          panelEl: this.$refs.notificationCenterPanel || null,
          restoreFocus: false,
          onClose: () => {
            if (this.notificationCenterOpen || this.notificationCenterVisible) {
              void this.closeNotificationCenter({ restoreFocus: true });
            }
          }
        });
      }
      this.scheduleNotificationWeatherRefresh();
      this.notificationCenterAnimating = true;
      this.notificationCenterMotionPhase = 'opening';
      document.body.classList.add('notification-center-open');
      await this.$nextTick();
      if (token !== this.notificationMotionToken || !this.notificationCenterOpen)
        return;
      if (this.$refs.notificationCenterScroll) {
        this.$refs.notificationCenterScroll.scrollTop = 0;
      }
      else if (this.$refs.notificationCenterPanel) {
        this.$refs.notificationCenterPanel.scrollTop = 0;
      }
      this.$refs.notificationCenterClose?.focus?.({ preventScroll: true });
      if (token !== this.notificationMotionToken) return;
      if (this.notificationCenterAuthenticated || !this.notificationCenterAuthResolved) {
        void this.loadNotifications();
      }
      else {
        this.resetNotificationCollection();
        this.notificationLoaded = true;
        this.notificationUsername = '';
        this.setNotificationState('guest', '');
      }
      await this.notificationMotion?.open?.(this.$refs.notificationCenterPanel);
      if (token !== this.notificationMotionToken)
        return;
      this.notificationCenterAnimating = false;
      this.notificationCenterMotionPhase = 'idle';
      const panel = this.$refs.notificationCenterPanel;
      if (panel && !panel.contains(document.activeElement)) {
        // Alpine may reveal x-show on the next frame after reduced motion settles.
        requestAnimationFrame(() => {
          if (token !== this.notificationMotionToken || panel.contains(document.activeElement)) return;
          (this.$refs.notificationCenterClose || panel).focus({ preventScroll: true });
        });
      }
    },
    async closeNotificationCenter({ restoreFocus = true } = {}) {
      if (!this.notificationCenterVisible && !this.notificationCenterOpen)
        return;
      if (!restoreFocus)
        this.notificationCenterRestoreFocusEl = null;
      const token = ++this.notificationMotionToken;
      this.notificationGroupMotionToken += 1;
      this.notificationOpenScrollPending = false;
      this.notificationGroupMenuKey = '';
      this.notificationGroupConfirmKey = '';
      this.notificationCenterOpen = false;
      if (!this.notificationCenterVisible) {
        this.notificationCenterRestoreFocusEl = null;
        return;
      }
      const overlayHandle = this._notificationOverlayHandle;
      this._notificationOverlayHandle = null;
      overlayHandle?.close({ restoreFocus: false });
      this.notificationCenterAnimating = true;
      this.notificationCenterMotionPhase = 'closing';
      await this.$nextTick();
      if (token !== this.notificationMotionToken)
        return;
      await this.notificationMotion?.close?.(this.$refs.notificationCenterPanel);
      if (token !== this.notificationMotionToken)
        return;
      this.notificationCenterVisible = false;
      this.clearNotificationWeatherRefreshTimer();
      this.notificationCenterAnimating = false;
      this.notificationCenterMotionPhase = 'idle';
      if (this.notificationLoadingStatusTimer) {
        window.clearTimeout(this.notificationLoadingStatusTimer);
        this.notificationLoadingStatusTimer = null;
      }
      document.body.classList.remove('notification-center-open');
      const restoreTarget = this.notificationCenterRestoreFocusEl;
      this.notificationCenterRestoreFocusEl = null;
      const activeElement = document.activeElement;
      const panelOwnsFocus = activeElement === document.body
        || this.$refs.notificationCenterPanel?.contains(activeElement);
      if (restoreFocus && panelOwnsFocus && restoreTarget?.isConnected && typeof restoreTarget.focus === 'function') {
        restoreTarget.focus({ preventScroll: true });
      }
    },
    handleNotificationScroll() {
      const scrollEl = this.$refs.notificationCenterScroll; if (this.notificationOpenScrollPending && scrollEl?.scrollTop > 1) {
        this.notificationOpenScrollPending = false;
      }
    }, notificationFocusableElements() {
      const panel = this.$refs.notificationCenterPanel;
      if (!panel)
        return [];
      return Array.from(panel.querySelectorAll(['button:not([disabled])', 'a[href]', '[role="link"][tabindex="0"]', '[role="button"][tabindex="0"]',
        '[tabindex]:not([tabindex="-1"])'].join(','))).filter((element) => (element.getAttribute('aria-hidden') !== 'true'
          && element.getClientRects().length > 0));
    }, handleNotificationFocusTrap(event) {
      if (event.key !== 'Tab' || !this.notificationCenterVisible)
        return;
      const focusable = this.notificationFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        this.$refs.notificationCenterPanel?.focus?.({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !this.$refs.notificationCenterPanel?.contains(active))) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      else if (!event.shiftKey && (active === last || !this.$refs.notificationCenterPanel?.contains(active))) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    }, setNotificationState(status, text = '') { this.notificationStatus = status; this.notificationStatusText = text; }, setNotificationActionMessage(message = '') {
      this.notificationActionMessage = message;
      if (this.notificationActionMessageTimer) {
        window.clearTimeout(this.notificationActionMessageTimer);
      }
      this.notificationActionMessageTimer = message
        ? window.setTimeout(() => { this.notificationActionMessage = ''; this.notificationActionMessageTimer = null; }, 4500)
        : null;
    }, notificationCenterDisplayTitle() {
      if (!this.notificationCenterAuthResolved || this.notificationCenterAuthenticated) {
        return this.notificationCenterTitle;
      }
      return this.notificationCenterGuestTitle;
    }, notificationVisibleGroups() {
      if (this.notificationExpandedGroupKey) {
        return this.notificationGroups.filter((group) => group.key === this.notificationExpandedGroupKey)
          .filter((group) => this.notificationGroupItems(group).length > 0);
      }
      return this.notificationGroups.filter((group) => this.notificationGroupItems(group).length > 0);
    }, notificationGroupItems(group) {
      return group.items.filter((item) => !item.dismissed && (this.notificationShowRead || item.unread));
    }, notificationExpandedItems(group) { const limit = this.notificationGroupDisplayLimits[group?.key] || NOTIFICATION_GROUP_PAGE_SIZE; return this.notificationGroupItems(group).slice(0, limit); }, notificationGroupRemainingCount(group) {
      return Math.max(0, this.notificationGroupItems(group).length - this.notificationExpandedItems(group).length);
    }, showMoreNotificationGroupItems(group) {
      if (!group?.key)
        return;
      const current = this.notificationGroupDisplayLimits[group.key] || NOTIFICATION_GROUP_PAGE_SIZE;
      this.notificationGroupDisplayLimits = { ...this.notificationGroupDisplayLimits, [group.key]: current + NOTIFICATION_GROUP_PAGE_SIZE };
    },
    notificationGroupUnreadCount(group) { return group?.items?.filter((item) => !item.dismissed && item.unread).length || 0; }, notificationGroupReadCount(group) {
      return group?.items?.filter((item) => !item.dismissed && !item.unread).length || 0;
    }, notificationItemActionLabel(item) { return item?.unread ? '标为已读' : '删除此通知'; }, isNotificationGroupMenuOpen(group) {
      return !!group?.key && this.notificationGroupMenuKey === group.key;
    }, toggleNotificationGroupMenu(group) {
      if (!group?.key)
        return;
      const nextKey = this.notificationGroupMenuKey === group.key ? '' : group.key;
      this.notificationGroupMenuKey = nextKey;
      this.notificationGroupConfirmKey = '';
    }, closeNotificationGroupMenu() { this.notificationGroupMenuKey = ''; this.notificationGroupConfirmKey = ''; }, requestNotificationGroupClear(group) {
      if (!group?.key || this.notificationGroupReadCount(group) <= 0)
        return;
      this.notificationGroupConfirmKey = group.key;
    }, cancelNotificationGroupClear() { this.notificationGroupConfirmKey = ''; }, notificationSummaryText() {
      if (this.notificationTotalCount <= 0 && this.notificationUnreadCount <= 0)
        return '';
      if (this.notificationUnreadCount > 0) {
        return `${this.notificationUnreadCount} 条未读 · ${this.notificationTotalCount} 条通知`;
      }
      return this.notificationShowRead ? `${this.notificationTotalCount} 条通知` : '暂无未读通知';
    }, notificationEmptyText() {
      if (this.notificationLoading || this.notificationStatus === 'loading')
        return '';
      if (!this.notificationLoaded)
        return '';
      if (['unauthenticated', 'unsupported', 'error'].includes(this.notificationStatus))
        return '';
      if (this.notificationVisibleGroups().length > 0)
        return '';
      return this.notificationShowRead ? '暂无通知' : '暂无未读通知';
    },
    async setNotificationReadFilter(showRead = false) {
      const nextValue = showRead === true;
      if (this.notificationShowRead === nextValue)
        return;
      const token = ++this.notificationFilterMotionToken;
      this.notificationGroupMotionToken += 1;
      this.notificationMotion?.prepareFilterSwitch(this.$refs.notificationCenterPanel);
      this.notificationFilterSwitching = true;
      this.notificationShowRead = nextValue;
      this.notificationExpandedGroupKey = '';
      this.notificationGroupDisplayLimits = {};
      this.closeNotificationGroupMenu();
      await this.$nextTick();
      if (token !== this.notificationFilterMotionToken)
        return;
      this.notificationMotion?.finishFilterSwitch(this.$refs.notificationCenterPanel, nextValue ? 'all' : 'unread');
      window.setTimeout(() => {
        if (token === this.notificationFilterMotionToken) {
          this.notificationFilterSwitching = false;
        }
      }, 240);
    }, toggleNotificationReadFilter() { this.setNotificationReadFilter(!this.notificationShowRead); }, isNotificationGroupExpanded(group) { return !!group?.key && this.notificationExpandedGroupKey === group.key; },
    async openNotificationGroup(group) {
      if (!group?.key)
        return;
      if (this.notificationExpandedGroupKey === group.key)
        return;
      const token = ++this.notificationGroupMotionToken;
      this.notificationGroupDisplayLimits = {
        ...this.notificationGroupDisplayLimits, [group.key]: NOTIFICATION_GROUP_PAGE_SIZE
      };
      this.closeNotificationGroupMenu();
      const escapedKey = window.CSS?.escape ? CSS.escape(group.key) : group.key;
      const collapsedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.expandStack(collapsedEl);
      if (token !== this.notificationGroupMotionToken)
        return;
      this.notificationExpandedGroupKey = group.key;
      await this.$nextTick();
      if (token !== this.notificationGroupMotionToken)
        return;
      const expandedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.revealExpandedGroup(expandedEl);
    }, async collapseNotificationGroup() {
      const activeKey = this.notificationExpandedGroupKey;
      if (!activeKey)
        return;
      const token = ++this.notificationGroupMotionToken;
      this.closeNotificationGroupMenu();
      const escapedKey = window.CSS?.escape ? CSS.escape(activeKey) : activeKey;
      const expandedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.collapseExpandedGroup(expandedEl);
      if (token !== this.notificationGroupMotionToken)
        return;
      this.notificationExpandedGroupKey = '';
      const nextLimits = { ...this.notificationGroupDisplayLimits };
      delete nextLimits[activeKey];
      this.notificationGroupDisplayLimits = nextLimits;
      await this.$nextTick();
      if (token !== this.notificationGroupMotionToken)
        return;
      const collapsedEl = this.$refs.notificationCenterPanel?.querySelector(`[data-notification-group-key="${escapedKey}"]`);
      await this.notificationMotion?.revealCollapsedGroup(collapsedEl);
    }, toggleNotificationGroup(group) {
      if (this.isNotificationGroupExpanded(group)) {
        void this.collapseNotificationGroup();
        return;
      }
      void this.openNotificationGroup(group);
    }, syncNotificationGroups() {
      this.notificationGroups = groupNotifications(this.notificationItems.filter((item) => !item.dismissed));
      if (!this.notificationExpandedGroupKey)
        return;
      const activeGroup = this.notificationGroups.find((group) => group.key === this.notificationExpandedGroupKey);
      if (!activeGroup || this.notificationGroupItems(activeGroup).length === 0) {
        this.notificationExpandedGroupKey = '';
        this.closeNotificationGroupMenu();
      }
    }, async loadNotifications({ force = false, animate = false } = {}) {
      if (!this.notificationCenterAuthenticated && this.notificationCenterAuthResolved) {
        this.notificationController?.abort();
        this.notificationLoading = false;
        this.resetNotificationCollection();
        this.notificationLoaded = true;
        this.notificationUsername = '';
        this.setNotificationState('guest', '');
        return;
      }
      if (this.notificationLoading)
        return;
      if (this.notificationLoaded && !force) {
        this.notificationOpenScrollPending = false;
        return;
      }
      this.notificationLoading = true;
      this.notificationMoreController?.abort();
      this.notificationLoadingMore = false;
      this.notificationLoadMoreError = '';
      this.notificationController?.abort();
      this.notificationController = new AbortController();
      if (this.notificationLoadingStatusTimer) {
        window.clearTimeout(this.notificationLoadingStatusTimer);
        this.notificationLoadingStatusTimer = null;
      }
      this.setNotificationState('loading', '');
      this.notificationLoadingStatusTimer = window.setTimeout(() => {
        this.notificationLoadingStatusTimer = null;
        if (this.notificationLoading && this.notificationCenterVisible && this.notificationStatus === 'loading') {
          this.notificationStatusText = '正在加载通知...';
        }
      }, 450);
      try {
        const user = await resolveCurrentUsername(this.notificationController.signal);
        if (user.status === 'unauthenticated') {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unauthenticated', '登录后查看通知');
          return;
        }
        if (user.status === 'unsupported') {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unsupported', '当前 Halo 未开放用户通知接口');
          return;
        }
        if (user.status !== 'authenticated') {
          throw new Error('Unable to resolve current user');
        }
        this.notificationCenterAuthenticated = true;
        this.notificationCenterAuthResolved = true;
        if (this.$el?.dataset) {
          this.$el.dataset.notificationCenterAuthenticated = 'true';
        }
        this.notificationUsername = user.username;
        const requestOptions = { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: this.notificationController.signal };
        const [result, unreadResult] = await Promise.all([fetchNotificationWithTimeout(buildUserNotificationUrl(user.username, { unreadOnly: false, page: 1, pageSize: NOTIFICATION_PAGE_SIZE }), requestOptions),
        fetchNotificationWithTimeout(buildUserNotificationUrl(user.username, { unreadOnly: true, page: 1, pageSize: 1 }), requestOptions).catch(() => null)]);
        const { response, body } = result;
        const { response: unreadResponse, body: unreadBody } = unreadResult || {};
        if (response.status === 401 || response.status === 403 || response.redirected) {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unauthenticated', '登录后查看通知');
          return;
        }
        if (response.status === 404) {
          this.notificationCenterAuthenticated = false;
          this.notificationCenterAuthResolved = true;
          if (this.$el?.dataset) {
            this.$el.dataset.notificationCenterAuthenticated = 'false';
          }
          this.resetNotificationCollection();
          this.notificationLoaded = true;
          this.notificationUsername = '';
          this.setNotificationState('unsupported', '当前 Halo 未开放用户通知接口');
          return;
        }
        if (!response.ok || !isJsonResponse(response)) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = JSON.parse(body);
        const items = Array.isArray(data.items) ? data.items.map(normalizeNotification) : [];
        const parsedTotalCount = Number(data.total);
        const totalCount = Number.isFinite(parsedTotalCount)
          ? Math.max(items.length, parsedTotalCount)
          : items.length;
        let unreadCount = items.filter((item) => item.unread).length;
        if (unreadResponse?.ok && isJsonResponse(unreadResponse)) {
          const unreadData = JSON.parse(unreadBody);
          const parsedUnreadCount = Number(unreadData.total);
          if (Number.isFinite(parsedUnreadCount)) {
            unreadCount = Math.max(0, parsedUnreadCount);
          }
        }
        this.notificationItems = items;
        this.notificationLoadedCount = items.length;
        this.notificationHasMore = items.length < totalCount;
        this.notificationNextPage = 2;
        this.notificationLoadMoreError = '';
        this.syncNotificationGroups();
        this.notificationUnreadCount = unreadCount;
        this.notificationTotalCount = totalCount;
        this.notificationLoaded = true;
        this.setNotificationState(items.length ? 'ready' : 'empty', '');
      }
      catch (error) {
        if (error?.name !== 'AbortError') {
          this.setNotificationState('error', '通知加载失败，稍后重试');
          wmLog('notification center load failed', error?.message || String(error || ''));
        }
      }
      finally {
        if (this.notificationLoadingStatusTimer) {
          window.clearTimeout(this.notificationLoadingStatusTimer);
          this.notificationLoadingStatusTimer = null;
        }
        this.notificationLoading = false;
        if (this.notificationCenterVisible) {
          await this.$nextTick();
          const scrollEl = this.$refs.notificationCenterScroll;
          if (this.notificationOpenScrollPending && (!scrollEl || scrollEl.scrollTop <= 1)) {
            if (scrollEl)
              scrollEl.scrollTop = 0;
            this.notificationOpenScrollPending = false;
          }
          if (animate) {
            this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
          }
        }
      }
    }, async loadMoreNotifications() {
      if (this.notificationLoading
        || this.notificationLoadingMore
        || !this.notificationHasMore
        || !this.notificationUsername)
        return;
      const page = this.notificationNextPage;
      this.notificationLoadingMore = true;
      this.notificationLoadMoreError = '';
      this.notificationMoreController?.abort();
      this.notificationMoreController = new AbortController();
      try {
        const { response, body } = await fetchNotificationWithTimeout(buildUserNotificationUrl(this.notificationUsername, {
          unreadOnly: false, page,
          pageSize: NOTIFICATION_PAGE_SIZE
        }), { credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: this.notificationMoreController.signal });
        if (!response.ok || !isJsonResponse(response)) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = JSON.parse(body);
        const nextItems = Array.isArray(data.items) ? data.items.map(normalizeNotification) : [];
        const mergedItems = new Map(this.notificationItems.map((item) => [item.key, item]));
        nextItems.forEach((item) => mergedItems.set(item.key, item));
        this.notificationItems = Array.from(mergedItems.values());
        this.notificationLoadedCount = this.notificationItems.length;
        const parsedTotalCount = Number(data.total);
        if (Number.isFinite(parsedTotalCount)) {
          this.notificationTotalCount = Math.max(this.notificationLoadedCount, parsedTotalCount);
        }
        this.notificationNextPage = page + 1;
        this.notificationHasMore = (nextItems.length > 0
          && this.notificationLoadedCount < this.notificationTotalCount);
        this.syncNotificationGroups();
        await this.$nextTick();
        this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
      }
      catch (error) {
        if (error?.name !== 'AbortError') {
          this.notificationLoadMoreError = '更多通知加载失败，请重试';
          wmLog('notification center load-more failed', error?.message || String(error || ''));
        }
      }
      finally {
        this.notificationLoadingMore = false;
      }
    },
    async markNotificationAsRead(item) {
      if (!item?.id || !item.unread)
        return true;
      item.unread = false;
      this.notificationUnreadCount = Math.max(0, this.notificationUnreadCount - 1);
      this.syncNotificationGroups();
      if (!this.notificationUsername) {
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
        return true;
      }
      try {
        const { response } = await fetchNotificationWithTimeout(buildMarkNotificationReadUrl(this.notificationUsername, item.id), { method: 'PUT', credentials: 'same-origin', headers: { Accept: 'application/json' } });
        assertNotificationMutationResponse(response);
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
        return true;
      }
      catch (error) {
        item.unread = true;
        this.notificationUnreadCount += 1;
        this.syncNotificationGroups();
        this.setNotificationState('ready', '');
        this.setNotificationActionMessage(formatNotificationActionFailure(error, '标记已读'));
        wmLog('notification mark-as-read failed', error?.message || String(error || ''));
        return false;
      }
    }, async deleteNotification(item) {
      if (!item)
        return false;
      item.dismissed = true;
      this.syncNotificationGroups();
      if (!this.notificationUsername || !item.id) {
        this.notificationItems = this.notificationItems.filter((entry) => entry !== item);
        this.notificationLoadedCount = Math.max(0, this.notificationLoadedCount - 1);
        this.notificationTotalCount = Math.max(0, this.notificationTotalCount - 1);
        this.notificationHasMore = this.notificationLoadedCount < this.notificationTotalCount;
        return true;
      }
      try {
        const { response } = await fetchNotificationWithTimeout(buildDeleteNotificationUrl(this.notificationUsername, item.id), { method: 'DELETE', credentials: 'same-origin', headers: { Accept: 'application/json' } });
        assertNotificationMutationResponse(response);
        this.notificationItems = this.notificationItems.filter((entry) => entry !== item);
        this.notificationLoadedCount = Math.max(0, this.notificationLoadedCount - 1);
        this.notificationTotalCount = Math.max(0, this.notificationTotalCount - 1);
        this.notificationHasMore = this.notificationLoadedCount < this.notificationTotalCount;
        this.syncNotificationGroups();
        return true;
      }
      catch (error) {
        wmLog('notification delete failed', error?.message || String(error || ''));
        item.dismissed = false;
        this.syncNotificationGroups();
        this.setNotificationActionMessage(formatNotificationActionFailure(error, '删除通知'));
        return false;
      }
    },
    async dismissNotification(item, event) {
      if (!item)
        return;
      const card = event?.currentTarget?.closest('.notification-center-card');
      if (item.unread) {
        if (!this.notificationShowRead && card) {
          await this.notificationMotion?.dismissCard(card);
        }
        const marked = await this.markNotificationAsRead(item);
        if (!marked) {
          await this.$nextTick();
          this.notificationMotion?.refreshContent(this.$refs.notificationCenterPanel);
        }
        return;
      }
      if (card) {
        await this.notificationMotion?.dismissCard(card);
      }
      const deleted = await this.deleteNotification(item);
      if (deleted && this.notificationHasMore) {
        await this.loadNotifications({ force: true });
      }
    }, async markNotificationGroupAsRead(group, event) {
      if (!group?.key || this.notificationGroupActionBusyKey)
        return;
      const unreadItems = group.items.filter((item) => !item.dismissed && item.unread);
      if (unreadItems.length === 0) {
        this.closeNotificationGroupMenu();
        return;
      }
      this.notificationGroupActionBusyKey = group.key;
      const groupEl = event?.currentTarget?.closest('.notification-center-group');
      const unreadKeys = new Set(unreadItems.map((item) => item.key));
      const cards = !this.notificationShowRead && groupEl
        ? Array.from(groupEl.querySelectorAll('.notification-center-card')).filter((card) => unreadKeys.has(card.dataset.notificationItemKey))
        : [];
      try {
        this.closeNotificationGroupMenu();
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
        await Promise.allSettled(unreadItems.map((item) => this.markNotificationAsRead(item)));
        this.syncNotificationGroups();
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
      }
      finally {
        this.notificationGroupActionBusyKey = '';
      }
    }, async clearReadNotificationGroup(group, event) {
      if (!group?.key
        || this.notificationGroupConfirmKey !== group.key
        || this.notificationGroupActionBusyKey)
        return;
      const readItems = group.items.filter((item) => !item.dismissed && !item.unread);
      if (readItems.length === 0) {
        this.closeNotificationGroupMenu();
        return;
      }
      this.notificationGroupActionBusyKey = group.key;
      const groupEl = event?.currentTarget?.closest('.notification-center-group');
      const readKeys = new Set(readItems.map((item) => item.key));
      const cards = this.notificationShowRead && groupEl
        ? Array.from(groupEl.querySelectorAll('.notification-center-card')).filter((card) => readKeys.has(card.dataset.notificationItemKey))
        : [];
      try {
        this.closeNotificationGroupMenu();
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
        const results = await Promise.all(readItems.map((item) => this.deleteNotification(item)));
        if (results.some(Boolean) && this.notificationHasMore) {
          await this.loadNotifications({ force: true });
        }
        this.syncNotificationGroups();
      }
      finally {
        this.notificationGroupActionBusyKey = '';
      }
    }, async markAllNotificationsAsRead() {
      if (this.notificationMarkingAllRead || this.notificationUnreadCount <= 0)
        return;
      this.notificationMarkingAllRead = true;
      const panel = this.$refs.notificationCenterPanel;
      if (panel && !this.notificationShowRead) {
        const cards = Array.from(panel.querySelectorAll('.notification-center-card.is-unread'));
        if (cards.length > 0) {
          await this.notificationMotion?.dismissCards(cards);
        }
      }
      const unreadItems = this.notificationGroups.flatMap((group) => group.items).filter((item) => item.unread);
      try {
        await Promise.allSettled(unreadItems.map((item) => this.markNotificationAsRead(item)));
        this.syncNotificationGroups();
        if (!this.notificationShowRead && this.notificationVisibleGroups().length === 0) {
          this.setNotificationState('empty', '暂无未读通知');
        }
      }
      finally {
        this.notificationMarkingAllRead = false;
      }
    }, notificationItemHref(item) {
      return normalizeNotificationHref(item?.href, window.location.origin, getDesktopWidgetProtocol().siteUrl);
    }, isNotificationItemPjax(item) {
      const href = this.notificationItemHref(item);
      return !!href && isNotificationPjaxHref(href, window.location.origin);
    }, async openNotificationItem(item, event) {
      if (event && (event.defaultPrevented || (event.button !== undefined && event.button !== 0)
        || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey))
        return;
      const href = this.notificationItemHref(item);
      if (!href)
        return;
      const generation = ++this.notificationOpenGeneration;
      const url = new URL(href, window.location.origin);
      const anchor = event?.currentTarget?.matches?.('a[href]') ? event.currentTarget : null;
      const commitOpen = () => {
        if (generation !== this.notificationOpenGeneration)
          return;
        void this.markNotificationAsRead(item);
        if (this.notificationNavigationClosePromise)
          return;
        const closing = Promise.resolve(this.closeNotificationCenter({ restoreFocus: false }))
          .catch((error) => wmLog('notification center close failed', error?.message || String(error || ''))).finally(() => {
            if (this.notificationNavigationClosePromise === closing)
              this.notificationNavigationClosePromise = null;
          });
        this.notificationNavigationClosePromise = closing;
      };
      const decision = anchor ? classifyLinkClick({
        event, currentUrl: window.location.href, runtimeReady: isNavigationReady(),
        baseTarget: document.querySelector?.('base[target]')?.getAttribute('target') || '', link: {
          rawHref: anchor.getAttribute('href'), resolvedHref: anchor.href, classOptIn: this.isNotificationItemPjax(item),
          targetPresent: anchor.hasAttribute('target'), target: anchor.getAttribute('target'), hasDownload: anchor.hasAttribute('download')
        }
      }) : null;
      if (decision?.kind === 'managed' || (!anchor && this.isNotificationItemPjax(item) && isNavigationReady())) {
        const navigationDocument = anchor?.ownerDocument || document;
        const cleanup = () => {
          navigationDocument.removeEventListener(SKY_VISIT_START_EVENT, onAccepted);
          globalThis.clearTimeout(cleanupTimer);
        };
        const onAccepted = ({ detail }) => {
          if (detail?.toUrl !== url.href)
            return; cleanup(); commitOpen();
        };
        const cleanupTimer = globalThis.setTimeout(cleanup, 120);
        navigationDocument.addEventListener(SKY_VISIT_START_EVENT, onAccepted);
        if (!anchor) {
          const sourceEl = event?.currentTarget || null;
          void navigate(href, { sourceEl });
        }
        return;
      }
      if (anchor) {
        globalThis.setTimeout(() => {
          if (!event.defaultPrevented)
            commitOpen();
        }, 0);
      }
      else {
        commitOpen();
        window.location.assign(url.href);
      }
    }, captureNotificationWidgetRects() {
      const panel = this.$refs?.notificationCenterPanel || document.getElementById('notification-center-panel');
      if (!panel)
        return new Map();
      const cards = Array.from(panel.querySelectorAll('[data-notification-widget-card]'));
      if (!this._notificationFlip) {
        this._notificationFlip = createFlipReorderController({ durationMs: 220 });
      }
      this._notificationFlip.capturePositions(cards);
      return new Map(cards.map((card) => {
        const key = card.dataset.notificationWidgetKey;
        return key ? [key, card.getBoundingClientRect()] : null;
      }).filter(Boolean));
    }, animateNotificationWidgetRects(beforeRects) {
      if (!beforeRects?.size || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
        return;
      const panel = this.$refs?.notificationCenterPanel || document.getElementById('notification-center-panel');
      if (!panel || !this._notificationFlip)
        return;
      this._notificationFlip.playReflow(panel.querySelectorAll('[data-notification-widget-card]'));
    }, notificationWidgetNeedsHomeData(widget) {
      const widgetType = String(widget?.widget || '').trim();
      return !!widgetType && !LOCAL_NOTIFICATION_WIDGETS.has(widgetType);
    }, async ensureNotificationWidgetData() {
      if (getDesktopWidgetProtocol().sources?.hydrated === true) {
        this.notificationWidgetDataStatus = 'ready';
        return getDesktopWidgetProtocol();
      }
      if (!this.notificationWidgets.some((widget) => this.notificationWidgetNeedsHomeData(widget))) {
        return null;
      }
      if (this.notificationWidgetDataPromise)
        return this.notificationWidgetDataPromise;
      this.notificationWidgetDataController?.abort();
      this.notificationWidgetDataController = new AbortController();
      const controller = this.notificationWidgetDataController;
      this.notificationWidgetDataStatus = 'loading';
      this.notificationWidgetRenderTick += 1;
      this.notificationWidgetDataPromise = ensureDesktopWidgetData({ signal: controller.signal }).then((protocol) => {
        if (controller.signal.aborted || this.notificationWidgetsDisposed)
          return null;
        this.notificationWidgetDataStatus = 'ready';
        return protocol;
      }).catch((error) => {
        if (error?.name === 'AbortError' || controller.signal.aborted)
          return null;
        this.notificationWidgetDataStatus = 'error';
        wmLog('notification widget home data failed', { message: error?.message || String(error || '') });
        return null;
      }).finally(() => {
        if (this.notificationWidgetDataController !== controller)
          return;
        this.notificationWidgetDataController = null;
        this.notificationWidgetDataPromise = null;
        if (!this.notificationWidgetsDisposed) {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        }
      });
      return this.notificationWidgetDataPromise;
    }, syncNotificationWidgets(widgets = null, options = {}) {
      if (Array.isArray(widgets)) {
        this.notificationWidgetDraftWidgets = widgets.map((widget) => ({ ...widget }));
      }
      if (!this.notificationCenterOpen)
        return;
      const previousWeatherTargets = this.resolveNotificationWeatherLoadTargets().map((target) => target.key).sort().join('\n');
      const sourceWidgets = Array.isArray(widgets) ? widgets : this.notificationWidgetDraftWidgets;
      this.notificationWidgets = resolveNotificationWidgets(sourceWidgets);
      this.notificationWidgets.forEach((widget) => {
        void this.ensureNotificationWidgetRenderer(widget.widget);
      });
      if (this.hasNotificationWeatherWidget()) {
        const nextWeatherTargets = this.resolveNotificationWeatherLoadTargets().map((target) => target.key).sort().join('\n');
        const weatherTargetsChanged = previousWeatherTargets !== nextWeatherTargets;
        void this.loadNotificationWeather(this.notificationWeatherState.loading && weatherTargetsChanged);
      }
      else {
        this.clearNotificationWeatherRefreshTimer();
        this.notificationWeatherRequestId += 1;
        this.notificationWeatherState = { loading: false, error: '', data: null, entries: {} };
      }
      if (this.notificationCenterVisible) {
        this.$nextTick(() => { this.animateNotificationWidgetRects(options.beforeRects); this.scheduleNotificationWidgetEnhancement(); });
      }
    }, notificationWidgetDropPreviewStyle() {
      const preview = this.notificationWidgetDropPreview || {};
      const top = Math.max(0, Number(preview.top) || 0);
      const left = Math.max(0, Number(preview.left) || 0);
      const width = Math.max(0, Number(preview.width) || 0);
      const height = Math.max(0, Number(preview.height) || 0);
      return [
        `transform: translate(${left}px, ${top}px)`,
        width ? `width:${width}px` : '',
        height ? `height:${height}px` : ''
      ].filter(Boolean).join(';');
    }, enhanceNotificationWidgets(_tick = 0) {
      if (this.notificationCenterVisible)
        queueMicrotask(() => this.scheduleNotificationWidgetEnhancement());
    }, hasNotificationWeatherWidget() {
      return this.notificationWidgets.some((widget) => widget.widget === 'system.weather');
    }, ensureNotificationWeatherRuntime() {
      if (!this.notificationWeatherRuntimePromise) {
        this.notificationWeatherRuntimePromise = import('../widgets/weather-runtime.js').catch((error) => { this.notificationWeatherRuntimePromise = null; throw error; });
      }
      return this.notificationWeatherRuntimePromise;
    }, resolveNotificationWeatherWidgetConfig(widget) {
      const protocol = getDesktopWidgetProtocol();
      const weatherModule = this.notificationWeatherDefaults || protocol.modules?.weather || {};
      const meta = widget?.meta && typeof widget.meta === 'object' ? widget.meta : {};
      const cityName = normalizeWeatherCityName(meta.cityName) || normalizeWeatherCityName(weatherModule.cityName);
      const refreshMinutes = Number.parseInt(meta.refreshMinutes ?? weatherModule.refreshMinutes ?? 30, 10);
      return {
        cityName, refreshMinutes: Math.min(Math.max(Number.isFinite(refreshMinutes) ? refreshMinutes : 30, 10), 240),
        key: notificationWeatherEntryKey(cityName)
      };
    }, resolveNotificationWeatherLoadTargets() {
      const targets = new Map();
      this.notificationWidgets.filter((widget) => widget.widget === 'system.weather').forEach((widget) => {
        const config = this.resolveNotificationWeatherWidgetConfig(widget);
        if (config.cityName && config.key) {
          targets.set(config.key, config);
        }
      });
      return Array.from(targets.values());
    }, clearNotificationWeatherRefreshTimer() {
      if (!this.notificationWeatherRefreshTimer)
        return;
      window.clearTimeout(this.notificationWeatherRefreshTimer);
      this.notificationWeatherRefreshTimer = null;
    }, scheduleNotificationWeatherRefresh() {
      this.clearNotificationWeatherRefreshTimer();
      if (!this.notificationCenterVisible || !this.hasNotificationWeatherWidget())
        return;
      const targets = this.resolveNotificationWeatherLoadTargets();
      if (!targets.length)
        return;
      const refreshMinutes = Math.min(...targets.map((target) => target.refreshMinutes));
      this.notificationWeatherRefreshTimer = window.setTimeout(() => {
        this.notificationWeatherRefreshTimer = null;
        void this.loadNotificationWeather(true);
      }, Math.max(10, refreshMinutes) * 60 * 1000);
    }, async loadNotificationWeather(forceRefresh = false) {
      if (this.notificationWidgetsDisposed)
        return;
      if (!this.hasNotificationWeatherWidget()) {
        this.clearNotificationWeatherRefreshTimer();
        return;
      }
      const targets = this.resolveNotificationWeatherLoadTargets();
      const targetSignature = targets.map((target) => target.key).sort().join('\n');
      if (this.notificationWeatherState.loading && !forceRefresh
        && targetSignature === this.notificationWeatherRequestTargets)
        return;
      this.clearNotificationWeatherRefreshTimer();
      const requestId = ++this.notificationWeatherRequestId;
      this.notificationWeatherRequestTargets = targetSignature;
      if (!targets.length) {
        this.notificationWeatherState = { loading: false, error: '请先在后台为天气组件配置城市。', data: null, entries: {} };
        this.notificationWidgetHtmlCache.clear();
        this.notificationWidgetRenderTick += 1;
        this.scheduleNotificationWeatherRefresh();
        return;
      }
      const { loadCachedDesktopWidgetWeather, saveDesktopWidgetWeather, fetchDesktopWidgetWeather } = await this.ensureNotificationWeatherRuntime();
      if (requestId !== this.notificationWeatherRequestId)
        return;
      const nextEntries = { ...(this.notificationWeatherState.entries || {}) };
      const pendingTargets = [];
      targets.forEach((target) => {
        if (!forceRefresh) {
          const cached = loadCachedDesktopWidgetWeather(target.cityName, target.refreshMinutes);
          if (cached) {
            nextEntries[target.key] = { loading: false, error: '', data: cached };
            return;
          }
        }
        pendingTargets.push(target);
        nextEntries[target.key] = { loading: true, error: '', data: nextEntries[target.key]?.data || null };
      });
      const primaryKey = targets[0]?.key || '';
      const primaryEntry = nextEntries[primaryKey] || null;
      if (!pendingTargets.length && primaryEntry?.data) {
        this.notificationWeatherState = { loading: false, error: '', data: primaryEntry.data, entries: nextEntries };
        this.notificationWidgetHtmlCache.clear();
        this.notificationWidgetRenderTick += 1;
        this.scheduleNotificationWeatherRefresh();
        return;
      }
      this.notificationWeatherState = { ...this.notificationWeatherState, entries: nextEntries, loading: true, error: '' };
      this.notificationWidgetHtmlCache.clear();
      this.notificationWidgetRenderTick += 1;
      try {
        const results = await Promise.allSettled(pendingTargets.map(async (target) => { const data = await fetchDesktopWidgetWeather(target.cityName); saveDesktopWidgetWeather(target.cityName, data); return { target, data }; }));
        if (requestId !== this.notificationWeatherRequestId)
          return;
        const resolvedEntries = { ...(this.notificationWeatherState.entries || {}) };
        results.forEach((result, index) => {
          const target = pendingTargets[index];
          if (result.status === 'fulfilled') {
            resolvedEntries[target.key] = { loading: false, error: '', data: result.value.data };
            return;
          }
          resolvedEntries[target.key] = { loading: false, error: '天气数据暂时不可用。', data: resolvedEntries[target.key]?.data || null };
        });
        const resolvedPrimary = resolvedEntries[primaryKey] || Object.values(resolvedEntries).find((entry) => entry?.data);
        this.notificationWeatherState = {
          loading: false, error: resolvedPrimary?.error || '',
          data: resolvedPrimary?.data || null, entries: resolvedEntries
        };
      }
      catch (_error) {
        if (requestId !== this.notificationWeatherRequestId)
          return;
        this.notificationWeatherState = {
          loading: false, error: '天气数据暂时不可用。', data: null,
          entries: Object.fromEntries(targets.map((target) => [target.key, { loading: false, error: '天气数据暂时不可用。', data: this.notificationWeatherState.entries?.[target.key]?.data || null }]))
        };
      }
      finally {
        if (requestId === this.notificationWeatherRequestId) {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
          this.scheduleNotificationWeatherRefresh();
          this.$nextTick(() => this.scheduleNotificationWidgetEnhancement());
        }
      }
    }, scheduleNotificationWidgetEnhancement() {
      if (!this.notificationCenterVisible || this.notificationWidgetEnhanceScheduled)
        return;
      this.notificationWidgetEnhanceScheduled = true;
      if (this.notificationWidgetEnhanceRafId) {
        window.cancelAnimationFrame(this.notificationWidgetEnhanceRafId);
        this.notificationWidgetEnhanceRafId = 0;
      }
      this.$nextTick(() => {
        this.notificationWidgetEnhanceRafId = window.requestAnimationFrame(() => {
          this.notificationWidgetEnhanceRafId = window.requestAnimationFrame(() => {
            this.notificationWidgetEnhanceRafId = 0;
            this.notificationWidgetEnhanceScheduled = false;
            if (!this.notificationCenterVisible || this.notificationWidgetsDisposed)
              return;
            const root = this.$refs.notificationCenterPanel;
            if (!root)
              return;
            enhanceDoubanShowcaseWidgets(root);
            if (root.querySelector('[data-tag-focus]')) {
              void import('../../../../widgets/halo/random-tags/render.js').then((runtime) => runtime.ensureTagFocusRotation?.(root)).catch(() => { });
            }
          });
        });
      });
    }, ensureNotificationWidgetRenderer(widgetType) {
      return ensureWidgetRendererRuntime({
        widgetRenderers: this.notificationWidgetRenderers, widgetRendererPromises: this.notificationWidgetRendererPromises,
        widgetRenderVersions: this.notificationWidgetRenderVersions, widgetRendererErrors: this.notificationWidgetRendererErrors, onWidgetRendererReady: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        }, onWidgetRendererError: () => { this.notificationWidgetHtmlCache.clear(); this.notificationWidgetRenderTick += 1; }
      }, widgetType);
    }, notificationWidgetCardClass(widget) {
      const typeToken = String(widget?.widget || 'widget').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
      return [
        `is-${widget?.size || 'medium'}`,
        `widget--${typeToken}`,
        this.draggingWidgetKey === widget?.key ? 'is-drag-source' : ''
      ].filter(Boolean).join(' ');
    }, notificationWidgetKicker(widget) { return getWidgetCatalogEntry(widget?.widget)?.kicker || '桌面组件'; },
    notificationWidgetAppearanceValue(widget) { return normalizeWidgetAppearance(widget?.appearance); }, renderNotificationWidget(widget, _renderTick = 0) {
      const protocol = getDesktopWidgetProtocol();
      if (protocol.isHome !== true && this.notificationWidgetNeedsHomeData(widget)) {
        if (this.notificationWidgetDataStatus === 'error') {
          return '<div class="desktop-widget-empty" role="status">小组件数据暂时无法加载，请关闭后重试。</div>';
        }
        return renderWidgetLoadingMarkup(widget, { pending: true });
      }
      return renderWidgetBodyWithHost({
        surface: 'notification-center', now: new Date(), modules: protocol.modules || { weather: { cityName: '北京', refreshMinutes: 30 } }, sources: protocol.sources || {},
        weatherState: this.notificationWeatherState, widgetRenderers: this.notificationWidgetRenderers, widgetRendererPromises: this.notificationWidgetRendererPromises, widgetRenderVersions: this.notificationWidgetRenderVersions,
        widgetRendererErrors: this.notificationWidgetRendererErrors, _widgetHtmlCache: this.notificationWidgetHtmlCache, widgetsDisposed: this.notificationWidgetsDisposed, onWidgetDataChanged: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        }, onWidgetRendererReady: () => { this.notificationWidgetHtmlCache.clear(); this.notificationWidgetRenderTick += 1; },
        onWidgetRendererError: () => { this.notificationWidgetHtmlCache.clear(); this.notificationWidgetRenderTick += 1; }
      }, widget, { surface: 'notification-center', compact: false, visible: this.notificationCenterVisible });
    },
    retryNotificationBangumiWidget(widget, event) {
      if (!event?.target?.closest?.('[data-bangumi-widget-retry], [data-random-tags-widget-retry], [data-widget-source-retry]'))
        return;
      event.preventDefault();
      event.stopPropagation();
      const host = {
        bangumiWidgetDataStore: undefined, widgetRenderVersions: this.notificationWidgetRenderVersions, _widgetHtmlCache: this.notificationWidgetHtmlCache, onWidgetDataChanged: () => { this.notificationWidgetRenderTick += 1; }
      };
      const retry = event?.target?.closest?.('[data-widget-source-retry]') ? retryFinderWidgetDataWithHost
        : widget?.widget === 'halo.random_tags' ? retryRandomTagsWidgetDataWithHost : retryBangumiWidgetDataWithHost;
      void retry(host, widget)?.catch(() => { });
    }, dispatchNotificationWidgetCommand(widget, action, event = null) {
      if (!widget?.key || !action)
        return;
      this.notificationMotion?.commitWidgetCommand(event?.currentTarget || null);
      window.dispatchEvent(new CustomEvent('theme-notification-widget-command', { detail: { key: widget.key, action } }));
    },
    openNotificationWidgetContextMenu(widget, event) {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      if (!widget?.key)
        return;
      window.dispatchEvent(new CustomEvent('theme-widget-context-menu', {
        detail: {
          key: widget.key,
          source: 'notification-center', x: event?.clientX || window.innerWidth - 220, y: event?.clientY || 160
        }
      }));
    }, openNotificationWidgetEditor() {
      window.dispatchEvent(new CustomEvent('theme-open-widget-center', {
        detail: {
          source: 'notification-center', targetSurface: 'desktop'
        }
      }));
    }, isNotificationWidgetEditingActive() {
      return document.body.classList.contains('desktop-widget-center-open')
        || document.body.classList.contains('desktop-editing');
    }, beginNotificationWidgetDrag(widget, event) {
      if (event?.target?.closest?.('[data-bangumi-widget-retry]'))
        return;
      if (!this.isNotificationWidgetEditingActive() || event.ctrlKey || event.isPrimary === false)
        return;
      if (event.button !== undefined && event.button !== 0)
        return;
      const rect = event.currentTarget.getBoundingClientRect();
      const markup = event.currentTarget.innerHTML;
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
      catch (_error) { }
      window.dispatchEvent(new CustomEvent('theme-notification-widget-drag-start', {
        detail: {
          source: 'notification-center', widget: { ...widget }, clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId ?? null, rect,
          markup
        }
      }));
      event.preventDefault();
    }, currentTimePreset() {
      return window.innerWidth <= HEADER_MOBILE_BREAKPOINT
        ? this.timeMobilePreset
        : this.timeDesktopPreset;
    }, tick() {
      const now = new Date();
      const calendarDayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
      if (this.notificationCalendarDayKey && this.notificationCalendarDayKey !== calendarDayKey
        && this.notificationWidgets.some((widget) => ['system.calendar', 'halo.random_tags'].includes(widget.widget))) {
        for (const key of this.notificationWidgetHtmlCache.keys()) {
          if (key.startsWith('system.calendar:') || key.startsWith('halo.random_tags:')) {
            this.notificationWidgetHtmlCache.delete(key);
          }
        }
        this.notificationWidgetRenderTick += 1;
      }
      if (this.notificationCalendarDayKey !== calendarDayKey)
        this.notificationCalendarDayKey = calendarDayKey;
      const preset = this.timeEnabled && this.currentTimePreset();
      const time = preset ? formatHeaderTime(now, preset, this.timeHourCycle) : '';
      if (this.timeStr !== time)
        this.timeStr = time;
      if (!preset)
        return now.setHours(24, 0, 0, 0);
      const stamp = now.getTime();
      const unit = preset === 'time-seconds' ? 1000 : 60000;
      return stamp + unit - stamp % unit;
    }
  }));
  Alpine.store('windowManager', {
    show: false, minimized: false, title: document.title, isAnimating: false, animationToken: 0,
    animationController: null, animationAction: '', animationStarted: false, desktopFocusResizeHandler: null, init() {
      try {
        const stored = localStorage.getItem('theme-macOS-window-state');
        if (stored) {
          const state = JSON.parse(stored);
          this.show = state.show;
          this.minimized = state.minimized;
        }
      }
      catch (e) { }
      if (window.location.pathname === '/') {
        this.showDesktop();
      }
      else if (document.querySelector('.window-layer[data-reading-entry]')) {
        this.show = true;
        this.minimized = false;
      }
      if (this.desktopFocusResizeHandler)
        window.removeEventListener('resize', this.desktopFocusResizeHandler);
      this.desktopFocusResizeHandler = () => this.syncDesktopFocus();
      window.addEventListener('resize', this.desktopFocusResizeHandler);
      this.syncDesktopFocus();
      wmLog('init', { show: this.show, minimized: this.minimized, path: window.location.pathname });
    }, destroy() {
      this.invalidateAnimation();
      if (this.desktopFocusResizeHandler)
        window.removeEventListener('resize', this.desktopFocusResizeHandler);
      this.desktopFocusResizeHandler = null;
      const surface = document.querySelector('.desktop-surface');
      if (surface)
        surface.inert = false;
    }, syncDesktopFocus() {
      const surface = document.querySelector('.desktop-surface');
      if (!surface)
        return;
      const covered = window.innerWidth < 768 && this.show && !this.minimized;
      const hadDesktopFocus = surface.contains(document.activeElement);
      surface.inert = Boolean(covered);
      if (covered && hadDesktopFocus) {
        Alpine.nextTick(() => {
          if (!surface.inert || window.innerWidth >= 768 || !this.show || this.minimized)
            return;
          if (document.activeElement !== document.body && !surface.contains(document.activeElement))
            return;
          const content = document.querySelector('[data-window-content-root]');
          if (!content)
            return;
          if (!content.hasAttribute('tabindex'))
            content.setAttribute('tabindex', '-1');
          content.focus({ preventScroll: true });
        });
      }
    }, sync() {
      this.syncDesktopFocus();
      localStorage.setItem('theme-macOS-window-state', JSON.stringify({ show: this.show, minimized: this.minimized }));
    }, restoreWindowSurface() {
      const winEl = document.querySelector('[data-window-surface]');
      if (!winEl)
        return null;
      winEl.style.visibility = 'visible';
      winEl.style.opacity = '1';
      winEl.style.pointerEvents = 'auto';
      if (window.innerWidth >= 768) {
        winEl.style.transform = 'none';
      }
      else {
        winEl.style.transform = '';
        winEl.style.left = '';
        winEl.style.top = '';
      }
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '';
        titlebar.style.backdropFilter = '';
        titlebar.style.webkitBackdropFilter = '';
      }
      return winEl;
    }, prepareWindowSurfaceForRestore(winEl = document.querySelector('[data-window-surface]')) {
      if (!winEl)
        return null;
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '';
        titlebar.style.backdropFilter = '';
        titlebar.style.webkitBackdropFilter = '';
      }
      return winEl;
    }, invalidateAnimation() {
      cancelWindowMorph(document.querySelector('[data-window-surface]'));
      this.animationToken += 1;
      this.animationController?.abort();
      this.animationController = null;
      this.isAnimating = false;
      this.animationAction = '';
      this.animationStarted = false;
      const dockIcon = document.querySelector('#minimized-dock-icon');
      if (dockIcon)
        dockIcon.style.opacity = '';
    }, revealAfterNavigation(title) {
      if (title)
        this.title = title;
      this.invalidateAnimation();
      this.show = true;
      this.minimized = false;
      this.restoreWindowSurface();
      this.sync();
    }, showDesktop() { wmLog('showDesktop'); this.show = false; this.minimized = false; this.invalidateAnimation(); this.sync(); }, open(title) {
      wmLog('open', { title, show: this.show, minimized: this.minimized, isAnimating: this.isAnimating });
      if (title)
        this.title = title;
      if (this.minimized) {
        this.show = true;
        void this.restore(title);
        return;
      }
      this.show = true;
      this.minimized = false;
      this.sync();
      const animationToken = this.animationToken;
      setTimeout(() => {
        if (animationToken !== this.animationToken || !this.show || this.minimized)
          return;
        const winEl = this.restoreWindowSurface();
        if (winEl) {
          winEl.style.transition = 'none';
        }
      }, 0);
    }, hide() { wmLog('hide'); this.show = false; this.minimized = false; this.invalidateAnimation(); this.sync(); }, async minimize() {
      wmLog('minimize');
      if (this.minimized && this.animationAction !== 'restore')
        return;
      const winEl = document.querySelector('[data-window-surface]');
      if (!winEl || !this.show)
        return;
      const reversingRestore = this.animationAction === 'restore';
      const previousController = this.animationController;
      const animationToken = ++this.animationToken;
      const controller = new AbortController();
      this.animationController = controller;
      this.animationAction = 'minimize';
      this.animationStarted = false;
      this.minimized = true;
      this.sync();
      this.isAnimating = true;
      if (!reversingRestore) {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      if (animationToken !== this.animationToken || !this.minimized || !this.show || winEl.isConnected === false)
        return;
      const dockIcon = document.getElementById('minimized-dock-icon');
      if (!dockIcon) {
        cancelWindowMorph(winEl);
        winEl.style.visibility = 'hidden';
        winEl.style.opacity = '1';
        winEl.style.transform = 'none';
        winEl.style.pointerEvents = 'none';
        this.animationController = null;
        this.isAnimating = false;
        this.animationAction = '';
        previousController?.abort();
        return;
      }
      dockIcon.style.opacity = '';
      this.animationStarted = true;
      const animPromise = runGenieAnimation({ windowEl: winEl, dockEl: dockIcon, action: 'minimize', signal: controller.signal });
      cancelWindowMorph(winEl);
      previousController?.abort();
      winEl.style.visibility = 'hidden';
      const titlebar = winEl.querySelector('[data-window-titlebar]');
      if (titlebar) {
        titlebar.style.opacity = '0';
        titlebar.style.backdropFilter = 'none';
        titlebar.style.webkitBackdropFilter = 'none';
      }
      await animPromise;
      if (animationToken !== this.animationToken) {
        return;
      }
      winEl.style.visibility = 'hidden';
      winEl.style.opacity = '1';
      winEl.style.transform = 'none';
      winEl.style.pointerEvents = 'none';
      this.isAnimating = false;
      this.animationController = null;
      this.animationAction = '';
      this.animationStarted = false;
    }, async restore(nextTitle) {
      wmLog('restore', { nextTitle });
      if (nextTitle)
        this.title = nextTitle;
      if (this.animationAction === 'restore')
        return;
      if (!this.minimized)
        return;
      if (this.animationAction === 'minimize' && !this.animationStarted) {
        this.revealAfterNavigation(nextTitle);
        return;
      }
      const previousController = this.animationController;
      const animationToken = ++this.animationToken;
      const controller = new AbortController();
      this.animationController = controller;
      this.animationAction = 'restore';
      this.animationStarted = true;
      this.isAnimating = true;
      this.show = true;
      const winEl = document.querySelector('[data-window-surface]');
      const dockIcon = document.getElementById('minimized-dock-icon');
      if (winEl && dockIcon) {
        dockIcon.style.opacity = '0';
        this.prepareWindowSurfaceForRestore(winEl);
        winEl.style.visibility = 'hidden';
        winEl.style.opacity = '1';
        winEl.style.transform = 'none';
        const animPromise = runGenieAnimation({
          windowEl: winEl,
          dockEl: dockIcon, action: 'restore', signal: controller.signal, onBeforeFinish: () => {
            if (animationToken === this.animationToken) {
              this.restoreWindowSurface();
            }
          }
        });
        previousController?.abort();
        await animPromise;
        if (animationToken !== this.animationToken) {
          return;
        }
        this.minimized = false;
        this.isAnimating = false;
        this.animationController = null;
        this.animationAction = '';
        this.animationStarted = false;
        dockIcon.style.opacity = '';
        this.restoreWindowSurface();
        this.sync();
      }
      else {
        if (animationToken !== this.animationToken) {
          return;
        }
        this.restoreWindowSurface();
        previousController?.abort();
        this.minimized = false;
        this.isAnimating = false;
        this.animationController = null;
        this.animationAction = '';
        this.animationStarted = false;
        this.sync();
      }
    }
  });
  registerDock(Alpine);
}
