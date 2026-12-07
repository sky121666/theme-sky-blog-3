import { applyDockAppearance, calculateDockGeometry, readDockSettings, solveGaussianDockFast } from './dock-geometry.js';
import { signalStartupReady } from '../../../../shared/startup-signals.js';
const DOCK_RUNTIME_SYNC_EVENT = 'theme:dock-settings-change';
const DESKTOP_RESERVE_PROPERTY = '--desktop-dock-reserve';
function pixels(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
export function mountDock(component) {
  const dockBar = component.$refs.dockBar;
  if (!dockBar)
    return;
  const el = component.$el;
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const rootStyle = doc.documentElement.style;
  const previousReserve = rootStyle.getPropertyValue(DESKTOP_RESERVE_PROPERTY);
  const previousReservePriority = rootStyle.getPropertyPriority(DESKTOP_RESERVE_PROPERTY);
  const motionPreference = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  let disposed = false;
  let animationFrame = null;
  let geometryFrame = null;
  let readyFrame = null;
  let lastPublishedReserve = null;
  let fitScale = 1;
  let focusedIcon = null;
  const watchedImages = new WeakSet();
  el.dataset.dockReady = 'false';
  const getIcons = () => Array.from(dockBar.querySelectorAll('.dock-icon')).filter((icon) => !icon.hidden
    && !(icon.classList.contains('dock-settings-icon') && el.dataset.settingsEnabled === 'false')
    && win.getComputedStyle(icon).display !== 'none');
  const getSeparators = () => Array.from(dockBar.querySelectorAll('.dock-separator'));
  const itemSignature = () => `${getIcons().length}:${getSeparators().length}`;
  let signature = itemSignature();
  const fallbackIcon = (icon, image = null) => {
    const face = icon.querySelector?.('.dock-icon-face');
    if (!face || face.querySelector?.('.dock-icon-svg--fallback'))
      return;
    if (image) {
      image.hidden = true;
      icon.classList.add('dock-icon-image-failed');
    }
    const fallback = doc.createElement('span');
    fallback.className = 'dock-icon-svg dock-icon-svg--fallback';
    fallback.setAttribute('aria-hidden', 'true');
    const initial = doc.createElement('span');
    initial.className = 'dock-icon-initial';
    const label = icon.dataset.dockLabel || icon.getAttribute?.('aria-label') || '';
    initial.textContent = Array.from(label.trim())[0] || '·';
    fallback.appendChild(initial);
    face.appendChild(fallback);
  };
  const watchIconImages = () => {
    getIcons().forEach((icon) => {
      const face = icon.querySelector?.('.dock-icon-face');
      if (!face)
        return;
      const image = icon.querySelector('.dock-icon-img');
      if (!image) {
        if (face.children.length === 0)
          fallbackIcon(icon);
        return;
      }
      if (image.complete && image.naturalWidth === 0)
        fallbackIcon(icon, image);
      if (!watchedImages.has(image)) {
        watchedImages.add(image);
        image.addEventListener('error', () => fallbackIcon(icon, image), { signal });
      }
    });
  };
  watchIconImages();
  const applySettings = () => {
    const nextSettings = readDockSettings(el.dataset, { reduceMotion: motionPreference?.matches });
    applyDockAppearance(el, nextSettings);
    return nextSettings;
  };
  let settings = applySettings();
  let cachedIcons = [];
  let restCenters = new Float64Array(0);
  let scalesBuf = new Float64Array(0);
  let shiftsBuf = new Float64Array(0);
  let liftsBuf = new Float64Array(0);
  const ensureBuffers = (count) => {
    if (restCenters.length === count)
      return;
    restCenters = new Float64Array(count);
    scalesBuf = new Float64Array(count);
    shiftsBuf = new Float64Array(count);
    liftsBuf = new Float64Array(count);
  };
  const cacheRestCenters = () => {
    cachedIcons = getIcons();
    ensureBuffers(cachedIcons.length);
    for (let i = 0; i < cachedIcons.length; i += 1) {
      const icon = cachedIcons[i];
      icon.style.width = icon.style.height = `${settings.baseSize}px`;
      icon.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
    }
    for (let i = 0; i < cachedIcons.length; i += 1) {
      const rect = cachedIcons[i].getBoundingClientRect();
      restCenters[i] = rect.left + rect.width / 2;
    }
  };
  const resetIcons = () => {
    const icons = cachedIcons.length ? cachedIcons : getIcons();
    icons.forEach((icon) => {
      icon.classList.add('dock-animating');
      icon.classList.remove('dock-tooltip-visible');
      icon.style.width = icon.style.height = `${settings.baseSize}px`;
      icon.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      icon.style.zIndex = '';
    });
    if (settings.showLabels && focusedIcon && icons.includes(focusedIcon)) {
      focusedIcon.classList.add('dock-tooltip-visible');
    }
  };
  const syncGeometry = () => {
    const separatorWidths = getSeparators().map((separator) => {
      const style = win.getComputedStyle(separator);
      return pixels(style.width) + pixels(style.marginLeft) + pixels(style.marginRight);
    });
    const icons = getIcons();
    const geometry = calculateDockGeometry(settings, {
      viewportWidth: win.innerWidth,
      iconCount: icons.length, separatorWidths, bottomInset: pixels(win.getComputedStyle(el).bottom, 12)
    });
    fitScale = geometry.fitScale;
    if (Number(el.style.getPropertyValue('--dock-fit-scale')) !== fitScale) {
      el.style.setProperty('--dock-fit-scale', fitScale);
    }
    const reserve = `${Math.ceil(geometry.desktopReserve)}px`;
    if (rootStyle.getPropertyValue(DESKTOP_RESERVE_PROPERTY) !== reserve) {
      rootStyle.setProperty(DESKTOP_RESERVE_PROPERTY, reserve);
    }
    lastPublishedReserve = reserve;
    cacheRestCenters();
  };
  const queueAnimation = (callback) => {
    if (disposed)
      return;
    win.cancelAnimationFrame(animationFrame);
    animationFrame = win.requestAnimationFrame(() => { animationFrame = null; callback(); });
  };
  const queueGeometry = () => {
    if (disposed || geometryFrame !== null)
      return;
    geometryFrame = win.requestAnimationFrame(() => { geometryFrame = null; syncGeometry(); });
  };
  const refreshGeometry = () => { queueAnimation(resetIcons); queueGeometry(); };
  const updateDock = (mouseX) => {
    const { baseSize, range, maxScale, maxLift, showLabels, enableMagnification } = settings;
    const count = cachedIcons.length;
    if (count === 0)
      return;
    const invFit = fitScale > 0 ? 1 / fitScale : 1;
    const sigma = Math.max(1, range * 0.42);
    const scaleSpan = enableMagnification ? Math.max(0, maxScale - 1) : 0;
    const nearestIndex = solveGaussianDockFast(mouseX, restCenters, invFit, baseSize, range, -0.5 / (sigma * sigma), scaleSpan, scaleSpan > 0 ? maxLift / scaleSpan : 0, scalesBuf, shiftsBuf, liftsBuf);
    for (let i = 0; i < count; i += 1) {
      const icon = cachedIcons[i];
      const scale = scalesBuf[i];
      const shift = shiftsBuf[i];
      const lift = liftsBuf[i];
      icon.classList.remove('dock-animating', 'dock-tooltip-visible');
      icon.style.transform = `translate3d(${shift.toFixed(2)}px, -${lift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      icon.style.zIndex = String(10 + Math.round(scale * 10));
    }
    const tooltipTarget = nearestIndex >= 0 ? cachedIcons[nearestIndex] : null;
    const nearestDist = nearestIndex >= 0 ? Math.abs(mouseX - restCenters[nearestIndex]) * invFit : Infinity;
    if (showLabels && tooltipTarget && nearestDist < range * 0.65) {
      tooltipTarget.classList.add('dock-tooltip-visible');
    }
    if (showLabels && focusedIcon && cachedIcons.includes(focusedIcon)) {
      focusedIcon.classList.add('dock-tooltip-visible');
    }
  };
  el.addEventListener('mousemove', (event) => {
    queueAnimation(() => updateDock(event.clientX));
  }, { signal });
  el.addEventListener('mouseleave', () => queueAnimation(resetIcons), { signal });
  el.addEventListener('focusin', (event) => {
    const icon = getIcons().find((candidate) => candidate === event.target || candidate.contains?.(event.target));
    if (!icon)
      return;
    focusedIcon = icon;
    getIcons().forEach((item) => item.classList.remove('dock-tooltip-visible'));
    if (settings.showLabels)
      icon.classList.add('dock-tooltip-visible');
  }, { signal });
  el.addEventListener('focusout', (event) => {
    if (event.target !== focusedIcon && !focusedIcon?.contains?.(event.target))
      return;
    focusedIcon?.classList.remove('dock-tooltip-visible');
    focusedIcon = null;
  }, { signal });
  const refreshSettings = () => {
    if (disposed)
      return;
    settings = applySettings();
    signature = itemSignature();
    refreshGeometry();
  };
  el.addEventListener(DOCK_RUNTIME_SYNC_EVENT, refreshSettings, { signal });
  win.addEventListener('resize', refreshGeometry, { signal });
  motionPreference?.addEventListener('change', refreshSettings, { signal });
  const observer = new win.MutationObserver(() => {
    watchIconImages();
    const nextSignature = itemSignature();
    if (nextSignature === signature)
      return;
    signature = nextSignature;
    refreshGeometry();
  });
  observer.observe(dockBar, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  const visibilityObserver = new win.MutationObserver(() => {
    watchIconImages();
    const nextSignature = itemSignature();
    if (nextSignature === signature)
      return;
    signature = nextSignature;
    refreshGeometry();
  });
  visibilityObserver.observe(el, { attributes: true, attributeFilter: ['data-settings-enabled'] });
  const cleanup = () => {
    if (disposed)
      return;
    disposed = true;
    win.cancelAnimationFrame(animationFrame);
    win.cancelAnimationFrame(geometryFrame);
    win.cancelAnimationFrame(readyFrame);
    controller.abort();
    observer.disconnect();
    visibilityObserver.disconnect();
    if (lastPublishedReserve
      && rootStyle.getPropertyValue(DESKTOP_RESERVE_PROPERTY) === lastPublishedReserve) {
      if (previousReserve) {
        rootStyle.setProperty(DESKTOP_RESERVE_PROPERTY, previousReserve, previousReservePriority);
      }
      else {
        rootStyle.removeProperty(DESKTOP_RESERVE_PROPERTY);
      }
    }
  };
  refreshGeometry();
  readyFrame = win.requestAnimationFrame(() => {
    readyFrame = win.requestAnimationFrame(() => {
      readyFrame = null;
      if (!disposed) {
        el.dataset.dockReady = 'true';
        signalStartupReady('shell', win);
      }
    });
  });
  return cleanup;
}
