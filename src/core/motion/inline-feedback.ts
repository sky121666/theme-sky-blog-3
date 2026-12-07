import { prefersReducedMotion } from './springs.ts';
import { showToast } from './toast.ts';
export function bindInlineUpvoteFeedback(button: {
  addEventListener?: any;
  animate?: any;
} | null | undefined, signal?: AbortSignal): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  button.addEventListener('click', () => {
    if (prefersReducedMotion() || typeof button.animate !== 'function')
      return;
    button.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(0.95)' },
    { transform: 'scale(1)' }], { duration: 280, easing: 'cubic-bezier(0.34, 1.32, 0.64, 1)' });
  }, { signal });
}
export function bindCopyMorphFeedback(button: {
  dataset?: Record<string, string | undefined>;
  addEventListener?: any;
} | null | undefined, getText: () => string, signal?: AbortSignal): void {
  if (!button || typeof button.addEventListener !== 'function' || signal?.aborted)
    return;
  let resetTimer: ReturnType<typeof setTimeout> | null = null;
  button.addEventListener('click', async () => {
    const text = getText();
    if (!text)
      return;
    try {
      await navigator.clipboard?.writeText?.(text);
      if (button.dataset)
        button.dataset.copied = 'true';
      if (resetTimer)
        clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        if (button.dataset)
          delete button.dataset.copied;
      }, 1600);
    }
    catch { }
  }, { signal });
}
export function animateCardDissolveWithUndo(cardEl: {
  style?: Record<string, string>;
  hidden?: boolean;
  animate?: any;
} | null | undefined, opts: {
  message: string;
  durationMs?: number;
  onCommit: () => void | Promise<void>;
  onUndo?: () => void;
}): void {
  if (!cardEl)
    return;
  if (!prefersReducedMotion() && typeof cardEl.animate === 'function') {
    cardEl.animate([
      { opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.92)' }
    ], { duration: 180, easing: 'cubic-bezier(0.32, 0, 0.67, 0)' });
  }
  cardEl.hidden = true;
  showToast({ message: opts.message, undoLabel: '撤销', durationMs: opts.durationMs ?? 5000, onUndo: () => { cardEl.hidden = false; opts.onUndo?.(); }, onCommit: () => { void opts.onCommit(); } });
}
