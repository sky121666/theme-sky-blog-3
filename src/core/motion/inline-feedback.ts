import { prefersReducedMotion, SPRING_PRESETS, startMotion } from './springs.ts';
import { showToast } from './toast.ts';

type AnimatableLike = {
  animate?: (keyframes: Keyframe[], options?: KeyframeAnimationOptions) => any;
  querySelector?: (selector: string) => any;
  dataset?: Record<string, string | undefined>;
  style?: Record<string, string>;
  hidden?: boolean;
  isConnected?: boolean;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
  addEventListener?: any;
};

const activePulses = new WeakMap<object, () => void>();

export function triggerTactilePulse(el: AnimatableLike | null | undefined, scale = 1.16): void {
  if (el) pulse(el, scale, SPRING_PRESETS.snappy.duration);
}

function pulse(el: AnimatableLike, scale: number, duration: number, signal?: AbortSignal): void {
  const previous = activePulses.get(el);
  if (prefersReducedMotion() || signal?.aborted || typeof el.animate !== 'function') {
    previous?.();
    return;
  }
  const visible = previous ? globalThis.window?.getComputedStyle?.(el as Element)?.scale : null;
  previous?.();
  const peak = Math.max(1.02, Math.min(1.45, Number(scale) || 1.16));
  // Leave :hover and :active transforms intact. Only the return stroke rebounds.
  const cancel = startMotion(() => el.animate?.([
    { scale: visible || '1', easing: 'ease-out' },
    { scale: String(peak), offset: 0.32, easing: SPRING_PRESETS.popover.easing },
    { scale: '1' }
  ], { duration }), () => activePulses.delete(el), signal);
  if (cancel) activePulses.set(el, cancel);
}

function pulseButton(button: AnimatableLike, signal?: AbortSignal): void {
  pulse(button, 1.04, SPRING_PRESETS.popover.duration, signal);
}

export function bindInlineUpvoteFeedback(button: AnimatableLike | null | undefined, signal?: AbortSignal): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  button.addEventListener('click', () => {
    const heart = typeof button.querySelector === 'function'
      ? button.querySelector('.post-action-icon--heart, [data-upvote-icon]')
      : null;
    if (heart && typeof heart.animate === 'function')
      pulse(heart, 1.2, SPRING_PRESETS.snappy.duration, signal);
    pulseButton(button, signal);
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

function captureCopyFocus(): () => void {
  const previous = document.activeElement as HTMLElement | null;
  const field = previous as HTMLInputElement | HTMLTextAreaElement | null;
  const inputSelection = field?.selectionStart != null && field.selectionEnd != null
    ? [field.selectionStart, field.selectionEnd, field.selectionDirection ?? 'none'] as const
    : null;
  const selection = inputSelection ? null : document.getSelection?.();
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange())
    : [];
  const range = ranges.length === 1 ? ranges[0] : null;
  const backward = range && selection?.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset;
  return () => {
    if (previous?.isConnected === false) return;
    previous?.focus?.({ preventScroll: true });
    if (document.activeElement !== previous) return;
    if (inputSelection) {
      field?.setSelectionRange(...inputSelection);
    } else if (selection) {
      selection.removeAllRanges();
      if (backward && range && selection.setBaseAndExtent)
        selection.setBaseAndExtent(range.endContainer, range.endOffset, range.startContainer, range.startOffset);
      else
        for (const saved of ranges) selection.addRange(saved);
    }
  };
}

async function copyTextWithFallback(text: string, isCurrent: () => boolean): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    }
    catch {
      // Fall through to legacy textarea copy when clipboard API is blocked in HTTP context.
    }
  }
  if (!isCurrent() || typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function')
    return false;
  const restoreFocus = captureCopyFocus();
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.cssText = 'position:fixed;inset:-9999px auto auto -9999px;opacity:0;pointer-events:none;';
  try {
    document.body.appendChild(textarea);
    textarea.select();
    return isCurrent() && Boolean(document.execCommand('copy'));
  }
  catch {
    return false;
  }
  finally {
    const restore = document.activeElement === textarea;
    textarea.remove();
    if (restore) {
      try { restoreFocus(); }
      catch { /* The original field or selection may have changed during copy. */ }
    }
  }
}

const copyBindings = new WeakMap<object, AbortController>();

export function bindCopyMorphFeedback(
  button: AnimatableLike | null | undefined,
  getText: () => string,
  signal?: AbortSignal,
  opts?: { resetMs?: number; onCopied?: (text: string) => void }
): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  copyBindings.get(button)?.abort();
  const binding = new AbortController();
  copyBindings.set(button, binding);
  const dispose = () => binding.abort();
  signal?.addEventListener('abort', dispose, { once: true });
  const resetMs = Math.max(600, opts?.resetMs ?? 1700);
  let request = 0;
  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  const clearReset = () => {
    if (resetTimer !== null) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
  };
  syncCopyButtonState(button, 'idle');
  binding.signal.addEventListener('abort', () => {
    signal?.removeEventListener('abort', dispose);
    copyBindings.delete(button);
    clearReset();
    syncCopyButtonState(button, 'idle');
  }, { once: true });

  button.addEventListener('click', async () => {
    if (binding.signal.aborted || button.isConnected === false)
      return;
    const text = getText();
    if (!text)
      return;
    const current = ++request;
    const isCurrent = () => !binding.signal.aborted && button.isConnected !== false && current === request;
    const ok = await copyTextWithFallback(text, isCurrent);
    if (!isCurrent())
      return;
    // A pending permission prompt must not extend the previous result's lifetime.
    clearReset();
    syncCopyButtonState(button, ok ? 'copied' : 'error');
    const timer = setTimeout(() => {
      if (resetTimer !== timer) return;
      resetTimer = null;
      syncCopyButtonState(button, 'idle');
    }, resetMs);
    resetTimer = timer;
    if (ok) {
      pulseButton(button, binding.signal);
      opts?.onCopied?.(text);
    } else {
      activePulses.get(button)?.();
    }
  }, { signal: binding.signal });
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
