/**
 * macOS 桌面小组件 — Alpine.data 主入口
 *
 * 状态声明、init、computed getters 保留于此。
 * 业务逻辑拆分到同目录各 mixin 模块，通过 spread 注入。
 */

import { cloneJsonValue, toPositiveInt } from '../../shared/utils.js';
import {
  isCoveredNativeBeforeUnload,
  isNavigationReady,
  navigate,
  registerLeaveGuard,
  SKY_VISIT_READY_EVENT,
  SKY_VISIT_START_EVENT
} from '../../../../../core/navigation/client.js';
import { createLogger } from '../../shared/debug.js';
import { loadThemeConfigClient } from '../../shared/lazy-theme-config-client.js';
import {
  ensureWidgetRendererRuntime as ensureWidgetRendererRuntimeWithHost,
  widgetNeedsHydratedSources
} from '../../widgets/render-runtime.js';
import { disposeLatestPostsSources } from '../../widgets/latest-posts-runtime.js';

import {
  DESKTOP_SHELL_VERSION,
  setDesktopDebugAccess,
  desktopDebug,
  desktopDebugWarn
} from '../../widgets/debug-core.js';
import {
  readDesktopWidgetsBootstrap,
  parseDesktopLayoutPayload,
  mergeDesktopWidgetLayout
} from '../../widgets/persistence-read.js';
import {
  DESKTOP_WIDGET_PROTOCOL_EVENT,
  normalizeDesktopWidgetProtocol
} from '../../widgets/protocol.js';
import { ensureDesktopWidgetData } from '../../widgets/data-loader.js';
import {
  desktopLayoutNeedsDataReload,
  serverLoadedWidgetTypes
} from './data-reload.js';

/* ── Mixin modules ── */
import { gridMethods } from './grid.js';
import { placementMethods } from './placement.js';
import { contextMenuMethods } from './context-menu.js';
import { iconsManagerMethods } from './icons-manager.js';
import { widgetRuntimeMethods } from './widget-runtime.js';
import { reconcileEarlyDesktopSurface } from './early-surface.js';
import { signalStartupReady, markStartupRecoveryReload } from '../../../../../shared/startup-signals.js';

const { log: widgetPjaxLog } = createLogger('desktop-widget-pjax');
const WIDGET_CENTER_PENDING_STORAGE_KEY = 'theme-widget-center-open-pending';
const THEME_SETTINGS_WIDGET_SYNC_EVENT = 'theme:widget-settings-change';

/* ── Helpers ── */
const DEFAULT_WIDGET_CENTER_CATEGORIES = [{ id: 'all', label: '所有小组件' }];

function desktopLayoutSaveErrorMessage(error) {
  if (error?.code === 'conflict') return '配置已在其他窗口更新，请重新打开编辑模式后再保存';
  if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .* failed/i.test(error?.message || '')) {
    return '保存所需资源加载失败，当前编辑内容已保留。请检查网络或主题资源后重试。';
  }
  return error?.message || '保存失败，请检查登录状态或后台权限';
}

/* ── Alpine registration ── */

export function registerDesktopSurface(Alpine) {
  Alpine.data('desktopWidgets', () => ({
    /* ═══ State ═══ */
    enabled: false,
    isHome: false,
    homeDataHydrated: false,
    widgetDataStatus: 'idle',
    widgetDataPromise: null,
    widgetDataController: null,
    hideOnMobile: false,
    editEnabled: false,
    iconArrangeDirection: 'right',
    viewportWidth: 0,
    columns: 12,
    currentColumns: 12,
    gap: 18,
    cellSize: 64,
    gridWidth: 0,
    gridTopOffset: 0,
    lastGridShellWidth: null,
    lastGridLayerHeight: null,
    maxVisibleRows: 1,
    visibleDesktopNodeKeys: [],
    layoutVersion: 'v1',
    siteUrl: '',
    themeName: 'theme-sky-blog-3',
    themeJsonConfigEndpoint: '',
    serverLayoutJson: '',
    serverLayoutPayload: null,
    canManageDefaultDesktopLayout: false,
    serverLayoutAccessReady: false,
    serverLayoutSaving: false,
    serverLayoutSaveState: 'idle',
    serverLayoutSaveMessage: '',
    serverLayoutMutationVersion: 0,
    serverLayoutSavedMutationVersion: 0,
    layoutIntegrityRepaired: false,
    startupSurfaceReady: false,
    serverLoadedWidgetTypes: [],
    serverLayoutReloadRequired: false,
    modules: {
      weather: {
        cityName: '北京',
        refreshMinutes: 30
      }
    },
    sources: {
      latestPosts: [],
      siteStats: null,
      randomTags: [],
      momentsAvailable: false,
      recentMoments: [],
      bangumisAvailable: false,
      bangumisUrl: '/bangumis',
      bangumisByStatus: {},
      bangumiStatusCounts: {},
      friendsAvailable: false,
      recentFriends: [],
      friendsUrl: '/links?view=friends',
      docsmeAvailable: false,
      docsmeUrl: '/docs',
      docsmeProjects: [],
      archivesUrl: '/archives',
      fallbackCover: '',
      photosAvailable: false,
      photos: [],
      photoGroups: [],
      photosUrl: '/photos',
      doubanAvailable: false,
      doubanUrl: '/douban',
      doubanApiBase: '/apis/api.douban.moony.la/v1alpha1/doubanmovies',
      steamAvailable: false,
      steamUrl: '/steam',
      steamProfile: {
        playing: false,
        statusText: '',
        personaName: '',
        avatarFull: '',
        profileUrl: '',
        steamLevel: 0,
        currentGameName: ''
      },
      steamStats: {
        totalGames: 0,
        recentPlaytimeFormatted: '',
        recentPlaytimeMinutes: 0
      },
      steamRecentGames: [],
      steamOwnedGames: []
    },
    iconsManaged: false,
    icons: [],
    defaultIcons: [],
    defaultIconTombstones: [],
    iconTombstones: [],   // [{key}] — 已删图标的 tombstone，保存时写入 JSON 防复活
    addIconForm: {
      open: false,
      title: '',
      href: '',
      subtype: 'folder',
      error: ''
    },
    desktopModalRestoreFocusElement: null,
    widgetConfigForm: {
      open: false,
      mode: 'create',
      targetKey: '',
      widgetId: '',
      widgetType: '',
      size: '',
      catalogKey: '',
      title: '',
      configSchema: [],
      meta: {},
      previewWidget: null
    },
    widgetConfigOptionsError: '',
    widgetConfigOptionsPromise: null,
    widgetConfigOptionsRequestId: 0,
    widgetConfigOptionsAbortController: null,
    widgets: [],
    defaultWidgets: [],
    widgetCatalog: [],
    selectedDesktopKey: null,
    selectedIconKeys: new Set(),
    suppressDesktopDragClick: false,
    isEditing: false,
    editStage: 'add',
    desktopContextMenu: {
      open: false,
      x: 0,
      y: 0,
      isEditing: false,
      targetKind: 'desktop',
      targetKey: '',
      sourceSurface: 'desktop'
    },
    widgetCenterCategory: 'all',
    widgetCenterSearch: '',
    widgetCenterSelections: {},
    previewPlacement: null,
    dragState: {
      active: false,
      kind: '',
      key: '',
      pointerId: null,
      node: null,
      widget: null,
      widgetMarkup: '',
      iconMarkup: '',
      startX: 0,
      startY: 0,
      pointerX: 0,
      pointerY: 0,
      offsetX: 0,
      offsetY: 0,
      snapOffsetX: 0,
      snapOffsetY: 0,
      width: 0,
      height: 0,
      hasMoved: false,
      notificationDropActive: false,
      notificationDropIndex: -1,
      notificationDropTop: 0,
      notificationDropLeft: 0,
      notificationDropWidth: 0,
      notificationDropHeight: 0
    },
    centerSheetDrag: {
      active: false,
      source: '',
      pointerId: null,
      startY: 0,
      currentY: 0,
      rawOffsetY: 0,
      offsetY: 0
    },
    weatherState: {
      loading: false,
      error: '',
      data: null,
      entries: {}
    },
    weatherRequestId: 0,
    widgetsDisposed: false,
    now: new Date(),
    calendarRolloverTimer: null,
    calendarVisibilityHandler: null,
    widgetCenterOpenPending: false,
    routeSyncHandler: null,
    protocolHydrationHandler: null,
    themeSettingsWidgetSyncHandler: null,
    themeSettingsWeatherTimer: null,
    weatherRefreshTimer: null,
    resizeHandler: null,
    resizeVisibilityTimer: null,
    desktopViewportCleanup: null,
    dragMoveHandler: null,
    dragEndHandler: null,
    dragCancelHandler: null,
    centerSheetMoveHandler: null,
    centerSheetEndHandler: null,
    lastVisibleNodeSignature: '',
    editingRuntime: null,
    editingRuntimePromise: null,
    weatherRuntime: null,
    weatherRuntimePromise: null,
    persistenceWriteRuntime: null,
    persistenceWriteRuntimePromise: null,
    widgetCatalogBuilder: null,
    widgetCenterCategoriesBuilder: null,
    widgetCatalogPromise: null,
    widgetRenderers: {},
    widgetRendererPromises: {},
    widgetRenderVersions: {},
    widgetRendererErrors: {},

    /* ═══ Mixin methods ═══ */
    ...gridMethods,
    ...placementMethods,
    ...contextMenuMethods,
    ...iconsManagerMethods,
    ...widgetRuntimeMethods,

    isWidgetConfigFormValid() {
      return false;
    },

    previewPlacementClass() {
      if (this.dragState.kind !== 'icon') return 'desktop-widget-drop-preview';
      return `desktop-widget-drop-preview is-icon${this.dragState.iconDrop?.adjusted ? ' is-adjusted' : ''}`;
    },

    syncViewportState(measuredWidth = null) {
      if (Number.isFinite(measuredWidth) && measuredWidth > 0) {
        this.viewportWidth = measuredWidth;
        return;
      }
      const shellWidth = this.$refs.gridShell?.clientWidth;
      this.viewportWidth = Number.isFinite(shellWidth) && shellWidth > 0
        ? shellWidth
        : (typeof window !== 'undefined' ? window.innerWidth : 0);
    },

    get isMobileViewport() {
      return this.viewportWidth > 0 && this.viewportWidth <= 640;
    },

    shouldSuppressWidgetsOnMobile() {
      return this.hideOnMobile && this.isMobileViewport;
    },

    hasVisibleWidgetType(widgetType) {
      return this.placedWidgets.some((widget) => widget.widget === widgetType);
    },

    hasVisibleWeatherWidget() {
      return this.hasVisibleWidgetType('system.weather');
    },

    syncCalendarDate(date = new Date()) {
      if (
        this.now?.getFullYear() === date.getFullYear()
        && this.now?.getMonth() === date.getMonth()
        && this.now?.getDate() === date.getDate()
      ) return false;
      this.now = date;
      this.invalidateWidgetCache('system.calendar');
      this.invalidateWidgetCache('halo.random_tags');
      return true;
    },

    startCalendarRollover() {
      if (this.calendarRolloverTimer !== null) {
        window.clearTimeout(this.calendarRolloverTimer);
      }
      const now = new Date();
      this.syncCalendarDate(now);
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const delay = Math.max(1000, nextDay.getTime() - now.getTime() + 50);
      this.calendarRolloverTimer = window.setTimeout(() => {
        this.calendarRolloverTimer = null;
        this.startCalendarRollover();
      }, delay);
    },

    stopCalendarRollover() {
      if (this.calendarRolloverTimer !== null) {
        window.clearTimeout(this.calendarRolloverTimer);
        this.calendarRolloverTimer = null;
      }
    },

    syncWidgetRuntimes() {
      if (this.hasVisibleWeatherWidget()) {
        this.scheduleWeatherRefresh();
        return;
      }

      this.clearWeatherRefreshTimer();

      this.weatherRequestId += 1;
      this.weatherState = {
        loading: false,
        error: '',
        data: null,
        entries: {}
      };
      this.invalidateWidgetCache();
    },

    clearWeatherRefreshTimer() {
      if (!this.weatherRefreshTimer) return;
      window.clearTimeout(this.weatherRefreshTimer);
      this.weatherRefreshTimer = null;
    },

    scheduleWeatherRefresh() {
      this.clearWeatherRefreshTimer();
      if (!this.enabled || !this.isHome || !this.hasVisibleWeatherWidget()) return;
      const targets = this.resolveWeatherLoadTargets();
      if (!targets.length) return;
      const refreshMinutes = Math.min(...targets.map((target) => target.refreshMinutes));
      this.weatherRefreshTimer = window.setTimeout(() => {
        this.weatherRefreshTimer = null;
        void this.loadWeather(true);
      }, Math.max(10, refreshMinutes) * 60 * 1000);
    },

    setWidgetCenterCategory(categoryId) {
      this.widgetCenterCategory = categoryId;
    },

    widgetCenterCategoryLabel() {
      return this.widgetCenterCategories.find((item) => item.id === this.widgetCenterCategory)?.label || '全部';
    },

    widgetCenterResultText() {
      return `${this.filteredWidgetCatalog.length} 项`;
    },

    async ensureWidgetCenterCatalogReady() {
      if (this.widgetCatalogBuilder && this.widgetCenterCategoriesBuilder) {
        if (!this.widgetCatalog.length) {
          this.widgetCatalog = this.widgetCatalogBuilder(this.sources);
        }
        return this.widgetCatalog;
      }

      if (!this.widgetCatalogPromise) {
        this.widgetCatalogPromise = import('../../../../../widgets/catalog.js')
          .then((mod) => {
            this.widgetCatalogBuilder = mod.buildWidgetCatalog;
            this.widgetCenterCategoriesBuilder = mod.buildWidgetCenterCategories;
            this.widgetCatalog = mod.buildWidgetCatalog(this.sources);
            return this.widgetCatalog;
          })
          .finally(() => {
            this.widgetCatalogPromise = null;
          });
      }

      return this.widgetCatalogPromise;
    },

    async ensureEditingRuntime() {
      if (this.editingRuntime) {
        return this.editingRuntime;
      }

      if (!this.editingRuntimePromise) {
        this.editingRuntimePromise = Promise.all([
          this.ensureWidgetCenterCatalogReady(),
          import('./editing-runtime.js')
        ]).then(([, mod]) => {
          this.editingRuntime = mod.applyEditingRuntime(this);
          return this.editingRuntime;
        }).finally(() => {
          this.editingRuntimePromise = null;
        });
      }

      return this.editingRuntimePromise;
    },

    async ensureWeatherRuntime() {
      if (this.weatherRuntime) {
        return this.weatherRuntime;
      }

      if (!this.weatherRuntimePromise) {
        this.weatherRuntimePromise = import('../../widgets/weather-runtime.js')
          .then((mod) => {
            this.weatherRuntime = mod;
            return mod;
          })
          .finally(() => {
            this.weatherRuntimePromise = null;
          });
      }

      return this.weatherRuntimePromise;
    },

    async ensurePersistenceWriteRuntime() {
      if (this.persistenceWriteRuntime) {
        return this.persistenceWriteRuntime;
      }

      if (!this.persistenceWriteRuntimePromise) {
        this.persistenceWriteRuntimePromise = import('../../widgets/persistence-write.js')
          .then((mod) => {
            this.persistenceWriteRuntime = mod;
            return mod;
          })
          .finally(() => {
            this.persistenceWriteRuntimePromise = null;
          });
      }

      return this.persistenceWriteRuntimePromise;
    },

    async ensureWidgetRendererRuntime(widgetType) {
      return ensureWidgetRendererRuntimeWithHost(this, widgetType);
    },

    onWidgetRendererReady(widgetType) {
      this.invalidateWidgetCache(widgetType);
      this.scheduleDesktopWidgetEnhancement();
    },

    onWidgetRendererError(widgetType) {
      this.invalidateWidgetCache(widgetType);
      this.scheduleDesktopWidgetEnhancement();
    },

    onWidgetDataChanged(widgetType) {
      this.invalidateWidgetCache(widgetType);
    },

    async beginWidgetDrag(widget, event) {
      if (event?.target?.closest?.('[data-bangumi-widget-retry], [data-random-tags-widget-retry], [data-widget-data-retry], [data-widget-source-retry]')) return;
      const runtime = await this.ensureEditingRuntime();
      return runtime.beginWidgetDrag.call(this, widget, event);
    },

    async beginIconDrag() {
      // The lazy editor replaces this method. A pointerdown cannot be replayed
      // after import() when the event target and capture may already be gone.
      if (this.canArrangeDesktopIcons) await this.ensureEditingRuntime();
    },

    /* ═══ Shell mount checks ═══ */

    ensureDesktopShellMounted() {
      const hasLayer = !!this.$refs.layer;
      const hasGridShell = !!this.$refs.gridShell;
      const hasGrid = !!this.$refs.grid;
      const shellVersion = this.$refs.surface?.dataset?.desktopShellVersion || '';
      const shellMatches = shellVersion === DESKTOP_SHELL_VERSION;
      const healKey = 'theme-desktop-shell-self-heal';
      if (hasLayer && hasGridShell && hasGrid && shellMatches) {
        sessionStorage.removeItem(healKey);
        desktopDebug('desktop shell mounted', {
          hasLayer,
          hasGridShell,
          hasGrid,
          shellVersion,
          expectedShellVersion: DESKTOP_SHELL_VERSION
        });
        return true;
      }

      desktopDebugWarn('desktop shell mismatch or missing nodes', {
        hasLayer,
        hasGridShell,
        hasGrid,
        shellVersion,
        expectedShellVersion: DESKTOP_SHELL_VERSION,
        willReload: !sessionStorage.getItem(healKey)
      });
      if (
        !sessionStorage.getItem(healKey) &&
        !isNavigationReady() &&
        typeof sessionStorage?.setItem === 'function' &&
        typeof window.location?.reload === 'function'
      ) {
        sessionStorage.setItem(healKey, '1');
        markStartupRecoveryReload();
        window.location.reload();
      }

      return false;
    },

    ensureDesktopNodesRendered() {
      const healKey = 'theme-desktop-nodes-self-heal';
      const expectedCount = this.enabled && this.isHome ? this.placedDesktopNodes.length : 0;
      const domNodeCount = this.$refs.grid?.querySelectorAll('.desktop-node-slot').length || 0;

      if (reconcileEarlyDesktopSurface(this)) {
        sessionStorage.removeItem(healKey);
        if (!this.startupSurfaceReady) {
          this.startupSurfaceReady = true;
          signalStartupReady('surface');
        }
        desktopDebug('desktop nodes rendered', { expectedCount, domNodeCount });
        return true;
      }

      desktopDebugWarn('desktop nodes missing from dom', {
        expectedCount,
        domNodeCount,
        willReload: !sessionStorage.getItem(healKey)
      });

      if (
        !sessionStorage.getItem(healKey) &&
        !isNavigationReady() &&
        typeof sessionStorage?.setItem === 'function' &&
        typeof window.location?.reload === 'function'
      ) {
        sessionStorage.setItem(healKey, '1');
        markStartupRecoveryReload();
        window.location.reload();
      }

      return false;
    },

    scheduleDesktopRenderCheck() {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          this.ensureDesktopNodesRendered();
        });
      });
    },

    async ensureDesktopWidgetSources({ retry = false } = {}) {
      const needed = !this.widgetsDisposed && this.enabled && this.sources?.hydrated !== true
        && this.placedWidgets.some(widgetNeedsHydratedSources);
      if (!needed) {
        this.widgetDataController?.abort();
        return null;
      }
      if (this.widgetDataPromise && !this.widgetDataController?.signal.aborted) return this.widgetDataPromise;
      if (this.widgetDataStatus === 'error' && !retry) return null;
      const controller = new AbortController();
      this.widgetDataController = controller;
      this.widgetDataStatus = 'loading';
      this.widgetDataPromise = ensureDesktopWidgetData({ signal: controller.signal })
        .then((protocol) => {
          if (controller.signal.aborted || this.widgetsDisposed) return null;
          // The protocol event normally applies it first; keep initialization
          // safe even when a cached request resolves before this host listens.
          if (this.sources?.hydrated !== true) this.applyHomeWidgetProtocol(protocol);
          this.widgetDataStatus = 'ready';
          return protocol;
        })
        .catch((error) => {
          if (controller.signal.aborted || this.widgetsDisposed) return null;
          this.widgetDataStatus = 'error';
          desktopDebugWarn('desktop widget data failed', { message: error?.message });
          return null;
        })
        .finally(() => {
          if (this.widgetDataController !== controller) return;
          this.widgetDataController = null;
          this.widgetDataPromise = null;
          if (!this.widgetsDisposed) this.invalidateWidgetCache();
        });
      return this.widgetDataPromise;
    },

    applyHomeWidgetProtocol(rawProtocol) {
      const bootstrap = normalizeDesktopWidgetProtocol(rawProtocol);
      if (!bootstrap.isHome || !bootstrap.sources.hydrated) return false;

      // Refresh home data and the next arrange action's direction while
      // preserving the current layout and any unsaved edits.
      this.iconArrangeDirection = bootstrap.iconArrangeDirection;
      this.modules = bootstrap.modules;
      this.sources = bootstrap.sources;

      // Catalog entries and rendered HTML depend on Finder/plugin sources.
      // Rebuild synchronously when the lazy catalog runtime is already ready;
      // otherwise its pending import will read the newly installed sources.
      this.widgetCatalog = this.widgetCatalogBuilder
        ? this.widgetCatalogBuilder(this.sources)
        : [];
      this.invalidateWidgetCache();
      this.syncWidgetRuntimes();
      this.dispatchNotificationWidgetsChange();
      this.homeDataHydrated = true;
      this.widgetDataStatus = 'ready';
      desktopDebug('desktop home protocol hydrated', {
        preservedWidgets: this.widgets.length,
        sourceKeys: Object.keys(this.sources)
      });
      return true;
    },

    hasPendingWidgetCenterOpen() {
      if (this.widgetCenterOpenPending) return true;
      try {
        return window.sessionStorage.getItem(WIDGET_CENTER_PENDING_STORAGE_KEY) === '1';
      } catch (_error) {
        return false;
      }
    },

    clearPendingWidgetCenterOpen() {
      this.widgetCenterOpenPending = false;
      try {
        window.sessionStorage.removeItem(WIDGET_CENTER_PENDING_STORAGE_KEY);
      } catch (_error) {
        // Storage can be unavailable in privacy-restricted browser contexts.
      }
    },

    async consumePendingWidgetCenterOpen() {
      if (!this.isHome || !this.hasPendingWidgetCenterOpen()) return false;
      this.clearPendingWidgetCenterOpen();
      return this.ensureDesktopEditingForAction('add');
    },

    async openWidgetCenterFromGlobalRequest(event) {
      if (event?.detail?.targetSurface && event.detail.targetSurface !== 'desktop') return false;
      window.dispatchEvent(new CustomEvent('theme-menubar-close'));
      if (!this.enabled || !this.editEnabled) return false;

      this.isHome = window.location.pathname === '/';
      if (this.isHome) {
        return this.ensureDesktopEditingForAction('add');
      }

      this.widgetCenterOpenPending = true;
      try {
        window.sessionStorage.setItem(WIDGET_CENTER_PENDING_STORAGE_KEY, '1');
      } catch (_error) {
        // The in-memory flag still covers PJAX navigation in this tab.
      }

      void navigate('/');
      return true;
    },

    captureNavigationGuardState() {
      return {
        mutationVersion: this.serverLayoutMutationVersion,
        savedMutationVersion: this.serverLayoutSavedMutationVersion,
        dirty: this.serverLayoutMutationVersion !== this.serverLayoutSavedMutationVersion,
        saving: this.serverLayoutSaving === true,
        editing: this.isEditing === true
      };
    },

    installNavigationGuard() {
      this.unregisterNavigationGuard?.();
      this.unregisterNavigationGuard = registerLeaveGuard({
        id: 'desktop-layout',
        capture: () => this.captureNavigationGuardState(),
        allow: (snapshot) => {
          if (snapshot.saving) {
            this.serverLayoutSaveState = 'saving';
            this.serverLayoutSaveMessage = '布局正在保存，请稍候再离开';
            return false;
          }
          if (!snapshot.dirty) return true;
          if (window.confirm('桌面布局有未保存修改。确定放弃这些修改并继续吗？')) return true;
          this.serverLayoutSaveState = 'dirty';
          this.serverLayoutSaveMessage = '已取消离开，请先保存或退出时放弃修改';
          return false;
        },
        isUnchanged: (snapshot) => {
          const current = this.captureNavigationGuardState();
          return Object.keys(snapshot).every((key) => current[key] === snapshot[key]);
        },
        commit: (snapshot) => {
          if (snapshot.dirty) this.discardDesktopEditingChanges();
          if (snapshot.editing) this.finishDesktopEditingSync();
        }
      });
    },

    handleDesktopBeforeUnload(event) {
      if (isCoveredNativeBeforeUnload(event, 'desktop-layout')) return;
      if (this.serverLayoutMutationVersion === this.serverLayoutSavedMutationVersion) return;
      event.preventDefault();
      event.returnValue = '';
    },

    /* ═══ Init ═══ */

    async init() {
      // Skip heavy init on error pages — no widgets/icons needed
      if (document.body?.dataset.errorPage === 'true') {
        desktopDebug('desktop init: error page, skipping');
        this.enabled = false;
        return;
      }

      desktopDebug('desktop runtime init start');
      const bootstrap = readDesktopWidgetsBootstrap();

      const frontendDefaults = [];

      const serverLayout = parseDesktopLayoutPayload(bootstrap.serverLayoutJson, bootstrap.layoutVersion || 'v1', 'server');
      const resolvedWidgets = serverLayout
        ? mergeDesktopWidgetLayout(frontendDefaults, serverLayout)
        : frontendDefaults;

      this.syncViewportState();
      this.enabled = !!bootstrap.enabled;
      this.isHome = window.location.pathname === '/';
      this.homeDataHydrated = bootstrap.sources?.hydrated === true;
      this.hideOnMobile = !!bootstrap.hideOnMobile;
      this.editEnabled = !!bootstrap.editEnabled;
      this.iconArrangeDirection = bootstrap.iconArrangeDirection;
      this.columns = toPositiveInt(bootstrap.columns, 12);
      this.gap = toPositiveInt(bootstrap.gap, 18);
      this.layoutVersion = bootstrap.layoutVersion || 'v1';
      this.siteUrl = bootstrap.siteUrl || '';
      this.themeName = bootstrap.themeName || 'theme-sky-blog-3';
      this.themeJsonConfigEndpoint = bootstrap.themeJsonConfigEndpoint || '';
      this.serverLayoutJson = bootstrap.serverLayoutJson || '';
      this.serverLayoutPayload = serverLayout;
      this.serverLoadedWidgetTypes = serverLoadedWidgetTypes(serverLayout);
      this.serverLayoutReloadRequired = false;
      setDesktopDebugAccess(false);
      this.modules = {
        weather: {
          cityName: (bootstrap.modules?.weather?.cityName || '').trim(),
          refreshMinutes: toPositiveInt(bootstrap.modules?.weather?.refreshMinutes, 30)
        }
      };
      this.sources = bootstrap.sources;
      this.defaultWidgets = resolvedWidgets.map((widget) => ({ ...widget }));
      this.syncDesktopBodyState();
      desktopDebug('desktop bootstrap', {
        enabled: this.enabled,
        isHome: this.isHome,
        layoutVersion: this.layoutVersion,
        columns: this.columns,
        gap: this.gap,
        widgetDefaults: this.defaultWidgets.length
      });

      this.widgets = this.defaultWidgets.map((widget) => ({ ...widget }));
      this.startCalendarRollover();
      this.calendarVisibilityHandler = () => {
        if (document.visibilityState === 'visible') {
          this.startCalendarRollover();
          this.scheduleDesktopWidgetEnhancement();
        }
      };
      document.addEventListener('visibilitychange', this.calendarVisibilityHandler);
      desktopDebug('desktop widgets initialized', {
        widgets: this.widgets.length
      });

      this.dispatchNotificationWidgetsChange();
      this.syncWidgetRuntimes();

      this.protocolHydrationHandler = (event) => {
        this.applyHomeWidgetProtocol(event.detail?.protocol);
      };
      this.themeSettingsWidgetSyncHandler = (event) => {
        const detail = event.detail || {};
        const weather = detail.weather || {};
        const previousCityName = this.modules.weather.cityName;
        const previousRefreshMinutes = this.modules.weather.refreshMinutes;

        this.enabled = detail.enabled === true;
        this.hideOnMobile = detail.hideOnMobile === true;
        this.editEnabled = detail.editEnabled === true;
        if (!this.enabled || !this.editEnabled) {
          this.closeDesktopContextMenu();
          this.resetDesktopIconSelection();
        }
        if (typeof detail.fallbackCover === 'string') {
          this.sources = { ...this.sources, fallbackCover: detail.fallbackCover };
        }
        this.modules = {
          ...this.modules,
          weather: {
            cityName: String(weather.cityName || '').trim(),
            refreshMinutes: toPositiveInt(weather.refreshMinutes, 30)
          }
        };
        this.syncViewportState();
        this.syncDesktopBodyState();
        this.syncWidgetRuntimes();
        this.dispatchNotificationWidgetsChange();
        this.invalidateWidgetCache();
        this.scheduleDesktopRenderCheck();
        void this.ensureDesktopWidgetSources();

        const weatherChanged = !detail.changedPath
          || previousCityName !== this.modules.weather.cityName
          || previousRefreshMinutes !== this.modules.weather.refreshMinutes;
        if (!weatherChanged || !this.enabled || !this.hasVisibleWeatherWidget()) return;

        if (this.themeSettingsWeatherTimer) {
          window.clearTimeout(this.themeSettingsWeatherTimer);
        }
        this.themeSettingsWeatherTimer = window.setTimeout(() => {
          this.themeSettingsWeatherTimer = null;
          void this.loadWeather(true);
        }, 600);
      };
      this.routeSyncHandler = async (event) => {
        if (event?.detail?.mode === 'local') return;
        const wasHome = this.isHome;
        this.isHome = window.location.pathname === '/';
        const skipDesktopRefresh = event?.type === SKY_VISIT_READY_EVENT
          && this.startupSurfaceReady && !wasHome && !this.isHome
          && !this.isEditing && !this.dragState.active && !this.hasUnsavedDesktopChanges()
          && !this.widgetDataPromise && !this.resizeVisibilityTimer && !this.hasPendingWidgetCenterOpen();
        if (!skipDesktopRefresh) {
          this.startCalendarRollover();
          this.syncViewportState();
        }
        if (this.enabled && this.isHome && !this.homeDataHydrated) {
          desktopDebugWarn('desktop home protocol was not hydrated before navigation ready');
        }
        this.closeDesktopContextMenu();
        if (!skipDesktopRefresh) this.invalidateWidgetCache();
        if (!this.isHome) {
          this.cancelWidgetConfigOptions?.();
          if (this.isEditing && typeof this.exitEditMode === 'function') {
            await this.exitEditMode({ force: true });
          }
        } else if (this.hasVisibleWeatherWidget() && !this.weatherState.loading && !this.weatherState.data) {
          // Defer weather load to avoid blocking content navigation
          (typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(fn, 1200))(() => this.loadWeather());
        }
        if (this.isHome) {
          await this.consumePendingWidgetCenterOpen();
        }
        this.syncDesktopBodyState();
        if (skipDesktopRefresh) return;
        this.scheduleDesktopRenderCheck();
        this.scheduleDesktopWidgetEnhancement();
      };

      this.resizeHandler = () => {
        const change = this.syncDesktopViewportMetrics();
        if (!change?.widthChanged) return;
        this.cancelIconArrangement?.();
        this.syncWidgetRuntimes();
        void this.ensureDesktopWidgetSources();
      };

      this.handleNotificationWidgetDragStart = (event) => {
        if (event.detail?.source && event.detail.source !== 'notification-center') return;
        const { widget, clientX, clientY, pointerId, rect, markup } = event.detail;
        this.beginWidgetDragFromNotification(widget, { clientX, clientY, pointerId, rect, markup });
      };
      this.handleWidgetContextMenu = (event) => {
        void this.openWidgetContextMenuFromEvent(event.detail || {});
      };
      this.handleOpenWidgetCenter = (event) => {
        void this.openWidgetCenterFromGlobalRequest(event);
      };
      this.handleBeforeUnload = (event) => {
        this.handleDesktopBeforeUnload(event);
      };

      window.addEventListener(DESKTOP_WIDGET_PROTOCOL_EVENT, this.protocolHydrationHandler);
      window.addEventListener(THEME_SETTINGS_WIDGET_SYNC_EVENT, this.themeSettingsWidgetSyncHandler);
      window.addEventListener(SKY_VISIT_READY_EVENT, this.routeSyncHandler);
      window.addEventListener('pageshow', this.routeSyncHandler);
      window.addEventListener('resize', this.resizeHandler);
      window.addEventListener('theme-notification-widget-drag-start', this.handleNotificationWidgetDragStart);
      window.addEventListener('theme-widget-context-menu', this.handleWidgetContextMenu);
      window.addEventListener('theme-open-widget-center', this.handleOpenWidgetCenter);
      this.installNavigationGuard();
      window.addEventListener('beforeunload', this.handleBeforeUnload);

      this.$nextTick(async () => {
        if (!this.ensureDesktopShellMounted()) {
          return;
        }
        this.syncGridMetrics();
        this.bootstrapDesktopIcons(serverLayout);
        this.syncGridMetrics();
        if (typeof window.ResizeObserver === 'function' && this.$refs.layer) {
          // Observe the viewport, not the grid whose content height depends on these metrics.
          let viewportFrame = null;
          const observer = new window.ResizeObserver(() => {
            if (viewportFrame !== null) return;
            viewportFrame = window.requestAnimationFrame(() => {
              viewportFrame = null;
              if (!this.widgetsDisposed) this.resizeHandler();
            });
          });
          observer.observe(this.$refs.layer);
          this.desktopViewportCleanup = () => {
            observer.disconnect();
            if (viewportFrame !== null) window.cancelAnimationFrame(viewportFrame);
          };
        }
        this.ensureDesktopLayoutIntegrity();
        this.syncDesktopBodyState();
        void this.ensureDesktopWidgetSources();
        desktopDebug('desktop post-bootstrap state', {
          widgets: this.widgets.length,
          icons: this.icons.length,
          visibleKeys: this.visibleDesktopNodeKeys
        });
        this.scheduleDesktopRenderCheck();

        // Deferred: weather (cache-first instant, API call idle)
        if (this.hasVisibleWeatherWidget()) {
          (typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(fn, 1200))(() => this.loadWeather());
        }

        // Deferred: widget renderer preload — shell + icons are critical,
        // widget bodies are deferred to idle time
        if (this.placedWidgets.length > 0) {
          (typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(fn, 800))(() => {
            Array.from(new Set(this.placedWidgets.map((widget) => widget.widget))).forEach((widgetType) => {
              this.ensureWidgetRendererRuntime(widgetType);
            });
          });
        }

        // Editing still blocks widget clicks before the document navigation controller.
        this.installWidgetClickDelegate();
        await this.consumePendingWidgetCenterOpen();
      });
    },

    destroy() {
      this.closeDesktopContextMenu();
      this.resetDesktopIconSelection();
      if (this.dragState.active) this.endDrag?.();
      this.disposeIconArrangement?.();
      this.unregisterNavigationGuard?.();
      this.unregisterNavigationGuard = null;
      window.removeEventListener(DESKTOP_WIDGET_PROTOCOL_EVENT, this.protocolHydrationHandler);
      window.removeEventListener(THEME_SETTINGS_WIDGET_SYNC_EVENT, this.themeSettingsWidgetSyncHandler);
      window.removeEventListener(SKY_VISIT_READY_EVENT, this.routeSyncHandler);
      window.removeEventListener('pageshow', this.routeSyncHandler);
      window.removeEventListener('resize', this.resizeHandler);
      this.desktopViewportCleanup?.();
      this.desktopViewportCleanup = null;
      if (this.resizeVisibilityTimer) window.clearTimeout(this.resizeVisibilityTimer);
      this.resizeVisibilityTimer = null;
      window.removeEventListener('theme-notification-widget-drag-start', this.handleNotificationWidgetDragStart);
      window.removeEventListener('theme-widget-context-menu', this.handleWidgetContextMenu);
      window.removeEventListener('theme-open-widget-center', this.handleOpenWidgetCenter);
      window.removeEventListener('beforeunload', this.handleBeforeUnload);
      this.widgetsDisposed = true;
      this.cancelWidgetConfigOptions?.();
      this.widgetDataController?.abort();
      this.weatherRequestId += 1;
      disposeLatestPostsSources(this);
      this.stopCalendarRollover();
      if (this.calendarVisibilityHandler) {
        document.removeEventListener('visibilitychange', this.calendarVisibilityHandler);
        this.calendarVisibilityHandler = null;
      }
      if (this.themeSettingsWeatherTimer) {
        window.clearTimeout(this.themeSettingsWeatherTimer);
        this.themeSettingsWeatherTimer = null;
      }
      this.clearWeatherRefreshTimer();
    },

    /* ═══ Computed getters ═══ */

    get placedWidgets() {
      if (this.shouldSuppressWidgetsOnMobile()) {
        return [];
      }
      return this.widgets
        .filter((widget) => !widget.hidden && widget.surface !== 'notification-center')
        .sort((left, right) => {
          if (left.y === right.y) return left.x - right.x;
          return left.y - right.y;
        });
    },

    get placedIcons() {
      return this.icons
        .slice()
        .sort((left, right) => {
          if (left.y === right.y) return left.x - right.x;
          return left.y - right.y;
        });
    },

    get placedDesktopNodes() {
      return [...this.placedIcons, ...this.placedWidgets].sort((left, right) => {
        if (left.y === right.y) return left.x - right.x;
        return left.y - right.y;
      });
    },

    get visibleDesktopNodes() {
      const visibleKeySet = new Set(this.visibleDesktopNodeKeys);
      return this.placedDesktopNodes.filter((node) => visibleKeySet.has(node.key));
    },

    get widgetCenterCategories() {
      if (!this.widgetCenterCategoriesBuilder) {
        return DEFAULT_WIDGET_CENTER_CATEGORIES;
      }
      return this.widgetCenterCategoriesBuilder(this.widgetCatalog);
    },

    get filteredWidgetCatalog() {
      const keyword = this.widgetCenterSearch.trim().toLowerCase();
      return this.widgetCatalog.filter((entry) => {
        if (this.widgetCenterCategory !== 'all' && entry.widget !== this.widgetCenterCategory) {
          return false;
        }

        if (!keyword) return true;
        const haystack = `${entry.title} ${entry.kicker || ''} ${entry.description || ''}`.toLowerCase();
        return haystack.includes(keyword);
      });
    },

    get groupedFilteredCatalog() {
      const items = this.filteredWidgetCatalog;
      if (!items.length) return [];
      const showHeaders = this.widgetCenterCategory === 'all' && !this.widgetCenterSearch.trim();
      if (!showHeaders) return items;

      const result = [];
      let lastWidget = '';
      for (const entry of items) {
        if (entry.widget !== lastWidget) {
          result.push({
            _type: 'header',
            _key: `hdr-${entry.widget}`,
            label: entry.title,
            description: entry.description || '',
            /* safe defaults so Alpine bindings on hidden card don't throw */
            widget: entry.widget, size: 'medium', catalogKey: '', sizeLabel: '', title: '', category: ''
          });
          lastWidget = entry.widget;
        }
        result.push(entry);
      }
      return result;
    },

    get showWidgetCenter() {
      return this.isEditing && this.editStage === 'add';
    },

    get gridStyle() {
      const contentRows = this.placedDesktopNodes.reduce(
        (maximum, node) => Math.max(maximum, Number(node.y || 1) + Number(node.h || 1) - 1),
        this.maxVisibleRows
      );
      const contentHeight = contentRows * this.cellSize + Math.max(0, contentRows - 1) * this.gap;
      return `--desktop-widget-columns:${this.currentColumns};--desktop-widget-gap:${this.gap}px;--desktop-widget-cell-size:${this.cellSize}px;width:${this.gridWidth}px;min-height:${contentHeight}px;`;
    },

    get previewStyle() {
      if (!this.previewPlacement || !this.dragState.active || !this.dragState.hasMoved) return '';
      return this.placementToAbsoluteStyle(this.previewPlacement);
    },

    get snapGuides() {
      if (!this.previewPlacement || !this.dragState.active || !this.dragState.hasMoved) {
        return [];
      }

      const stride = this.cellSize + this.gap;
      const fullHeight = this.maxVisibleRows * this.cellSize + Math.max(0, this.maxVisibleRows - 1) * this.gap;
      const left = (this.previewPlacement.x - 1) * stride;
      const top = (this.previewPlacement.y - 1) * stride;
      const width = this.previewPlacement.w * this.cellSize + Math.max(0, this.previewPlacement.w - 1) * this.gap;
      const height = this.previewPlacement.h * this.cellSize + Math.max(0, this.previewPlacement.h - 1) * this.gap;
      const centerX = left + width / 2;
      const centerY = top + height / 2;

      const guides = [
        {
          key: 'vertical',
          axis: 'vertical',
          style: `left:${centerX}px;top:0;height:${fullHeight}px;`
        },
        {
          key: 'horizontal',
          axis: 'horizontal',
          style: `left:0;top:${centerY}px;width:${this.gridWidth}px;`
        }
      ];
      const drop = this.dragState.iconDrop;
      if (drop) {
        for (const side of ['left', 'right', 'top', 'bottom']) {
          if (!drop[side]) continue;
          const vertical = side === 'left' || side === 'right';
          guides.push({
            key: side,
            axis: vertical ? 'vertical is-edge' : 'horizontal is-edge',
            style: vertical
              ? `left:${side === 'left' ? 1 : this.gridWidth - 1}px;top:0;height:${fullHeight}px;`
              : `left:0;top:${side === 'top' ? 1 : fullHeight - 1}px;width:${this.gridWidth}px;`
          });
        }
      }
      return guides;
    },

    get dragGhostStyle() {
      if (!this.dragState.active || !this.dragState.hasMoved || this.dragState.kind === 'marquee') return '';
      const left = this.dragState.pointerX - this.dragState.offsetX;
      const top = this.dragState.pointerY - this.dragState.offsetY;
      return `left:${left}px;top:${top}px;width:${this.dragState.width}px;height:${this.dragState.height}px;`;
    },

    get centerSheetStyle() {
      const offset = Math.max(0, this.centerSheetDrag.offsetY || 0);
      const tension = Math.min(offset / 220, 1);
      const scale = 1 - tension * 0.024;
      const radiusBonus = 14 * tension;
      const transition = this.centerSheetDrag.active ? 'none' : 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)';
      return `transform: translateY(${offset}px) scale(${scale.toFixed(4)}); transform-origin: center bottom; transition: ${transition}; --desktop-widget-center-tension:${tension.toFixed(4)}; --desktop-widget-center-radius-bonus:${radiusBonus.toFixed(2)}px;`;
    },

    get centerBackdropStyle() {
      const offset = Math.max(0, this.centerSheetDrag.offsetY || 0);
      const transition = this.centerSheetDrag.active ? 'none' : 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)';
      return `transform: translateY(${offset}px); transition: ${transition};`;
    },

    get canOpenDesktopContextMenu() {
      return this.enabled && this.editEnabled && this.isHome && !this.widgetsDisposed
        && (this.canManageDefaultDesktopLayout || (!this.serverLayoutAccessReady && this.sources.currentUser?.authenticated !== false))
        && !this.showWidgetCenter && !this.addIconForm.open && !this.widgetConfigForm.open;
    },

    get showDesktopContextMenu() {
      return this.desktopContextMenu.open && this.canOpenDesktopContextMenu && this.canManageDefaultDesktopLayout;
    },

    get desktopShortcutModifier() {
      const platform = String(navigator.userAgentData?.platform || navigator.platform || '');
      return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : 'Ctrl';
    },

    get desktopEditStatusText() {
      if (this.serverLayoutSaving || this.serverLayoutSaveState === 'saving') return '保存中…';
      if (this.serverLayoutSaveState === 'failed') {
        const message = this.serverLayoutSaveMessage || '';
        if (/刷新页面/.test(message)) return '需刷新页面后重新编辑';
        if (/其他窗口/.test(message)) return '其他窗口已更新，请重新编辑';
        if (/资源加载失败/.test(message)) return '资源加载失败';
        if (/登录状态|后台权限/.test(message)) return '请检查登录或权限';
        return '保存失败';
      }
      return this.hasUnsavedDesktopChanges() ? '未保存' : '';
    },

    /* 只按状态切换播报，连续拖动时不会反复宣读同一句“未保存”。 */
    get desktopEditStatusAnnouncement() {
      if (!this.isEditing) return '';
      if (this.serverLayoutSaving || this.serverLayoutSaveState === 'saving') return '正在保存桌面布局';
      if (this.serverLayoutSaveState === 'failed') {
        const text = this.serverLayoutSaveMessage || this.desktopEditStatusText;
        return text.startsWith('保存失败') ? text : `保存失败：${text}`;
      }
      if (this.hasUnsavedDesktopChanges()) return '桌面布局有未保存更改';
      return '';
    },

    get desktopEditStatusVisible() {
      if (!this.isEditing || this.showWidgetCenter || this.editStage !== 'decorate') return false;
      if (!this.canManageDefaultDesktopLayout) return false;
      return Boolean(
        this.serverLayoutSaving
        || this.serverLayoutSaveState === 'saving'
        || this.serverLayoutSaveState === 'failed'
        || this.hasUnsavedDesktopChanges()
      );
    },

    get desktopEditStatusClass() {
      if (this.serverLayoutSaving || this.serverLayoutSaveState === 'saving') return 'desktop-edit-feedback is-saving';
      if (this.serverLayoutSaveState === 'failed') return 'desktop-edit-feedback is-failed';
      return 'desktop-edit-feedback is-dirty';
    },

    get desktopEditStatusAction() {
      if (this.serverLayoutSaving) return '保存';
      if (this.serverLayoutSaveState === 'failed') {
        return /刷新页面|其他窗口/.test(this.serverLayoutSaveMessage || '') ? '' : '重试';
      }
      return this.hasUnsavedDesktopChanges() ? '保存' : '';
    },

    /* 实时区只在状态真正变化时写入，避免拖动图标时反复宣读同一句未保存提示。 */
    syncDesktopEditAnnouncement(element) {
      if (!element) return;
      const text = this.desktopEditStatusAnnouncement;
      if (element.textContent !== text) element.textContent = text;
    },

    get desktopLayoutSaveFeedbackText() {
      return this.serverLayoutSaveMessage || '';
    },

    get desktopLayoutSaveFeedbackClass() {
      return `desktop-widget-center-save-feedback is-${this.serverLayoutSaveState || 'idle'}`;
    },

    /* ═══ Desktop interaction ═══ */

    get canArrangeDesktopIcons() {
      return this.enabled && this.editEnabled && this.canManageDefaultDesktopLayout
        && this.isHome && this.isEditing && this.editStage === 'decorate' && !this.widgetsDisposed
        && !this.addIconForm.open && !this.widgetConfigForm.open;
    },

    syncDesktopBodyState() {
      document.body.classList.toggle('desktop-widget-center-open', this.showWidgetCenter);
      document.body.classList.toggle('desktop-editing', this.isEditing);
    },

    syncLayoutSnapshotAsDefaults(
      widgets = this.widgets,
      icons = this.icons,
      tombstones = this.iconTombstones
    ) {
      this.defaultWidgets = (cloneJsonValue(widgets) || []).map((widget) => ({
        ...widget,
        baseX: widget.baseX ?? widget.x,
        baseY: widget.baseY ?? widget.y
      }));
      this.defaultIcons = (cloneJsonValue(icons) || []).map((icon) => ({
        ...icon,
        baseX: icon.baseX ?? icon.x,
        baseY: icon.baseY ?? icon.y
      }));
      this.defaultIconTombstones = cloneJsonValue(tombstones) || [];
    },

    dispatchNotificationWidgetsChange() {
      window.dispatchEvent(new CustomEvent('theme-notification-widgets-change', {
        detail: {
          widgets: this.widgets.map((widget) => ({ ...widget })),
          modules: this.modules
        }
      }));
    },

    hasUnsavedDesktopChanges() {
      return this.serverLayoutMutationVersion !== this.serverLayoutSavedMutationVersion;
    },

    markDesktopLayoutDirty(message = '有未保存更改') {
      this.serverLayoutMutationVersion += 1;
      this.serverLayoutSaveState = 'dirty';
      this.serverLayoutSaveMessage = this.serverLayoutSaving
        ? '保存中；新的修改仍需再次保存'
        : message;
    },

    markRepairedLayoutForSave() {
      if (!this.layoutIntegrityRepaired) return;
      if (this.serverLayoutMutationVersion !== this.serverLayoutSavedMutationVersion) return;
      this.markDesktopLayoutDirty('旧布局位置已自动修正，保存后将永久生效');
    },

    desktopLayoutSaveButtonLabel() {
      if (this.serverLayoutSaving || this.serverLayoutSaveState === 'saving') return '保存中...';
      if (this.serverLayoutSaveState === 'saved') return '已保存';
      return '保存';
    },

    /* ═══ Server persistence ═══ */

    async probeServerLayoutConfigAccess(signal) {
      this.serverLayoutAccessReady = false;
      this.canManageDefaultDesktopLayout = false;
      setDesktopDebugAccess(false);

      if (!this.editEnabled || !this.themeJsonConfigEndpoint) {
        this.serverLayoutAccessReady = true;
        return false;
      }

      try {
        const { readThemeConfig } = await loadThemeConfigClient();
        if (signal?.aborted) return false;
        const { response } = await readThemeConfig(this.themeJsonConfigEndpoint, { signal });
        if (signal?.aborted) return false;
        this.canManageDefaultDesktopLayout = true;
        setDesktopDebugAccess(this.editEnabled && this.canManageDefaultDesktopLayout);
        desktopDebug('desktop default-layout capability checked', {
          endpoint: this.themeJsonConfigEndpoint,
          status: response.status,
          canManageDefaultDesktopLayout: this.canManageDefaultDesktopLayout
        });
      } catch (error) {
        if (signal?.aborted) return false;
        this.canManageDefaultDesktopLayout = false;
        setDesktopDebugAccess(false);
        desktopDebugWarn('desktop default-layout capability check failed', {
          endpoint: this.themeJsonConfigEndpoint,
          error: error.message
        });
      }

      this.serverLayoutAccessReady = true;
      return this.canManageDefaultDesktopLayout;
    },

    async saveLayoutJsonToServer(layoutJson, snapshot = null) {
      if (!this.themeJsonConfigEndpoint || !this.canManageDefaultDesktopLayout) {
        this.serverLayoutSaveState = 'failed';
        this.serverLayoutSaveMessage = '保存失败，请检查登录状态或后台权限';
        desktopDebugWarn('desktop default layout save skipped: no permission', {
          endpoint: this.themeJsonConfigEndpoint,
          themeName: this.themeName,
          canManageDefaultDesktopLayout: this.canManageDefaultDesktopLayout
        });
        return false;
      }

      if (this.serverLayoutSaving) {
        this.serverLayoutSaveState = 'dirty';
        this.serverLayoutSaveMessage = '已有保存任务进行中，请稍后再次保存';
        return false;
      }

      if (Alpine.store?.('themeSettings')?.desktopLayoutReloadRequired) {
        this.serverLayoutSaveState = 'failed';
        this.serverLayoutSaveMessage = '桌面图标设置已更新，当前编辑内容已保留。请刷新页面后重新编辑再保存。';
        return false;
      }

      const baselineLayoutJson = this.serverLayoutJson;

      const savedSnapshot = snapshot || {
        mutationVersion: this.serverLayoutMutationVersion,
        widgets: cloneJsonValue(this.widgets) || [],
        icons: cloneJsonValue(this.icons) || [],
        tombstones: cloneJsonValue(this.iconTombstones) || [],
        requiresDataReload: desktopLayoutNeedsDataReload(this.widgets, this.serverLoadedWidgetTypes)
      };

      this.serverLayoutSaving = true;
      this.serverLayoutSaveState = 'saving';
      this.serverLayoutSaveMessage = '保存中...';
      desktopDebug('desktop default layout save start', {
        endpoint: this.themeJsonConfigEndpoint,
        themeName: this.themeName,
        payloadSize: layoutJson.length
      });

      try {
        const originalTombstones = new Set(this.iconTombstones);
        const { applyDesktopLayoutJsonToThemeConfig, reconcileSavedDesktopLayout, assertPendingDesktopIconConflicts } = await this.ensurePersistenceWriteRuntime();
        assertPendingDesktopIconConflicts(this, layoutJson);
        const { assertDesktopLayoutBaseline } = await import('../../widgets/persistence-conflict.js');
        const { mutateThemeConfig } = await loadThemeConfigClient();
        const savedResult = await mutateThemeConfig(
          this.themeJsonConfigEndpoint,
          (currentConfig) => {
            assertDesktopLayoutBaseline(currentConfig, baselineLayoutJson, {
              settingsChanged: Alpine.store?.('themeSettings')?.desktopLayoutReloadRequired === true
            });
            return applyDesktopLayoutJsonToThemeConfig(currentConfig, layoutJson, baselineLayoutJson);
          }
        );

        const savedConfig = savedResult.config.spec?.value ?? savedResult.config.data ?? savedResult.config;
        const savedGroup = typeof savedConfig.widgets === 'string'
          ? JSON.parse(savedConfig.widgets) : savedConfig.widgets;
        const savedLayoutJson = savedGroup.layout_json;
        this.serverLayoutJson = savedLayoutJson;
        this.serverLayoutPayload = parseDesktopLayoutPayload(savedLayoutJson, this.layoutVersion, 'saved-server');
        reconcileSavedDesktopLayout(this, layoutJson, savedLayoutJson, savedSnapshot, originalTombstones);
        this.serverLayoutSavedMutationVersion = savedSnapshot.mutationVersion;
        this.layoutIntegrityRepaired = false;
        this.syncLayoutSnapshotAsDefaults(
          savedSnapshot.widgets,
          savedSnapshot.icons,
          savedSnapshot.tombstones
        );
        const hasNewerChanges = this.serverLayoutMutationVersion !== savedSnapshot.mutationVersion;
        this.serverLayoutReloadRequired = !hasNewerChanges && savedSnapshot.requiresDataReload === true;
        this.serverLayoutSaveState = hasNewerChanges ? 'dirty' : 'saved';
        this.serverLayoutSaveMessage = hasNewerChanges
          ? '本次快照已保存；保存期间的新修改仍未保存'
          : '已保存';
        desktopDebug('desktop default layout saved to server', {
          endpoint: this.themeJsonConfigEndpoint,
          themeName: this.themeName,
          payloadSize: layoutJson.length
        });
        return !hasNewerChanges;
      } catch (error) {
        this.serverLayoutSaveState = 'failed';
        this.serverLayoutSaveMessage = desktopLayoutSaveErrorMessage(error);
        desktopDebugWarn('desktop default layout save failed', {
          endpoint: this.themeJsonConfigEndpoint,
          themeName: this.themeName,
          error: error.message
        });
        return false;
      } finally {
        this.serverLayoutSaving = false;
      }
    },

    async saveDefaultLayoutToServer() {
      if (this.serverLayoutSaving) {
        this.serverLayoutSaveState = 'dirty';
        this.serverLayoutSaveMessage = '已有保存任务进行中，请稍后再次保存';
        return false;
      }

      let buildDesktopLayoutJsonString;
      try {
        ({ buildDesktopLayoutJsonString } = await this.ensurePersistenceWriteRuntime());
      } catch (error) {
        this.serverLayoutSaveState = 'failed';
        this.serverLayoutSaveMessage = desktopLayoutSaveErrorMessage(error);
        desktopDebugWarn('desktop default layout serializer load failed', { error: error?.message });
        return false;
      }
      const snapshot = {
        mutationVersion: this.serverLayoutMutationVersion,
        widgets: cloneJsonValue(this.widgets) || [],
        icons: cloneJsonValue(this.icons) || [],
        tombstones: cloneJsonValue(this.iconTombstones) || [],
        requiresDataReload: desktopLayoutNeedsDataReload(this.widgets, this.serverLoadedWidgetTypes)
      };
      // 将 tombstone 合并到 icons 数组末尾，写入 JSON 防止被删图标复活
      const iconsWithTombstones = [...snapshot.icons, ...snapshot.tombstones];
      // 保留宽屏列数基线，防止在较窄屏幕微调单个图标后将未动宽屏组件判定为越界损坏
      const persistedColumns = Math.max(
        Number(this.currentColumns) || 12,
        Number(this.serverLayoutPayload?.columns) || 0,
        ...snapshot.widgets
          .filter((w) => w && !w.hidden && w.surface !== 'notification-center')
          .map((w) => (Number(w.baseX ?? w.x) || 1) + Math.max(1, Number(w.w) || 1) - 1),
        ...snapshot.icons.map((i) => Number(i.baseX ?? i.x) || 1)
      );
      const layoutJson = buildDesktopLayoutJsonString(this.layoutVersion, snapshot.widgets, iconsWithTombstones, persistedColumns);
      return this.saveLayoutJsonToServer(layoutJson, snapshot);
    },

  }));
}
