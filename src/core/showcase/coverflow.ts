export interface CoverFlowHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
}
export function mountCoverFlowStage(root: any, options: {
  signal: AbortSignal;
}): CoverFlowHandle {
  const slides = Array.from<any>(root?.querySelectorAll?.('[data-coverflow-item]') || []);
  let activeIndex = 0;
  const syncSlides = () => {
    for (let i = 0; i < slides.length; i += 1) {
      const slide = slides[i];
      const offset = i - activeIndex;
      if (!slide?.dataset)
        continue;
      slide.dataset.coverflowOffset = String(offset);
      const angle = offset === 0 ? 0 : offset < 0 ? 42 : -42;
      const shiftX = offset * 120;
      const scale = offset === 0 ? 1 : 0.82;
      slide.style?.setProperty?.('--cf-x', `${shiftX}px`);
      slide.style?.setProperty?.('--cf-ry', `${angle}deg`);
      slide.style?.setProperty?.('--cf-scale', String(scale));
    }
  };
  const setActiveIndex = (next: number) => {
    if (slides.length === 0 || !Number.isFinite(next))
      return;
    activeIndex = Math.max(0, Math.min(slides.length - 1, Math.trunc(next)));
    syncSlides();
  };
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
  }, { signal: options.signal });
  return { getActiveIndex: () => activeIndex, setActiveIndex };
}
