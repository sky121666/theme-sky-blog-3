import { resolveThemeMode, persistThemeMode, applyRootThemeState, runThemeTransition } from '../shared/theme.js';
import { openSearchWidget } from './search.js';
import { createLogger } from '../shared/debug.js';
import { renderWidgetBodyWithHost, renderWidgetLoadingMarkup } from '../widgets/render-runtime.js';
import { disposeLatestPostsSources } from '../widgets/latest-posts-runtime.js';
import { ensureDesktopWidgetData } from '../widgets/data-loader.js';
import { registerDock } from './dock.js';
import { applyMenubarForegroundFromBody } from './settings-model/color-controls.js';
import { SKY_VISIT_READY_EVENT, SKY_VISIT_START_EVENT, isNavigationReady, navigate } from '../../../../core/navigation/client.js';
import { classifyLinkClick } from '../../../../shared/navigation-link-policy.js';
import { computeAnchoredPosition, createHoverDelayGroup, isPointerInsideSafeTriangle, openOverlay } from '../../../../core/overlay/index.ts';
import { registerNcmMenubarPlayer } from './ncm-menubar-player.js';
import {
  HEADER_MOBILE_BREAKPOINT,
  formatHeaderTime,
  getDesktopWidgetProtocol,
  normalizeHourCycle,
  normalizeTimePreset,
  parseBooleanData
} from './window-manager/header-time.js';
import {
  buildUserNotificationUrl,
  formatNotificationTime,
  isNotificationPjaxHref,
  normalizeNotificationHref
} from './window-manager/notification-api.js';
import { createNotificationPanelMethods } from './window-manager/notification-panel.js';
import { createNotificationWidgetMethods } from './window-manager/notification-widgets.js';
import { createWindowManagerStore } from './window-manager/window-store.js';

export {
  buildUserNotificationUrl,
  formatNotificationTime,
  isNotificationPjaxHref,
  normalizeNotificationHref
};

const { log: wmLog } = createLogger('window');
const MENUBAR_RUNTIME_SYNC_EVENT = 'theme:menubar-settings-change';
let notificationActionsPromise = null;
function loadNotificationActions() {
  return notificationActionsPromise
    || (notificationActionsPromise = import('./window-manager/notification-actions.js')
      .then((mod) => mod.createNotificationActionMethods({ wmLog })));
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
    notificationWeatherRequestTargets: '', notificationWidgetsDisposed: false, notificationWeatherState: { loading: false, error: '', data: null, entries: {} },
    init() {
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
          top: Number.isFinite(Number(event.detail?.top)) ? Number(event.detail.top) : 0,
          left: Number.isFinite(Number(event.detail?.left)) ? Number(event.detail.left) : 0,
          width: Number.isFinite(Number(event.detail?.width)) ? Number(event.detail.width) : 0,
          height: Number.isFinite(Number(event.detail?.height)) ? Number(event.detail.height) : 0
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
    },
    destroy() {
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
    },
    positionMobileMenu(panel) {
      positionMenuPanel(panel, this.$refs.mobileMenuTrigger, this.mobileMenuPoint, false);
    },
    toggleMobileMenu(event) {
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
    },
    closeMobileMenu({ restoreFocus = false, immediate = false } = {}) {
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
    },
    ...createNotificationPanelMethods({ wmLog }),
    loadNotifications(options) {
      return loadNotificationActions().then((actions) => actions.loadNotifications.call(this, options));
    },
    loadMoreNotifications() {
      return loadNotificationActions().then((actions) => actions.loadMoreNotifications.call(this));
    },
    markNotificationAsRead(item) {
      return loadNotificationActions().then((actions) => actions.markNotificationAsRead.call(this, item));
    },
    deleteNotification(item) {
      return loadNotificationActions().then((actions) => actions.deleteNotification.call(this, item));
    },
    dismissNotification(item, event) {
      const snapshot = event ? { currentTarget: event.currentTarget } : null;
      return loadNotificationActions().then((actions) => actions.dismissNotification.call(this, item, snapshot));
    },
    markNotificationGroupAsRead(group, event) {
      const snapshot = event ? { currentTarget: event.currentTarget } : null;
      return loadNotificationActions().then((actions) => actions.markNotificationGroupAsRead.call(this, group, snapshot));
    },
    clearReadNotificationGroup(group, event) {
      const snapshot = event ? { currentTarget: event.currentTarget } : null;
      return loadNotificationActions().then((actions) => actions.clearReadNotificationGroup.call(this, group, snapshot));
    },
    markAllNotificationsAsRead() {
      return loadNotificationActions().then((actions) => actions.markAllNotificationsAsRead.call(this));
    },
    notificationItemHref(item) {
      return normalizeNotificationHref(item?.href, window.location.origin, getDesktopWidgetProtocol().siteUrl);
    },
    isNotificationItemPjax(item) {
      const href = this.notificationItemHref(item);
      return !!href && isNotificationPjaxHref(href, window.location.origin);
    },
    async openNotificationItem(item, event) {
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
          .catch((error) => wmLog('notification center close failed', error?.message || String(error || '')))
          .finally(() => {
            if (this.notificationNavigationClosePromise === closing)
              this.notificationNavigationClosePromise = null;
          });
        this.notificationNavigationClosePromise = closing;
      };
      const decision = anchor ? classifyLinkClick({
        event,
        currentUrl: window.location.href,
        runtimeReady: isNavigationReady(),
        baseTarget: document.querySelector?.('base[target]')?.getAttribute('target') || '',
        link: {
          rawHref: anchor.getAttribute('href'),
          resolvedHref: anchor.href,
          classOptIn: this.isNotificationItemPjax(item),
          targetPresent: anchor.hasAttribute('target'),
          target: anchor.getAttribute('target'),
          hasDownload: anchor.hasAttribute('download')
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
            return;
          cleanup();
          commitOpen();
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
    },
    ...createNotificationWidgetMethods(),
    async ensureNotificationWidgetData() {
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
    },
    scheduleNotificationWidgetEnhancement() {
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
            if (root.querySelector('[data-douban-showcase]')) {
              void import('../../../../widgets/plugin/douban-showcase/runtime.js')
                .then((runtime) => runtime.enhanceDoubanShowcaseWidgets?.(root))
                .catch(() => { });
            }
            if (root.querySelector('[data-tag-focus]')) {
              void import('../../../../widgets/halo/random-tags/render.js').then((runtime) => runtime.ensureTagFocusRotation?.(root)).catch(() => { });
            }
          });
        });
      });
    },
    renderNotificationWidget(widget, _renderTick = 0) {
      const protocol = getDesktopWidgetProtocol();
      if (protocol.isHome !== true && this.notificationWidgetNeedsHomeData(widget)) {
        if (this.notificationWidgetDataStatus === 'error') {
          return '<div class="desktop-widget-empty" role="status">小组件数据暂时无法加载，请关闭后重试。</div>';
        }
        return renderWidgetLoadingMarkup(widget, { pending: true });
      }
      return renderWidgetBodyWithHost({
        surface: 'notification-center',
        now: new Date(),
        modules: protocol.modules || { weather: { cityName: '北京', refreshMinutes: 30 } },
        sources: protocol.sources || {},
        weatherState: this.notificationWeatherState,
        widgetRenderers: this.notificationWidgetRenderers,
        widgetRendererPromises: this.notificationWidgetRendererPromises,
        widgetRenderVersions: this.notificationWidgetRenderVersions,
        widgetRendererErrors: this.notificationWidgetRendererErrors,
        _widgetHtmlCache: this.notificationWidgetHtmlCache,
        widgetsDisposed: this.notificationWidgetsDisposed,
        onWidgetDataChanged: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        },
        onWidgetRendererReady: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        },
        onWidgetRendererError: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        }
      }, widget, { surface: 'notification-center', compact: false, visible: this.notificationCenterVisible });
    },
    currentTimePreset() {
      return window.innerWidth <= HEADER_MOBILE_BREAKPOINT
        ? this.timeMobilePreset
        : this.timeDesktopPreset;
    },
    tick() {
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
  Alpine.store('windowManager', createWindowManagerStore(Alpine, { wmLog }));
  registerDock(Alpine);
}
