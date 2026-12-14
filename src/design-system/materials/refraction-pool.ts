/**
 * 010 Liquid Glass thick-slab rim lens & 3-pass RGB chromatic dispersion pool.
 *
 * - Displacement maps and RGB filter markup are imported on demand from refraction-map.ts
 * - Uses inward edge fold: offset = 1.1 * rim * (1 - d / rim)^2.6; flat center (128, 128)
 * - Matches CSS corner-shape: superellipse(1.25) when supported, otherwise circular rounded-rect
 * - Gives every qualifying surface its own <svg> + <filter> after the map image decodes
 * - Applies 3-pass RGB chromatic split (R +15%, G 0%, B -15%, softened on wide rims) via screen blend
 * - Dock lens is active only during mouse interaction, never while dragging
 */

export interface RefractionEnv {
  userAgent: string;
  maxTouchPoints: number;
  innerWidth: number;
  supportsBackdropUrl?: boolean;
}

export interface RefractionPoolHandle {
  setWindowInteracting(active: boolean): void;
  refresh(): void;
  destroy(): void;
}

type RefractionMapModule = typeof import('./refraction-map.ts');

let mapModuleRequest: Promise<RefractionMapModule | null> | null = null;

/** Displacement maps and RGB SVG markup live in their own on-demand chunk. */
function loadRefractionMap(): Promise<RefractionMapModule | null> {
  mapModuleRequest ??= import('./refraction-map.ts').then((mod) => mod, () => null);
  return mapModuleRequest;
}

interface SurfaceRecord {
  svg: SVGSVGElement | null;
  mapKey: string;
}

const FILTER_SVG_ID = 'sky-macos27-refraction-svg';
const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_LENS_SIDE = 32;
const MAX_RIM_WIDTH = 44;
const MIN_RIM_WIDTH = 4;
const SUPERELLIPSE_EXPONENT = 1.25;
const LENS_SELECTOR = '.surface-liquid-glass--refract';
const DOCK_SELECTOR = '.dock-container > .dock-glass[data-glass-adaptive="dock"]';
const REDUCED_OPTICS = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), '
  + '(prefers-contrast: more), (forced-colors: active), (hover: none), (pointer: coarse), (pointer: none), (max-width: 767px)';

let nextFilterSeq = 1;

export function computeRimThickness(width: number, height: number): number {
  const shortSide = Math.max(0, Math.min(Number(width) || 0, Number(height) || 0));
  if (shortSide < MIN_LENS_SIDE) return 0;
  return Math.max(MIN_RIM_WIDTH, Math.min(MAX_RIM_WIDTH, shortSide / 3.5));
}

export function isChromiumDesktopForRefraction(env?: Partial<RefractionEnv>): boolean {
  const ua = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints = env?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);
  const width = env?.innerWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  if (!ua || width < 768 || touchPoints > 0) return false;
  if (/Mobile|Android|iPhone|iPad|iPod|Firefox\//i.test(ua)) return false;
  const isChromium = /(?:Chrome|Chromium|Edg)\/\d+/i.test(ua);
  const isPureSafari = /Safari\/\d+/i.test(ua) && !isChromium;
  if (!isChromium || isPureSafari) return false;
  if (typeof env?.supportsBackdropUrl === 'boolean') return env.supportsBackdropUrl;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('backdrop-filter', 'url(#a)');
  }
  return true;
}

export function initRefractionPool(options?: {
  doc?: Document;
  env?: Partial<RefractionEnv>;
}): RefractionPoolHandle {
  const doc = options?.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc?.documentElement || !doc.body) {
    return {
      setWindowInteracting() {},
      refresh() {},
      destroy() {}
    };
  }

  const root = doc.documentElement;
  const win = doc.defaultView;
  const reduced = win?.matchMedia?.(REDUCED_OPTICS);
  const useSuperellipse = typeof CSS !== 'undefined'
    && CSS.supports?.('corner-shape', `superellipse(${SUPERELLIPSE_EXPONENT})`);
  const surfaceRecords = new Map<HTMLElement, SurfaceRecord>();
  const observed = new Set<HTMLElement>();
  let fallbackSvg: SVGSVGElement | null = null;
  let interactionCount = 0;
  let destroyed = false;
  let dock: HTMLElement | null = null;
  let dockListeners: AbortController | null = null;
  let frame: number | null = null;
  let clientX = 0;
  let lastX: number | null = null;

  const detachSurface = (el: HTMLElement) => {
    const record = surfaceRecords.get(el);
    if (!record) return;
    record.svg?.remove();
    surfaceRecords.delete(el);
    delete el.dataset.refractReady;
    el.style.removeProperty('--sky-refract-filter');
  };

  // ResizeObserver reports the untransformed box after layout. Never measure
  // moving icons or read a painted rect in the pointer/animation path.
  const syncSurface = (entry: ResizeObserverEntry) => {
    const el = entry.target as HTMLElement;
    if (destroyed || !observed.has(el) || !el.isConnected) return;
    const box = entry.borderBoxSize?.[0];
    const rawWidth = box?.inlineSize ?? entry.contentRect.width;
    const rawHeight = box?.blockSize ?? entry.contentRect.height;
    const rim = computeRimThickness(rawWidth, rawHeight);
    const cs = win?.getComputedStyle(el);
    if (!rim || (cs?.willChange && cs.willChange !== 'auto')) {
      detachSurface(el);
      return;
    }
    const width = Math.round(rawWidth);
    const height = Math.round(rawHeight);
    const radius = Math.min(Number.parseFloat(cs?.borderTopLeftRadius || '16'), width / 2, height / 2);
    const mapKey = `${width}x${height}:r${radius}`;
    if (surfaceRecords.get(el)?.mapKey === mapKey) return;
    detachSurface(el);
    // Desktop Chromium fetches the lens chunk only once a surface really needs it.
    const record: SurfaceRecord = { svg: null, mapKey };
    surfaceRecords.set(el, record);
    void loadRefractionMap().then((mod) => {
      // Leaving, resizing, re-entering, preference changes or teardown replace
      // the record before this settles; stale work must never write back.
      if (destroyed || surfaceRecords.get(el) !== record) return;
      if (!mod) {
        detachSurface(el);
        return;
      }
      const map = mod.createDisplacementMap(doc, width, height, radius, rim, useSuperellipse);
      if (!map) {
        detachSurface(el);
        return;
      }
      return map.decoded.then((ok) => {
        // A rapid leave/re-enter can replace the record before decode settles.
        if (destroyed || surfaceRecords.get(el) !== record) return;
        if (!ok || !el.isConnected || !observed.has(el)) {
          detachSurface(el);
          return;
        }
        const filterId = `sky-lg-rim-${nextFilterSeq++}`;
        const svg = doc.createElementNS(SVG_NS, 'svg');
        record.svg = svg;
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.setAttribute('aria-hidden', 'true');
        svg.dataset.skyRefractSurface = filterId;
        svg.style.position = 'fixed';
        svg.style.pointerEvents = 'none';
        // Only the normalized pixels are shared; physical displacement is per surface.
        svg.innerHTML = mod.buildChromaticRimFilterMarkup(filterId, map.dataUrl, mod.computeSlabOffset(0, rim), rim);
        const feImg = svg.querySelector('feImage');
        feImg?.setAttribute('width', String(width));
        feImg?.setAttribute('height', String(height));
        doc.body.appendChild(svg);
        el.style.setProperty('--sky-refract-filter', `url(#${filterId})`);
        el.dataset.refractReady = 'true';
      });
    });
  };

  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver((entries) => entries.forEach(syncSurface))
    : null;
  const observe = (el: HTMLElement) => {
    if (observed.has(el)) return;
    observed.add(el);
    resizeObserver?.observe(el, { box: 'border-box' });
  };

  const stopDock = () => {
    if (frame !== null) win?.cancelAnimationFrame(frame);
    frame = null;
    lastX = null;
    if (!dock || !observed.delete(dock)) return;
    resizeObserver?.unobserve(dock);
    dock.style.removeProperty('--sky-rim-client-x');
    delete dock.dataset.rimActive;
    // Keep a decoded, inactive lens for repeat hovers, cancel unfinished work.
    if (!dock.dataset.refractReady) detachSurface(dock);
  };

  const canTrack = () => !destroyed && !doc.hidden && !reduced?.matches && dock?.isConnected
    && root.dataset.glassRefraction === 'true' && root.dataset.windowInteracting !== 'true';

  const moveDock = (event: PointerEvent) => {
    if (!win || !canTrack() || event.pointerType !== 'mouse' || event.isPrimary === false || event.buttons || !Number.isFinite(event.clientX)) {
      stopDock();
      return;
    }
    clientX = Math.round(event.clientX);
    if (frame !== null || clientX === lastX) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      if (!dock || !canTrack()) return stopDock();
      if (clientX === lastX) return;
      dock.style.setProperty('--sky-rim-client-x', `${clientX}px`);
      if (lastX === null) {
        dock.dataset.rimActive = 'true';
        observe(dock);
      }
      lastX = clientX;
    });
  };

  const bindDock = (next: HTMLElement | null) => {
    if (next === dock) return;
    stopDock();
    dockListeners?.abort();
    dockListeners = null;
    dock = next;
    const host = dock?.parentElement;
    if (!host || !win) return;
    // The bar and magnified icons are siblings of the glass and receive hits.
    dockListeners = new AbortController();
    const options = { signal: dockListeners.signal, passive: true };
    host.addEventListener('pointermove', moveDock, options);
    for (const type of ['pointerleave', 'pointerdown', 'pointercancel', 'lostpointercapture']) {
      host.addEventListener(type, stopDock, options);
    }
    win.addEventListener('blur', stopDock, options);
    win.addEventListener('pagehide', stopDock, options);
    doc.addEventListener('visibilitychange', stopDock, options);
  };

  // Dynamic toast capsules and replaced shell controls are the only relevant
  // child-list mutations. Ignore our own SVG nodes, text and unrelated changes.
  const surfacesObserver = typeof MutationObserver === 'function' ? new MutationObserver((records) => {
    for (const rec of records) {
      for (const nodes of [rec.addedNodes, rec.removedNodes]) {
        for (const node of nodes) {
          if (node instanceof HTMLElement && (node.matches(LENS_SELECTOR) || node.querySelector(LENS_SELECTOR))) {
            return refresh();
          }
        }
      }
    }
  }) : null;

  const refresh = () => {
    if (destroyed) return;
    const enabled = root.dataset.glassRefraction === 'true' && !reduced?.matches
      && isChromiumDesktopForRefraction(options?.env);
    if (enabled) {
      if (!fallbackSvg && typeof doc.createElementNS === 'function') {
        fallbackSvg = doc.createElementNS(SVG_NS, 'svg');
        fallbackSvg.setAttribute('id', FILTER_SVG_ID);
        fallbackSvg.setAttribute('width', '0');
        fallbackSvg.setAttribute('height', '0');
        fallbackSvg.setAttribute('aria-hidden', 'true');
        fallbackSvg.style.position = 'fixed';
        fallbackSvg.style.pointerEvents = 'none';
        fallbackSvg.innerHTML = '<defs><filter id="sky-macos27-edge-refraction"><feOffset dx="0" dy="0" /></filter></defs>';
        doc.body.appendChild(fallbackSvg);
      }
      if (root.dataset.refractionReady !== 'true') {
        root.dataset.refractionReady = 'true';
        surfacesObserver?.observe(doc.body, { childList: true, subtree: true });
      }
    } else {
      surfacesObserver?.disconnect();
      delete root.dataset.refractionReady;
      fallbackSvg?.remove();
      fallbackSvg = null;
    }

    const found = new Set(enabled ? doc.querySelectorAll?.<HTMLElement>(LENS_SELECTOR) : []);
    const nextDock = Array.from(found).find((el) => el.matches(DOCK_SELECTOR)) ?? null;
    bindDock(nextDock);
    for (const el of observed) {
      if (found.has(el)) continue;
      resizeObserver?.unobserve(el);
      observed.delete(el);
    }
    for (const el of surfaceRecords.keys()) {
      if (!found.has(el)) detachSurface(el);
    }
    for (const el of found) {
      if (el !== nextDock) observe(el);
    }
  };

  const settingsObserver = typeof MutationObserver === 'function' ? new MutationObserver((records) => {
    if (root.dataset.windowInteracting === 'true') stopDock();
    if (records.some(rec => rec.attributeName === 'data-glass-refraction')) refresh();
  }) : null;
  settingsObserver?.observe(root, { attributes: true, attributeFilter: ['data-glass-refraction', 'data-window-interacting'] });
  reduced?.addEventListener('change', refresh);
  refresh();

  return {
    setWindowInteracting(active: boolean) {
      if (destroyed) return;
      if (active) {
        stopDock();
        interactionCount += 1;
        root.dataset.windowInteracting = 'true';
      } else {
        interactionCount = Math.max(0, interactionCount - 1);
        if (interactionCount === 0) delete root.dataset.windowInteracting;
      }
    },
    refresh,
    destroy() {
      destroyed = true;
      interactionCount = 0;
      reduced?.removeEventListener('change', refresh);
      settingsObserver?.disconnect();
      surfacesObserver?.disconnect();
      bindDock(null);
      resizeObserver?.disconnect();
      observed.clear();
      for (const el of surfaceRecords.keys()) detachSurface(el);
      delete root.dataset.refractionReady;
      delete root.dataset.windowInteracting;
      fallbackSvg?.remove();
      fallbackSvg = null;
    }
  };
}
