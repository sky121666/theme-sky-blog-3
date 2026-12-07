export interface HoverDelayGroupOptions {
  openDelayMs?: number;
  warmWindowMs?: number;
  now?: () => number;
}
export interface HoverDelayGroup {
  resolveDelay(): number;
  notifyOpened(): void;
  notifyClosed(): void;
  reset(): void;
}
export function createHoverDelayGroup(options: HoverDelayGroupOptions = {}): HoverDelayGroup {
  const openDelayMs = Math.max(0, options.openDelayMs ?? 260);
  const warmWindowMs = Math.max(0, options.warmWindowMs ?? 320);
  const now = options.now ?? (() => Date.now());
  let activeCount = 0;
  let lastClosedAt = -Infinity;
  return {
    resolveDelay() {
      if (activeCount > 0)
        return 0;
      const elapsed = now() - lastClosedAt;
      return elapsed >= 0 && elapsed <= warmWindowMs ? 0 : openDelayMs;
    },
    notifyOpened() {
      activeCount += 1;
    },
    notifyClosed() {
      if (activeCount === 0)
        return;
      activeCount -= 1;
      if (activeCount === 0) {
        lastClosedAt = now();
      }
    }, reset() { activeCount = 0; lastClosedAt = -Infinity; }
  };
}
