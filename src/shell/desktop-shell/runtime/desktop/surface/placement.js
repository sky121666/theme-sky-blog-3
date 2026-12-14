/**
 * 桌面节点放置算法 · 碰撞检测 · 位置解析
 *
 * 所有方法通过 spread 注入 Alpine.data，内部使用 this 访问组件状态。
 */

import { sortByDistance } from '../../shared/utils.js';

// Icons occupy one cell. Build the valid translations once per gesture, including
// holes in the selection where a stationary icon or widget may stay in place.
export function createIconDropResolver(nodes, keys, columns, rows) {
  const icons = new Map();
  const occupied = new Set();
  const cell = (x, y) => (y - 1) * columns + x;
  for (const node of nodes) {
    if (node.kind === 'icon' && keys.has(node.key)) {
      icons.set(node.key, node);
      continue;
    }
    for (let y = node.y; y <= Math.min(rows, node.y + node.h - 1); y++) {
      for (let x = node.x; x <= Math.min(columns, node.x + node.w - 1); x++) {
        occupied.add(cell(x, y));
      }
    }
  }
  if (!keys.size || icons.size !== keys.size) return () => null;
  const anchor = icons.get(keys.values().next().value);
  const offsets = Array.from(keys, key => {
    const icon = icons.get(key);
    return { key, dx: icon.x - anchor.x, dy: icon.y - anchor.y };
  });
  if (new Set(offsets.map(({ dx, dy }) => `${dx},${dy}`)).size !== offsets.length) return () => null;
  const minX = 1 - Math.min(...offsets.map(item => item.dx));
  const maxX = columns - Math.max(...offsets.map(item => item.dx));
  const minY = 1 - Math.min(...offsets.map(item => item.dy));
  const maxY = rows - Math.max(...offsets.map(item => item.dy));
  const available = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!offsets.some(({ dx, dy }) => occupied.has(cell(x + dx, y + dy)))) available.push({ x, y });
    }
  }
  return (preferredX, preferredY) => {
    let best = null;
    let distance = Infinity;
    for (const candidate of available) {
      const score = (candidate.x - preferredX) ** 2 + (candidate.y - preferredY) ** 2;
      if (score < distance) {
        best = candidate;
        distance = score;
        if (!score) break;
      }
    }
    if (!best) return null;
    const { x, y } = best;
    return {
      placements: offsets.map(({ key, dx, dy }) => ({ key, x: x + dx, y: y + dy, w: 1, h: 1 })),
      adjusted: distance > 0,
      left: x === minX, right: x === maxX, top: y === minY, bottom: y === maxY
    };
  };
}

export const placementMethods = {
  placementOverlaps(x, y, w, h, placement) {
    const noOverlap =
      x + w - 1 < placement.x ||
      placement.x + placement.w - 1 < x ||
      y + h - 1 < placement.y ||
      placement.y + placement.h - 1 < y;

    return !noOverlap;
  },

  placementToAbsoluteStyle(placement) {
    const width = placement.w * this.cellSize + (placement.w - 1) * this.gap;
    const height = this.isIconNode(placement)
      ? (this.cellSize + this.gap)
      : (placement.h * this.cellSize + (placement.h - 1) * this.gap);
    const left = (placement.x - 1) * (this.cellSize + this.gap);
    const top = (placement.y - 1) * (this.cellSize + this.gap);
    return `left:${left}px;top:${top}px;width:${width}px;height:${height}px;`;
  },

  canPlaceWidget(x, y, w, h, excludeKey = '') {
    if (x < 1 || y < 1) return false;
    if (x + w - 1 > this.currentColumns) return false;
    return !this.placedDesktopNodes.some((node) => {
      if (node.key === excludeKey) return false;
      return this.placementOverlaps(x, y, w, h, node);
    });
  },

  maxOccupiedRow(excludeKey = '') {
    return this.placedDesktopNodes.reduce((max, node) => {
      if (node.key === excludeKey) return max;
      return Math.max(max, node.y + node.h - 1);
    }, 0);
  },

  clampPlacement(widget, preferredX, preferredY) {
    const w = widget.w;
    const h = widget.h;
    const maxX = Math.max(1, this.currentColumns - w + 1);
    const maxY = Math.max(1, this.maxVisibleRows - h + 1);
    return {
      x: Math.min(Math.max(preferredX, 1), maxX),
      y: Math.min(Math.max(preferredY, 1), maxY),
      w,
      h
    };
  },

  canPlaceInPlacements(x, y, w, h, placements, excludeKey = '') {
    if (x < 1 || y < 1) return false;
    if (x + w - 1 > this.currentColumns) return false;
    return !placements.some((placement) => {
      if (placement.key === excludeKey) return false;
      return this.placementOverlaps(x, y, w, h, placement);
    });
  },

  maxOccupiedRowInPlacements(placements, excludeKey = '') {
    return placements.reduce((max, placement) => {
      if (placement.key === excludeKey) return max;
      return Math.max(max, placement.y + placement.h - 1);
    }, 0);
  },

  /**
   * 在已有 placements 集合中，从 (preferredX, preferredY) 开始搜索最近可用位置。
   * @param {number} minX  X 搜索下界（用于约束组件不侵入图标区），默认 1
   */
  findNearestAvailablePlacementInPlacements(widget, preferredX, preferredY, placements, excludeKey = '', minX = 1) {
    const w = widget.w;
    const h = widget.h;
    const maxX = Math.max(minX, this.currentColumns - w + 1);
    if (maxX < minX) {
      // 组件比可用区域还宽，放弃 minX 约束回退到全宽
      return this._findPlacementUnconstrained(widget, preferredX, preferredY, placements, excludeKey);
    }
    const startX = Math.min(Math.max(preferredX, minX), maxX);
    const startY = Math.max(preferredY, 1);
    const xCandidates = sortByDistance(Array.from({ length: maxX - minX + 1 }, (_, index) => index + minX), startX);
    const maxRow = Math.max(this.maxOccupiedRowInPlacements(placements, excludeKey) + 12, startY + 12);

    for (let y = startY; y <= maxRow; y += 1) {
      for (const x of xCandidates) {
        if (this.canPlaceInPlacements(x, y, w, h, placements, excludeKey)) {
          return { x, y, w, h };
        }
      }
    }

    return { x: minX, y: maxRow + 1, w, h };
  },

  /** minX 约束失败时的无约束回退 */
  _findPlacementUnconstrained(widget, preferredX, preferredY, placements, excludeKey) {
    const w = widget.w;
    const h = widget.h;
    const maxX = Math.max(1, this.currentColumns - w + 1);
    const startX = Math.min(Math.max(preferredX, 1), maxX);
    const startY = Math.max(preferredY, 1);
    const xCandidates = sortByDistance(Array.from({ length: maxX }, (_, index) => index + 1), startX);
    const maxRow = Math.max(this.maxOccupiedRowInPlacements(placements, excludeKey) + 12, startY + 12);

    for (let y = startY; y <= maxRow; y += 1) {
      for (const x of xCandidates) {
        if (this.canPlaceInPlacements(x, y, w, h, placements, excludeKey)) {
          return { x, y, w, h };
        }
      }
    }

    return { x: 1, y: maxRow + 1, w, h };
  },

  findNearestAvailablePlacement(widget, preferredX, preferredY, excludeKey = '') {
    const w = widget.w;
    const h = widget.h;
    const maxX = Math.max(1, this.currentColumns - w + 1);
    const startX = Math.min(Math.max(preferredX, 1), maxX);
    const startY = Math.max(preferredY, 1);
    const xCandidates = sortByDistance(Array.from({ length: maxX }, (_, index) => index + 1), startX);
    const maxRow = Math.max(this.maxOccupiedRow(excludeKey) + 12, startY + 12);

    for (let y = startY; y <= maxRow; y += 1) {
      for (const x of xCandidates) {
        if (this.canPlaceWidget(x, y, w, h, excludeKey)) {
          return { x, y, w, h };
        }
      }
    }

    return { x: 1, y: maxRow + 1, w, h };
  },

  resolvePlacementsForDrop(dragKey, desiredPlacement) {
    const byPosition = (left, right) => (left.y === right.y ? left.x - right.x : left.y - right.y);
    const nodes = this.placedDesktopNodes || [];
    const dragNode = nodes.find((node) => node.key === dragKey);
    const isIconDrag = dragNode
      ? (typeof this.isIconNode === 'function' ? this.isIconNode(dragNode) : dragNode.kind === 'icon')
      : false;
    if (isIconDrag) {
      const resolve = createIconDropResolver(nodes, new Set([dragKey]), this.currentColumns, this.maxVisibleRows);
      const spot = resolve(desiredPlacement.x, desiredPlacement.y)?.placements[0];
      return nodes.map(({ key, x, y, w, h }) => key === dragKey && spot ? spot : { key, x, y, w, h });
    }

    // 拖拽组件：先放当前组件，再依次避让其他组件，最后由图标绕行。
    const others = nodes.filter((node) => node.key !== dragKey);
    const isIconItem = (node) => (typeof this.isIconNode === 'function' ? this.isIconNode(node) : node.kind === 'icon');
    const otherWidgets = others.filter((node) => !isIconItem(node)).sort(byPosition);
    const otherIcons = others.filter((node) => isIconItem(node)).sort(byPosition);
    const placed = [{ key: dragKey, ...desiredPlacement }];
    otherWidgets.forEach((widget) => {
      const placement = this.findNearestAvailablePlacementInPlacements(widget, widget.x, widget.y, placed, widget.key);
      placed.push({ key: widget.key, ...placement });
    });
    otherIcons.forEach((icon) => {
      const placement = this.findNearestAvailablePlacementInPlacements(icon, icon.x, icon.y, placed, icon.key);
      placed.push({ key: icon.key, ...placement });
    });

    return placed;
  },

  applyResolvedPlacements(placements) {
    const placementMap = new Map(placements.map((placement) => [placement.key, placement]));
    [...this.widgets, ...this.icons].forEach((node) => {
      const placement = placementMap.get(node.key);
      if (!placement) return;
      node.x = placement.x;
      node.y = placement.y;
      node.w = placement.w;
      node.h = placement.h;
    });
  },

  /**
   * 将落点写回 baseX/baseY。传入 previousPositions / activeKey 时，
   * 仅更新真正发生位移的节点或被拖动节点，避免窄屏编辑污染未动组件的宽屏基准坐标。
   */
  syncBasePlacements(placements, previousPositions = null, activeKey = '') {
    const placementMap = new Map(placements.map((placement) => [placement.key, placement]));
    [...this.widgets, ...this.icons].forEach((node) => {
      const placement = placementMap.get(node.key);
      if (!placement) return;
      if (previousPositions instanceof Map) {
        const prev = previousPositions.get(node.key);
        const moved = !prev || prev.x !== placement.x || prev.y !== placement.y;
        if (node.key !== activeKey && !moved) return;
      }
      node.baseX = placement.x;
      node.baseY = placement.y;
    });
  }
};
