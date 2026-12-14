const covers = '[data-showcase="book-card"], [data-book-card]';
const angle = '--book-open-angle';
const mounts = new WeakMap<HTMLElement, () => void>();

export function mountBookCards(root: HTMLElement | null | undefined, options: {
  signal: AbortSignal;
  reducedMotion?: boolean;
}) {
  const { signal } = options;
  if (!root || signal.aborted)
    return;
  mounts.get(root)?.();
  const media = options.reducedMotion === undefined
    ? root.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')
    : undefined;
  let active: HTMLElement | null = null;
  let previous = '';
  let priority = '';

  function show(cover: HTMLElement | null) {
    if (active === cover)
      return;
    if (active) {
      if (previous)
        active.style.setProperty(angle, previous, priority);
      else
        active.style.removeProperty(angle);
    }
    active = cover;
    if (active) {
      previous = active.style.getPropertyValue(angle);
      priority = active.style.getPropertyPriority(angle);
      active.style.setProperty(angle, '-12deg');
    }
  }

  const sync = () => {
    const target = root.ownerDocument.activeElement;
    if ((options.reducedMotion ?? media?.matches) || !target?.matches(':focus-visible') || !root.contains(target))
      return show(null);
    const owner = target.closest('.docsme-project-card, .douban-card');
    show(owner ? owner.querySelector<HTMLElement>(covers) : target.closest<HTMLElement>(covers));
  };

  const refresh = () => {
    if (mounts.get(root) !== dispose)
      return;
    for (const card of root.querySelectorAll<HTMLElement>('[data-book-card]'))
      card.dataset.showcase = 'book-card';
    sync();
  };

  const clear = () => show(null);
  const onFocusOut = (event: FocusEvent) => {
    const owner = active?.closest('.docsme-project-card, .douban-card') ?? active;
    if (!(event.relatedTarget instanceof Node && owner?.contains(event.relatedTarget)))
      clear();
  };
  const dispose = () => {
    clear();
    root.removeEventListener('focusin', sync);
    root.removeEventListener('focusout', onFocusOut);
    root.removeEventListener('pointerdown', clear, true);
    media?.removeEventListener('change', sync);
    signal.removeEventListener('abort', dispose);
    mounts.delete(root);
  };

  mounts.set(root, dispose);
  signal.addEventListener('abort', dispose, { once: true });
  root.addEventListener('focusin', sync);
  root.addEventListener('focusout', onFocusOut);
  root.addEventListener('pointerdown', clear, true);
  media?.addEventListener('change', sync);
  refresh();
  return refresh;
}
