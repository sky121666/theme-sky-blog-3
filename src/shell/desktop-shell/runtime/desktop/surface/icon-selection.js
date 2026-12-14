import { createIconDropResolver } from './placement.js';

// Snapshot grid geometry once. Scroll/resize invalidates the gesture instead
// of measuring every slot after each Alpine write.
export const iconSelectionMethods = {
  beginIconMarquee(event) {
    if (!this.canArrangeDesktopIcons || this.dragState.active || event.pointerType === 'touch'
      || event.isPrimary === false || event.button !== 0) return;
    const shell = this.$refs.gridShell;
    const bounds = shell.getBoundingClientRect();
    if (event.clientX >= bounds.left + shell.clientWidth || event.clientY >= bounds.top + shell.clientHeight) return;
    const grid = this.$refs.grid.getBoundingClientRect();
    const toggle = event.metaKey || event.ctrlKey;
    const initial = new Set(toggle || event.shiftKey ? this.selectedIconKeys : []);
    const stride = this.cellSize + this.gap;
    const visible = new Set(this.visibleDesktopNodeKeys);
    const slots = this.icons.filter(icon => visible.has(icon.key)).map(icon => ({
      key: icon.key, left: (icon.x - 1) * stride, top: (icon.y - 1) * stride
    }));
    const x = clientX => Math.max(0, Math.min(grid.width, clientX - grid.left));
    const y = clientY => Math.max(0, Math.min(grid.height, clientY - grid.top));
    const startX = x(event.clientX);
    const startY = y(event.clientY);
    this.dragState = {
      active: true, kind: 'marquee', pointerId: event.pointerId, hasMoved: false,
      startX: event.clientX, startY: event.clientY,
      updateMarquee: (clientX, clientY) => {
        const left = Math.min(startX, x(clientX));
        const top = Math.min(startY, y(clientY));
        const right = Math.max(startX, x(clientX));
        const bottom = Math.max(startY, y(clientY));
        this.dragState.marqueeStyle = `left:${left}px;top:${top}px;width:${right - left}px;height:${bottom - top}px;`;
        const keys = new Set(initial);
        for (const slot of slots) {
          if (slot.left >= right || slot.left + this.cellSize <= left
            || slot.top >= bottom || slot.top + stride <= top) continue;
          if (toggle && initial.has(slot.key)) keys.delete(slot.key);
          else keys.add(slot.key);
        }
        const current = this.selectedIconKeys;
        if (keys.size !== current.size || [...keys].some(key => !current.has(key))) {
          this.setDesktopIconSelection(keys);
        }
      }
    };
    this.trackDesktopDrag(event);
  },

  previewIconDrop(clientX, clientY) {
    const drag = this.dragState;
    if (!drag.resolveDrop) {
      this.setDesktopIconSelection(drag.iconKeys);
      drag.resolveDrop = createIconDropResolver(
        this.placedDesktopNodes, drag.iconKeys, this.currentColumns, this.maxVisibleRows
      );
      drag.mutationVersion = this.serverLayoutMutationVersion;
    }
    const stride = this.cellSize + this.gap;
    const x = Math.round((clientX - drag.gridLeft - drag.offsetX) / stride) + 1;
    const y = Math.round((clientY - drag.gridTop - drag.offsetY) / stride) + 1;
    if (drag.guessX === x && drag.guessY === y) return;
    drag.guessX = x;
    drag.guessY = y;
    drag.iconDrop = drag.resolveDrop(x, y);
    this.previewPlacement = drag.iconDrop?.placements[0] ?? null;
  },

  commitIconDrop() {
    const drag = this.dragState;
    const placements = drag.iconDrop?.placements;
    if (!placements || drag.mutationVersion !== this.serverLayoutMutationVersion) return;
    if (placements[0].x === drag.node.x && placements[0].y === drag.node.y) return;

    // Never repack or resolve again at pointerup. Reject a stale preview if an
    // asynchronous layout update has taken one of its cells or removed an icon.
    const fixed = this.placedDesktopNodes.filter(node => !drag.iconKeys.has(node.key));
    if (placements.some(({ key, x, y }) => !this.findIconByKey(key) || y < 1 || y > this.maxVisibleRows
      || !this.canPlaceInPlacements(x, y, 1, 1, fixed))) return;
    this.applyResolvedPlacements(placements);
    this.syncBasePlacements(placements);
    this.syncResponsiveVisibility();
    this.markDesktopLayoutDirty('图标位置已更新，保存后生效');
    return drag;
  }
};
