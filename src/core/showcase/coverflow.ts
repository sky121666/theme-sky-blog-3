export interface CoverFlowHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
  getCount(): number;
}

const mountedStages = new WeakMap<object, () => void>();
const properties = ['--cf-x', '--cf-z', '--cf-ry', '--cf-scale', '--cf-opacity', '--cf-index'];

function setAttribute(slide: any, key: string, value: string | null) {
  if (slide.getAttribute?.(key) === value) return;
  if (value === null) slide.removeAttribute?.(key);
  else slide.setAttribute?.(key, value);
}

function captureSlide(slide: any) {
  const offset = slide.dataset?.coverflowOffset;
  const inert = slide.inert;
  const attrs = ['aria-current', 'tabindex', 'aria-hidden', 'inert'].map(key =>
    [key, slide.getAttribute?.(key) ?? null] as const);
  const styles = properties.map(key => ({
    key, value: slide.style?.getPropertyValue?.(key), priority: slide.style?.getPropertyPriority?.(key)
  }));
  return () => {
    if (slide.dataset) {
      if (offset === undefined) delete slide.dataset.coverflowOffset;
      else slide.dataset.coverflowOffset = offset;
    }
    if (slide.inert !== inert) slide.inert = inert;
    for (const [key, value] of attrs) setAttribute(slide, key, value);
    for (const { key, value, priority } of styles) {
      if (value) slide.style.setProperty(key, value, priority);
      else slide.style?.removeProperty?.(key);
    }
  };
}

function nativeInput(event: KeyboardEvent | WheelEvent | PointerEvent) {
  const target = event.target as HTMLElement | null;
  return event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
    target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(target?.tagName ?? '') ||
    target?.closest?.('[contenteditable]:not([contenteditable="false"]), [role="textbox"]');
}

export function mountCoverFlowStage(root: any, options: {
  signal: AbortSignal;
  initialIndex?: number;
  wheelCooldownMs?: number;
  onChange?: (index: number, slide: any) => void;
}): CoverFlowHandle {
  if (!root || options.signal.aborted)
    return { getActiveIndex: () => 0, setActiveIndex() {}, getCount: () => 0 };

  mountedStages.get(root)?.();
  const slides = Array.from<any>(root?.querySelectorAll?.('[data-coverflow-item]') || []);
  let activeIndex = 0;
  if (Number.isFinite(options.initialIndex) && slides.length > 0) {
    activeIndex = Math.max(0, Math.min(slides.length - 1, Math.trunc(options.initialIndex!)));
  }
  const doc = root.ownerDocument ?? globalThis.document;
  const listeners = new AbortController();
  const { signal } = listeners;
  const restoreSlides = slides.map(captureSlide);
  function dispose() {
    if (mountedStages.get(root) !== dispose) return;
    mountedStages.delete(root);
    options.signal.removeEventListener('abort', dispose);
    listeners.abort();
    for (const restore of restoreSlides) restore();
  }
  const live = () => !options.signal.aborted && mountedStages.get(root) === dispose;
  mountedStages.set(root, dispose);
  options.signal.addEventListener('abort', dispose, { once: true });

  const syncSlides = () => {
    const activeEl = doc?.activeElement;
    let shouldReclaimFocus = false;
    for (let i = 0; i < slides.length && live(); i += 1) {
      const slide = slides[i];
      const offset = i - activeIndex;
      const abs = Math.abs(offset);
      const isActive = offset === 0;
      const isHidden = abs > 5;
      if (!slide?.dataset)
        continue;
      if (!isActive && activeEl && (slide === activeEl || slide.contains?.(activeEl))) {
        shouldReclaimFocus = true;
      }
      slide.dataset.coverflowOffset = String(offset);
      const sign = offset < 0 ? -1 : 1;
      const angle = isActive ? 0 : offset < 0 ? (abs === 1 ? 46 : 56) : (abs === 1 ? -46 : -56);
      const shiftX = isActive ? 0 : sign * (172 + Math.max(0, abs - 1) * 74);
      const shiftZ = isActive ? 48 : -Math.min(260, 70 + (abs - 1) * 34);
      const scale = isActive ? 1 : Number(Math.max(0.62, 0.82 - (abs - 1) * 0.045).toFixed(3));
      const opacity = isHidden ? 0 : isActive ? 1 : Number(Math.max(0.24, 0.9 - (abs - 1) * 0.16).toFixed(3));
      const zIndex = Math.max(1, 50 - abs);
      const values = [`${shiftX}px`, `${shiftZ}px`, `${angle}deg`, String(scale), String(opacity), String(zIndex)];
      for (let j = 0; j < properties.length; j++) {
        const key = properties[j];
        if (slide.style?.getPropertyValue?.(key) !== values[j])
          slide.style?.setProperty?.(key, values[j]);
      }
      setAttribute(slide, 'aria-current', isActive ? 'true' : 'false');
      setAttribute(slide, 'tabindex', isActive ? '0' : '-1');
      setAttribute(slide, 'aria-hidden', isHidden ? 'true' : null);
      setAttribute(slide, 'inert', isHidden ? '' : null);
      if ('inert' in slide && slide.inert !== isHidden) slide.inert = isHidden;
    }
    if (live() && shouldReclaimFocus) {
      const nextSlide = slides[activeIndex];
      (nextSlide?.focus ? nextSlide : root)?.focus?.({ preventScroll: true });
    }
    if (live()) options.onChange?.(activeIndex, slides[activeIndex] ?? null);
  };
  const setActiveIndex = (next: number) => {
    if (!live() || slides.length === 0 || !Number.isFinite(next))
      return;
    const clamped = Math.max(0, Math.min(slides.length - 1, Math.trunc(next)));
    if (clamped === activeIndex)
      return;
    activeIndex = clamped;
    syncSlides();
  };
  const handle = { getActiveIndex: () => activeIndex, setActiveIndex, getCount: () => slides.length };
  syncSlides();
  if (!live()) return handle;
  root.addEventListener?.('keydown', (event: KeyboardEvent) => {
    if (!live() || event.isComposing || nativeInput(event)) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault?.();
      setActiveIndex(activeIndex + 1);
    }
    else if (event.key === 'ArrowLeft') {
      event.preventDefault?.();
      setActiveIndex(activeIndex - 1);
    }
    else if (event.key === 'Home') {
      event.preventDefault?.();
      setActiveIndex(0);
    }
    else if (event.key === 'End') {
      event.preventDefault?.();
      setActiveIndex(slides.length - 1);
    }
  }, { signal });

  let lastWheelAt = -Infinity;
  const wheelCooldown = Math.max(0, Number(options.wheelCooldownMs ?? 120) || 0);
  root.addEventListener?.('wheel', (event: WheelEvent) => {
    if (!live() || nativeInput(event)) return;
    const { deltaX: dx = 0, deltaY: dy = 0 } = event;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const primary = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(primary) < 16)
      return;
    event.preventDefault?.();
    if (wheelCooldown > 0) {
      const now = Date.now();
      if (now - lastWheelAt < wheelCooldown)
        return;
      lastWheelAt = now;
    }
    setActiveIndex(activeIndex + (primary > 0 ? 1 : -1));
  }, { signal, passive: false });

  let start: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'clientX' | 'clientY'> | null = null;
  const cancel = () => { start = null; };
  const valid = (event: PointerEvent) =>
    (event.pointerType === 'touch' || event.pointerType === 'pen') &&
    event.isPrimary !== false && (event.button === undefined || event.button === 0) &&
    (event.pointerId === undefined || Number.isFinite(event.pointerId)) &&
    Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && !nativeInput(event);
  const passive = { signal, passive: true };
  root.addEventListener?.('pointerdown', (event: PointerEvent) => {
    if (!live() || start || !valid(event)) return cancel();
    const { pointerId, pointerType, clientX, clientY } = event;
    start = { pointerId, pointerType, clientX, clientY };
  }, passive);
  root.addEventListener?.('pointerup', (event: PointerEvent) => {
    const from = start;
    cancel();
    if (!live() || !from || !valid(event) ||
        from.pointerId !== event.pointerId || from.pointerType !== event.pointerType) return;
    const dx = event.clientX - from.clientX;
    const dy = event.clientY - from.clientY;
    if (Number.isFinite(dx) && Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2)
      setActiveIndex(activeIndex + (dx < 0 ? 1 : -1));
  }, passive);
  root.addEventListener?.('pointercancel', cancel, passive);
  root.addEventListener?.('lostpointercapture', cancel, passive);
  // A pinch may start on the stage and place its second contact outside it.
  doc?.addEventListener?.('pointerdown', (event: PointerEvent) => {
    if (start && !root.contains?.(event.target)) cancel();
  }, { ...passive, capture: true });
  doc?.addEventListener?.('visibilitychange', cancel, passive);
  const view = doc?.defaultView ?? globalThis.window;
  view?.addEventListener?.('blur', cancel, passive);
  view?.addEventListener?.('pagehide', cancel, passive);
  return handle;
}
