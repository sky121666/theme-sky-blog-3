import { prefersReducedMotion, SPRING_PRESETS } from './springs.ts';
export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface InterruptibleMotion {
  readonly done: Promise<boolean>;
  cancel(): void;
}
const activeMorphByElement = new WeakMap<object, {
  cancel: () => void;
}>();
export function morphRectToWindow(options: {
  sourceRect: RectLike | null | undefined;
  windowEl: any;
  direction: 'open' | 'close' | 'minimize';
  reducedMotion?: boolean;
  onInteractingChange?: (active: boolean) => void;
}): InterruptibleMotion {
  const { sourceRect, windowEl, direction, onInteractingChange } = options;
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  const existing = windowEl && typeof windowEl === 'object' ? activeMorphByElement.get(windowEl) : null;
  existing?.cancel();
  if (!windowEl || typeof windowEl.animate !== 'function' || !sourceRect) {
    return {
      done: Promise.resolve(true),
      cancel() { }
    };
  }
  const targetRect: RectLike = typeof windowEl.getBoundingClientRect === 'function'
    ? windowEl.getBoundingClientRect()
    : { left: 0, top: 0, width: 800, height: 600 };
  const safeW = Math.max(1, targetRect.width);
  const safeH = Math.max(1, targetRect.height);
  const srcCenterX = sourceRect.left + sourceRect.width / 2;
  const srcCenterY = sourceRect.top + sourceRect.height / 2;
  const dstCenterX = targetRect.left + safeW / 2;
  const dstCenterY = targetRect.top + safeH / 2;
  const dx = Math.round(srcCenterX - dstCenterX);
  const dy = Math.round(srcCenterY - dstCenterY);
  const sx = Number(Math.max(0.08, Math.min(1, sourceRect.width / safeW)).toFixed(4));
  const sy = Number(Math.max(0.08, Math.min(1, sourceRect.height / safeH)).toFixed(4));
  windowEl.style?.setProperty?.('--window-origin-x', `${dx}px`);
  windowEl.style?.setProperty?.('--window-origin-y', `${dy}px`);
  const collapsedFrame = {
    transform: reduced ? 'translate3d(0, 0, 0) scale(1)' : `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
    opacity: 0
  };
  const expandedFrame = { transform: 'translate3d(0, 0, 0) scale(1, 1)', opacity: 1 };
  const keyframes = direction === 'open' ? [collapsedFrame, expandedFrame] : [expandedFrame, collapsedFrame];
  const duration = reduced ? 100 : direction === 'open' ? SPRING_PRESETS.windowMorph.duration : 240;
  const easing = reduced ? 'linear' : direction === 'open' ? SPRING_PRESETS.windowMorph.easing : 'cubic-bezier(0.32, 0, 0.67, 0)';
  let settled = false;
  let cancelled = false;
  onInteractingChange?.(true);
  const animation = windowEl.animate(keyframes, { duration, easing, fill: 'none' });
  const cleanup = () => {
    if (settled)
      return;
    settled = true;
    if (activeMorphByElement.get(windowEl) === handleRecord) {
      activeMorphByElement.delete(windowEl);
    }
    if (windowEl.style) {
      windowEl.style.pointerEvents = '';
    }
    onInteractingChange?.(false);
  };
  const cancel = () => {
    if (settled)
      return; cancelled = true; try {
        animation?.cancel?.();
      }
    finally {
      cleanup();
    }
  };
  const handleRecord = { cancel };
  activeMorphByElement.set(windowEl, handleRecord);
  const done = Promise.resolve(animation?.finished).then(() => { cleanup(); return !cancelled; }, () => { cleanup(); return false; });
  return { done, cancel };
}
export async function morphWidgetToWindow(options: {
  widgetEl: {
    getBoundingClientRect?: () => RectLike;
  } | null | undefined;
  navigateFn: () => Promise<boolean>;
  getWindowEl?: () => any;
  onInteractingChange?: (active: boolean) => void;
}): Promise<boolean> {
  const sourceRect = options.widgetEl?.getBoundingClientRect?.() ?? null;
  const ok = await options.navigateFn();
  if (!ok || !sourceRect)
    return ok;
  const windowEl = options.getWindowEl?.() ?? (typeof document !== 'undefined' ? document.querySelector('[data-window-surface]') : null);
  if (windowEl) {
    await morphRectToWindow({
      sourceRect, windowEl, direction: 'open',
      onInteractingChange: options.onInteractingChange
    }).done;
  }
  return ok;
}
export function pulseSpotlightEdge(el: {
  dataset?: Record<string, string | undefined>;
  addEventListener?: any;
} | null | undefined): void {
  if (!el?.dataset || prefersReducedMotion())
    return;
  el.dataset.spotlightPulse = 'true';
  el.addEventListener?.('animationend', () => {
    if (el.dataset)
      delete el.dataset.spotlightPulse;
  }, { once: true });
}
