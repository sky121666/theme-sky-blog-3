import { prefersReducedMotion, SPRING_PRESETS, startMotion } from './springs.ts';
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
// A window has one owner of its transform, including launch, zoom and restore.
const activeMorphByElement = new WeakMap<object, InterruptibleMotion>();
export function cancelWindowMorph(windowEl: object | null | undefined): void {
  if (windowEl) activeMorphByElement.get(windowEl)?.cancel();
}
export function playWindowMotion(
  windowEl: HTMLElement,
  frames: Keyframe[],
  timing: KeyframeAnimationOptions,
  onInteractingChange?: (active: boolean) => void
): InterruptibleMotion {
  cancelWindowMorph(windowEl);
  if (prefersReducedMotion() && frames.some(frame => frame.transform || frame.translate || frame.scale))
    return { done: Promise.resolve(true), cancel() {} };
  let resolve!: (completed: boolean) => void;
  const done = new Promise<boolean>((settle) => { resolve = settle; });
  const cancel = startMotion(() => windowEl.animate(frames, timing), completed => {
    activeMorphByElement.delete(windowEl);
    resolve(completed);
    onInteractingChange?.(false);
  });
  if (!cancel) {
    resolve(false);
    return { done, cancel() {} };
  }
  const handle = { done, cancel };
  activeMorphByElement.set(windowEl, handle);
  onInteractingChange?.(true);
  return handle;
}
export function morphRectToWindow(options: {
  sourceRect: RectLike | null | undefined;
  windowEl: any;
  direction: 'open' | 'close' | 'minimize';
  reducedMotion?: boolean;
  onInteractingChange?: (active: boolean) => void;
}): InterruptibleMotion {
  const { sourceRect, windowEl, direction, onInteractingChange } = options;
  const reduced = options.reducedMotion ?? prefersReducedMotion();
  // A CSSStyleDeclaration is live. Copy the displayed values before cancellation
  // releases the transform and exposes the destination's layout rect.
  const style = activeMorphByElement.has(windowEl) ? globalThis.window?.getComputedStyle?.(windowEl) : null;
  const visible = style?.opacity ? { opacity: Number(style.opacity), transform: style.transform } : null;
  cancelWindowMorph(windowEl);
  const targetRect: RectLike | undefined = windowEl?.getBoundingClientRect?.();
  if (!targetRect || !targetRect.width || !targetRect.height || typeof windowEl.animate !== 'function' || !sourceRect) {
    return {
      done: Promise.resolve(true),
      cancel() { }
    };
  }
  const opening = direction === 'open';
  if (reduced) {
    return playWindowMotion(windowEl, [
      { opacity: visible?.opacity ?? (opening ? 0 : 1) },
      { opacity: opening ? 1 : 0 }
    ], { duration: 100, easing: 'linear', fill: 'none' }, onInteractingChange);
  }
  const { width: safeW, height: safeH } = targetRect;
  const srcCenterX = sourceRect.left + sourceRect.width / 2;
  const srcCenterY = sourceRect.top + sourceRect.height / 2;
  const dstCenterX = targetRect.left + safeW / 2;
  const dstCenterY = targetRect.top + safeH / 2;
  const dx = Math.round(srcCenterX - dstCenterX);
  const dy = Math.round(srcCenterY - dstCenterY);
  const sx = Number(Math.max(0.08, Math.min(1, sourceRect.width / safeW)).toFixed(4));
  const sy = Number(Math.max(0.08, Math.min(1, sourceRect.height / safeH)).toFixed(4));
  const collapsedFrame = {
    transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
    opacity: 0
  };
  const expandedFrame = { transform: 'translate3d(0, 0, 0) scale(1, 1)', opacity: 1 };
  const from = visible ?? (opening ? collapsedFrame : expandedFrame);
  const to = opening ? expandedFrame : collapsedFrame;
  const timing = opening ? SPRING_PRESETS.windowMorph : { duration: 240, easing: 'cubic-bezier(0.32, 0, 0.67, 0)' };
  return playWindowMotion(windowEl, [from, to], { ...timing, fill: 'none' }, onInteractingChange);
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
