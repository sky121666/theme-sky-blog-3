export const HOLO_CARD_FINISHES = Object.freeze(['holo-iridescent', 'holo', 'iridescent', 'pearl', 'sparkle', 'chrome', 'etched']);
export function mountHoloCards(root: {
  querySelectorAll?: (selector: string) => Iterable<any>;
} | null | undefined, options: {
  signal: AbortSignal;
  reducedMotion?: boolean;
}): void {
  if (!root || typeof root.querySelectorAll !== 'function' || options.signal.aborted)
    return;
  const reduced = options.reducedMotion ??
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  const cards = root.querySelectorAll('[data-showcase="holo-card"], [data-holo-card]');
  for (const card of cards) {
    if (!card?.dataset)
      continue;
    const finish = HOLO_CARD_FINISHES.includes(card.dataset.cardFinish)
      ? card.dataset.cardFinish
      : 'holo-iridescent';
    card.dataset.cardFinish = finish;
    card.dataset.flipped = card.dataset.flipped === 'true' ? 'true' : 'false';
    if (!card.hasAttribute?.('tabindex')) {
      card.setAttribute?.('tabindex', '0');
    }
    card.setAttribute?.('aria-pressed', card.dataset.flipped);
    const toggleFlip = () => { const next = card.dataset.flipped === 'true' ? 'false' : 'true'; card.dataset.flipped = next; card.setAttribute?.('aria-pressed', next); };
    if (!reduced) {
      let cachedRect: { left: number; top: number; width: number; height: number } | null = null;
      card.addEventListener?.('pointerenter', () => {
        cachedRect = card.getBoundingClientRect?.() || null;
      }, { signal: options.signal, passive: true });
      card.addEventListener?.('pointermove', (event: {
        clientX: number;
        clientY: number;
      }) => {
        const rect = cachedRect || card.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0)
          return;
        cachedRect = rect;
        const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
        const ry = ((nx - 0.5) * 14).toFixed(2);
        const rx = ((0.5 - ny) * 12).toFixed(2);
        card.style?.setProperty?.('--holo-rx', `${rx}deg`);
        card.style?.setProperty?.('--holo-ry', `${ry}deg`);
        card.style?.setProperty?.('--holo-px', `${(nx * 100).toFixed(1)}%`);
        card.style?.setProperty?.('--holo-py', `${(ny * 100).toFixed(1)}%`);
      }, { signal: options.signal, passive: true });
      card.addEventListener?.('pointerleave', () => {
        cachedRect = null;
        card.style?.setProperty?.('--holo-rx', '0deg');
        card.style?.setProperty?.('--holo-ry', '0deg');
        card.style?.setProperty?.('--holo-px', '50%');
        card.style?.setProperty?.('--holo-py', '50%');
      }, { signal: options.signal, passive: true });
    }
    card.addEventListener?.('keydown', (event: {
      key: string;
      target?: any;
      preventDefault?: () => void;
    }) => {
      if (event.key === 'Enter' || event.key === ' ') {
        const target = event.target;
        if (target && target !== card && (/^(?:A|BUTTON|INPUT|TEXTAREA|SELECT)$/.test(String(target.tagName || '')) || Boolean(target.closest?.('a, button, input, textarea, select'))))
          return;
        event.preventDefault?.();
        toggleFlip();
      }
    }, { signal: options.signal });
  }
}
