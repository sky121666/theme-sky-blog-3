/** Pure viewport projection shared by the parser-time surface and Alpine. */
import { computeDefaultDesktopIconPlacement, normalizeDesktopIconInstance } from '../../icons/bootstrap.js';
import { placementMethods } from './placement.js';

export function measureDesktopGrid({ width, height, gap = 18, topInset = 0, suppressWidgets = false }) {
  // Keep pairs of 2-column widgets together on phones. Only the projection changes.
  const base = width <= 640 ? 64 : width <= 820 ? 60 : 68;
  const phone = !suppressWidgets && width <= 420;
  const currentColumns = phone ? 4 : Math.max(4, Math.floor((width + gap) / (base + gap)));
  const cellSize = phone ? Math.max(1, Math.floor((width - 3 * gap) / 4)) : base;
  return {
    cellSize,
    currentColumns,
    maxVisibleRows: Math.max(1, Math.floor((Math.max(cellSize, height - topInset) + gap) / (cellSize + gap)))
  };
}

function clampBasePlacement(node, columns) {
  const maxColumns = Math.max(1, Number(columns) || 1);
  const width = Math.max(1, Number(node?.w) || 1);
  const maxX = Math.max(1, maxColumns - width + 1);
  const baseX = Math.max(1, Number(node?.baseX ?? node?.x) || 1);
  const baseY = Math.max(1, Number(node?.baseY ?? node?.y) || 1);
  return {
    x: Math.min(baseX, maxX),
    y: baseY
  };
}

/*
 * 图标轨侧与轨内顺序只由已保存锚点决定：
 * 左轨按 baseX 升序、同列 baseY 升序；右轨按 baseX 降序、同列 baseY 升序。
 * 显式整理按列优先写入锚点，保存回读再按同一顺序发放槽位，避免跨列换序。
 */
function resolveIconRailSide(icons, savedColumns) {
  const threshold = Math.ceil(Math.max(1, Number(savedColumns) || 1) / 2);
  const rightCount = icons.reduce(
    (count, icon) => (clampBasePlacement(icon, savedColumns).x > threshold ? count + 1 : count),
    0
  );
  return rightCount * 2 > icons.length ? 'right' : 'left';
}

function compareIconsByRailAnchor(savedColumns, direction) {
  const alignLeft = direction === 'left';
  return (left, right) => {
    const leftBase = clampBasePlacement(left, savedColumns);
    const rightBase = clampBasePlacement(right, savedColumns);
    if (leftBase.x !== rightBase.x) return alignLeft ? leftBase.x - rightBase.x : rightBase.x - leftBase.x;
    return leftBase.y - rightBase.y;
  };
}

/* Use the saved grid to recover the arrangement's slot order, including overflow rows. */
function readAlignedIconRail(icons, widgets, savedColumns, maxVisibleRows, preferredSide) {
  const byCell = new Map();
  let lastAnchorRow = 1;
  for (const icon of icons) {
    const base = clampBasePlacement(icon, savedColumns);
    const cell = `${base.x},${base.y}`;
    if (byCell.has(cell) || !Number.isFinite(base.y)) return null;
    byCell.set(cell, icon);
    lastAnchorRow = Math.max(lastAnchorRow, base.y);
  }
  const sides = [preferredSide, preferredSide === 'right' ? 'left' : 'right'];
  const rowCandidates = new Set([Math.max(1, Number(maxVisibleRows) || 1), lastAnchorRow]);
  let footprintMatch = null;
  for (const rows of rowCandidates) {
    for (const direction of sides) {
      const orderedIcons = computeAlignedIconPlacements({
        icons, widgets, columns: savedColumns, rows, direction, useBaseCoords: true
      }).map(({ x, y }) => byCell.get(`${x},${y}`));
      if (!orderedIcons.every(Boolean)) continue;
      const match = { direction, orderedIcons };
      // Both directions can fill the same cells. The saved key order resolves that tie.
      if (orderedIcons.every((icon, index) => icon === icons[index])) return match;
      footprintMatch ??= match;
    }
  }
  return footprintMatch;
}

const projectionMethods = {
  normalizeVisibleLayout(iconsInSavedOrder) {
    if (this.shouldSuppressWidgetsOnMobile()) {
      this._normalizeIconsOnlyLayout();
      return;
    }

    const savedCols = this.serverLayoutPayload?.columns || this.columns || 12;
    const curCols = this.currentColumns;

    /* ── 宽屏：直接还原 ── */
    if (curCols >= savedCols) {
      this._restoreBaseCoordinates();
      return;
    }

    /* ── 窄屏：平移算法 ── */
    const offset = curCols - savedCols; // 负数，向左移

    const icons = this.placedIcons.slice().sort((a, b) => {
      const ay = a.baseY ?? a.y;
      const by = b.baseY ?? b.y;
      return ay !== by ? ay - by : (a.baseX ?? a.x) - (b.baseX ?? b.x);
    });

    const widgets = this.placedWidgets.slice().sort((a, b) => {
      const ay = a.baseY ?? a.y;
      const by = b.baseY ?? b.y;
      return ay !== by ? ay - by : (a.baseX ?? a.x) - (b.baseX ?? b.x);
    });

    const hasIcons = icons.length > 0;
    const rightAnchorThreshold = Math.ceil(savedCols / 2);

    /*
     * 图标轨侧由已保存的图标锚点决定，而不是当前的主题设置：
     * 设置切换不得重排已有桌面，只有显式整理才会写入新的图标锚点。
     */
    const useIconRail = hasIcons && curCols <= 8;
    const iconRailSide = resolveIconRailSide(icons, savedCols);
    const alignedRail = hasIcons
      ? readAlignedIconRail(iconsInSavedOrder, this.placedWidgets, savedCols, this.maxVisibleRows, iconRailSide)
      : null;

    const resolved = [];

    /* ── Phase 1: 组件锚定放置（先于图标，1×1 图标永远挤不动组件） ── */
    widgets.forEach((widget) => {
      const base = clampBasePlacement(widget, savedCols);
      const baseX = base.x;
      const baseY = base.y;

      /* 宽度钳位 */
      const w = Math.min(widget.w, curCols);
      const h = widget.h;

      /* 组件占位只跟随自身锚点，与图标轨侧、方向和数量无关 */
      const preserveRightMargin = baseX > rightAnchorThreshold;
      let targetX = preserveRightMargin ? (baseX + offset) : baseX;
      targetX = Math.max(1, Math.min(targetX, curCols - w + 1));

      /* Y 保持原值 */
      const targetY = Math.max(1, baseY);

      /* 碰撞解析：从目标位置附近搜索 */
      const placement = this.findNearestAvailablePlacementInPlacements(
        { ...widget, w, h }, targetX, targetY, resolved, widget.key
      );

      resolved.push({
        key: widget.key,
        x: placement.x,
        y: placement.y,
        w: placement.w,
        h: placement.h
      });
    });

    /* ── Phase 2: 图标沿图标轨侧逐列填入（超出可见行后向内侧换列，避免落到视口外） ── */
    if (useIconRail || alignedRail) {
      const railSide = alignedRail?.direction || iconRailSide;
      const orderedIcons = alignedRail?.orderedIcons || icons.slice().sort(compareIconsByRailAnchor(savedCols, railSide));
      const iconSlots = computeAlignedIconPlacements({
        icons: orderedIcons,
        widgets: resolved.map(({ key, x, y, w, h }) => ({ key, x, y, w, h })),
        columns: curCols,
        rows: Math.max(1, this.maxVisibleRows),
        direction: railSide
      });
      const railPlacements = iconSlots.map((slot) => ({ key: slot.key, x: slot.x, y: slot.y, w: 1, h: 1 }));
      this.applyResolvedPlacements([...railPlacements, ...resolved]);
      return;
    }

    /* ── Phase 3: 无独占列时图标绕开组件（右半屏图标保持贴右缘，左半屏图标保持左锚定） ── */
    if (hasIcons) {
      const orderedIcons = icons.slice().sort((left, right) => {
        const lx = clampBasePlacement(left, savedCols).x;
        const rx = clampBasePlacement(right, savedCols).x;
        const leftIsRight = lx > rightAnchorThreshold;
        const rightIsRight = rx > rightAnchorThreshold;
        if (leftIsRight !== rightIsRight) return leftIsRight ? -1 : 1;
        if (leftIsRight) {
          if (rx !== lx) return rx - lx;
          return (left.baseY ?? left.y) - (right.baseY ?? right.y);
        }
        const ly = left.baseY ?? left.y;
        const ry = right.baseY ?? right.y;
        return ly !== ry ? ly - ry : lx - rx;
      });
      orderedIcons.forEach((icon) => {
        const base = clampBasePlacement(icon, savedCols);
        const baseX = base.x;
        const baseY = base.y;
        const targetX = baseX > rightAnchorThreshold
          ? Math.max(1, Math.min(curCols, curCols - (savedCols - baseX)))
          : Math.max(1, Math.min(baseX, curCols));
        const placement = this.findNearestAvailablePlacementInPlacements(
          icon, targetX, Math.max(1, baseY), resolved, icon.key
        );
        resolved.push({
          key: icon.key,
          x: placement.x,
          y: placement.y,
          w: 1,
          h: 1
        });
      });
    }

    this.applyResolvedPlacements(resolved);
  },
  _normalizeIconsOnlyLayout() {
    const savedCols = this.serverLayoutPayload?.columns || this.columns || this.currentColumns || 12;
    const side = resolveIconRailSide(this.placedIcons, savedCols);
    const icons = this.placedIcons.slice().sort(compareIconsByRailAnchor(savedCols, side));
    const iconSlots = computeAlignedIconPlacements({
      icons,
      widgets: [],
      columns: this.currentColumns,
      rows: Math.max(1, this.maxVisibleRows),
      direction: side
    });

    this.applyResolvedPlacements(iconSlots.map((slot) => ({
      key: slot.key,
      x: slot.x,
      y: slot.y,
      w: 1,
      h: 1
    })));
  },

  /**
   * 宽屏还原：始终先锚定桌面组件，再让图标绕开组件，杜绝 1×1 图标挤动组件。
   */
  _restoreBaseCoordinates() {
    const savedCols = this.serverLayoutPayload?.columns || this.columns || this.currentColumns || 12;
    const byBasePosition = (left, right) => {
      const leftBase = clampBasePlacement(left, savedCols);
      const rightBase = clampBasePlacement(right, savedCols);
      return leftBase.y !== rightBase.y ? leftBase.y - rightBase.y : leftBase.x - rightBase.x;
    };
    const placements = [];
    const placeNode = (node) => {
      const base = clampBasePlacement(node, savedCols);
      const placement = this.findNearestAvailablePlacementInPlacements(
        node,
        base.x,
        base.y,
        placements,
        node.key
      );
      placements.push({
        key: node.key,
        x: placement.x,
        y: placement.y,
        w: placement.w,
        h: placement.h
      });
    };
    this.placedWidgets.slice().sort(byBasePosition).forEach(placeNode);
    this.placedIcons.slice().sort(byBasePosition).forEach(placeNode);
    this.applyResolvedPlacements(placements);
  }
};

/**
 * 从指定侧的顶端向下逐列填入空位，满屏后按同一方向向下扩展。
 * 优先保留桌面可见组件的占位，返回每个图标的坐标。
 */
export function computeAlignedIconPlacements({
  icons = [],
  widgets = [],
  columns = 12,
  rows = 8,
  direction = 'right',
  useBaseCoords = false
}) {
  const cols = Math.max(1, Number(columns) || 12);
  const visibleRows = Math.max(1, Number(rows) || 8);
  const alignLeft = direction === 'left';
  const startColumn = alignLeft ? 1 : cols;
  const columnStep = alignLeft ? 1 : -1;
  const occupied = new Set();

  for (const widget of widgets) {
    if (!widget || widget.hidden || widget.surface === 'notification-center') continue;
    const width = Math.max(1, Number(widget.w) || 1);
    const height = Math.max(1, Number(widget.h) || 1);
    const rawX = Number(useBaseCoords ? (widget.baseX ?? widget.x) : widget.x);
    const rawY = Number(useBaseCoords ? (widget.baseY ?? widget.y) : widget.y);
    const wx = Math.min(Math.max(1, Number.isFinite(rawX) ? rawX : 1), Math.max(1, cols - width + 1));
    const wy = Math.max(1, Number.isFinite(rawY) ? rawY : 1);
    for (let dx = 0; dx < width; dx += 1) {
      for (let dy = 0; dy < height; dy += 1) {
        occupied.add(`${wx + dx},${wy + dy}`);
      }
    }
  }

  const slots = [];
  for (let col = startColumn; col >= 1 && col <= cols && slots.length < icons.length; col += columnStep) {
    for (let row = 1; row <= visibleRows && slots.length < icons.length; row += 1) {
      const cellKey = `${col},${row}`;
      if (!occupied.has(cellKey)) {
        occupied.add(cellKey);
        slots.push({ x: col, y: row });
      }
    }
  }

  let extraRow = visibleRows + 1;
  while (slots.length < icons.length && extraRow <= visibleRows + 200) {
    for (let col = startColumn; col >= 1 && col <= cols && slots.length < icons.length; col += columnStep) {
      const cellKey = `${col},${extraRow}`;
      if (!occupied.has(cellKey)) {
        occupied.add(cellKey);
        slots.push({ x: col, y: extraRow });
      }
    }
    extraRow += 1;
  }

  return icons.map((icon, index) => ({
    key: icon.key,
    x: slots[index]?.x ?? startColumn,
    y: slots[index]?.y ?? (extraRow + index)
  }));
}

export function projectDesktopLayout({ icons = [], widgets = [], savedColumns = 12, currentColumns = 12, maxVisibleRows = 1, suppressWidgets = false }) {
  let resolved = [];
  const byPosition = (a, b) => a.y !== b.y ? a.y - b.y : a.x - b.x;
  const context = {
    ...placementMethods,
    ...projectionMethods,
    serverLayoutPayload: { columns: savedColumns },
    columns: savedColumns, currentColumns, maxVisibleRows,
    placedIcons: icons.slice().sort(byPosition),
    placedWidgets: suppressWidgets ? [] : widgets.filter((node) => !node.hidden && node.surface !== 'notification-center').sort(byPosition),
    shouldSuppressWidgetsOnMobile: () => suppressWidgets,
    applyResolvedPlacements: (placements) => { resolved = placements; }
  };
  context.normalizeVisibleLayout(icons);
  return resolved;
}

export function desktopPlacementStyle(node, cellSize, gap) {
  return placementMethods.placementToAbsoluteStyle.call({ cellSize, gap, isIconNode: (item) => item.kind === 'icon' }, node);
}

export function createDefaultDesktopIcons(bootstrapIcons, columns, maxVisibleRows) {
  return bootstrapIcons.map((icon, index) => {
    const defaultPlacement = computeDefaultDesktopIconPlacement(index, columns, maxVisibleRows);
    const x = icon.x ?? defaultPlacement.x;
    const y = icon.y ?? defaultPlacement.y;
    return {
      ...icon,
      ...normalizeDesktopIconInstance({ ...icon, x, y, baseX: icon.baseX ?? x, baseY: icon.baseY ?? y }, { key: icon.key, title: icon.title, x, y })
    };
  });
}
