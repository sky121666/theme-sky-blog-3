export function mountBookCards(root: {
  querySelectorAll?: (selector: string) => Iterable<any>;
} | null | undefined, options: {
  signal: AbortSignal;
  reducedMotion?: boolean;
}): void {
  if (!root || typeof root.querySelectorAll !== 'function' || options.signal.aborted)
    return;
  const reduced = options.reducedMotion ?? (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  for (const card of root.querySelectorAll('[data-showcase="book-card"], [data-book-card]')) {
    if (!card?.dataset)
      continue;
    card.dataset.showcase = 'book-card';
    if (reduced)
      continue;
    card.addEventListener?.('focusin', () => card.style?.setProperty?.('--book-open-angle', '-12deg'), { signal: options.signal });
    card.addEventListener?.('focusout', () => card.style?.setProperty?.('--book-open-angle', '0deg'), { signal: options.signal });
  }
}
