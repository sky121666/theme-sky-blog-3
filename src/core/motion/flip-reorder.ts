import { prefersReducedMotion } from './springs.ts';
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
  let snapshot = new Map<FlipItemLike, {
    left: number;
    top: number;
  }>();
  return {
    capturePositions(items) {
      snapshot = new Map();
      for (const item of items) {
        if (item && typeof item.getBoundingClientRect === 'function') {
          const rect = item.getBoundingClientRect();
          snapshot.set(item, { left: rect.left, top: rect.top });
        }
      }
    }, playReflow(items) {
      if (prefersReducedMotion()) {
        snapshot.clear();
        return;
      }
      const pending: Array<{ item: FlipItemLike; dx: number; dy: number }> = [];
      for (const item of items) {
        const prev = snapshot.get(item);
        if (!prev || typeof item.animate !== 'function')
          continue;
        const next = item.getBoundingClientRect();
        const dx = Math.round(prev.left - next.left);
        const dy = Math.round(prev.top - next.top);
        if (!Number.isFinite(dx) || !Number.isFinite(dy) || (Math.abs(dx) < 1 && Math.abs(dy) < 1))
          continue;
        pending.push({ item, dx, dy });
      }
      snapshot.clear();
      for (const { item, dx, dy } of pending) {
        item.animate?.([
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' }
        ], { duration: durationMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
    }
  };
}
