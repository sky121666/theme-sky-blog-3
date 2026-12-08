import { prefersReducedMotion } from './springs.ts';
import { showToast } from './toast.ts';

type AnimatableLike = {
  animate?: (keyframes: Keyframe[], options?: KeyframeAnimationOptions) => any;
  querySelector?: (selector: string) => any;
  dataset?: Record<string, string | undefined>;
  style?: Record<string, string>;
  hidden?: boolean;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  addEventListener?: any;
};

const activePulses = new WeakMap<object, any>();

export function triggerTactilePulse(el: AnimatableLike | null | undefined, scale = 1.16): void {
  if (!el || prefersReducedMotion() || typeof el.animate !== 'function')
    return;
  try {
    activePulses.get(el)?.cancel?.();
  }
  catch { }
  const clamped = Math.max(1.02, Math.min(1.45, Number(scale) || 1.16));
  const undershoot = Math.max(0.88, 1 - (clamped - 1) * 0.28);
  const anim = el.animate([
    { transform: 'scale(1)' },
    { transform: `scale(${clamped.toFixed(3)})` },
    { transform: `scale(${undershoot.toFixed(3)})` },
    { transform: 'scale(1)' }
  ], {
    duration: 280,
    easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)'
  });
  if (anim && typeof anim === 'object') {
    activePulses.set(el, anim);
    const clear = () => {
      if (activePulses.get(el) === anim)
        activePulses.delete(el);
    };
    anim.finished?.then?.(clear, clear);
  }
}

export function bindInlineUpvoteFeedback(button: AnimatableLike | null | undefined, signal?: AbortSignal): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  button.addEventListener('click', () => {
    const heart = typeof button.querySelector === 'function'
      ? button.querySelector('.post-action-icon--heart, [data-upvote-icon]')
      : null;
    if (heart && typeof heart.animate === 'function') {
      triggerTactilePulse(heart, 1.32);
      triggerTactilePulse(button, 1.045);
      return;
    }
    triggerTactilePulse(button, 1.18);
  }, { signal });
}

function setStackLayerState(layer: AnimatableLike | null | undefined, active: boolean): void {
  if (!layer)
    return;
  if (layer.dataset)
    layer.dataset.inactive = active ? 'false' : 'true';
  if (active)
    layer.removeAttribute?.('aria-hidden');
  else
    layer.setAttribute?.('aria-hidden', 'true');
}

function syncCopyButtonState(
  button: AnimatableLike,
  state: 'idle' | 'copied' | 'error'
): void {
  if (button.dataset) {
    button.dataset.copyState = state;
    if (state === 'copied')
      button.dataset.copied = 'true';
    else
      delete button.dataset.copied;
  }
  if (typeof button.querySelector === 'function') {
    const idleLayer = button.querySelector('[data-copy-idle]');
    const doneLayer = button.querySelector('[data-copy-done]');
    const errorLayer = button.querySelector('[data-copy-error]');
    if (idleLayer || doneLayer || errorLayer) {
      setStackLayerState(idleLayer, state === 'idle' || (state === 'error' && !errorLayer));
      setStackLayerState(doneLayer, state === 'copied');
      setStackLayerState(errorLayer, state === 'error');
    }
  }
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    }
    catch {
      // Fall through to legacy textarea copy when clipboard API is blocked in HTTP context.
    }
  }
  if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function')
    return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;inset:-9999px auto auto -9999px;opacity:0;pointer-events:none;';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return Boolean(document.execCommand('copy'));
  }
  catch {
    return false;
  }
  finally {
    textarea.remove();
  }
}

export function bindCopyMorphFeedback(
  button: AnimatableLike | null | undefined,
  getText: () => string,
  signal?: AbortSignal,
  opts?: { resetMs?: number; onCopied?: (text: string) => void }
): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  const resetMs = Math.max(600, opts?.resetMs ?? 1700);
  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  const clearReset = () => {
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
  };
  syncCopyButtonState(button, 'idle');
  signal?.addEventListener('abort', clearReset, { once: true });

  button.addEventListener('click', async () => {
    if (signal?.aborted)
      return;
    const text = getText();
    if (!text)
      return;
    clearReset();
    const ok = await copyTextWithFallback(text);
    if (signal?.aborted)
      return;
    syncCopyButtonState(button, ok ? 'copied' : 'error');
    if (ok) {
      triggerTactilePulse(button, 1.04);
      opts?.onCopied?.(text);
    }
    resetTimer = setTimeout(() => {
      resetTimer = null;
      if (!signal?.aborted)
        syncCopyButtonState(button, 'idle');
    }, resetMs);
  }, { signal });
}

export function animateCardDissolveWithUndo(cardEl: AnimatableLike | null | undefined, opts: {
  message: string;
  durationMs?: number;
  onCommit: () => void | Promise<void>;
  onUndo?: () => void;
}): void {
  if (!cardEl)
    return;
  if (!prefersReducedMotion() && typeof cardEl.animate === 'function') {
    cardEl.animate([
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
      { opacity: 0, transform: 'scale(0.92)', filter: 'blur(4px)' }
    ], { duration: 180, easing: 'cubic-bezier(0.32, 0, 0.67, 0)' });
  }
  cardEl.hidden = true;
  showToast({
    message: opts.message,
    undoLabel: '撤销',
    durationMs: opts.durationMs ?? 5000,
    onUndo: () => {
      cardEl.hidden = false;
      if (!prefersReducedMotion() && typeof cardEl.animate === 'function') {
        cardEl.animate([
          { opacity: 0, transform: 'scale(0.92)', filter: 'blur(4px)' },
          { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' }
        ], { duration: 240, easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)' });
      }
      opts.onUndo?.();
    },
    onCommit: () => { void opts.onCommit(); }
  });
}
