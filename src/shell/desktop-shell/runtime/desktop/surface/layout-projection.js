/** Pure viewport projection shared by the parser-time surface and Alpine. */
import { computeDefaultDesktopIconPlacement, normalizeDesktopIconInstance } from '../../icons/bootstrap.js';
import { placementMethods } from './placement.js';

export function measureDesktopGrid({ width, height, gap = 18, topInset = 0 }) {
  const cellSize = width <= 640 ? 64 : width <= 820 ? 60 : 68;
  return {
    cellSize,
    currentColumns: Math.max(4, Math.floor((width + gap) / (cellSize + gap))),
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

const projectionMethods = {
  normalizeVisibleLayout() {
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
    const hasWidgets = widgets.length > 0;
    const shouldReserveIconRail = hasIcons && hasWidgets && curCols <= 8;
    const iconCols = shouldReserveIconRail ? 1 : 0;
    const widgetMinX = iconCols + 1;
    const widgetAvailCols = curCols - iconCols;

    const resolved = [];

    /* ── Phase 1: 图标第 1 列堆叠 ── */
    if (iconCols > 0) {
      let row = 1;
      icons.forEach((icon) => {
        resolved.push({ key: icon.key, x: 1, y: row, w: 1, h: 1 });
        row++;
      });
    }

    /* ── Phase 2: 组件锚定放置（<=8 列或右半屏组件保持距右缘距离，左半屏组件保持左锚定） ── */
    const rightAnchorThreshold = Math.ceil(savedCols / 2);
    widgets.forEach((widget) => {
      const base = clampBasePlacement(widget, savedCols);
      const baseX = base.x;
      const baseY = base.y;

      /* 宽度钳位 */
      const w = Math.min(widget.w, widgetAvailCols);
      const h = widget.h;

      const preserveRightMargin = shouldReserveIconRail || baseX > rightAnchorThreshold;
      let targetX = preserveRightMargin ? (baseX + offset) : baseX;
      targetX = Math.max(widgetMinX, Math.min(targetX, curCols - w + 1));

      /* Y 保持原值 */
      const targetY = Math.max(1, baseY);

      /* 碰撞解析：从目标位置附近搜索 */
      const placement = this.findNearestAvailablePlacementInPlacements(
        { ...widget, w, h }, targetX, targetY, resolved, widget.key, widgetMinX
      );

      resolved.push({
        key: widget.key,
        x: placement.x,
        y: placement.y,
        w: placement.w,
        h: placement.h
      });
    });

    /* ── Phase 3: 无独占列时图标绕开组件（右半屏图标保持贴右缘，左半屏图标保持左锚定） ── */
    if (iconCols === 0 && hasIcons) {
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
    const icons = this.placedIcons.slice().sort((a, b) => {
      const ay = a.baseY ?? a.y;
      const by = b.baseY ?? b.y;
      return ay !== by ? ay - by : (a.baseX ?? a.x) - (b.baseX ?? b.x);
    });

    const maxRows = Math.max(1, this.maxVisibleRows);
    const resolved = icons.map((icon, index) => {
      const placement = computeDefaultDesktopIconPlacement(index, this.currentColumns, maxRows);
      return {
        key: icon.key,
        x: placement.x,
        y: placement.y,
        w: 1,
        h: 1
      };
    });

    this.applyResolvedPlacements(resolved);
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
 * 原生 macOS 风格右侧列优先整理图标：
 * 仅将桌面可见组件（排除 hidden 与 notification-center）视为障碍，
 * 从最右列 (columns, 1) 向下、向左逐列填入空位，满屏后在 1..columns 内向下延展。
 * 纯函数，绝不修改任何 widget 或 icon 对象。
 */
export function computeRightAlignedIconPlacements({
  icons = [],
  widgets = [],
  columns = 12,
  rows = 8,
  useBaseCoords = false
}) {
  const cols = Math.max(1, Number(columns) || 12);
  const visibleRows = Math.max(1, Number(rows) || 8);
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
  for (let col = cols; col >= 1 && slots.length < icons.length; col -= 1) {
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
    for (let col = cols; col >= 1 && slots.length < icons.length; col -= 1) {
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
    x: slots[index]?.x ?? cols,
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
  context.normalizeVisibleLayout();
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
