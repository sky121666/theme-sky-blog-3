export const HOLO_CARD_FINISHES = Object.freeze(['holo-iridescent', 'holo', 'iridescent', 'pearl', 'sparkle', 'chrome', 'etched']);

const mounts = new WeakMap<HTMLElement, { signal: AbortSignal; dispose: () => void }>();

function bindCard(card: HTMLElement, signal: AbortSignal, reducedMotion?: boolean) {
  const doc = card.ownerDocument ?? globalThis.document;
  const win = doc?.defaultView ?? globalThis.window;
  const media = reducedMotion === undefined ? win?.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
  const lifetime = new AbortController();
  const passive = { signal: lifetime.signal, passive: true };
  const styles = new Map<string, { value: string; priority: string; last: string }>();
  let active: AbortController | undefined;
  let frame: number | undefined;
  let x = 0;
  let y = 0;

  function write(name: string, value: string) {
    const style = card.style;
    if (!style) return;
    let saved = styles.get(name);
    if (!saved) {
      saved = {
        value: style.getPropertyValue?.(name) ?? '',
        priority: style.getPropertyPriority?.(name) ?? '',
        last: ''
      };
      styles.set(name, saved);
    }
    if (saved.last === value) return;
    style.setProperty(name, value);
    saved.last = value;
  }

  function reset() {
    active?.abort();
    active = undefined;
    if (frame !== undefined) win?.cancelAnimationFrame?.(frame);
    frame = undefined;
    for (const [name, saved] of styles) {
      const style = card.style;
      if (style.getPropertyValue && style.getPropertyValue(name) !== saved.last) continue;
      if (saved.value) style.setProperty(name, saved.value, saved.priority);
      else style.removeProperty?.(name);
    }
    styles.clear();
  }

  function render() {
    frame = undefined;
    if (doc?.hidden || media?.matches) return reset();
    const rect = card.getBoundingClientRect?.();
    if (!rect || !(rect.width > 0 && rect.height > 0)) return reset();
    const nx = Math.max(0, Math.min(1, (x - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (y - rect.top) / rect.height));
    write('--holo-rx', `${((0.5 - ny) * 12).toFixed(2)}deg`);
    write('--holo-ry', `${((nx - 0.5) * 14).toFixed(2)}deg`);
    write('--holo-px', `${(nx * 100).toFixed(1)}%`);
    write('--holo-py', `${(ny * 100).toFixed(1)}%`);
  }

  function move(event: PointerEvent) {
    if (doc?.hidden || media?.matches || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    x = event.clientX;
    y = event.clientY;
    if (frame !== undefined) return;
    if (!active) {
      active = new AbortController();
      const options = { signal: active.signal };
      win?.addEventListener?.('blur', reset, options);
      win?.addEventListener?.('pagehide', reset, options);
      doc?.addEventListener?.('visibilitychange', () => { if (doc.hidden) reset(); }, options);
      media?.addEventListener?.('change', () => { if (media.matches) reset(); }, options);
    }
    if (!win?.requestAnimationFrame) return render();
    const session = active;
    frame = win.requestAnimationFrame(() => {
      if (!session.signal.aborted) render();
    });
  }

  if (!reducedMotion) {
    card.addEventListener('pointermove', move, passive);
    for (const type of ['pointerleave', 'pointercancel', 'blur'])
      card.addEventListener(type, reset, passive);
  }
  card.addEventListener('keydown', event => {
    if ((event.key !== 'Enter' && event.key !== ' ') || event.defaultPrevented || event.repeat ||
        event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.isContentEditable || (target && target !== card &&
        (/^(A|BUTTON|INPUT|TEXTAREA|SELECT|SUMMARY)$/i.test(target.tagName) ||
         target.closest?.('a, button, input, textarea, select, summary, [contenteditable], [role="button"], [role="link"]')))) return;
    event.preventDefault();
    const next = card.dataset.flipped === 'true' ? 'false' : 'true';
    card.dataset.flipped = next;
    card.setAttribute?.('aria-pressed', next);
  }, { signal: lifetime.signal });

  function dispose() {
    signal.removeEventListener('abort', dispose);
    lifetime.abort();
    reset();
    mounts.delete(card);
  }
  mounts.set(card, { signal, dispose });
  signal.addEventListener('abort', dispose, { once: true });
}

export function mountHoloCards(root: {
  querySelectorAll?: (selector: string) => Iterable<any>;
} | null | undefined, options: {
  signal: AbortSignal;
  reducedMotion?: boolean;
  cards?: Iterable<HTMLElement>;
}): void {
  if (!root || typeof root.querySelectorAll !== 'function' || options.signal.aborted)
    return;
  const selector = '[data-showcase="holo-card"], [data-holo-card]';
  const cards = options.cards ?? root.querySelectorAll(selector);
  for (const card of cards) {
    if (!card?.dataset || (options.cards && !card.matches(selector)))
      continue;
    const previous = mounts.get(card);
    if (previous?.signal === options.signal) continue;
    previous?.dispose();
    const finish = HOLO_CARD_FINISHES.includes(card.dataset.cardFinish)
      ? card.dataset.cardFinish
      : 'holo-iridescent';
    card.dataset.cardFinish = finish;
    card.dataset.flipped = card.dataset.flipped === 'true' ? 'true' : 'false';
    if (!card.hasAttribute?.('tabindex')) {
      card.setAttribute?.('tabindex', '0');
    }
    card.setAttribute?.('aria-pressed', card.dataset.flipped);
    bindCard(card, options.signal, options.reducedMotion);
  }
}
