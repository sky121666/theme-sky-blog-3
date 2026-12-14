export interface TimeMachineHandle {
  getActiveIndex(): number;
  setActiveIndex(index: number): void;
  getCount(): number;
}
const mountedStages = new WeakMap<object, () => void>();
const depthProperties = ['--tm-z', '--tm-y', '--tm-scale', '--tm-opacity', '--tm-index'];

function restoreDataset(dataset: DOMStringMap, key: string, original?: string) {
  if (original === undefined) delete dataset[key];
  else dataset[key] = original;
}

function captureLayer(layer: any) {
  const depth = layer.dataset?.depthState;
  const hidden = layer.getAttribute?.('aria-hidden');
  const inert = layer.getAttribute?.('inert');
  const wasInert = layer.inert;
  const styles = depthProperties.map(name => ({
    name, value: layer.style?.getPropertyValue?.(name), priority: layer.style?.getPropertyPriority?.(name)
  }));
  return () => {
    if (layer.dataset) restoreDataset(layer.dataset, 'depthState', depth);
    for (const { name, value, priority } of styles) {
      if (value) layer.style.setProperty(name, value, priority);
      else layer.style?.removeProperty?.(name);
    }
    if (hidden == null) layer.removeAttribute?.('aria-hidden');
    else layer.setAttribute?.('aria-hidden', hidden);
    if ('inert' in layer) layer.inert = wasInert;
    if (inert == null) layer.removeAttribute?.('inert');
    else layer.setAttribute?.('inert', inert);
  };
}

function canScrollInside(target: any, direction: number) {
  const inner = target?.closest?.('[data-tm-card-scroll], .archive-tm-rail');
  if (!inner || inner.scrollHeight <= inner.clientHeight) return false;
  return direction < 0
    ? inner.scrollTop > 0
    : inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1;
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
  const handle = { getActiveIndex: () => activeIndex, setActiveIndex, getCount: () => layers.length };
  if (!root || options.signal.aborted) return handle;

  // Restore the previous stage before taking this mount's baseline.
  mountedStages.get(root)?.();
  const listeners = new AbortController();
  const originalActive = root.dataset?.timeMachineActive;
  const restoreLayers = layers.map(captureLayer);
  function dispose() {
    if (mountedStages.get(root) !== dispose) return;
    mountedStages.delete(root);
    options.signal.removeEventListener('abort', dispose);
    listeners.abort();
    if (root.dataset) restoreDataset(root.dataset, 'timeMachineActive', originalActive);
    for (const restore of restoreLayers) restore();
  }
  function isActive() {
    return !options.signal.aborted && mountedStages.get(root) === dispose;
  }
  mountedStages.set(root, dispose);
  options.signal.addEventListener('abort', dispose, { once: true });
  if (root.dataset) root.dataset.timeMachineActive = 'true';

  const syncDepth = (start: number) => {
    const activeEl = (root.ownerDocument ?? globalThis.document)?.activeElement;
    let shouldReclaimFocus = false;
    for (let i = start; i < layers.length && isActive(); i += 1) {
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
    if (shouldReclaimFocus && isActive()) {
      const nextLayer = layers[activeIndex];
      const focusTarget = nextLayer?.querySelector?.('a[href], button:not(:disabled)') || root;
      focusTarget?.focus?.({ preventScroll: true });
    }
    if (isActive()) options.onChange?.(activeIndex, layers[activeIndex] ?? null);
  };
  function setActiveIndex(next: number) {
    if (!isActive() || !layers.length || !Number.isFinite(next)) return;
    const clamped = Math.max(0, Math.min(layers.length - 1, Math.trunc(next)));
    if (clamped === activeIndex) return;
    // Only the shared foreground prefix has constant geometry. Even distant
    // stacked months retain their exact z position and stacking order.
    const start = Math.min(activeIndex, clamped);
    activeIndex = clamped;
    syncDepth(start);
  }

  syncDepth(0);
  if (!isActive()) return handle;
  root.addEventListener?.('keydown', (event: KeyboardEvent) => {
    if (!isActive() || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(target?.tagName ?? '') ||
        target?.closest?.('[contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
    let next: number;
    switch (event.key) {
      case 'ArrowDown': case 'PageDown': next = activeIndex + 1; break;
      case 'ArrowUp': case 'PageUp': next = activeIndex - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = layers.length - 1; break;
      default: return;
    }
    if (canScrollInside(target, event.key === 'Home' ? -1 : event.key === 'End' ? 1 : next - activeIndex)) return;
    event.preventDefault?.();
    setActiveIndex(next);
  }, { signal: listeners.signal });

  let lastWheelAt = -Infinity;
  const wheelCooldown = Math.max(0, Number(options.wheelCooldownMs ?? 0) || 0);
  root.addEventListener?.('wheel', (event: WheelEvent) => {
    if (!isActive() || event.defaultPrevented || event.ctrlKey || event.shiftKey ||
        !Number.isFinite(event.deltaY) || Math.abs(event.deltaY) < 18 ||
        Math.abs(event.deltaX) >= Math.abs(event.deltaY) || canScrollInside(event.target, event.deltaY)) return;
    event.preventDefault?.();
    const now = Date.now();
    if (now - lastWheelAt < wheelCooldown) return;
    lastWheelAt = now;
    setActiveIndex(activeIndex + Math.sign(event.deltaY));
  }, { signal: listeners.signal, passive: false });
  return handle;
}
