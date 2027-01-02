/**
 * macOS 桌面小组件 — 节点渲染样式、天气加载与小组件正文增强 mixin
 */

import { renderDesktopIconGraphic } from '../../icons/index.js';
import { toPositiveInt } from '../../../../../shared/utils.js';
import { initLazyImages } from '../../shared/lazy-media.js';
import { initLazyComments } from '../../shared/lazy-comment.js';
import { createLogger } from '../../shared/debug.js';
import {
  renderWidgetBodyWithHost,
  widgetNeedsHydratedSources,
  retryBangumiWidgetDataWithHost,
  retryRandomTagsWidgetDataWithHost,
  retryFinderWidgetDataWithHost
} from '../../widgets/render-runtime.js';
import {
  normalizeWidgetAppearance,
  getWidgetCatalogEntry
} from '../../widgets/catalog-core.js';

const { log: widgetPjaxLog } = createLogger('desktop-widget-pjax');

export const widgetRuntimeMethods = {
  widgetCardClass(widget) {
    return `${this.widgetClassName(widget)}${widget.hidden ? ' is-hidden' : ''}`;
  },

  widgetClassName(widget) {
    const typeToken = String(widget.widget || 'widget')
      .toLowerCase()
      .replace(/[^\w]+/g, '-')
      .replace(/^-|-$/g, '');
    const states = [`is-${widget.size}`, `widget--${typeToken}`];
    if (this.isEditing) states.push('is-editing');
    if (this.dragState.active && this.dragState.hasMoved && this.dragState.key === widget.key) states.push('is-drag-source');
    return states.join(' ');
  },

  widgetTypeClass(widget) {
    const typeToken = String(widget.widget || 'widget')
      .toLowerCase()
      .replace(/[^\w]+/g, '-')
      .replace(/^-|-$/g, '');
    return `is-${widget.size} widget--${typeToken}`;
  },

  isIconNode(node) {
    return node?.kind === 'icon';
  },

  isWidgetNode(node) {
    return !this.isIconNode(node);
  },

  isDesktopNodeSelected(node) {
    return this.selectedDesktopKey === node.key || this.selectedIconKeys.has(node.key);
  },

  isDesktopDragSource(node) {
    return this.dragState.active && this.dragState.hasMoved
      && (this.dragState.key === node.key || this.dragState.iconKeys?.has(node.key));
  },

  desktopNodeClassName(node) {
    if (this.isIconNode(node)) {
      return [
        'desktop-icon',
        this.isDesktopNodeSelected(node) ? 'selected' : '',
        this.isDesktopDragSource(node) ? 'is-drag-source' : '',
        this.isEditing ? 'is-editing' : ''
      ].filter(Boolean).join(' ');
    }

    return this.widgetCardClass(node);
  },

  desktopNodeSlotClassName(node) {
    return [
      'desktop-node-slot',
      this.isIconNode(node) ? 'desktop-node-slot--icon' : 'desktop-node-slot--widget',
      this.isDesktopNodeSelected(node) ? 'is-selected' : '',
      this.isDesktopDragSource(node) ? 'is-drag-source' : '',
      this.isEditing ? 'is-editing' : ''
    ].filter(Boolean).join(' ');
  },

  desktopNodeContentClassName(node) {
    if (this.isIconNode(node)) {
      return this.desktopNodeClassName(node);
    }

    return this.widgetCardClass(node);
  },

  getDesktopNodeStyle(node) {
    return this.placementToAbsoluteStyle(node);
  },

  renderDesktopIconGraphic(node) {
    return renderDesktopIconGraphic(node?.subtype || 'folder');
  },

  widgetKicker(widget) {
    return getWidgetCatalogEntry(widget.widget)?.kicker || '桌面组件';
  },

  widgetAppearanceValue(widget) {
    return normalizeWidgetAppearance(widget?.appearance);
  },

  /* ═══ Weather ═══ */

  normalizeWeatherCityName(value) {
    return String(value || '').trim();
  },

  weatherEntryKey(cityName) {
    return this.normalizeWeatherCityName(cityName).toLowerCase();
  },

  resolveWeatherWidgetConfig(widget) {
    const meta = widget?.meta && typeof widget.meta === 'object' ? widget.meta : {};
    const cityName = this.normalizeWeatherCityName(meta.cityName) || this.normalizeWeatherCityName(this.modules.weather.cityName);
    const refreshMinutes = toPositiveInt(meta.refreshMinutes, this.modules.weather.refreshMinutes || 30);
    return {
      cityName,
      refreshMinutes: Math.min(Math.max(refreshMinutes, 10), 180),
      key: this.weatherEntryKey(cityName)
    };
  },

  resolveWeatherLoadTargets() {
    const targets = new Map();
    this.placedWidgets
      .filter((widget) => widget.widget === 'system.weather')
      .forEach((widget) => {
        const config = this.resolveWeatherWidgetConfig(widget);
        if (config.cityName && config.key) {
          targets.set(config.key, config);
        }
      });
    return Array.from(targets.values());
  },

  async loadWeather(forceRefresh = false) {
    if (this.widgetsDisposed) return;
    if (!this.hasVisibleWeatherWidget()) {
      this.clearWeatherRefreshTimer();
      return;
    }
    // Dedup: skip if already in-flight (pageshow + $nextTick can race)
    if (this.weatherState.loading && !forceRefresh) {
      return;
    }

    const targets = this.resolveWeatherLoadTargets();
    if (!targets.length) {
      this.weatherState = {
        loading: false,
        error: '请先在后台为天气组件配置城市。',
        data: null,
        entries: {}
      };
      this.clearWeatherRefreshTimer();
      return;
    }

    const requestId = ++this.weatherRequestId;
    const {
      loadCachedDesktopWidgetWeather,
      saveDesktopWidgetWeather,
      fetchDesktopWidgetWeather
    } = await this.ensureWeatherRuntime();
    if (requestId !== this.weatherRequestId) return;

    const nextEntries = { ...(this.weatherState.entries || {}) };
    const pendingTargets = [];

    targets.forEach((target) => {
      if (!forceRefresh) {
        const cached = loadCachedDesktopWidgetWeather(target.cityName, target.refreshMinutes);
        if (cached) {
          nextEntries[target.key] = {
            loading: false,
            error: '',
            data: cached
          };
          return;
        }
      }
      pendingTargets.push(target);
      nextEntries[target.key] = {
        loading: true,
        error: '',
        data: nextEntries[target.key]?.data || null
      };
    });

    const primaryKey = targets[0]?.key || '';
    const primaryEntry = nextEntries[primaryKey] || null;
    if (!pendingTargets.length && primaryEntry?.data) {
      this.weatherState = {
        loading: false,
        error: '',
        data: primaryEntry.data,
        entries: nextEntries
      };
      this.invalidateWidgetCache();
      this.scheduleWeatherRefresh();
      return;
    }

    this.weatherState = {
      ...this.weatherState,
      entries: nextEntries,
      loading: true,
      error: ''
    };

    try {
      const results = await Promise.allSettled(
        pendingTargets.map(async (target) => {
          const data = await fetchDesktopWidgetWeather(target.cityName);
          saveDesktopWidgetWeather(target.cityName, data);
          return { target, data };
        })
      );
      if (requestId !== this.weatherRequestId) return;

      const resolvedEntries = { ...(this.weatherState.entries || {}) };
      results.forEach((result, index) => {
        const target = pendingTargets[index];
        if (result.status === 'fulfilled') {
          resolvedEntries[target.key] = {
            loading: false,
            error: '',
            data: result.value.data
          };
          return;
        }

        resolvedEntries[target.key] = {
          loading: false,
          error: '天气数据暂时不可用。',
          data: resolvedEntries[target.key]?.data || null
        };
      });

      const resolvedPrimary = resolvedEntries[primaryKey] || Object.values(resolvedEntries).find((entry) => entry?.data);
      this.weatherState = {
        loading: false,
        error: resolvedPrimary?.error || '',
        data: resolvedPrimary?.data || null,
        entries: resolvedEntries
      };
      this.invalidateWidgetCache();
      this.scheduleWeatherRefresh();
    } catch (_error) {
      if (requestId !== this.weatherRequestId) return;

      this.weatherState = {
        loading: false,
        error: '天气数据暂时不可用。',
        data: null,
        entries: Object.fromEntries(targets.map((target) => [target.key, {
          loading: false,
          error: '天气数据暂时不可用。',
          data: this.weatherState.entries?.[target.key]?.data || null
        }]))
      };
      this.invalidateWidgetCache();
      this.scheduleWeatherRefresh();
    }
  },

  /* ═══ Widget body rendering ═══ */

  renderWidgetBody(widget, options = {}) {
    if (this.widgetDataStatus === 'error' && this.sources?.hydrated !== true
      && widgetNeedsHydratedSources(widget) && options.preview !== true) {
      return '<div class="desktop-widget-empty desktop-widget-render-error" role="alert"><strong>内容暂时无法加载</strong><button type="button" class="desktop-widget-data-retry" data-widget-data-retry>重试</button></div>';
    }
    const renderOptions = {
      ...options,
      surface: options.surface || widget?.surface || 'desktop',
      mode: options.mode || (options.preview === true ? 'preview' : 'live'),
      compact: options.preview === true ? false : (!this.isMobileViewport && this.cellSize <= 60)
    };
    return renderWidgetBodyWithHost(this, widget, renderOptions);
  },

  retryWidgetData(widget, event) {
    if (event?.target?.closest?.('[data-widget-source-retry]')) {
      event.preventDefault();
      event.stopPropagation();
      void retryFinderWidgetDataWithHost(this, widget)?.catch(() => {});
      return;
    }
    if (event?.target?.closest?.('[data-random-tags-widget-retry]')) {
      event.preventDefault();
      event.stopPropagation();
      void retryRandomTagsWidgetDataWithHost(this, widget)?.catch(() => {});
      return;
    }
    if (event?.target?.closest?.('[data-widget-data-retry]')) {
      event.preventDefault();
      event.stopPropagation();
      void this.ensureDesktopWidgetSources({ retry: true });
      return;
    }
    if (!event?.target?.closest?.('[data-bangumi-widget-retry]')) return;
    event.preventDefault();
    event.stopPropagation();
    void retryBangumiWidgetDataWithHost(this, widget)?.catch(() => {});
  },

  /** Invalidate widget render cache (call after data/layout changes) */
  invalidateWidgetCache(widgetType = '') {
    if (this._widgetHtmlCache) {
      if (!widgetType) {
        this._widgetHtmlCache.clear();
      } else {
        const prefix = `${String(widgetType)}:`;
        Array.from(this._widgetHtmlCache.keys()).forEach((key) => {
          if (String(key).includes(prefix) || String(key).startsWith(`${widgetType}:`)) {
            this._widgetHtmlCache.delete(key);
          }
        });
      }
    }
    this.scheduleDesktopWidgetEnhancement();
  },

  /**
   * Enhance real desktop widget bodies after x-html rendering.
   * Only targets `.desktop-widgets-grid .desktop-widget-body`, never
   * the widget-center preview area.
   */
  enhanceDesktopWidgetBodies(root) {
    const grid = root || this.$refs.grid;
    if (!grid) return;

    const bodies = grid.querySelectorAll('.desktop-widget-body');
    if (!bodies.length) return;

    bodies.forEach((body) => {
      initLazyImages(body);
      initLazyComments(body);
    });

    if (grid.querySelector('[data-douban-showcase]')) {
      void import('../../../../../widgets/plugin/douban-showcase/runtime.js')
        .then((runtime) => runtime.enhanceDoubanShowcaseWidgets?.(grid))
        .catch(() => {});
    }

    if (grid.querySelector('[data-tag-focus]')) {
      void import('../../../../../widgets/halo/random-tags/render.js')
        .then((runtime) => runtime.ensureTagFocusRotation?.(grid))
        .catch(() => {});
    }

    widgetPjaxLog('enhance:', bodies.length, 'bodies');
  },

  /**
   * Schedule widget enhancement after x-html has finished rendering.
   * Uses double-rAF inside $nextTick to guarantee DOM is settled.
   * Coalesces rapid-fire calls — only the last scheduled run executes.
   */
  scheduleDesktopWidgetEnhancement() {
    if (this._widgetEnhanceScheduled) return;
    this._widgetEnhanceScheduled = true;
    if (this._widgetEnhanceRafId) {
      cancelAnimationFrame(this._widgetEnhanceRafId);
      this._widgetEnhanceRafId = 0;
    }
    this.$nextTick(() => {
      this._widgetEnhanceRafId = requestAnimationFrame(() => {
        this._widgetEnhanceRafId = requestAnimationFrame(() => {
          this._widgetEnhanceRafId = 0;
          this._widgetEnhanceScheduled = false;
          this.enhanceDesktopWidgetBodies();
        });
      });
    });
  },

  /**
   * Capture widget clicks only while editing. Normal links keep their
   * native event path for the document navigation controller or browser.
   */
  installWidgetClickDelegate() {
    if (this._widgetClickDelegateInstalled) return;
    const grid = this.$refs.grid;
    if (!grid) return;
    this._widgetClickDelegateInstalled = true;

    grid.addEventListener('click', (e) => {
      if (!this.isEditing || !e.target.closest('.desktop-widget-card')
        || e.target.closest('.desktop-widget-remove-btn')) return;
      e.preventDefault();
      e.stopPropagation();
      widgetPjaxLog('navigation blocked in edit mode');
    }, true);

    widgetPjaxLog('edit click guard installed on grid');
  }
};
