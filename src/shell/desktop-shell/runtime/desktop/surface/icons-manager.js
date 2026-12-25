/**
 * macOS 桌面小组件 — 桌面图标管理、弹窗焦点与布局完整性 mixin
 */

import {
  mergeDesktopIconLayout,
  normalizeDesktopIconHref,
  readDesktopIconsBootstrap,
  serializeDeletedIconTombstone
} from '../../icons/index.js';
import { showToast } from '../../../../../core/motion/toast.ts';
import { inferPageAppFromUrl } from '../../../../../shell-core/runtime/route-manifest.js';
import { desktopDebug } from '../../widgets/debug-core.js';
import { computeAlignedIconPlacements, createDefaultDesktopIcons } from './layout-projection.js';

function resolveDesktopIconApp(href, explicitApp = '') {
  if (explicitApp) return explicitApp;
  return inferPageAppFromUrl(href) || '';
}

export const iconsManagerMethods = {
  openAddIconForm() {
    this.addIconForm = { open: true, title: '', href: '', subtype: 'folder', error: '' };
    this.focusDesktopModal('add-icon');
  },

  closeAddIconForm() {
    this.addIconForm = { open: false, title: '', href: '', subtype: 'folder', error: '' };
    this.restoreDesktopModalFocus();
  },

  focusDesktopModal(kind) {
    this.desktopModalRestoreFocusElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    this.$nextTick?.(() => {
      window.requestAnimationFrame(() => {
        const dialog = document.querySelector(`[data-desktop-modal="${kind}"]`);
        const target = dialog?.querySelector('[autofocus]')
          || dialog?.querySelector([
            '.desktop-add-icon-form input:not([disabled])',
            '.desktop-add-icon-form select:not([disabled])',
            '.desktop-add-icon-form textarea:not([disabled])',
            '.desktop-add-icon-form button:not([disabled])'
          ].join(','))
          || dialog;
        target?.focus?.({ preventScroll: true });
      });
    });
  },

  restoreDesktopModalFocus() {
    const target = this.desktopModalRestoreFocusElement;
    this.desktopModalRestoreFocusElement = null;
    if (target?.isConnected) {
      window.requestAnimationFrame(() => target.focus?.({ preventScroll: true }));
    }
  },

  handleDesktopModalKeydown(event, kind) {
    const close = kind === 'widget-config'
      ? () => this.closeWidgetConfigForm()
      : () => this.closeAddIconForm();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget;
    const focusable = Array.from(dialog.querySelectorAll([
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      'a[href]',
      '[tabindex]:not([tabindex="-1"])'
    ].join(','))).filter((element) => !element.hidden && element.getClientRects().length > 0);
    if (!focusable.length) {
      event.preventDefault();
      dialog.focus({ preventScroll: true });
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  },

  submitAddIconForm() {
    const href = this.addIconForm.href.trim();
    if (!href) return;
    const link = normalizeDesktopIconHref(href, window.location.origin);
    if (!link.valid) {
      this.addIconForm.error = '仅支持站内路径或 http/https 链接';
      return;
    }
    this.addIconForm.error = '';
    const title = this.addIconForm.title.trim() || (() => {
      try { return new URL(link.href, window.location.origin).hostname || link.href; } catch { return link.href; }
    })();
    this.addCustomIcon(title, link.href, this.addIconForm.subtype);
    this.closeAddIconForm();
  },

  addCustomIcon(title, href, subtype = 'folder') {
    const link = normalizeDesktopIconHref(href, window.location.origin);
    if (!link.valid) return false;
    const basename = title.replace(/\s+/g, '-');
    let targetKey = `icon-custom-${basename}`;
    let suffixId = 0;
    while (this.icons.some(i => i.key === targetKey) || this.iconTombstones.some(i => i.key === targetKey)) {
      suffixId++;
      targetKey = `icon-custom-${basename}-${suffixId}`;
    }
    const key = targetKey;
    const pos = this.findFreeIconSlot();
    this.icons.push({
      key,
      kind: 'icon',
      title,
      href: link.href,
      subtype,
      pjax: link.pjax,
      pjaxApp: '',
      external: link.external,
      dataId: key,
      x: pos.x,
      y: pos.y,
      baseX: pos.x,
      baseY: pos.y,
      w: 1,
      h: 1
    });
    this.iconsManaged = true;
    this.normalizeVisibleLayout();
    this.syncResponsiveVisibility();
    this.markDesktopLayoutDirty('图标已添加，保存后生效');
    desktopDebug('icon added', { key, title, href: link.href, pos });
    return true;
  },

  findFreeIconSlot() {
    const occupied = new Set(this.icons.map((ic) => `${ic.baseX ?? ic.x},${ic.baseY ?? ic.y}`));
    for (const w of this.widgets.filter((w) => !w.hidden)) {
      for (let dx = 0; dx < (w.w || 1); dx++) {
        for (let dy = 0; dy < (w.h || 1); dy++) {
          occupied.add(`${w.x + dx},${w.y + dy}`);
        }
      }
    }
    const maxRows = this.maxVisibleRows || 8;
    for (let col = 1; col <= 100; col++) {
      for (let row = 1; row <= maxRows; row++) {
        if (!occupied.has(`${col},${row}`)) return { x: col, y: row };
      }
    }
    return { x: this.icons.length + 1, y: 1 };
  },

  handleDesktopIconClick(event, key) {
    const icon = this.findIconByKey(key);
    desktopDebug('icon click', { key, href: icon?.href, pjax: icon?.pjax, editing: this.isEditing, target: event.target?.tagName });

    if (this.isEditing) {
      if (icon && this.canArrangeDesktopIcons) {
        const toggle = event.metaKey || event.ctrlKey;
        const keys = new Set(toggle || event.shiftKey ? this.selectedIconKeys : []);
        if (toggle && keys.has(key)) keys.delete(key);
        else keys.add(key);
        this.setDesktopIconSelection(keys);
      }
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    this.closeDesktopContextMenu();
    this.selectedDesktopKey = null;

    const link = normalizeDesktopIconHref(icon?.href || '', window.location.origin);
    if (!link.valid) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  },

  findIconByKey(key) {
    return this.icons.find((icon) => icon.key === key) || null;
  },

  findDesktopNode(key) {
    return this.findIconByKey(key) || this.widgets.find((widget) => widget.key === key) || null;
  },

  getIconStyle(key) {
    if (!this.iconsManaged) return '';
    const icon = this.findIconByKey(key);
    if (!icon) return '';
    return this.placementToAbsoluteStyle(icon);
  },

  bootstrapDesktopIcons(serverLayout = null) {
    const savedTombstones = Array.isArray(serverLayout?.icons)
      ? serverLayout.icons
        .filter((icon) => icon?.deleted === true && icon?.key)
        .map((icon) => serializeDeletedIconTombstone(icon.key))
      : [];
    const bootstrapIcons = readDesktopIconsBootstrap();
    const defaultIcons = createDefaultDesktopIcons(bootstrapIcons, this.currentColumns || this.columns || 12, this.maxVisibleRows || 8).map((icon) => ({
      ...icon,
      pjaxApp: resolveDesktopIconApp(icon.href, icon.pjaxApp || '')
    }));

    const serverDefaultIcons = mergeDesktopIconLayout(defaultIcons, serverLayout, this.widgets, this.maxVisibleRows || 8).map((icon) => {
      const sourceIcon = defaultIcons.find((item) => item.key === icon.key);
      const link = normalizeDesktopIconHref(icon.href || sourceIcon?.href || '#', window.location.origin);
      return {
        ...icon,
        href: link.href,
        pjax: link.pjax && icon.external !== true && (icon.pjax ?? sourceIcon?.pjax) !== false,
        pjaxApp: resolveDesktopIconApp(link.href, icon.pjaxApp || sourceIcon?.pjaxApp || ''),
        external: typeof icon.external === 'boolean' ? icon.external : link.external,
        subtype: icon.subtype || sourceIcon?.subtype || 'folder',
        dataId: sourceIcon?.dataId || icon.title
      };
    });

    this.defaultIcons = serverDefaultIcons.map((icon) => ({ ...icon }));
    this.defaultIconTombstones = savedTombstones.map((tombstone) => ({ ...tombstone }));
    this.iconTombstones = savedTombstones.map((tombstone) => ({ ...tombstone }));
    this.icons = serverDefaultIcons.map((icon) => {
      const sourceIcon = serverDefaultIcons.find((item) => item.key === icon.key);
      return {
        ...icon,
        href: sourceIcon?.href || '#',
        pjax: sourceIcon?.pjax !== false,
        pjaxApp: resolveDesktopIconApp(sourceIcon?.href || '#', sourceIcon?.pjaxApp || ''),
        external: sourceIcon?.external === true,
        subtype: sourceIcon?.subtype || 'folder',
        dataId: sourceIcon?.dataId || icon.title
      };
    });
    this.iconsManaged = this.icons.length > 0;
    desktopDebug('desktop icons initialized', {
      bootstrapIcons: bootstrapIcons.length,
      iconsManaged: this.iconsManaged,
      icons: this.icons.map((icon) => ({
        key: icon.key,
        x: icon.x,
        y: icon.y,
        baseX: icon.baseX,
        baseY: icon.baseY
      }))
    });
  },

  /**
   * 删除桌面图标。
   * 写入 tombstone 而非直接移除，防止后端传来的同 key 图标在下次加载时复活。
   */
  removeIcon(key) {
    const index = this.icons.findIndex((icon) => icon.key === key);
    if (index === -1) return;

    const removedIcon = { ...this.icons[index] };
    const hadTombstone = this.iconTombstones.some((t) => t.key === key);
    const prevMutationVersion = this.serverLayoutMutationVersion;
    const canUseDom = typeof document !== 'undefined' && typeof document.createElement === 'function';

    // 记录 tombstone，保存时写入 JSON 阻止后端同 key 图标复活
    if (!hadTombstone) {
      this.iconTombstones.push(serializeDeletedIconTombstone(key));
    }

    this.icons = this.icons.filter((icon) => icon.key !== key);

    this.resetDesktopIconSelection();
    this.selectedDesktopKey = null;
    this.syncResponsiveVisibility();
    this.markDesktopLayoutDirty('图标已移除，保存后生效');
    const removedMutationVersion = this.serverLayoutMutationVersion;

    if (canUseDom) {
      const label = removedIcon.title ? `已移除「${removedIcon.title}」` : '已移除桌面图标';
      showToast({
        message: label,
        undoLabel: '撤销',
        durationMs: 5000,
        onUndo: () => {
          if (!this.icons.some((icon) => icon.key === key)) {
            const nextIcons = this.icons.slice();
            const insertAt = Math.min(index, nextIcons.length);
            nextIcons.splice(insertAt, 0, { ...removedIcon });
            this.icons = nextIcons;
          }
          if (!hadTombstone) {
            this.iconTombstones = this.iconTombstones.filter((t) => t.key !== key);
          }
          this.syncResponsiveVisibility();
          if (
            this.serverLayoutMutationVersion === removedMutationVersion
            && prevMutationVersion === this.serverLayoutSavedMutationVersion
          ) {
            this.serverLayoutMutationVersion = prevMutationVersion;
            this.serverLayoutSaveState = 'idle';
            this.serverLayoutSaveMessage = '已撤销移除图标';
          } else {
            this.markDesktopLayoutDirty('已撤销移除图标，保存后生效');
          }
        }
      });
    }
  },

  /**
   * 从站长设置的一侧自上而下逐列整理图标，桌面组件保持原位。
   * 可编辑时进入 decorate 编辑态，提供保存、取消和撤销入口。
   */
  reArrangeIcons() {
    this.resetDesktopIconSelection();
    if (!this.icons.length) {
      this.serverLayoutSaveMessage = '当前没有可整理的桌面图标';
      return;
    }

    const canUseDom = typeof document !== 'undefined' && typeof document.createElement === 'function';
    const curCols = Math.max(1, Number(this.currentColumns || this.columns) || 12);
    const savedCols = Math.max(curCols, Number(this.serverLayoutPayload?.columns || this.columns) || curCols);
    const rows = Math.max(1, Number(this.maxVisibleRows) || 8);
    const direction = this.iconArrangeDirection;
    const side = direction === 'left' ? '左侧' : '右侧';

    const previousIcons = this.icons.map((icon) => ({
      key: icon.key,
      x: icon.x,
      y: icon.y,
      baseX: icon.baseX,
      baseY: icon.baseY
    }));

    const arrangeOptions = {
      icons: this.icons,
      widgets: this.widgets,
      rows,
      direction
    };
    const viewSlots = computeAlignedIconPlacements({ ...arrangeOptions, columns: curCols });
    const baseSlots = curCols >= savedCols
      ? viewSlots
      : computeAlignedIconPlacements({ ...arrangeOptions, columns: savedCols, useBaseCoords: true });

    let changed = false;
    this.icons.forEach((icon, index) => {
      const nextView = viewSlots[index];
      const nextBase = baseSlots[index];
      if (!nextView || !nextBase) return;
      if (
        icon.x !== nextView.x
        || icon.y !== nextView.y
        || icon.baseX !== nextBase.x
        || icon.baseY !== nextBase.y
      ) {
        changed = true;
      }
    });

    if (!changed) {
      const message = `图标已按${side}整齐排列`;
      this.serverLayoutSaveMessage = message;
      if (canUseDom && !this.isEditing) {
        showToast({
          message,
          durationMs: 2400
        });
      }
      return;
    }

    const prevMutationVersion = this.serverLayoutMutationVersion;
    const enteredEditMode = !this.isEditing && this.canManageDefaultDesktopLayout && this.isHome;
    if (enteredEditMode) {
      if (typeof this.enterEditMode === 'function') {
        this.enterEditMode('decorate');
      } else {
        this.closeDesktopContextMenu?.();
        this.endCenterSheetDrag?.(true);
        this.isEditing = true;
        this.editStage = 'decorate';
        this.syncDesktopBodyState?.();
        if (canUseDom && typeof this.ensureEditingRuntime === 'function') {
          void this.ensureEditingRuntime()
            .then(() => {
              this.ensureWidgetCenterSelections?.();
            })
            .catch(() => {});
        }
      }
    }

    const movedKeys = new Set();
    this.icons.forEach((icon, index) => {
      const nextView = viewSlots[index];
      const nextBase = baseSlots[index];
      if (!nextView || !nextBase) return;
      if (icon.x !== nextView.x || icon.y !== nextView.y) movedKeys.add(icon.key);
      icon.x = nextView.x;
      icon.y = nextView.y;
      icon.baseX = nextBase.x;
      icon.baseY = nextBase.y;
    });

    this.syncResponsiveVisibility();
    this.animateIconArrangement?.(movedKeys);
    this.markDesktopLayoutDirty(`图标已按${side}整理，保存后生效`);
    const arrangedMutationVersion = this.serverLayoutMutationVersion;
    desktopDebug('icons rearranged', { count: this.icons.length, columns: curCols, savedCols, align: direction });

    if (canUseDom) {
      const prevMap = new Map(previousIcons.map((item) => [item.key, item]));
      this.iconArrangementToast?.dismiss(false);
      this.iconArrangementToast = showToast({
        message: `已按${side}列优先整理图标`,
        undoLabel: '撤销',
        durationMs: 5000,
        onCommit: () => { this.iconArrangementToast = null; },
        onUndo: () => {
          this.iconArrangementToast = null;
          this.resetDesktopIconSelection();
          const undoKeys = new Set();
          const resized = this.currentColumns !== curCols;
          this.icons.forEach((icon) => {
            const prev = prevMap.get(icon.key);
            if (!prev) return;
            if (resized || icon.x !== prev.x || icon.y !== prev.y) undoKeys.add(icon.key);
            if (!resized) {
              icon.x = prev.x;
              icon.y = prev.y;
            }
            icon.baseX = prev.baseX;
            icon.baseY = prev.baseY;
          });
          // A pending undo can outlive the viewport that produced its display coordinates.
          if (resized) {
            this.normalizeVisibleLayout();
            this.gridWidth = this.measureGridWidth();
          }
          this.syncResponsiveVisibility();
          this.animateIconArrangement?.(undoKeys);
          if (
            this.serverLayoutMutationVersion === arrangedMutationVersion
            && prevMutationVersion === this.serverLayoutSavedMutationVersion
          ) {
            this.serverLayoutMutationVersion = prevMutationVersion;
            this.serverLayoutSaveState = 'idle';
            this.serverLayoutSaveMessage = '已撤销整理图标';
          } else {
            this.markDesktopLayoutDirty('已撤销整理图标，保存后生效');
          }
        }
      });
    }
  },

  ensureDesktopLayoutIntegrity() {
    const baseColumns = Math.max(1, this.serverLayoutPayload?.columns || this.columns || this.currentColumns || 12);
    const isPlacementCorrupt = (node) => {
      const width = Math.max(1, Number(node.w) || 1);
      const maxX = Math.max(1, baseColumns - width + 1);
      return !Number.isFinite(node.baseX)
        || !Number.isFinite(node.baseY)
        || node.baseX < 1
        || node.baseY < 1
        || node.baseX > maxX;
    };

    const clampCorruptNode = (node) => {
      const width = Math.max(1, Number(node.w) || 1);
      const maxX = Math.max(1, baseColumns - width + 1);
      node.baseX = Math.min(maxX, Math.max(1, Number.isFinite(node.baseX) ? node.baseX : 1));
      node.baseY = Math.max(1, Number.isFinite(node.baseY) ? node.baseY : 1);
    };

    let changed = false;

    this.widgets.forEach((widget) => {
      if (isPlacementCorrupt(widget)) {
        clampCorruptNode(widget);
        changed = true;
      }
    });

    this.icons.forEach((icon) => {
      if (isPlacementCorrupt(icon)) {
        clampCorruptNode(icon);
        changed = true;
      }
    });

    if (changed) {
      desktopDebug('repaired corrupt node placements');
    }

    this.normalizeVisibleLayout();
    this.syncResponsiveVisibility();

    if (!this.visibleDesktopNodeKeys.length && (this.defaultWidgets.length || this.defaultIcons.length)) {
      this.widgets = this.defaultWidgets.map((widget) => ({ ...widget }));
      this.icons = this.defaultIcons.map((icon) => ({ ...icon }));
      this.normalizeVisibleLayout();
      this.syncResponsiveVisibility();
      changed = true;
      desktopDebug('repaired desktop layout to defaults', {
        reason: 'no visible desktop nodes after normalization'
      });
    }

    if (changed) {
      this.layoutIntegrityRepaired = true;
      this.syncLayoutSnapshotAsDefaults();
    }

    return changed;
  }
};
