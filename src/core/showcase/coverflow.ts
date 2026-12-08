export interface CoverFlowHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
  getCount(): number;
}
export function mountCoverFlowStage(root: any, options: {
  signal: AbortSignal;
  initialIndex?: number;
  wheelCooldownMs?: number;
  onChange?: (index: number, slide: any) => void;
}): CoverFlowHandle {
  const slides = Array.from<any>(root?.querySelectorAll?.('[data-coverflow-item]') || []);
  let activeIndex = 0;
  if (Number.isFinite(options.initialIndex) && slides.length > 0) {
    activeIndex = Math.max(0, Math.min(slides.length - 1, Math.trunc(options.initialIndex!)));
  }
  const syncSlides = () => {
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    let shouldReclaimFocus = false;
    for (let i = 0; i < slides.length; i += 1) {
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
      slide.style?.setProperty?.('--cf-x', `${shiftX}px`);
      slide.style?.setProperty?.('--cf-z', `${shiftZ}px`);
      slide.style?.setProperty?.('--cf-ry', `${angle}deg`);
      slide.style?.setProperty?.('--cf-scale', String(scale));
      slide.style?.setProperty?.('--cf-opacity', String(opacity));
      slide.style?.setProperty?.('--cf-index', String(zIndex));
      slide.setAttribute?.('aria-current', isActive ? 'true' : 'false');
      slide.setAttribute?.('tabindex', isActive ? '0' : '-1');
      if (isHidden) {
        slide.setAttribute?.('aria-hidden', 'true');
        slide.setAttribute?.('inert', '');
        if ('inert' in slide) slide.inert = true;
      }
      else {
        slide.removeAttribute?.('aria-hidden');
        slide.removeAttribute?.('inert');
        if ('inert' in slide) slide.inert = false;
      }
    }
    if (shouldReclaimFocus) {
      const nextSlide = slides[activeIndex];
      (nextSlide?.focus ? nextSlide : root)?.focus?.({ preventScroll: true });
    }
    options.onChange?.(activeIndex, slides[activeIndex] ?? null);
  };
  const setActiveIndex = (next: number) => {
    if (slides.length === 0 || !Number.isFinite(next))
      return;
    const clamped = Math.max(0, Math.min(slides.length - 1, Math.trunc(next)));
    if (clamped === activeIndex)
      return;
    activeIndex = clamped;
    syncSlides();
  };
  options.signal.addEventListener('abort', () => {
    for (const slide of slides) {
      slide?.removeAttribute?.('aria-current');
      slide?.removeAttribute?.('aria-hidden');
      slide?.removeAttribute?.('inert');
      slide?.removeAttribute?.('tabindex');
      if (slide && 'inert' in slide) slide.inert = false;
    }
  }, { once: true });
  syncSlides();
  root?.addEventListener?.('keydown', (event: {
    key: string;
    preventDefault?: () => void;
  }) => {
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
  }, { signal: options.signal });

  let lastWheelAt = 0;
  const wheelCooldown = Math.max(0, Number(options.wheelCooldownMs ?? 120) || 0);
  root?.addEventListener?.('wheel', (event: {
    deltaX?: number;
    deltaY?: number;
    preventDefault?: () => void;
  }) => {
    const dx = Number(event.deltaX || 0);
    const dy = Number(event.deltaY || 0);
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
  }, { signal: options.signal, passive: false });

  let touchStartX = 0;
  let touchStartY = 0;
  root?.addEventListener?.('pointerdown', (event: { pointerType?: string; clientX?: number; clientY?: number }) => {
    if (event.pointerType === 'mouse')
      return;
    touchStartX = Number(event.clientX || 0);
    touchStartY = Number(event.clientY || 0);
  }, { signal: options.signal, passive: true });
  root?.addEventListener?.('pointerup', (event: { pointerType?: string; clientX?: number; clientY?: number }) => {
    if (event.pointerType === 'mouse')
      return;
    const dx = Number(event.clientX || 0) - touchStartX;
    const dy = Number(event.clientY || 0) - touchStartY;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setActiveIndex(activeIndex + (dx < 0 ? 1 : -1));
    }
  }, { signal: options.signal, passive: true });

  return { getActiveIndex: () => activeIndex, setActiveIndex, getCount: () => slides.length };
}
