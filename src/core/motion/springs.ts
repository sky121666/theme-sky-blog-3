import { prefersReducedMotion as sharedPrefersReducedMotion } from '../../shared/utils.js';

export interface SpringPreset {
  duration: number;
  easing: string;
}
export const SPRING_PRESETS = Object.freeze({
  snappy: Object.freeze({ duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }),
  windowMorph: Object.freeze({ duration: 300, easing: 'cubic-bezier(0.2, 0.88, 0.26, 1)' }),
  popover: Object.freeze({ duration: 210, easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)' })
});
function motionQuery() {
  return globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)');
}
export function prefersReducedMotion(): boolean {
  return sharedPrefersReducedMotion();
}

// Internal WAAPI lifetime shared by windows, reorders and feedback. Explicit
// cancellation must release ownership synchronously, before the next measurement.
export function startMotion(
  create: () => unknown,
  onEnd: (completed: boolean) => void,
  signal?: AbortSignal
): (() => void) | undefined {
  if (signal?.aborted) return;
  let animation: Animation;
  try {
    animation = create() as Animation;
  } catch {
    // An unsupported effect must not block the underlying action.
    return;
  }
  if (typeof animation?.cancel !== 'function') return;
  const query = motionQuery();
  let settled = false;
  function finish(completed: boolean) {
    if (settled) return;
    settled = true;
    query?.removeEventListener?.('change', onPreference);
    signal?.removeEventListener('abort', cancel);
    onEnd(completed);
  }
  function cancel() {
    if (settled) return;
    try { animation.cancel(); }
    finally { finish(false); }
  }
  function onPreference() {
    if (query?.matches) cancel();
  }
  if (animation.finished) {
    animation.finished.then(() => finish(true), () => finish(false));
  } else {
    animation.onfinish = () => finish(true);
    animation.oncancel = () => finish(false);
  }
  query?.addEventListener?.('change', onPreference);
  signal?.addEventListener('abort', cancel, { once: true });
  return cancel;
}
