/**
 * 桌面拖拽引擎 · Widget / Icon 拖拽 · 预览更新
 *
 * 所有方法通过 spread 注入 Alpine.data，内部使用 this 访问组件状态。
 */
import { iconSelectionMethods } from './icon-selection.js';

const STRIP_ALPINE_RE = /\s(x-html|x-widget-content|x-text|x-show|x-if|x-for|x-bind|x-on|x-transition[^=]*|:class|:style|:data-[^=]*|@[a-z.]+)="[^"]*"/g;
const NOTIFICATION_GRID_COLUMNS = 2;

const hasDragSize = rect => Number.isFinite(rect.width) && rect.width > 0 && Number.isFinite(rect.height) && rect.height > 0;
const isPointerPoint = event => Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY);
const isOwnedPointer = (drag, pointerId) => drag.pointerId === null
  || pointerId === undefined
  || pointerId === drag.pointerId;

export const dragMethods = {
  ...iconSelectionMethods,

  trackDesktopDrag(event) {
    const drag = this.dragState;
    const isIconGesture = drag.kind !== 'widget';
    const target = event?.currentTarget;
    const shell = this.$refs.gridShell;
    const userSelect = document.body.style.userSelect;
    let pendingMove;
    let frame;
    const discard = () => {
      if (frame != null) window.cancelAnimationFrame(frame);
      frame = null;
      pendingMove = null;
    };
    // A new gesture may reuse the same pointer before an old callback runs.
    const owns = point => this.dragState === drag && isOwnedPointer(drag, point?.pointerId);
    const canContinue = point => {
      if (!owns(point)) return false;
      // Notification-center widgets can also be dragged during the add stage.
      const allowed = isIconGesture
        ? this.canArrangeDesktopIcons
        : !this.widgetsDisposed && this.isHome && this.isEditing && this.canManageDefaultDesktopLayout;
      if (!allowed) this.onDragCancel();
      return allowed;
    };
    const flush = () => {
      frame = null;
      if (!pendingMove) return;
      const move = pendingMove;
      pendingMove = null;
      if (canContinue(move)) this.onDragMove(move);
    };
    // Prefer the release coordinates, falling back to the last owned move.
    const settle = up => {
      const move = pendingMove;
      discard();
      if (!isPointerPoint(up)) {
        if (move) this.onDragMove(move);
        return;
      }
      // A pointerup on the already painted cell reuses that preview instead of
      // resolving the same slot again, which could remeasure or reorder cells.
      if (!move && up.clientX === drag.pointerX && up.clientY === drag.pointerY) return;
      this.onDragMove(up);
    };
    this.dragMoveHandler = move => {
      if (!canContinue(move) || !isPointerPoint(move)) return;
      if (!window.requestAnimationFrame) return this.onDragMove(move);
      pendingMove = move;
      if (frame == null) frame = window.requestAnimationFrame(flush);
    };
    this.dragEndHandler = up => {
      // Check before reusing a painted preview, even on a coordinate-less release.
      if (!canContinue(up)) return;
      if (pendingMove || isPointerPoint(up)) settle(up);
      this.onDragEnd(up);
    };
    this.dragCancelHandler = cancel => {
      if (owns(cancel)) this.onDragCancel(cancel);
    };
    window.addEventListener('pointermove', this.dragMoveHandler);
    window.addEventListener('pointerup', this.dragEndHandler);
    window.addEventListener('pointercancel', this.dragCancelHandler);
    window.addEventListener('blur', this.dragCancelHandler);
    window.addEventListener('pagehide', this.dragCancelHandler);
    if (isIconGesture) shell.addEventListener('scroll', this.dragCancelHandler);
    target?.addEventListener?.('lostpointercapture', this.dragCancelHandler);
    try {
      target?.setPointerCapture?.(drag.pointerId);
    } catch (_error) {
      // Window listeners remain the fallback when pointer capture is unavailable.
    }
    drag.release = () => {
      discard();
      if (isIconGesture) shell.removeEventListener('scroll', this.dragCancelHandler);
      target?.removeEventListener?.('lostpointercapture', this.dragCancelHandler);
      if (target?.hasPointerCapture?.(drag.pointerId)) target.releasePointerCapture(drag.pointerId);
      document.body.style.userSelect = userSelect;
    };
    document.body.style.userSelect = 'none';
    event?.preventDefault();
  },

  beginWidgetDrag(widget, event) {
    if (!this.isEditing || !this.isHome || this.dragState.active) return;
    if (event.ctrlKey || event.isPrimary === false) return;
    if (event.button !== undefined && event.button !== 0) return;
    
    // Allow clicking the remove button, but for everything else in decorate mode, prioritize dragging
    if (event.target.closest('.desktop-widget-remove-btn')) return;
    
    this.resetDesktopIconSelection();
    this.selectedDesktopKey = null;

    const rect = event.currentTarget.getBoundingClientRect();
    if (!hasDragSize(rect)) return;
    this.dragState = {
      active: true,
      kind: 'widget',
      key: widget.key,
      pointerId: event.pointerId ?? null,
      node: { ...widget },
      widget: { ...widget },
      widgetMarkup: event.currentTarget.innerHTML.replace(STRIP_ALPINE_RE, ''),
      iconMarkup: '',
      startX: event.clientX,
      startY: event.clientY,
      pointerX: event.clientX,
      pointerY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      snapOffsetX: rect.width / 2,
      snapOffsetY: rect.height / 2,
      width: rect.width,
      height: rect.height,
      hasMoved: false,
      notificationDropActive: false,
      notificationDropIndex: -1,
      notificationDropTop: 0,
      notificationDropLeft: 0,
      notificationDropWidth: 0,
      notificationDropHeight: 0
    };

    window.dispatchEvent(new CustomEvent('theme-widget-drag-state', {
      detail: { active: true, key: widget.key }
    }));

    this.previewPlacement = null;
    this.trackDesktopDrag(event);
  },

  beginWidgetDragFromNotification(widget, detail) {
    if (!this.isEditing || !this.isHome || this.dragState.active) return;

    this.resetDesktopIconSelection();
    this.selectedDesktopKey = null;
    const rect = detail.rect;
    if (!hasDragSize(rect)) return;

    this.dragState = {
      active: true,
      kind: 'widget',
      key: widget.key,
      pointerId: detail.pointerId ?? null,
      node: { ...widget },
      widget: { ...widget },
      widgetMarkup: detail.markup.replace(STRIP_ALPINE_RE, ''),
      iconMarkup: '',
      startX: detail.clientX,
      startY: detail.clientY,
      pointerX: detail.clientX,
      pointerY: detail.clientY,
      offsetX: detail.clientX - rect.left,
      offsetY: detail.clientY - rect.top,
      snapOffsetX: rect.width / 2,
      snapOffsetY: rect.height / 2,
      width: rect.width,
      height: rect.height,
      hasMoved: false,
      notificationDropActive: false,
      notificationDropIndex: -1,
      notificationDropTop: 0,
      notificationDropLeft: 0,
      notificationDropWidth: 0,
      notificationDropHeight: 0
    };

    window.dispatchEvent(new CustomEvent('theme-widget-drag-state', {
      detail: { active: true, key: widget.key }
    }));

    this.previewPlacement = null;
    this.trackDesktopDrag();
  },

  beginIconDrag(key, event) {
    if (!this.canArrangeDesktopIcons || this.dragState.active || event.isPrimary === false) return;
    if (event.button !== undefined && event.button !== 0) return;

    const icon = this.findIconByKey(key);
    if (!icon) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!hasDragSize(rect)) return;
    const grid = this.$refs.grid.getBoundingClientRect();
    // Keep a pressed member in the group until click, when modifiers and a
    // plain click may change the selection. Touch keeps its single-icon drag.
    const group = event.pointerType !== 'touch'
      && (this.selectedIconKeys.has(key) || event.metaKey || event.ctrlKey || event.shiftKey);
    const iconKeys = group ? new Set([key, ...this.selectedIconKeys]) : new Set([key]);
    this.dragState = {
      active: true,
      kind: 'icon',
      key,
      iconKeys,
      gridLeft: grid.left,
      gridTop: grid.top,
      pointerId: event.pointerId ?? null,
      node: { ...icon },
      iconMarkup: event.currentTarget.innerHTML.replace(STRIP_ALPINE_RE, ''),
      startX: event.clientX,
      startY: event.clientY,
      pointerX: event.clientX,
      pointerY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      hasMoved: false
    };
    this.trackDesktopDrag(event);
  },

  onDragMove(event) {
    if (!this.dragState.active) return;
    if (!isOwnedPointer(this.dragState, event?.pointerId) || !isPointerPoint(event)) return;

    this.dragState.pointerX = event.clientX;
    this.dragState.pointerY = event.clientY;
    const moveX = event.clientX - this.dragState.startX;
    const moveY = event.clientY - this.dragState.startY;
    if (!this.dragState.hasMoved) {
      const distance = Math.hypot(moveX, moveY);
      if (distance < 6) return;
      this.dragState.hasMoved = true;
      if (this.dragState.kind === 'marquee') this.cancelIconArrangement?.();
      if (this.dragState.kind === 'icon') {
        for (const key of this.dragState.iconKeys ?? [this.dragState.key]) this.cancelIconArrangement?.(key);
      }
    }
    if (this.dragState.kind === 'marquee') return this.dragState.updateMarquee(event.clientX, event.clientY);
    this.updatePreviewForPointer(event.clientX, event.clientY, this.dragState.node);
  },

  updatePreviewForPointer(clientX, clientY, widget) {
    if (this.dragState.kind === 'icon') return this.previewIconDrop(clientX, clientY);
    const isWidgetDrag = this.dragState.kind === 'widget';
    const panel = isWidgetDrag ? document.getElementById('notification-center-panel') : null;
    const panelRect = panel?.getBoundingClientRect();
    const isOverPanel = isWidgetDrag
      && panel
      && window.getComputedStyle(panel).display !== 'none'
      && panelRect
      && clientX >= panelRect.left
      && clientX <= panelRect.right
      && clientY >= panelRect.top
      && clientY <= panelRect.bottom;

    if (isOverPanel) {
      this.previewPlacement = null;
      const drop = this.resolveNotificationDropPlacement(clientX, clientY);
      const nextDrop = {
        index: drop.index,
        top: Math.round(drop.top),
        left: Math.round(drop.left),
        width: Math.round(drop.width),
        height: Math.round(drop.height)
      };
      const changed = !this.dragState.notificationDropActive
        || this.dragState.notificationDropIndex !== nextDrop.index
        || Math.round(this.dragState.notificationDropTop || 0) !== nextDrop.top
        || Math.round(this.dragState.notificationDropLeft || 0) !== nextDrop.left
        || Math.round(this.dragState.notificationDropWidth || 0) !== nextDrop.width
        || Math.round(this.dragState.notificationDropHeight || 0) !== nextDrop.height;
      if (!changed) return;
      this.dragState.notificationDropActive = true;
      this.dragState.notificationDropIndex = drop.index;
      this.dragState.notificationDropTop = drop.top;
      this.dragState.notificationDropLeft = drop.left;
      this.dragState.notificationDropWidth = drop.width;
      this.dragState.notificationDropHeight = drop.height;
      window.dispatchEvent(new CustomEvent('theme-notification-widget-drop-state', {
        detail: {
          active: true,
          index: drop.index,
          top: drop.top,
          left: drop.left,
          width: drop.width,
          height: drop.height
        }
      }));
      return;
    }

    if (this.dragState.notificationDropActive) {
      this.dragState.notificationDropActive = false;
      this.dragState.notificationDropIndex = -1;
      this.dragState.notificationDropTop = 0;
      this.dragState.notificationDropLeft = 0;
      this.dragState.notificationDropWidth = 0;
      this.dragState.notificationDropHeight = 0;
      window.dispatchEvent(new CustomEvent('theme-notification-widget-drop-state', { detail: { active: false } }));
    }

    const gridRect = this.$refs.grid?.getBoundingClientRect();
    if (!gridRect) return;

    const rawLeft = clientX - gridRect.left - this.dragState.offsetX;
    const rawTop = clientY - gridRect.top - this.dragState.offsetY;
    const stride = this.cellSize + this.gap;
    const guessedX = Math.round(rawLeft / stride) + 1;
    const guessedY = Math.round(rawTop / stride) + 1;

    const desired = this.clampPlacement(widget, guessedX, guessedY);
    this.previewPlacement = this.findNearestAvailablePlacement(widget, desired.x, desired.y, widget.key);
  },

  resolveNotificationWidgetSpan(widget = null, card = null) {
    const widgetType = String(widget?.widget || card?.dataset?.notificationWidgetType || '');
    const size = String(widget?.size || '')
      || (card?.classList?.contains('is-small') ? 'small' : '')
      || (card?.classList?.contains('is-large') ? 'large' : '')
      || (card?.classList?.contains('is-extra-large') ? 'extra-large' : '')
      || 'medium';
    if (size === 'small') return { w: 1, h: 1 };
    if (widgetType === 'system.calendar' && size === 'medium') return { w: 2, h: 2 };
    if (size === 'large' || size === 'extra-large') return { w: 2, h: 2 };
    return { w: 2, h: 1 };
  },

  canPlaceNotificationGridItem(occupied, row, col, span) {
    if (col < 1 || col + span.w - 1 > NOTIFICATION_GRID_COLUMNS) return false;
    for (let rowOffset = 0; rowOffset < span.h; rowOffset += 1) {
      const targetRow = row + rowOffset;
      const cells = occupied[targetRow] || [];
      for (let colOffset = 0; colOffset < span.w; colOffset += 1) {
        if (cells[col + colOffset]) return false;
      }
    }
    return true;
  },

  occupyNotificationGridItem(occupied, row, col, span) {
    for (let rowOffset = 0; rowOffset < span.h; rowOffset += 1) {
      const targetRow = row + rowOffset;
      occupied[targetRow] = occupied[targetRow] || [];
      for (let colOffset = 0; colOffset < span.w; colOffset += 1) {
        occupied[targetRow][col + colOffset] = true;
      }
    }
  },

  simulateNotificationGrid(items) {
    const occupied = [];
    return items.map((item) => {
      const span = {
        w: Math.min(NOTIFICATION_GRID_COLUMNS, Math.max(1, item.span?.w || 2)),
        h: Math.max(1, item.span?.h || 1)
      };
      let row = 1;
      let placed = null;
      while (!placed && row < 100) {
        for (let col = 1; col <= NOTIFICATION_GRID_COLUMNS - span.w + 1; col += 1) {
          if (this.canPlaceNotificationGridItem(occupied, row, col, span)) {
            placed = { key: item.key, row, col, span };
            this.occupyNotificationGridItem(occupied, row, col, span);
            break;
          }
        }
        row += 1;
      }
      return placed || { key: item.key, row: 1, col: 1, span };
    });
  },

  notificationGridPlacementToPreview(placement, metrics) {
    const left = (placement.col - 1) * (metrics.cell + metrics.gap);
    const top = (placement.row - 1) * (metrics.cell + metrics.gap);
    const width = placement.span.w * metrics.cell + Math.max(0, placement.span.w - 1) * metrics.gap;
    const height = placement.span.h * metrics.cell + Math.max(0, placement.span.h - 1) * metrics.gap;
    return { left, top, width, height };
  },

  resolveNotificationDropPlacement(clientX, clientY) {
    const panel = document.getElementById('notification-center-panel');
    const list = panel?.querySelector('.notification-center-widget-list');
    if (!list) return { index: 0, top: 0, left: 0, width: 0, height: 0 };

    const listRect = list.getBoundingClientRect();
    const listStyle = window.getComputedStyle(list);
    const gap = Number.parseFloat(listStyle.columnGap || listStyle.gap || '16') || 16;
    const cell = Math.max(1, (listRect.width - gap) / NOTIFICATION_GRID_COLUMNS);
    const metrics = { cell, gap };
    const targetSpan = this.resolveNotificationWidgetSpan(this.dragState.node);
    const relativeX = Math.max(0, Math.min(listRect.width, clientX - listRect.left));
    const relativeY = Math.max(0, clientY - listRect.top);
    const desired = {
      row: Math.max(1, Math.floor(relativeY / (cell + gap)) + 1),
      col: targetSpan.w >= NOTIFICATION_GRID_COLUMNS || relativeX < listRect.width / 2 ? 1 : 2,
      span: targetSpan
    };
    const desiredPreview = this.notificationGridPlacementToPreview(desired, metrics);

    const cards = Array.from(list.querySelectorAll('[data-notification-widget-card]'))
      .filter((card) => card.dataset.notificationWidgetKey !== this.dragState.key)
      .filter((card) => {
        const rect = card.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
      .map((card) => {
        const rect = card.getBoundingClientRect();
        return {
          key: card.dataset.notificationWidgetKey,
          card,
          span: this.resolveNotificationWidgetSpan(null, card),
          row: Math.max(1, Math.round((rect.top - listRect.top) / (cell + gap)) + 1),
          col: rect.left - listRect.left > cell / 2 ? 2 : 1
        };
      });

    if (!cards.length) {
      return {
        index: 0,
        ...this.notificationGridPlacementToPreview({ row: desired.row, col: desired.col, span: targetSpan }, metrics)
      };
    }

    const targetItem = { key: this.dragState.key, span: targetSpan };
    let best = {
      index: cards.length,
      score: Number.POSITIVE_INFINITY,
      placement: null
    };
    const previousIndex = Number.isFinite(this.dragState.notificationDropIndex)
      ? this.dragState.notificationDropIndex
      : -1;

    for (let index = 0; index <= cards.length; index += 1) {
      const sequence = cards.slice();
      sequence.splice(index, 0, targetItem);
      const placement = this.simulateNotificationGrid(sequence).find((item) => item.key === this.dragState.key);
      if (!placement) continue;
      const preview = this.notificationGridPlacementToPreview(placement, metrics);
      const distance = Math.abs(preview.top - desiredPreview.top) + Math.abs(preview.left - desiredPreview.left);
      const hysteresis = previousIndex >= 0 && index !== previousIndex ? 14 : 0;
      const score = distance + hysteresis;
      if (score < best.score) {
        best = { index, score, placement };
      }
    }

    return {
      index: best.index,
      ...this.notificationGridPlacementToPreview(best.placement || { row: desired.row, col: desired.col, span: targetSpan }, metrics)
    };
  },

  applyNotificationWidgetOrder(targetKey, index) {
    const notificationWidgets = this.widgets
      .filter((widget) => !widget.hidden && widget.surface === 'notification-center' && widget.key !== targetKey)
      .sort((left, right) => (left.order || 0) - (right.order || 0));
    const node = this.widgets.find((widget) => widget.key === targetKey);
    if (!node) return false;

    node.surface = 'notification-center';
    const nextIndex = Math.max(0, Math.min(Number.isFinite(index) ? index : notificationWidgets.length, notificationWidgets.length));
    notificationWidgets.splice(nextIndex, 0, node);
    notificationWidgets.forEach((widget, orderIndex) => {
      widget.order = orderIndex + 1;
    });
    return true;
  },

  onDragEnd(event) {
    if (!this.dragState.active) return;
    if (!isOwnedPointer(this.dragState, event?.pointerId)) return;

    if (this.dragState.kind === 'icon' || this.dragState.kind === 'marquee') {
      if (!this.canArrangeDesktopIcons) return this.resetDesktopIconSelection();
      this.suppressDesktopDragClick = this.dragState.hasMoved;
      const drop = this.dragState.kind === 'icon' && this.dragState.hasMoved && this.commitIconDrop();
      this.endDrag();
      if (drop) this.animateIconArrangement?.(drop.iconKeys, drop);
      return;
    }

    this.suppressDesktopDragClick = true;
    if (!this.dragState.hasMoved) {
      if (this.dragState.kind === 'widget' && this.dragState.widget?.surface !== 'notification-center') {
        this.selectedDesktopKey = this.dragState.key;
      }
      this.endDrag();
      return;
    }

    const clientX = this.dragState.pointerX;
    const isWidgetDrag = this.dragState.kind === 'widget';
    const panel = isWidgetDrag ? document.getElementById('notification-center-panel') : null;
    const panelRect = panel?.getBoundingClientRect();
    const isOverPanel = isWidgetDrag
      && panel
      && window.getComputedStyle(panel).display !== 'none'
      && panelRect
      && clientX >= panelRect.left
      && clientX <= panelRect.right
      && this.dragState.pointerY >= panelRect.top
      && this.dragState.pointerY <= panelRect.bottom;

    if (isOverPanel) {
      this.selectedDesktopKey = null;
      if (this.applyNotificationWidgetOrder(this.dragState.key, this.dragState.notificationDropIndex)) {
        this.markDesktopLayoutDirty('组件已拖入通知中心，保存后生效');
        this.dispatchNotificationWidgetsChange();
        this.syncResponsiveVisibility();
        this.syncWidgetRuntimes();
      }
    } else {
      const node = this.findDesktopNode(this.dragState.key);
      if (node && node.kind !== 'icon') {
        this.selectedDesktopKey = node.key;
        const wasInNotification = node.surface === 'notification-center';
        node.surface = 'desktop';
        if (this.previewPlacement) {
          const previousPositions = new Map(
            [...this.widgets, ...this.icons].map((item) => [item.key, { x: item.x, y: item.y }])
          );
          const placements = this.resolvePlacementsForDrop(node.key, this.previewPlacement);
          const nextSelf = placements.find((item) => item.key === node.key);
          const prevSelf = previousPositions.get(node.key);
          const selfMoved = wasInNotification || !prevSelf || !nextSelf || prevSelf.x !== nextSelf.x || prevSelf.y !== nextSelf.y;
          this.applyResolvedPlacements(placements);
          this.syncBasePlacements(placements, previousPositions, wasInNotification ? node.key : '');
          this.syncResponsiveVisibility();
          if (selfMoved) {
            this.markDesktopLayoutDirty(wasInNotification ? '组件已移至桌面，保存后生效' : '组件位置已更新，保存后生效');
          }
        }
        this.dispatchNotificationWidgetsChange();
        this.syncWidgetRuntimes();
      }
    }

    this.endDrag();
  },

  onDragCancel(event) {
    if (!this.dragState.active) return;
    if (!isOwnedPointer(this.dragState, event?.pointerId)) return;
    if (this.dragState.kind !== 'widget') {
      this.resetDesktopIconSelection();
      return;
    }
    this.endDrag();
  },

  endDrag() {
    this.dragState.release?.();
    if (this.dragState.kind === 'widget') {
      window.dispatchEvent(new CustomEvent('theme-notification-widget-drop-state', { detail: { active: false } }));
      window.dispatchEvent(new CustomEvent('theme-notification-widget-drag-end'));
      window.dispatchEvent(new CustomEvent('theme-widget-drag-state', {
        detail: { active: false, key: this.dragState.key }
      }));
    }
    this.previewPlacement = null;
    this.dragState = {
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
    };

    if (this.dragMoveHandler) {
      window.removeEventListener('pointermove', this.dragMoveHandler);
      this.dragMoveHandler = null;
    }

    if (this.dragEndHandler) {
      window.removeEventListener('pointerup', this.dragEndHandler);
      this.dragEndHandler = null;
    }

    if (this.dragCancelHandler) {
      window.removeEventListener('pointercancel', this.dragCancelHandler);
      window.removeEventListener('blur', this.dragCancelHandler);
      window.removeEventListener('pagehide', this.dragCancelHandler);
      this.dragCancelHandler = null;
    }
  }
};
