/**
 * 编辑态 · 组件中心 · 组件增删替换 · 中心面板手势
 *
 * 所有方法通过 spread 注入 Alpine.data，内部使用 this 访问组件状态。
 */

import {
  DESKTOP_WIDGET_SIZE_MAP,
  normalizeWidgetSize,
  normalizeWidgetAppearance,
  createWidgetInstance,
  getWidgetCatalogEntry,
  generateWidgetTitle
} from '../../widgets/catalog-core.js';
import { flattenCategoryTree } from '../../../../../widgets/shared/data.js';
import { cloneJsonValue } from '../../shared/utils.js';
import { markStartupRecoveryReload } from '../../../../../shared/startup-signals.js';
import { withRequestDeadline } from '../../../../../shared/request-deadline.js';
import { showToast } from '../../../../../core/motion/toast.ts';
import { computeAnchoredPosition, openOverlay } from '../../../../../core/overlay/index.ts';
import { animateIconArrangement, cancelIconArrangement } from './icon-arrangement-motion.js';

const PHOTO_GROUPS_API = '/apis/api.photo.halo.run/v1alpha1/photogroups';

function ownsWidgetEditingTask(host, generation) {
  return host.isHome && host.isEditing && !host.widgetsDisposed
    && generation === (host.widgetConfigAddGeneration || 0);
}

function positionDesktopMenu(menu, x, y) {
  // Layout dimensions exclude the shared popover's entrance scale.
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const anchored = computeAnchoredPosition({
    triggerRect: { left: x, top: y, width: 0, height: 0 },
    floatingSize: { width, height },
    viewport: { width: window.innerWidth, height: window.innerHeight },
    offsetPx: 0, marginPx: 16
  });
  const left = anchored.x;
  const top = Math.max(44, anchored.y);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  // Clamping on short screens can put the trigger between two corners.
  const ox = Math.min(width, Math.max(0, x - left));
  const oy = Math.min(height, Math.max(0, y - top));
  menu.style.setProperty('--popover-origin', `${ox}px ${oy}px`);
}

function desktopMenuItems(menu) {
  return Array.from(menu.querySelectorAll('[role="menuitem"]'))
    .filter((item) => !item.disabled && item.getClientRects().length);
}

export const editModeMethods = {
  animateIconArrangement,
  cancelIconArrangement,
  disposeIconArrangement() {
    this.cancelIconArrangement();
    this.iconArrangementToast?.dismiss(false);
    this.iconArrangementToast = null;
  },

  async presentDesktopContextMenu({ node, x, y, source, trigger, keyboard }, signal) {
    const canManage = this.serverLayoutAccessReady
      ? this.canManageDefaultDesktopLayout
      : await this.probeServerLayoutConfigAccess(signal);
    if (signal.aborted || !canManage || !this.canOpenDesktopContextMenu || !trigger?.isConnected) return false;

    if (keyboard) {
      const rect = trigger.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
    this.resetDesktopIconSelection();
    this.selectedDesktopKey = node?.key || null;
    this.desktopContextMenu = {
      open: true, isEditing: this.isEditing, x, y,
      targetKind: !node ? 'desktop' : this.isIconNode(node) ? 'icon' : 'widget',
      targetKey: node?.key || '',
      sourceSurface: source || node?.surface || 'desktop'
    };
    const menu = this.$refs.contextMenu;
    const position = () => {
      if (!signal.aborted) positionDesktopMenu(menu, x, y);
    };
    const observer = window.ResizeObserver && new window.ResizeObserver(position);
    signal.addEventListener('abort', () => {
      observer?.disconnect();
      if (menu.contains(document.activeElement)) document.activeElement.blur();
      menu.inert = menu.hidden = true;
    }, { once: true });
    this._contextMenuOverlayHandle = openOverlay({
      id: 'desktop-context-menu',
      triggerEl: trigger,
      onClose: () => {
        if (!signal.aborted) this.closeDesktopContextMenu();
      }
    });

    // Let Alpine create the correct groups, then measure and reveal in one frame.
    await this.$nextTick();
    if (signal.aborted || !this.showDesktopContextMenu || !trigger.isConnected || !menu.isConnected) return false;
    menu.hidden = false;
    menu.scrollTop = 0;
    position();
    observer?.observe(menu);
    window.addEventListener('resize', position, { signal });
    document.addEventListener('focusin', (event) => {
      if (!menu.contains(event.target)) this.closeDesktopContextMenu();
    }, { signal });
    menu.inert = false;
    const first = keyboard && desktopMenuItems(menu)[0];
    (first || menu).focus({ preventScroll: true });
    return true;
  },

  moveDesktopMenuFocus(event) {
    if (event.pointerType === 'touch' || !this.showDesktopContextMenu) return;
    const target = event.target.closest('[role="menuitem"]:enabled') || this.$refs.contextMenu;
    if (document.activeElement !== target) target.focus({ preventScroll: true });
  },

  handleDesktopContextMenuKeydown(event) {
    const { key } = event;
    if (key === 'Tab' || key === 'Escape') {
      if (key === 'Escape') event.preventDefault();
      event.stopPropagation();
      this.closeDesktopContextMenu(true);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    const items = desktopMenuItems(this.$refs.contextMenu);
    if (!items.length) return;
    const current = items.indexOf(document.activeElement);
    let next = key === 'End' || key === 'ArrowUp' ? items.length - 1 : 0;
    if (current !== -1 && key.startsWith('Arrow')) {
      next = (current + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    }
    items[next].focus({ preventScroll: true });
    items[next].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  },

  /* ── 编辑态进出 ── */

  async saveDesktopEditing() {
    if (this.serverLayoutSaving) {
      this.serverLayoutSaveState = 'dirty';
      this.serverLayoutSaveMessage = '已有保存任务进行中，请稍后再次保存';
      return false;
    }

    if (this.canManageDefaultDesktopLayout) {
      const saved = await this.saveDefaultLayoutToServer();
      if (!saved) return false;
    }

    await this.exitEditMode({ force: true });
    if (this.serverLayoutReloadRequired) {
      this.serverLayoutReloadRequired = false;
      markStartupRecoveryReload();
      window.location.reload();
      return true;
    }
    /* 保存成功并退出编辑后才提示一次；编辑区内的失败/未保存反馈由
       desktop-edit-feedback 承担，二者不会同时出现。 */
    if (this.canManageDefaultDesktopLayout) {
      showToast({ message: '布局已保存', tone: 'success', durationMs: 2600 });
    }
    return true;
  },

  enterEditMode(stage = 'add') {
    this.resetDesktopIconSelection();
    this.closeDesktopContextMenu();
    this.endCenterSheetDrag(true);
    this.isEditing = true;
    this.editStage = stage === 'decorate' ? 'decorate' : 'add';
    this._widgetCenterOpenedAt = Date.now();
    this.widgetCenterCategory = 'all';
    this.widgetCenterSearch = '';
    const hasUnsavedChanges = this.hasUnsavedDesktopChanges();
    this.serverLayoutSaveState = hasUnsavedChanges ? 'dirty' : 'idle';
    this.serverLayoutSaveMessage = hasUnsavedChanges ? '有未保存更改' : '';
    this.ensureWidgetCenterSelections();
    this.syncDesktopBodyState();
  },

  discardDesktopEditingChanges() {
    this.resetDesktopIconSelection();
    this.disposeIconArrangement();
    this.widgets = cloneJsonValue(this.defaultWidgets) || [];
    this.icons = cloneJsonValue(this.defaultIcons) || [];
    this.iconTombstones = cloneJsonValue(this.defaultIconTombstones) || [];
    this.serverLayoutMutationVersion = this.serverLayoutSavedMutationVersion;
    this.layoutIntegrityRepaired = false;
    this.serverLayoutReloadRequired = false;
    this.serverLayoutSaveState = 'idle';
    this.serverLayoutSaveMessage = '已放弃未保存更改';
    this.selectedDesktopKey = null;
    this.previewPlacement = null;
    this.invalidateWidgetCache();
    this.syncGridMetrics();
    this.syncWidgetRuntimes();
    this.dispatchNotificationWidgetsChange();
  },

  async exitEditMode(options = {}) {
    const force = options?.force === true;
    if (!force && this.serverLayoutSaving) {
      this.serverLayoutSaveState = 'saving';
      this.serverLayoutSaveMessage = '布局正在保存，请稍候再退出';
      return false;
    }
    if (!force && this.hasUnsavedDesktopChanges()) {
      const confirmed = window.confirm('桌面布局有未保存修改。确定放弃这些修改并退出吗？');
      if (!confirmed) {
        this.serverLayoutSaveState = 'dirty';
        this.serverLayoutSaveMessage = '请先保存，或再次退出并确认放弃修改';
        return false;
      }
      this.discardDesktopEditingChanges();
    }

    return this.finishDesktopEditingSync();
  },

  finishDesktopEditingSync() {
    this.resetDesktopIconSelection?.();
    this.disposeIconArrangement();
    this.cancelWidgetConfigOptions();
    this.closeDesktopContextMenu();
    this.endCenterSheetDrag(true);
    this.isEditing = false;
    this.editStage = 'add';
    this.previewPlacement = null;
    if (this.dragState?.active) this.endDrag();
    this.syncDesktopBodyState();
    return true;
  },

  cancelWidgetConfigOptions() {
    this.widgetConfigAddGeneration = (this.widgetConfigAddGeneration || 0) + 1;
    this.widgetConfigOptionsRequestId = (this.widgetConfigOptionsRequestId || 0) + 1;
    this.widgetConfigOptionsAbortController?.abort();
    this.widgetConfigOptionsAbortController = null;
    this.widgetConfigOptionsPromise = null;
  },

  setEditStage(stage) {
    if (!this.isEditing) return;
    this.resetDesktopIconSelection();
    this.endCenterSheetDrag(true);
    this.editStage = stage === 'decorate' ? 'decorate' : 'add';
    this.previewPlacement = null;
    if (this.editStage === 'add') {
      this.closeDesktopContextMenu();
      this._widgetCenterOpenedAt = Date.now();
      this.ensureWidgetCenterSelections();
    }
    this.syncDesktopBodyState();
  },

  /* ── 中心面板下拉手势 ── */

  getCenterSheetDampedOffset(delta) {
    if (delta <= 0) return 0;
    if (delta <= 108) return delta * 0.66;
    return Math.min(236, 71 + Math.pow(delta - 108, 0.9) * 6.2);
  },

  beginCenterSheetDrag(event) {
    if (!this.showWidgetCenter) return;
    if (this.centerSheetDrag.active) return;

    const isMouseEvent = event.type === 'mousedown';
    if (isMouseEvent && event.button !== 0) return;

    this.centerSheetDrag = {
      active: true,
      source: isMouseEvent ? 'mouse' : 'pointer',
      pointerId: event.pointerId ?? null,
      startY: event.clientY,
      currentY: event.clientY,
      rawOffsetY: 0,
      offsetY: 0
    };

    if (!isMouseEvent && event.currentTarget?.setPointerCapture && event.pointerId !== undefined) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch (error) {
        // Ignore pointer capture failures and fall back to document listeners.
      }
    }

    this.centerSheetMoveHandler = (moveEvent) => this.onCenterSheetDragMove(moveEvent);
    this.centerSheetEndHandler = () => this.onCenterSheetDragEnd();

    document.addEventListener('mousemove', this.centerSheetMoveHandler);
    document.addEventListener('mouseup', this.centerSheetEndHandler);
    document.addEventListener('pointermove', this.centerSheetMoveHandler);
    document.addEventListener('pointerup', this.centerSheetEndHandler);
    document.addEventListener('pointercancel', this.centerSheetEndHandler);
  },

  onCenterSheetDragMove(event) {
    if (!this.centerSheetDrag.active) return;
    if (this.centerSheetDrag.source === 'pointer'
      && this.centerSheetDrag.pointerId !== null
      && event.pointerId !== undefined
      && event.pointerId !== this.centerSheetDrag.pointerId) return;
    if (typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    const delta = Math.max(0, event.clientY - this.centerSheetDrag.startY);
    this.centerSheetDrag.currentY = event.clientY;
    this.centerSheetDrag.rawOffsetY = delta;
    this.centerSheetDrag.offsetY = this.getCenterSheetDampedOffset(delta);
  },

  onCenterSheetDragEnd() {
    if (!this.centerSheetDrag.active) return;

    const shouldClose = this.centerSheetDrag.rawOffsetY >= 144 || this.centerSheetDrag.offsetY >= 104;
    if (shouldClose) {
      this.setEditStage('decorate');
      return;
    }

    this.endCenterSheetDrag(true);
  },

  endCenterSheetDrag(resetOffset = false) {
    if (this.centerSheetMoveHandler) {
      document.removeEventListener('mousemove', this.centerSheetMoveHandler);
      document.removeEventListener('pointermove', this.centerSheetMoveHandler);
      this.centerSheetMoveHandler = null;
    }

    if (this.centerSheetEndHandler) {
      document.removeEventListener('mouseup', this.centerSheetEndHandler);
      document.removeEventListener('pointerup', this.centerSheetEndHandler);
      document.removeEventListener('pointercancel', this.centerSheetEndHandler);
      this.centerSheetEndHandler = null;
    }

    this.centerSheetDrag = {
      active: false,
      source: '',
      pointerId: null,
      startY: 0,
      currentY: 0,
      rawOffsetY: resetOffset ? 0 : this.centerSheetDrag.rawOffsetY,
      offsetY: resetOffset ? 0 : this.centerSheetDrag.offsetY
    };
  },

  /* ── 组件中心 ── */

  setWidgetCenterCategory(categoryId) {
    this.widgetCenterCategory = categoryId;
  },

  catalogStatusText(entry) {
    return entry.description || (entry.category === 'plugin' ? '来自插件' : '可添加到桌面');
  },

  widgetCatalogAddedCount(entry) {
    return this.countVisibleWidgetsByType(entry?.widget || '');
  },

  buildPreviewWidget(entry, appearance = 'follow') {
    return createWidgetInstance(entry.widget, {
      key: `preview-${entry.catalogKey}`,
      title: entry.title,
      size: entry.size,
      appearance
    });
  },

  ensureWidgetCenterSelections() {
    this.widgetCatalog.forEach((entry) => {
      if (!this.widgetCenterSelections[entry.catalogKey]) {
        this.widgetCenterSelections[entry.catalogKey] = {
          appearance: 'follow'
        };
      }
    });
  },

  selectedCatalogAppearance(entry) {
    return normalizeWidgetAppearance(
      this.widgetCenterSelections[entry.catalogKey]?.appearance || 'follow'
    );
  },

  selectCatalogAppearance(catalogKey, appearance) {
    this.widgetCenterSelections[catalogKey] = {
      appearance: normalizeWidgetAppearance(appearance)
    };
  },

  handleCatalogAppearanceKeydown(entry, appearance, event) {
    const appearances = ['follow', 'light', 'dark'];
    const currentIndex = appearances.indexOf(appearance);
    let nextIndex;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % appearances.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex + appearances.length - 1) % appearances.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = appearances.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const tablist = event.currentTarget.parentElement;
    this.selectCatalogAppearance(entry.catalogKey, appearances[nextIndex]);
    this.$nextTick(() => {
      tablist.querySelectorAll('[role="tab"]')[nextIndex]?.focus();
    });
  },

  isCatalogAppearanceSelected(entry, appearance) {
    return this.selectedCatalogAppearance(entry) === normalizeWidgetAppearance(appearance);
  },

  widgetAppearanceLabel(appearance) {
    if (appearance === 'light') return '浅色';
    if (appearance === 'dark') return '深色';
    return '跟随';
  },

  selectedWidgetVariant(entry) {
    return this.buildPreviewWidget(entry, this.selectedCatalogAppearance(entry));
  },

  selectedWidgetVariantStyle(entry) {
    return this.getVariantPreviewStyle(entry, entry.size);
  },

  widgetConfigPreviewStyle() {
    const widget = this.widgetConfigForm?.previewWidget;
    if (!widget) return '';
    const catalog = getWidgetCatalogEntry(widget.widget) || {};
    return this.getVariantPreviewStyle({
      sizeOverrides: catalog.sizeOverrides || {},
      size: widget.size
    }, widget.size);
  },

  getVariantPreviewStyle(entry, size) {
    const span = entry.sizeOverrides?.[size] || DESKTOP_WIDGET_SIZE_MAP[size] || { w: 4, h: 2 };
    const cell = this.cellSize;
    const g = this.gap;
    const w = span.w * cell + (span.w - 1) * g;
    const h = span.h * cell + (span.h - 1) * g;
    return `--desktop-widget-preview-width:${w}px;--desktop-widget-preview-height:${h}px;`;
  },

  /* ── 组件 CRUD ── */

  countVisibleWidgetsByType(widgetType) {
    return this.widgets.filter((widget) => widget.widget === widgetType && !widget.hidden).length;
  },

  widgetCenterCategoryLabel() {
    return this.widgetCenterCategories.find((item) => item.id === this.widgetCenterCategory)?.label || '全部';
  },

  widgetCenterResultText() {
    const count = this.filteredWidgetCatalog.length;
    return `${count} 项`;
  },

  resetLayout() {
    /* 清空所有组件（仅修改本地状态，需点击「保存」持久化） */
    const previouslyVisibleKeys = new Set(
      this.widgets.filter((w) => !w.hidden).map((w) => w.key)
    );
    this.widgets.forEach((w) => { w.hidden = true; });
    this.previewPlacement = null;
    this.invalidateWidgetCache();
    this.syncGridMetrics();
    this.syncWidgetRuntimes();
    this.markDesktopLayoutDirty('组件已清空，保存后生效');
    if (previouslyVisibleKeys.size > 0) {
      showToast({
        message: '已清空所有组件',
        tone: 'warning',
        undoLabel: '撤销',
        durationMs: 5000,
        onUndo: () => {
          this.widgets.forEach((w) => {
            if (previouslyVisibleKeys.has(w.key)) w.hidden = false;
          });
          this.invalidateWidgetCache();
          this.syncGridMetrics();
          this.syncWidgetRuntimes();
          this.markDesktopLayoutDirty('已撤销清空组件，保存后生效');
        }
      });
    }
  },

  clearAllIcons() {
    this.resetDesktopIconSelection();
    const previousIcons = cloneJsonValue(this.icons);
    const previousTombstones = cloneJsonValue(this.iconTombstones);
    this.icons.forEach((icon) => {
      if (!this.iconTombstones.some(i => i.key === icon.key)) {
        this.iconTombstones.push({ key: icon.key, deleted: true });
      }
    });
    this.icons = [];
    this.selectedDesktopKey = null;
    this.syncResponsiveVisibility();
    this.markDesktopLayoutDirty('图标已清空，保存后生效');
    if (previousIcons.length > 0) {
      showToast({
        message: '已清空所有图标',
        tone: 'warning',
        undoLabel: '撤销',
        durationMs: 5000,
        onUndo: () => {
          this.icons = cloneJsonValue(previousIcons);
          this.iconTombstones = cloneJsonValue(previousTombstones);
          this.syncResponsiveVisibility();
          this.markDesktopLayoutDirty('已撤销清空图标，保存后生效');
        }
      });
    }
  },

  async applyRecommendedWidgetLayout() {
    if (!this.isHome || !this.isEditing || this.widgetsDisposed) return;
    const generation = (this.widgetConfigAddGeneration || 0) + 1;
    this.widgetConfigAddGeneration = generation;
    const isCurrent = () => ownsWidgetEditingTask(this, generation);
    if (this.sources?.photosAvailable && this.widgetConfigPhotoGroups().length === 0) {
      await this.ensureWidgetConfigOptions('plugin-photos.gallery');
      if (!isCurrent()) return;
    }
    const firstPhotoGroupName = Array.isArray(this.sources?.photoGroups)
      ? this.sources.photoGroups[0]?.metadata?.name || ''
      : '';
    const recommended = [
      { widget: 'system.clock', size: 'small' },
      { widget: 'system.calendar', size: 'small' },
      { widget: 'system.weather', size: 'small' },
      { widget: 'halo.latest_posts', size: 'medium' },
      { widget: 'halo.site_stats', size: 'small' }
    ];

    if (this.sources?.momentsAvailable) {
      recommended.push({ widget: 'plugin-moments.recent', size: 'medium' });
    }

    if (this.sources?.photosAvailable && firstPhotoGroupName) {
      recommended.push({
        widget: 'plugin-photos.gallery',
        size: 'small',
        meta: { groupName: firstPhotoGroupName }
      });
    }

    let added = 0;
    for (const item of recommended) {
      if (!isCurrent()) return;
      if (this.countVisibleWidgetsByType(item.widget) > 0) continue;
      const catalogEntry = getWidgetCatalogEntry(item.widget);
      if (!catalogEntry) continue;
      const meta = {
        ...this.createWidgetConfigDefaultMeta(catalogEntry),
        ...(item.meta || {})
      };
      await this._doAddWidget(item.widget, item.size, `${item.widget}:${item.size}`, meta, generation);
      if (!isCurrent()) return;
      added += 1;
    }

    if (!isCurrent()) return;
    if (added > 0) {
      this.markDesktopLayoutDirty('推荐布局已应用，保存后生效');
      return;
    }

    this.serverLayoutSaveState = 'dirty';
    this.serverLayoutSaveMessage = '推荐布局已在桌面';
  },

  async addWidgetFromCatalog(widgetType, size = null, catalogKey = null) {
    const catalogEntry = getWidgetCatalogEntry(widgetType);

    // 有配置需求的组件先弹配置弹窗
    if (catalogEntry?.hasConfig) {
      const generation = (this.widgetConfigAddGeneration || 0) + 1;
      this.widgetConfigAddGeneration = generation;
      this.widgetConfigOptionsError = '';
      await this.ensureWidgetConfigOptions(widgetType);
      if (!this.isHome || !this.isEditing || this.widgetsDisposed
        || generation !== this.widgetConfigAddGeneration) return;
      this.openWidgetConfigForm(widgetType, size, catalogKey);
      return;
    }

    await this._doAddWidget(widgetType, size, catalogKey, {});
  },

  async ensureWidgetConfigOptions(widgetType) {
    if (widgetType !== 'plugin-photos.gallery') return true;
    if (this.widgetConfigPhotoGroups().length > 0) return true;
    if (this.widgetConfigOptionsPromise) return this.widgetConfigOptionsPromise;

    const requestId = (this.widgetConfigOptionsRequestId || 0) + 1;
    const controller = new AbortController();
    this.widgetConfigOptionsRequestId = requestId;
    this.widgetConfigOptionsAbortController = controller;
    this.widgetConfigOptionsPromise = (async () => {
      try {
        const payload = await withRequestDeadline(async (signal) => {
          const response = await fetch(PHOTO_GROUPS_API, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.json();
        }, { signal: controller.signal });
        if (requestId !== this.widgetConfigOptionsRequestId || controller.signal.aborted || !this.isHome) {
          return false;
        }
        const groups = Array.isArray(payload) ? payload : (Array.isArray(payload?.items) ? payload.items : []);
        this.sources = {
          ...this.sources,
          photoGroups: groups
        };
        this.widgetConfigOptionsError = groups.length
          ? ''
          : '图库中还没有可用分组，请先在后台创建相册。';
        return groups.length > 0;
      } catch (error) {
        if (error?.name === 'AbortError' || controller.signal.aborted || requestId !== this.widgetConfigOptionsRequestId) {
          return false;
        }
        this.widgetConfigOptionsError = '图库分组加载失败，请稍后重试。';
        return false;
      } finally {
        if (requestId === this.widgetConfigOptionsRequestId) {
          this.widgetConfigOptionsPromise = null;
          this.widgetConfigOptionsAbortController = null;
        }
      }
    })();

    return this.widgetConfigOptionsPromise;
  },

  createWidgetConfigDefaultMeta(catalogEntry) {
    const schema = Array.isArray(catalogEntry?.configSchema) ? catalogEntry.configSchema : [];
    const meta = {
      ...((catalogEntry?.configDefaults && typeof catalogEntry.configDefaults === 'object') ? catalogEntry.configDefaults : {})
    };

    schema.forEach((field) => {
      if (!field?.key || meta[field.key] !== undefined) return;
      meta[field.key] = this.resolveWidgetConfigFieldDefault(field);
    });

    return meta;
  },

  resolveWidgetConfigFieldDefault(field) {
    if (field.defaultValue !== undefined) return field.defaultValue;

    if (field.type === 'photo-group') {
      const groups = Array.isArray(this.sources?.photoGroups) ? this.sources.photoGroups : [];
      return groups[0]?.metadata?.name || '';
    }

    if (field.type === 'select') {
      const options = this.widgetConfigSelectOptions(field);
      return options[0]?.value || '';
    }

    if (field.type === 'category-list') {
      return [];
    }

    if (field.type === 'number') {
      return Number.isFinite(Number(field.min)) ? Number(field.min) : 0;
    }

    if (field.type === 'toggle') {
      return false;
    }

    return '';
  },

  widgetConfigSelectOptions(field) {
    if (field?.optionsSource === 'categories') {
      const categories = flattenCategoryTree(this.sources?.categories || []);
      const options = categories.map((category) => ({
        value: category.key,
        label: category.depth > 0 ? `${'· '.repeat(category.depth)}${category.name}` : category.name
      }));
      if (field.emptyLabel) {
        return [{ value: '', label: String(field.emptyLabel) }, ...options];
      }
      return options;
    }

    if (field?.optionsSource === 'docsme-projects') {
      const projects = Array.isArray(this.sources?.docsmeProjects) ? this.sources.docsmeProjects : [];
      const options = projects.map((project) => {
        const title = String(project.spec?.displayName || project.metadata?.name || '文档项目').trim();
        return {
          value: title,
          label: title
        };
      });
      if (field.emptyLabel) {
        return [{ value: '', label: String(field.emptyLabel) }, ...options];
      }
      return options;
    }

    const rawOptions = Array.isArray(field?.options) ? field.options : [];
    const options = rawOptions.map((option) => {
      if (option && typeof option === 'object') {
        return {
          value: String(option.value ?? ''),
          label: String(option.label ?? option.value ?? '')
        };
      }
      return {
        value: String(option ?? ''),
        label: String(option ?? '')
      };
    }).filter((option) => option.value);
    if (field?.emptyLabel) {
      return [{ value: '', label: String(field.emptyLabel) }, ...options];
    }
    return options;
  },

  widgetConfigPhotoGroups() {
    return Array.isArray(this.sources?.photoGroups) ? this.sources.photoGroups : [];
  },

  widgetConfigPhotoGroupCount(group) {
    const groupName = group?.metadata?.name || '';
    const declaredCount = Number(group?.status?.photoCount);
    if (Number.isFinite(declaredCount) && declaredCount >= 0) {
      return declaredCount;
    }
    if (Array.isArray(group?.photos)) {
      return group.photos.length;
    }
    const photos = Array.isArray(this.sources?.photos) ? this.sources.photos : [];
    return photos.filter((photo) => photo?.spec?.groupName === groupName).length;
  },

  widgetConfigCategoryOptions(field = {}) {
    const maxItems = Number.isFinite(Number(field.maxItems)) ? Number(field.maxItems) : 4;
    return this.widgetConfigSelectOptions(field).filter((option) => option.value).map((option) => ({
      ...option,
      maxItems
    }));
  },

  widgetConfigCategoryValues(key) {
    const value = this.widgetConfigForm?.meta?.[key];
    if (Array.isArray(value)) {
      return value.map((item) => String(item || '').trim()).filter(Boolean);
    }
    return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
  },

  isWidgetConfigCategorySelected(key, value) {
    return this.widgetConfigCategoryValues(key).includes(String(value || ''));
  },

  toggleWidgetConfigCategory(field, value) {
    const key = field?.key || '';
    if (!key) return;
    const nextValue = String(value || '').trim();
    if (!nextValue) return;

    const maxItems = Number.isFinite(Number(field?.maxItems)) ? Number(field.maxItems) : 4;
    const current = this.widgetConfigCategoryValues(key);
    const next = current.includes(nextValue)
      ? current.filter((item) => item !== nextValue)
      : [...current, nextValue].slice(0, Math.max(maxItems, 1));
    this.updateWidgetConfigMeta(key, next);
  },

  updateWidgetConfigMeta(key, value) {
    this.widgetConfigForm.meta = {
      ...(this.widgetConfigForm.meta || {}),
      [key]: value
    };
    this.refreshWidgetConfigPreview();
  },

  refreshWidgetConfigPreview() {
    const form = this.widgetConfigForm;
    if (!form?.open || !form.widgetType) return;
    const selection = this.widgetCenterSelections[form.catalogKey] || {};
    const appearance = normalizeWidgetAppearance(selection.appearance || 'follow');
    form.previewWidget = createWidgetInstance(form.widgetType, {
      key: `config-preview-${form.catalogKey}`,
      title: generateWidgetTitle(form.widgetType),
      size: form.size,
      appearance,
      meta: { ...(form.meta || {}) }
    });
  },

  isWidgetConfigFormValid() {
    if (!this.widgetConfigForm.open) return false;
    const schema = Array.isArray(this.widgetConfigForm.configSchema) ? this.widgetConfigForm.configSchema : [];
    const meta = this.widgetConfigForm.meta || {};

    return schema.every((field) => {
      if (!field?.required) return true;
      const value = meta[field.key];
      if (field.type === 'photo-group') {
        return this.widgetConfigPhotoGroups().length > 0 && !!value;
      }
      if (field.type === 'category-list') {
        return Array.isArray(value) ? value.length > 0 : String(value || '').trim().length > 0;
      }
      if (field.type === 'number') {
        return Number.isFinite(Number(value));
      }
      if (field.type === 'toggle') {
        return true;
      }
      if (field.type === 'text') {
        return String(value ?? '').trim().length > 0;
      }
      return value !== undefined && value !== null && String(value).trim() !== '';
    });
  },

  openWidgetConfigForm(widgetType, size, catalogKey) {
    const catalogEntry = getWidgetCatalogEntry(widgetType) || {};
    const resolvedSize = normalizeWidgetSize(size || catalogEntry.size || 'medium');
    const resolvedCatalogKey = catalogKey || `${widgetType}:${resolvedSize}`;
    this.widgetConfigForm = {
      open: true,
      mode: 'create',
      targetKey: '',
      widgetId: widgetType,
      widgetType,
      size: resolvedSize,
      catalogKey: resolvedCatalogKey,
      title: catalogEntry.title || generateWidgetTitle(widgetType),
      configSchema: Array.isArray(catalogEntry.configSchema) ? catalogEntry.configSchema.map((field) => ({ ...field })) : [],
      meta: this.createWidgetConfigDefaultMeta(catalogEntry),
      previewWidget: null
    };
    this.refreshWidgetConfigPreview();
    this.focusDesktopModal?.('widget-config');
  },

  openWidgetConfigFormForExisting(widget) {
    if (!widget?.key) return;
    const catalogEntry = getWidgetCatalogEntry(widget.widget) || {};
    if (catalogEntry.hasConfig !== true) return;
    this.widgetConfigOptionsError = '';
    const resolvedSize = normalizeWidgetSize(widget.size || catalogEntry.size || 'medium');
    const resolvedCatalogKey = `${widget.widget}:${resolvedSize}`;
    this.widgetConfigForm = {
      open: true,
      mode: 'update',
      targetKey: widget.key,
      widgetId: widget.key,
      widgetType: widget.widget,
      size: resolvedSize,
      catalogKey: resolvedCatalogKey,
      title: widget.title || catalogEntry.title || generateWidgetTitle(widget.widget),
      configSchema: Array.isArray(catalogEntry.configSchema) ? catalogEntry.configSchema.map((field) => ({ ...field })) : [],
      meta: {
        ...this.createWidgetConfigDefaultMeta(catalogEntry),
        ...((widget.meta && typeof widget.meta === 'object') ? widget.meta : {})
      },
      previewWidget: null
    };
    this.refreshWidgetConfigPreview();
  },

  closeWidgetConfigForm() {
    this.widgetConfigOptionsError = '';
    this.widgetConfigForm = {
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
    };
    this.restoreDesktopModalFocus?.();
  },

  async submitWidgetConfigForm() {
    if (!this.isWidgetConfigFormValid()) return;
    const { mode, targetKey, widgetType, size, catalogKey, meta } = this.widgetConfigForm;
    this.closeWidgetConfigForm();
    if (mode === 'update' && targetKey) {
      const widget = this.widgets.find((entry) => entry.key === targetKey);
      if (!widget) return;
      widget.meta = { ...(meta || {}) };
      this.invalidateWidgetCache();
      this.syncResponsiveVisibility();
      this.syncWidgetRuntimes();
      this.dispatchNotificationWidgetsChange();
      this.selectedDesktopKey = widget.key;
      this.markDesktopLayoutDirty('组件设置已更新，保存后生效');
      if (widget.widget === 'system.weather') {
        await this.loadWeather(true);
      }
      return;
    }
    await this._doAddWidget(widgetType, size, catalogKey, { ...(meta || {}) });
  },

  async _doAddWidget(widgetType, size = null, catalogKey = null, meta = {}, ownerGeneration = null) {
    if (ownerGeneration !== null && !ownsWidgetEditingTask(this, ownerGeneration)) return false;
    const selKey = catalogKey || `${widgetType}:${size || 'medium'}`;
    const selection = this.widgetCenterSelections[selKey] || {};
    const nextSize = normalizeWidgetSize(size || getWidgetCatalogEntry(widgetType)?.size || 'medium');
    const nextAppearance = normalizeWidgetAppearance(selection.appearance || 'follow');

    const candidate = createWidgetInstance(widgetType, {
      title: generateWidgetTitle(widgetType),
      size: nextSize,
      appearance: nextAppearance,
      meta
    });
    this.widgets.push(candidate);

    const placement = this.findNearestAvailablePlacement(candidate, candidate.x, candidate.y, candidate.key);
    candidate.x = placement.x;
    candidate.y = placement.y;
    candidate.baseX = placement.x;
    candidate.baseY = placement.y;
    candidate.w = placement.w;
    candidate.h = placement.h;

    this.invalidateWidgetCache();
    this.syncResponsiveVisibility();
    this.syncWidgetRuntimes();
    this.selectedDesktopKey = candidate.key;
    this.setEditStage('decorate');
    this.markDesktopLayoutDirty('组件已添加，保存后生效');

    if (widgetType === 'system.weather') {
      await this.loadWeather(true);
    }
    // Layout commits happen before the weather wait. A stale batch must not
    // use its completion to append more widgets or update the new edit owner.
    if (ownerGeneration !== null && !ownsWidgetEditingTask(this, ownerGeneration)) return false;
    return true;
  },

  async hideWidget(key) {
    const widget = this.widgets.find((entry) => entry.key === key);
    if (!widget) return;

    widget.hidden = true;
    if (this.dragState.key === key) {
      this.endDrag();
    }
    this.syncResponsiveVisibility();
    this.syncWidgetRuntimes();
    this.markDesktopLayoutDirty('组件已移除，保存后生效');
    showToast({
      message: `已移除「${widget.title || '小组件'}」`,
      tone: 'info',
      undoLabel: '撤销',
      durationMs: 5000,
      onUndo: () => {
        widget.hidden = false;
        this.syncResponsiveVisibility();
        this.syncWidgetRuntimes();
        this.markDesktopLayoutDirty('已撤销移除，保存后生效');
      }
    });
  }
};
