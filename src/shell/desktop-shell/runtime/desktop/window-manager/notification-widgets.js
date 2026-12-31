import { parseDesktopLayoutPayload, mergeDesktopWidgetLayout } from '../../widgets/persistence-read.js';
import { getWidgetCatalogEntry, normalizeWidgetAppearance, normalizeWidgetInstance } from '../../widgets/catalog-core.js';
import { ensureWidgetRendererRuntime, retryBangumiWidgetDataWithHost, retryRandomTagsWidgetDataWithHost, retryFinderWidgetDataWithHost } from '../../widgets/render-runtime.js';
import { createFlipReorderController } from '../../../../../core/motion/flip-reorder.ts';
import { getDesktopWidgetProtocol, normalizeWeatherCityName, notificationWeatherEntryKey } from './header-time.js';

const LOCAL_NOTIFICATION_WIDGETS = new Set(['system.clock', 'system.calendar', 'system.weather']);

function normalizeNotificationCenterWidgets(widgets = []) {
  return widgets
    .filter((widget) => !widget.hidden && widget.surface === 'notification-center')
    .sort((left, right) => (left.order || 0) - (right.order || 0))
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

export function createNotificationWidgetMethods() {
  return {
    captureNotificationWidgetRects() {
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
    },
    animateNotificationWidgetRects(beforeRects) {
      if (!beforeRects?.size || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
        return;
      const panel = this.$refs?.notificationCenterPanel || document.getElementById('notification-center-panel');
      if (!panel || !this._notificationFlip)
        return;
      this._notificationFlip.playReflow(panel.querySelectorAll('[data-notification-widget-card]'));
    },
    notificationWidgetNeedsHomeData(widget) {
      const widgetType = String(widget?.widget || '').trim();
      return !!widgetType && !LOCAL_NOTIFICATION_WIDGETS.has(widgetType);
    },
    syncNotificationWidgets(widgets = null, options = {}) {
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
        this.$nextTick(() => {
          this.animateNotificationWidgetRects(options.beforeRects);
          this.scheduleNotificationWidgetEnhancement();
        });
      }
    },
    notificationWidgetDropPreviewStyle() {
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
    },
    enhanceNotificationWidgets(_tick = 0) {
      if (this.notificationCenterVisible)
        queueMicrotask(() => this.scheduleNotificationWidgetEnhancement());
    },
    hasNotificationWeatherWidget() {
      return this.notificationWidgets.some((widget) => widget.widget === 'system.weather');
    },
    ensureNotificationWeatherRuntime() {
      if (!this.notificationWeatherRuntimePromise) {
        this.notificationWeatherRuntimePromise = import('../../widgets/weather-runtime.js').catch((error) => {
          this.notificationWeatherRuntimePromise = null;
          throw error;
        });
      }
      return this.notificationWeatherRuntimePromise;
    },
    resolveNotificationWeatherWidgetConfig(widget) {
      const protocol = getDesktopWidgetProtocol();
      const weatherModule = this.notificationWeatherDefaults || protocol.modules?.weather || {};
      const meta = widget?.meta && typeof widget.meta === 'object' ? widget.meta : {};
      const cityName = normalizeWeatherCityName(meta.cityName) || normalizeWeatherCityName(weatherModule.cityName);
      const refreshMinutes = Number.parseInt(meta.refreshMinutes ?? weatherModule.refreshMinutes ?? 30, 10);
      return {
        cityName,
        refreshMinutes: Math.min(Math.max(Number.isFinite(refreshMinutes) ? refreshMinutes : 30, 10), 240),
        key: notificationWeatherEntryKey(cityName)
      };
    },
    resolveNotificationWeatherLoadTargets() {
      const targets = new Map();
      this.notificationWidgets.filter((widget) => widget.widget === 'system.weather').forEach((widget) => {
        const config = this.resolveNotificationWeatherWidgetConfig(widget);
        if (config.cityName && config.key) {
          targets.set(config.key, config);
        }
      });
      return Array.from(targets.values());
    },
    clearNotificationWeatherRefreshTimer() {
      if (!this.notificationWeatherRefreshTimer)
        return;
      window.clearTimeout(this.notificationWeatherRefreshTimer);
      this.notificationWeatherRefreshTimer = null;
    },
    scheduleNotificationWeatherRefresh() {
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
    },
    async loadNotificationWeather(forceRefresh = false) {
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
        const results = await Promise.allSettled(pendingTargets.map(async (target) => {
          const data = await fetchDesktopWidgetWeather(target.cityName);
          saveDesktopWidgetWeather(target.cityName, data);
          return { target, data };
        }));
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
          loading: false,
          error: resolvedPrimary?.error || '',
          data: resolvedPrimary?.data || null,
          entries: resolvedEntries
        };
      }
      catch (_error) {
        if (requestId !== this.notificationWeatherRequestId)
          return;
        this.notificationWeatherState = {
          loading: false,
          error: '天气数据暂时不可用。',
          data: null,
          entries: Object.fromEntries(targets.map((target) => [
            target.key,
            { loading: false, error: '天气数据暂时不可用。', data: this.notificationWeatherState.entries?.[target.key]?.data || null }
          ]))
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
    },
    ensureNotificationWidgetRenderer(widgetType) {
      return ensureWidgetRendererRuntime({
        widgetRenderers: this.notificationWidgetRenderers,
        widgetRendererPromises: this.notificationWidgetRendererPromises,
        widgetRenderVersions: this.notificationWidgetRenderVersions,
        widgetRendererErrors: this.notificationWidgetRendererErrors,
        onWidgetRendererReady: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        },
        onWidgetRendererError: () => {
          this.notificationWidgetHtmlCache.clear();
          this.notificationWidgetRenderTick += 1;
        }
      }, widgetType);
    },
    notificationWidgetCardClass(widget) {
      const typeToken = String(widget?.widget || 'widget').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
      return [
        `is-${widget?.size || 'medium'}`,
        `widget--${typeToken}`,
        this.draggingWidgetKey === widget?.key ? 'is-drag-source' : ''
      ].filter(Boolean).join(' ');
    },
    notificationWidgetKicker(widget) {
      return getWidgetCatalogEntry(widget?.widget)?.kicker || '桌面组件';
    },
    notificationWidgetAppearanceValue(widget) {
      return normalizeWidgetAppearance(widget?.appearance);
    },
    retryNotificationBangumiWidget(widget, event) {
      if (!event?.target?.closest?.('[data-bangumi-widget-retry], [data-random-tags-widget-retry], [data-widget-source-retry]'))
        return;
      event.preventDefault();
      event.stopPropagation();
      const host = {
        bangumiWidgetDataStore: undefined,
        widgetRenderVersions: this.notificationWidgetRenderVersions,
        _widgetHtmlCache: this.notificationWidgetHtmlCache,
        onWidgetDataChanged: () => { this.notificationWidgetRenderTick += 1; }
      };
      const retry = event?.target?.closest?.('[data-widget-source-retry]') ? retryFinderWidgetDataWithHost
        : widget?.widget === 'halo.random_tags' ? retryRandomTagsWidgetDataWithHost : retryBangumiWidgetDataWithHost;
      void retry(host, widget)?.catch(() => { });
    },
    dispatchNotificationWidgetCommand(widget, action, event = null) {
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
          source: 'notification-center',
          x: event?.clientX || window.innerWidth - 220,
          y: event?.clientY || 160
        }
      }));
    },
    openNotificationWidgetEditor() {
      window.dispatchEvent(new CustomEvent('theme-open-widget-center', {
        detail: {
          source: 'notification-center',
          targetSurface: 'desktop'
        }
      }));
    },
    isNotificationWidgetEditingActive() {
      return document.body.classList.contains('desktop-widget-center-open')
        || document.body.classList.contains('desktop-editing');
    },
    beginNotificationWidgetDrag(widget, event) {
      if (event?.target?.closest?.('[data-bangumi-widget-retry], [data-random-tags-widget-retry], [data-widget-source-retry]'))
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
          source: 'notification-center',
          widget: { ...widget },
          clientX: event.clientX,
          clientY: event.clientY,
          pointerId: event.pointerId ?? null,
          rect,
          markup
        }
      }));
      event.preventDefault();
    }
  };
}
