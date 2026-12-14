import { prefersReducedMotion, SPRING_PRESETS, startMotion } from '../../../../../core/motion/springs.ts';

// Keep animations outside of Alpine's reactive state and the saved layout.
const byGrid = new WeakMap();
const iconSelector = '.desktop-node-slot--icon[data-desktop-key]';

export function cancelIconArrangement(key) {
  const motions = byGrid.get(this.$refs?.grid);
  if (!motions) return;
  for (const [slot, motion] of motions) {
    if (key !== undefined && slot.dataset.desktopKey !== key) continue;
    motion.cancel?.();
    motions.delete(slot);
  }
}

function graphicCenter(container) {
  const rect = container?.querySelector?.('.desktop-icon-graphic')?.getBoundingClientRect();
  if (rect?.width && rect.height) return { left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 };
}

function dropOrigin(layer, drag) {
  // The last move can flush at pointerup, before Alpine has positioned (or
  // even mounted) the ghost. Use only the lifted graphic's local offset.
  const ghost = layer?.querySelector?.('.desktop-widget-drag-ghost');
  const graphic = graphicCenter(ghost);
  const box = graphic && ghost.getBoundingClientRect();
  return {
    key: drag.key,
    graphic: !!graphic,
    left: drag.pointerX - drag.offsetX + (graphic ? graphic.left - box.left : 0),
    top: drag.pointerY - drag.offsetY + (graphic ? graphic.top - box.top : 0)
  };
}

function playTranslation(motions, move, dx, dy, duration) {
  const { slot } = move;
  move.cancel = startMotion(() => slot.animate([
    { translate: `${dx}px ${dy}px` },
    { translate: '0px 0px' }
  ], { duration, easing: SPRING_PRESETS.snappy.easing }), () => {
    if (motions.get(slot) === move) motions.delete(slot);
  });
  if (move.cancel) motions.set(slot, move);
}

export function animateIconArrangement(movedKeys, drag) {
  const grid = this.$refs?.grid;
  if (!movedKeys.size || !grid?.querySelectorAll || this.widgetsDisposed) return;
  if (prefersReducedMotion() || this.dragState.active) {
    this.cancelIconArrangement();
    return;
  }

  // Only arrange/undo starts at the visible old slots. On drop, the grid and
  // ghost still show the previous frame until Alpine flushes their bindings.
  const origin = drag && dropOrigin(this.$refs.layer, drag);
  const motions = byGrid.get(grid) ?? new Map();
  byGrid.set(grid, motions);
  const batch = [];
  for (const slot of grid.querySelectorAll(iconSelector)) {
    if (!movedKeys.has(slot.dataset.desktopKey) || typeof slot.animate !== 'function') continue;
    // Two commands in the same tick share the first visible position.
    if (motions.get(slot)?.cancel === null) continue;
    batch.push({ slot, from: origin || slot.getBoundingClientRect(), cancel: null });
  }
  if (!batch.length) return;
  for (const move of batch) {
    motions.get(move.slot)?.cancel?.();
    motions.set(move.slot, move);
  }

  // Run after Alpine's microtask but before paint. Read all destinations before
  // starting any animation so each batch needs at most one layout per phase.
  queueMicrotask(() => {
    const pending = batch.filter(move => {
      const { slot } = move;
      if (motions.get(slot) !== move) return false;
      motions.delete(slot);
      return slot.isConnected;
    });
    if (!pending.length || this.widgetsDisposed || this.dragState.active || prefersReducedMotion()) return;

    if (origin) {
      // A group has one lifted icon. Translate every final slot by its residual
      // offset, limited to one grid step for distant obstacles or edge clamps.
      const anchor = pending.find(({ slot }) => slot.dataset.desktopKey === origin.key)?.slot;
      const to = origin.graphic ? graphicCenter(anchor) : anchor?.getBoundingClientRect();
      if (!to) return;
      const dx = origin.left - to.left;
      const dy = origin.top - to.top;
      const distance = Math.hypot(dx, dy);
      if (!Number.isFinite(distance) || distance < 3) return;
      const stride = this.cellSize + this.gap;
      const scale = Math.min(1, stride / distance);
      const duration = 120 + 60 * Math.min(1, distance / stride);
      for (const move of pending) playTranslation(motions, move, dx * scale, dy * scale, duration);
      return;
    }

    const moves = [];
    for (const move of pending) {
      const { slot, from } = move;
      const to = slot.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const distance = Math.hypot(dx, dy);
      if (distance >= 0.5) moves.push({ move, dx, dy, distance });
    }
    for (const { move, dx, dy, distance } of moves) {
      playTranslation(motions, move, dx, dy, 180 + 120 * distance / (distance + 400));
    }
  });
}
