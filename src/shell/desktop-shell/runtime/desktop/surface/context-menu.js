/**
 * macOS 桌面小组件 — 选区、快捷键与右键上下文菜单 mixin
 */

import { SKY_VISIT_START_EVENT } from '../../../../../core/navigation/client.js';
import {
  createWidgetInstance,
  normalizeWidgetSize,
  getWidgetCatalogEntry
} from '../../widgets/catalog-core.js';

export const contextMenuMethods = {
  setDesktopIconSelection(keys) {
    this.selectedIconKeys = keys;
    this.selectedDesktopKey = keys.size ? Array.from(keys).at(-1) : null;
  },

  resetDesktopIconSelection() {
    if (this.dragState.active && this.dragState.kind !== 'widget') this.endDrag();
    if (this.selectedIconKeys.size) this.setDesktopIconSelection(new Set());
    this.suppressDesktopDragClick = false;
  },

  handleDesktopGridPointerDown(event) {
    this.suppressDesktopDragClick = false;
    if (event.target === this.$refs.gridShell || event.target === this.$refs.grid) {
      this.beginIconMarquee?.(event);
    }
  },

  handleDesktopGridClick(event) {
    // Captured pointerup can generate a click on the original icon or the
    // blank grid. Do not collapse the result or swallow a keyboard activation.
    if (!this.suppressDesktopDragClick || event.detail === 0) return;
    this.suppressDesktopDragClick = false;
    event.preventDefault();
    event.stopPropagation();
  },

  handleDesktopSurfaceOutsideClick(event) {
    if (this.suppressDesktopDragClick) {
      this.suppressDesktopDragClick = false;
      return;
    }
    if (!event.target.closest('.desktop-node-slot--icon, .desktop-node-slot--widget, .desktop-widget-center, .desktop-widgets-toolbar, .desktop-context-menu')) {
      this.resetDesktopIconSelection();
      this.selectedDesktopKey = null;
    }
    if (!event.target.closest('.desktop-context-menu')) {
      this.closeDesktopContextMenu();
    }
    /* click outside widget center frame → switch to decorate
       guard: skip if center was just opened (same event / x-if removed source from DOM) */
    if (this.showWidgetCenter
        && !event.target.closest('.desktop-widget-center-frame, .desktop-context-menu, .dock-container, #notification-center-panel')
        && Date.now() - (this._widgetCenterOpenedAt || 0) > 100) {
      this.setEditStage('decorate');
    }
  },

  handleDesktopKeydown(event) {
    if (event.defaultPrevented) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      if (!this.canOpenDesktopContextMenu || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
      const grid = this.$refs.gridShell;
      const trigger = event.target === document.body ? grid : event.target;
      if (!grid?.contains(trigger) || trigger.isContentEditable
        || trigger.closest('input, textarea, select, [role="textbox"]')) return;
      event.preventDefault();
      if (event.repeat) return;
      const slot = trigger.closest('.desktop-node-slot');
      const node = slot && this.visibleDesktopNodes.find((item) => item.key === slot.dataset.desktopKey);
      return this._openDesktopContextMenu({ node, trigger, keyboard: true });
    }
    // Escape can arrive while the lazy runtime or permission check is pending.
    if (this._contextMenuController && (event.key === 'Escape' || event.key === 'Tab')) {
      if (event.key === 'Escape') event.preventDefault();
      this.closeDesktopContextMenu(event.key === 'Escape');
      return;
    }
    /* ⌘+S / Ctrl+S → save layout */
    if ((event.metaKey || event.ctrlKey) && event.key === 's') {
      if (this.isEditing) {
        event.preventDefault();
        this.saveDesktopEditing();
      }
    }
    /* ⌘+A / Ctrl+A → rearrange icons (放行输入框/文本域原生全选) */
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'a') {
      const target = event.target;
      const isEditableTarget = Boolean(
        target
        && (target.tagName === 'INPUT'
          || target.tagName === 'TEXTAREA'
          || target.tagName === 'SELECT'
          || target.isContentEditable
          || target.closest?.('[contenteditable="true"], [role="textbox"]'))
      );
      if (this.isEditing && !this.addIconForm?.open && !isEditableTarget) {
        event.preventDefault();
        this.reArrangeIcons();
      }
    }
    /* Esc clears a gesture or selection before leaving the editor. */
    if (event.key === 'Escape' && this.isEditing) {
      if (this.showWidgetCenter) {
        this.setEditStage('decorate');
      } else if (this.dragState.active) {
        event.preventDefault();
        this.onDragCancel();
        this.suppressDesktopDragClick = true;
      } else if (this.selectedIconKeys.size || this.selectedDesktopKey) {
        event.preventDefault();
        this.setDesktopIconSelection(new Set());
      } else {
        this.exitEditMode();
      }
    }
  },

  handleDesktopSurfaceContextMenu(event) {
    if (this.dragState.active) this.endDrag();
    if (!this.canOpenDesktopContextMenu) return;
    if (event.target.closest('.desktop-widget-center, .desktop-node-slot, .dock-container, .window-layer')) return;
    event.preventDefault();
    return this.openWidgetEditorContextMenu(event.clientX, event.clientY);
  },

  async _openDesktopContextMenu(options) {
    if (!this.canOpenDesktopContextMenu) return;
    this.closeDesktopContextMenu();
    const controller = new AbortController();
    this._contextMenuController = controller;
    const { signal } = controller;
    document.addEventListener(SKY_VISIT_START_EVENT, () => this.closeDesktopContextMenu(), { signal });
    document.addEventListener('pointerdown', (event) => {
      if (!this.$refs.contextMenu.contains(event.target)) this.closeDesktopContextMenu();
    }, { capture: true, signal });
    let opened = false;
    try {
      await this.ensureEditingRuntime();
      if (!signal.aborted) opened = await this.presentDesktopContextMenu(options, signal);
    } finally {
      if (!opened && !signal.aborted) this.closeDesktopContextMenu();
    }
  },

  openWidgetEditorContextMenu(x, y) {
    return this._openDesktopContextMenu({ x, y, trigger: this.$refs.gridShell });
  },

  openDesktopNodeContextMenu(node, event) {
    if (this.dragState.active) this.endDrag();
    if (!this.canOpenDesktopContextMenu || !node) return;
    event?.preventDefault?.();
    event?.stopPropagation?.();
    return this._openDesktopContextMenu({
      node, x: event?.clientX ?? 96, y: event?.clientY ?? 96,
      trigger: event?.target?.closest('a[href], button, .desktop-widget-card') || this.$refs.gridShell
    });
  },

  openWidgetContextMenuFromEvent(detail = {}) {
    const node = this.widgets.find((widget) => widget.key === detail.key);
    if (!node) return;
    return this._openDesktopContextMenu({
      node, x: detail.x ?? window.innerWidth - 220, y: detail.y ?? 160,
      source: detail.source, trigger: document.activeElement
    });
  },

  closeDesktopContextMenu(restoreFocus = false) {
    if (!this._contextMenuController) return;
    this._contextMenuController.abort();
    this._contextMenuController = null;
    this.desktopContextMenu.open = false;
    const handle = this._contextMenuOverlayHandle;
    this._contextMenuOverlayHandle = null;
    handle?.close({ restoreFocus });
  },

  desktopContextTargetNode() {
    const key = this.desktopContextMenu.targetKey;
    if (!key) return null;
    if (this.desktopContextMenu.targetKind === 'icon') {
      return this.icons.find((icon) => icon.key === key) || null;
    }
    return this.widgets.find((widget) => widget.key === key) || null;
  },

  desktopContextTargetWidget() {
    return this.desktopContextMenu.targetKind === 'widget'
      ? this.desktopContextTargetNode()
      : null;
  },

  desktopContextTargetIcon() {
    return this.desktopContextMenu.targetKind === 'icon'
      ? this.desktopContextTargetNode()
      : null;
  },

  desktopNodeLoopKey(node) {
    if (!node) return '';
    if (this.isWidgetNode(node)) {
      return `${node.key}:${node.widget}:${node.size || 'medium'}:${node.renderKey || 0}`;
    }
    return node.key;
  },

  widgetContentRenderMode(widget) {
    const catalog = getWidgetCatalogEntry(widget?.widget);
    return Array.isArray(catalog?.sizes) && catalog.sizes.length > 1 ? 'html' : 'morph';
  },

  desktopContextWidgetSizeOptions() {
    const widget = this.desktopContextTargetWidget();
    if (!widget?.widget) return [];

    const catalogEntries = Array.isArray(this.widgetCatalog)
      ? this.widgetCatalog
        .filter((entry) => entry?.widget === widget.widget && entry?.size)
        .map((entry) => ({
          key: entry.catalogKey || `${entry.widget}:${entry.size}`,
          size: normalizeWidgetSize(entry.size),
          label: entry.sizeLabel || this.desktopContextWidgetSizeLabel(entry.size),
          title: entry.title || widget.title || '小组件'
        }))
      : [];

    const fallbackCatalog = getWidgetCatalogEntry(widget.widget);
    const fallbackSizes = Array.isArray(fallbackCatalog?.sizes) && fallbackCatalog.sizes.length > 0
      ? fallbackCatalog.sizes
      : [widget.size || fallbackCatalog?.size || 'medium'];
    const fallbackEntries = fallbackSizes.map((size) => ({
      key: `${widget.widget}:${normalizeWidgetSize(size)}`,
      size: normalizeWidgetSize(size),
      label: this.desktopContextWidgetSizeLabel(size),
      title: fallbackCatalog?.title || widget.title || '小组件'
    }));

    const seen = new Set();
    return [...catalogEntries, ...fallbackEntries].filter((entry) => {
      if (seen.has(entry.size)) return false;
      seen.add(entry.size);
      return true;
    }).map((entry) => ({
      ...entry,
      active: normalizeWidgetSize(widget.size) === entry.size
    }));
  },

  hasDesktopContextWidgetSizeOptions() {
    return this.desktopContextWidgetSizeOptions().length > 1;
  },

  desktopContextWidgetSizeLabel(size) {
    const labels = {
      small: '小',
      medium: '中',
      large: '大',
      'extra-large': '特大'
    };
    return labels[normalizeWidgetSize(size)] || '中';
  },

  isDesktopContextWidgetSizeActive(size) {
    const widget = this.desktopContextTargetWidget();
    return !!widget && normalizeWidgetSize(widget.size) === normalizeWidgetSize(size);
  },

  canDesktopContextWidgetMoveToNotification() {
    const widget = this.desktopContextTargetWidget();
    return !!widget && widget.surface !== 'notification-center';
  },

  canDesktopContextWidgetMoveToDesktop() {
    const widget = this.desktopContextTargetWidget();
    return !!widget && widget.surface === 'notification-center';
  },

  canDesktopContextWidgetConfigure() {
    const widget = this.desktopContextTargetWidget();
    return !!widget && getWidgetCatalogEntry(widget.widget)?.hasConfig === true;
  },

  async ensureDesktopEditingForAction(stage = 'decorate') {
    await this.ensureEditingRuntime();
    const canManage = this.serverLayoutAccessReady
      ? this.canManageDefaultDesktopLayout
      : await this.probeServerLayoutConfigAccess();
    if (!canManage) return false;

    this.markRepairedLayoutForSave();

    if (!this.isEditing) {
      this.enterEditMode(stage);
    } else if (stage) {
      this.setEditStage(stage);
    }
    return true;
  },

  async openAddWidgetCenterFromContext() {
    this.closeDesktopContextMenu();
    await this.ensureDesktopEditingForAction('add');
  },

  async openAddIconFromContext() {
    this.closeDesktopContextMenu();
    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;
    this.openAddIconForm();
  },

  async changeWidgetSizeFromContext(optionOrSize) {
    const widget = this.desktopContextTargetWidget();
    if (!widget) return;
    const option = typeof optionOrSize === 'object' && optionOrSize
      ? optionOrSize
      : this.desktopContextWidgetSizeOptions().find((entry) => entry.size === normalizeWidgetSize(optionOrSize));
    const nextSize = normalizeWidgetSize(option?.size || optionOrSize);
    if (normalizeWidgetSize(widget.size) === nextSize) {
      this.closeDesktopContextMenu();
      return;
    }

    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;

    const replacement = createWidgetInstance(widget.widget, {
      key: widget.key,
      title: option?.title || widget.title,
      size: nextSize,
      appearance: widget.appearance,
      x: widget.x,
      y: widget.y,
      baseX: widget.baseX,
      baseY: widget.baseY,
      surface: widget.surface || 'desktop',
      order: widget.order,
      hidden: widget.hidden === true,
      meta: (widget.meta && typeof widget.meta === 'object') ? { ...widget.meta } : {}
    });

    if ((replacement.surface || 'desktop') === 'desktop') {
      const placement = this.findNearestAvailablePlacement(replacement, replacement.x || 1, replacement.y || 1, replacement.key);
      replacement.x = placement.x;
      replacement.y = placement.y;
      replacement.baseX = placement.x;
      replacement.baseY = placement.y;
    }

    replacement.renderKey = (Number(widget.renderKey) || 0) + 1;

    const widgetIndex = this.widgets.findIndex((entry) => entry.key === widget.key);
    if (widgetIndex >= 0) {
      this.widgets.splice(widgetIndex, 1, replacement);
    } else {
      Object.assign(widget, replacement);
    }
    this.selectedDesktopKey = replacement.key;
    this.invalidateWidgetCache();
    this.syncResponsiveVisibility();
    this.syncWidgetRuntimes();
    this.dispatchNotificationWidgetsChange();
    this.markDesktopLayoutDirty('组件尺寸已调整，保存后生效');
    this.closeDesktopContextMenu();
  },

  async moveWidgetToNotificationFromContext() {
    const widget = this.desktopContextTargetWidget();
    if (!widget) return;
    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;

    const moved = this.applyNotificationWidgetOrder(widget.key, Number.POSITIVE_INFINITY);
    if (moved) {
      this.previewPlacement = null;
      this.selectedDesktopKey = widget.key;
      this.syncResponsiveVisibility();
      this.syncWidgetRuntimes();
      this.dispatchNotificationWidgetsChange();
      this.markDesktopLayoutDirty('组件已移到通知中心，保存后生效');
    }
    this.closeDesktopContextMenu();
  },

  async moveWidgetToDesktopFromContext() {
    const widget = this.desktopContextTargetWidget();
    if (!widget) return;
    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;

    widget.surface = 'desktop';
    const placement = this.findNearestAvailablePlacement(widget, widget.x || 1, widget.y || 1, widget.key);
    widget.x = placement.x;
    widget.y = placement.y;
    widget.baseX = placement.x;
    widget.baseY = placement.y;
    widget.w = placement.w;
    widget.h = placement.h;
    this.selectedDesktopKey = widget.key;
    this.syncResponsiveVisibility();
    this.syncWidgetRuntimes();
    this.dispatchNotificationWidgetsChange();
    this.markDesktopLayoutDirty('组件已移到桌面，保存后生效');
    this.closeDesktopContextMenu();
  },

  async editDesktopContextWidgetConfig() {
    const widget = this.desktopContextTargetWidget();
    if (!widget || !this.canDesktopContextWidgetConfigure()) return;
    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;
    this.openWidgetConfigFormForExisting(widget);
    this.closeDesktopContextMenu();
  },

  async removeDesktopContextTarget() {
    const target = this.desktopContextTargetNode();
    if (!target) return;
    const ready = await this.ensureDesktopEditingForAction('decorate');
    if (!ready) return;

    if (this.desktopContextMenu.targetKind === 'icon') {
      this.removeIcon(target.key);
    } else {
      await this.hideWidget(target.key);
      this.dispatchNotificationWidgetsChange();
    }
    this.closeDesktopContextMenu();
  },

  async openWidgetEditorFromDesktopMenu() {
    this.closeDesktopContextMenu();
    await this.ensureEditingRuntime();
    const canManage = this.serverLayoutAccessReady
      ? this.canManageDefaultDesktopLayout
      : await this.probeServerLayoutConfigAccess();
    if (!canManage) return;
    this.markRepairedLayoutForSave();
    this.enterEditMode('decorate');
  }
};
