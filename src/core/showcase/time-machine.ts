export interface TimeMachineHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
  getCount(): number;
}
export function mountTimeMachineArchive(root: any, options: {
  signal: AbortSignal;
  initialIndex?: number;
  wheelCooldownMs?: number;
  onChange?: (index: number, layer: any) => void;
}): TimeMachineHandle {
  const layers = Array.from<any>(root?.querySelectorAll?.('[data-time-machine-layer], [data-archive-year-section]') || []);
  let activeIndex = 0;
  if (Number.isFinite(options.initialIndex) && layers.length > 0) {
    activeIndex = Math.max(0, Math.min(layers.length - 1, Math.trunc(options.initialIndex!)));
  }
  if (root?.dataset) {
    root.dataset.timeMachineActive = 'true';
  }
  const syncDepth = () => {
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    let shouldReclaimFocus = false;
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      const delta = i - activeIndex;
      if (!layer?.dataset)
        continue;
      if (delta < 0) {
        if (activeEl && layer.contains?.(activeEl)) {
          shouldReclaimFocus = true;
        }
        layer.dataset.depthState = 'past-foreground';
        layer.style?.setProperty?.('--tm-z', '60px');
        layer.style?.setProperty?.('--tm-y', '48px');
        layer.style?.setProperty?.('--tm-scale', '1.08');
        layer.style?.setProperty?.('--tm-opacity', '0');
        layer.style?.setProperty?.('--tm-index', String(layers.length + 2));
        layer.setAttribute?.('aria-hidden', 'true');
        layer.setAttribute?.('inert', '');
        if ('inert' in layer) layer.inert = true;
      }
      else if (delta === 0) {
        layer.dataset.depthState = 'active';
        layer.style?.setProperty?.('--tm-z', '0px');
        layer.style?.setProperty?.('--tm-y', '0px');
        layer.style?.setProperty?.('--tm-scale', '1');
        layer.style?.setProperty?.('--tm-opacity', '1');
        layer.style?.setProperty?.('--tm-index', String(layers.length + 1));
        layer.setAttribute?.('aria-hidden', 'false');
        layer.removeAttribute?.('inert');
        if ('inert' in layer) layer.inert = false;
      }
      else {
        if (activeEl && layer.contains?.(activeEl)) {
          shouldReclaimFocus = true;
        }
        layer.dataset.depthState = 'stacked';
        const visibleDelta = Math.min(delta, 7);
        layer.style?.setProperty?.('--tm-z', `${-delta * 48}px`);
        layer.style?.setProperty?.('--tm-y', `${-visibleDelta * 22}px`);
        layer.style?.setProperty?.('--tm-scale', String(Number(Math.max(0.66, 1 - visibleDelta * 0.052).toFixed(3))));
        layer.style?.setProperty?.('--tm-opacity', delta > 6 ? '0' : String(Number(Math.max(0.15, 1 - delta * 0.16).toFixed(3))));
        layer.style?.setProperty?.('--tm-index', String(Math.max(1, layers.length - delta)));
        layer.setAttribute?.('aria-hidden', 'true');
        layer.setAttribute?.('inert', '');
        if ('inert' in layer) layer.inert = true;
      }
    }
    if (shouldReclaimFocus) {
      const nextLayer = layers[activeIndex];
      const focusTarget = nextLayer?.querySelector?.('a[href], button:not(:disabled)') || root;
      focusTarget?.focus?.({ preventScroll: true });
    }
    options.onChange?.(activeIndex, layers[activeIndex] ?? null);
  };
  const setActiveIndex = (next: number) => {
    if (layers.length === 0 || !Number.isFinite(next))
      return;
    const clamped = Math.max(0, Math.min(layers.length - 1, Math.trunc(next)));
    if (clamped === activeIndex) {
      return;
    }
    activeIndex = clamped;
    syncDepth();
  };
  options.signal.addEventListener('abort', () => {
    if (root?.dataset) {
      delete root.dataset.timeMachineActive;
    }
    for (const layer of layers) {
      if (layer?.dataset) {
        delete layer.dataset.depthState;
      }
      layer?.removeAttribute?.('aria-hidden');
      layer?.removeAttribute?.('inert');
      if (layer && 'inert' in layer) layer.inert = false;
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
    else if (event.key === 'Home') {
      event.preventDefault?.();
      setActiveIndex(0);
    }
    else if (event.key === 'End') {
      event.preventDefault?.();
      setActiveIndex(layers.length - 1);
    }
  }, { signal: options.signal });
  let lastWheelAt = 0;
  const wheelCooldown = Math.max(0, Number(options.wheelCooldownMs ?? 0) || 0);
  root?.addEventListener?.('wheel', (event: {
    deltaY: number;
    target?: any;
    preventDefault?: () => void;
  }) => {
    const innerScroll = event.target?.closest?.('[data-tm-card-scroll]');
    if (innerScroll && innerScroll.scrollHeight > innerScroll.clientHeight + 2) {
      const atTop = innerScroll.scrollTop <= 1;
      const atBottom = innerScroll.scrollTop + innerScroll.clientHeight >= innerScroll.scrollHeight - 1;
      if ((event.deltaY < 0 && !atTop) || (event.deltaY > 0 && !atBottom)) {
        return;
      }
    }
    if (Math.abs(event.deltaY) < 18)
      return;
    event.preventDefault?.();
    if (wheelCooldown > 0) {
      const now = Date.now();
      if (now - lastWheelAt < wheelCooldown)
        return;
      lastWheelAt = now;
    }
    setActiveIndex(activeIndex + (event.deltaY > 0 ? 1 : -1));
  }, { signal: options.signal, passive: false });
  return { getActiveIndex: () => activeIndex, setActiveIndex, getCount: () => layers.length };
}
