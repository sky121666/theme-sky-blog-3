export interface TimeMachineHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
}
export function mountTimeMachineArchive(root: any, options: {
  signal: AbortSignal;
}): TimeMachineHandle {
  const layers = Array.from<any>(root?.querySelectorAll?.('[data-time-machine-layer], [data-archive-year-section]') || []);
  let activeIndex = 0;
  if (root?.dataset) {
    root.dataset.timeMachineActive = 'true';
  }
  const syncDepth = () => {
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      const delta = i - activeIndex;
      if (!layer?.dataset)
        continue;
      if (delta < 0) {
        layer.dataset.depthState = 'past-foreground';
        layer.style?.setProperty?.('--tm-z', '60px');
        layer.style?.setProperty?.('--tm-opacity', '0');
      }
      else if (delta === 0) {
        layer.dataset.depthState = 'active';
        layer.style?.setProperty?.('--tm-z', '0px');
        layer.style?.setProperty?.('--tm-opacity', '1');
      }
      else {
        layer.dataset.depthState = 'stacked';
        layer.style?.setProperty?.('--tm-z', `${-delta * 48}px`);
        layer.style?.setProperty?.('--tm-opacity', String(Math.max(0.15, 1 - delta * 0.22)));
      }
    }
  };
  const setActiveIndex = (next: number) => {
    if (layers.length === 0 || !Number.isFinite(next))
      return;
    activeIndex = Math.max(0, Math.min(layers.length - 1, Math.trunc(next)));
    syncDepth();
  };
  options.signal.addEventListener('abort', () => {
    if (root?.dataset) {
      delete root.dataset.timeMachineActive;
    }
  }, { once: true });
  syncDepth();
  root?.addEventListener?.('keydown', (event: {
    key: string;
    preventDefault?: () => void;
  }) => {
    if (event.key === 'ArrowDown' || event.key === 'PageDown') {
      event.preventDefault?.();
      setActiveIndex(activeIndex + 1);
    }
    else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault?.();
      setActiveIndex(activeIndex - 1);
    }
  }, { signal: options.signal });
  root?.addEventListener?.('wheel', (event: {
    deltaY: number;
    preventDefault?: () => void;
  }) => {
    if (Math.abs(event.deltaY) < 18)
      return; event.preventDefault?.(); setActiveIndex(activeIndex + (event.deltaY > 0 ? 1 : -1));
  }, { signal: options.signal, passive: false });
  return { getActiveIndex: () => activeIndex, setActiveIndex };
}
