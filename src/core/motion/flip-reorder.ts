import { prefersReducedMotion, SPRING_PRESETS, startMotion } from './springs.ts';
export interface FlipItemLike {
  getBoundingClientRect: () => {
    left: number;
    top: number;
  };
  animate?: (keyframes: Keyframe[], options: KeyframeAnimationOptions) => unknown;
}
export interface FlipReorderController {
  capturePositions(items: Iterable<FlipItemLike>): void;
  playReflow(items: Iterable<FlipItemLike>): void;
}
export function createFlipReorderController(options?: {
  durationMs?: number;
}): FlipReorderController {
  const durationMs = options?.durationMs ?? 240;
  const active = new Map<FlipItemLike, () => void>();
  let snapshot: WeakMap<FlipItemLike, { left: number; top: number }> | undefined;
  return {
    capturePositions(items) {
      if (prefersReducedMotion() || durationMs <= 0) {
        snapshot = undefined;
        for (const cancel of active.values()) cancel();
        return;
      }
      snapshot = new WeakMap();
      for (const item of items) {
        if (typeof item?.animate === 'function' && typeof item.getBoundingClientRect === 'function') {
          const rect = item.getBoundingClientRect();
          snapshot.set(item, { left: rect.left, top: rect.top });
        }
      }
    },
    playReflow(items) {
      if (!snapshot) return;
      const before = snapshot;
      snapshot = undefined;
      // Keep the displayed position in "before", but measure every destination
      // without the previous batch's translations, including on rapid undo.
      for (const cancel of active.values()) cancel();
      if (prefersReducedMotion()) return;
      const pending: Array<{ item: FlipItemLike; dx: number; dy: number }> = [];
      for (const item of items) {
        const prev = before.get(item);
        if (!prev) continue;
        before.delete(item);
        const next = item.getBoundingClientRect();
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        const distance = Math.hypot(dx, dy);
        if (!Number.isFinite(distance) || distance < 0.5) continue;
        pending.push({ item, dx, dy });
      }
      for (const { item, dx, dy } of pending) {
        const cancel = startMotion(() => item.animate?.([
          { translate: `${dx}px ${dy}px` },
          { translate: '0px 0px' }
        ], { duration: durationMs, easing: SPRING_PRESETS.snappy.easing }), () => active.delete(item));
        if (cancel) active.set(item, cancel);
      }
    }
  };
}
