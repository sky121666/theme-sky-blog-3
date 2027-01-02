import { TOUCH_DOCK_QUERY, applyDockAppearance, calculateDockGeometry, readDockSettings, solveGaussianDockFast } from './dock-geometry.js';
import { signalStartupReady } from '../../../../shared/startup-signals.js';
const DOCK_RUNTIME_SYNC_EVENT = 'theme:dock-settings-change';
const DESKTOP_RESERVE_PROPERTY = '--desktop-dock-reserve';
function pixels(value, fallback = 0) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
export function mountDock(component, hoverGroup) {
  const dockBar = component.$refs.dockBar;
  if (!dockBar)
    return;
  const el = component.$el;
  const glass = el.querySelector?.('.dock-glass');
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  const rootStyle = doc.documentElement.style;
  const previousReserve = rootStyle.getPropertyValue(DESKTOP_RESERVE_PROPERTY);
  const previousReservePriority = rootStyle.getPropertyPriority(DESKTOP_RESERVE_PROPERTY);
  const touchDock = win.matchMedia?.(TOUCH_DOCK_QUERY);
  const motionPreference = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  let disposed = false;
  let animationFrame = null;
  let pendingX = null;
  let geometryFrame = null;
  let readyFrame = null;
  let lastPublishedReserve = null;
  let fitScale = 1;
  let restWidth = 0;
  let spreadLimit = 0;
  let focusedIcon = null;
  const watchedImages = new WeakSet();
  el.dataset.dockReady = 'false';
  const getCandidateIcons = () => Array.from(dockBar.querySelectorAll('.dock-icon')).filter((icon) => !icon.hidden
    && !(icon.classList.contains('dock-settings-icon') && el.dataset.settingsEnabled === 'false')
    && icon.style.display !== 'none');
  const getIcons = () => getCandidateIcons().filter((icon) => win.getComputedStyle(icon).display !== 'none');
  const getSeparators = () => Array.from(dockBar.querySelectorAll('.dock-separator'));
  const itemSignature = () => `${getCandidateIcons().length}:${getSeparators().length}`;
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
    getCandidateIcons().forEach((icon) => {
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
    const nextSettings = readDockSettings(el.dataset, { reduceMotion: motionPreference?.matches, touch: touchDock?.matches });
    applyDockAppearance(el, nextSettings);
    return nextSettings;
  };
  let settings = applySettings();
  let cachedIcons = [];
  let restCenters = new Float64Array(0);
  let scalesBuf = new Float64Array(0);
  let shiftsBuf = new Float64Array(0);
  let liftsBuf = new Float64Array(0);
  let pointerActive = false;
  let hoverIndex = -1;
  let lastX = null;
  let hoverCenter = 0;
  let openTimer = null;
  let visibleIcon = null;
  let tooltip = null;
  let labelAnimation = null;
  let slideDistance = 0;
  // Counter the icon's zoom on the label alone. The slide stays in Dock pixels.
  const sizeLabel = () => {
    if (tooltip)
      tooltip.style.scale = hoverIndex >= 0 && scalesBuf[hoverIndex] > 1
        ? (1 / scalesBuf[hoverIndex]).toFixed(5) : '';
  };
  const setLabel = (icon, offset = 0, entering = false) => {
    labelAnimation?.cancel();
    labelAnimation = null;
    visibleIcon?.classList.remove('dock-tooltip-visible');
    if (tooltip)
      tooltip.style.scale = '';
    tooltip = icon?.querySelector?.('.dock-tooltip');
    sizeLabel();
    visibleIcon = icon;
    if (!icon)
      return;
    icon.classList.add('dock-tooltip-visible');
    if (motionPreference?.matches || (!offset && !entering))
      return;
    slideDistance = offset;
    const from = entering
      ? { opacity: 0, transform: 'translateX(-50%) translateY(4px) scale(0.94)' }
      : { opacity: 1, transform: `translateX(calc(-50% + ${offset}px))` };
    labelAnimation = tooltip?.animate?.([from, { opacity: 1, transform: 'translateX(-50%)' }], {
      duration: 110, easing: 'cubic-bezier(0.25, 1, 0.5, 1)'
    });
  };
  const clearHover = () => {
    if (openTimer !== null) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    if (hoverIndex >= 0 && visibleIcon) {
      hoverGroup.notifyClosed();
      setLabel(null);
    }
    hoverIndex = -1;
  };
  const stopPointer = () => {
    pointerActive = false;
    clearHover();
  };
  const openHover = (offset = 0, entering = false) => {
    hoverGroup.notifyOpened();
    setLabel(cachedIcons[hoverIndex], offset, entering);
  };
  const updateHover = (index, invFit) => {
    if (index < 0) {
      clearHover();
      return;
    }
    const previousCenter = hoverCenter;
    hoverCenter = restCenters[index] * invFit + shiftsBuf[index];
    if (index === hoverIndex) {
      if (visibleIcon)
        sizeLabel();
      else if (openTimer === null)
        openHover(0, true);
      return;
    }
    let offset = 0;
    if (visibleIcon && Math.abs(index - hoverIndex) === 1 && !motionPreference?.matches) {
      // On a reversal, start at the in-flight position without reading layout.
      const progress = labelAnimation?.effect?.getComputedTiming().progress ?? 1;
      const distance = previousCenter - hoverCenter + slideDistance * (1 - progress);
      if (Math.abs(distance) <= (settings.baseSize + settings.iconGap) * settings.maxScale + 16)
        offset = distance;
    }
    clearHover();
    hoverIndex = index;
    const delay = hoverGroup.resolveDelay();
    if (!delay) {
      openHover(offset);
      return;
    }
    openTimer = setTimeout(() => {
      openTimer = null;
      // A queued move must resolve its actual target before the old one can open.
      if (animationFrame === null)
        openHover(0, true);
    }, delay);
  };
  const ensureBuffers = (count) => {
    if (restCenters.length === count)
      return;
    restCenters = new Float64Array(count);
    scalesBuf = new Float64Array(count);
    shiftsBuf = new Float64Array(count);
    liftsBuf = new Float64Array(count);
  };
  const cacheRestCenters = (icons = null) => {
    cachedIcons = icons ?? getIcons();
    ensureBuffers(cachedIcons.length);
    const sizePx = `${settings.baseSize}px`;
    const restTransform = 'translate3d(0px, 0px, 0) scale(1)';
    for (let i = 0; i < cachedIcons.length; i += 1) {
      const icon = cachedIcons[i];
      if (icon.style.width !== sizePx) icon.style.width = sizePx;
      if (icon.style.height !== sizePx) icon.style.height = sizePx;
      if (icon.style.transform !== restTransform) icon.style.transform = restTransform;
    }
    for (let i = 0; i < cachedIcons.length; i += 1) {
      const rect = cachedIcons[i].getBoundingClientRect();
      restCenters[i] = rect.left + rect.width / 2;
    }
  };
  const resetIcons = () => {
    lastX = null;
    glass?.classList.add('dock-animating');
    glass?.style.removeProperty('--dock-stretch');
    const icons = cachedIcons.length ? cachedIcons : getIcons();
    icons.forEach((icon) => {
      icon.classList.add('dock-animating');
      icon.style.width = icon.style.height = `${settings.baseSize}px`;
      icon.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
      icon.style.zIndex = '';
    });
  };
  const syncGeometry = () => {
    // Batch all style/geometry reads before mutating :root custom properties.
    const separatorWidths = getSeparators().map((separator) => {
      const style = win.getComputedStyle(separator);
      return pixels(style.width) + pixels(style.marginLeft) + pixels(style.marginRight);
    });
    const icons = getIcons();
    const bottomInset = pixels(win.getComputedStyle(el).bottom, 12);
    const geometry = calculateDockGeometry(settings, {
      viewportWidth: win.innerWidth,
      iconCount: icons.length, separatorWidths, bottomInset
    });
    fitScale = geometry.fitScale;
    restWidth = geometry.naturalWidth;
    spreadLimit = Math.max(0, (win.innerWidth - 16) / fitScale - restWidth);
    const currentFitScale = el.style.getPropertyValue('--dock-fit-scale');
    if (currentFitScale === '' || Number(currentFitScale) !== fitScale) {
      el.style.setProperty('--dock-fit-scale', fitScale);
    }
    cacheRestCenters(icons);
    const reserve = `${Math.ceil(geometry.desktopReserve)}px`;
    if (rootStyle.getPropertyValue(DESKTOP_RESERVE_PROPERTY) !== reserve) {
      rootStyle.setProperty(DESKTOP_RESERVE_PROPERTY, reserve);
    }
    lastPublishedReserve = reserve;
    if (focusedIcon && !cachedIcons.includes(focusedIcon)) {
      focusedIcon = null;
      setLabel(null);
    }
  };
  const cancelFrame = () => {
    pendingX = null;
    if (animationFrame !== null)
      win.cancelAnimationFrame(animationFrame);
    animationFrame = null;
  };
  const queueGeometry = () => {
    if (disposed || geometryFrame !== null)
      return;
    geometryFrame = win.requestAnimationFrame(() => { geometryFrame = null; syncGeometry(); });
  };
  const updateDock = (mouseX) => {
    const { baseSize, range, maxScale, maxLift, showLabels, enableMagnification } = settings;
    const count = cachedIcons.length;
    if (count === 0)
      return;
    const invFit = fitScale > 0 ? 1 / fitScale : 1;
    const sigma = Math.max(1, range * 0.42);
    const scaleSpan = enableMagnification ? Math.max(0, maxScale - 1) : 0;
    const nearestIndex = solveGaussianDockFast(mouseX, restCenters, invFit, baseSize, range, -0.5 / (sigma * sigma), scaleSpan, scaleSpan > 0 ? maxLift / scaleSpan : 0, scalesBuf, shiftsBuf, liftsBuf);
    // The first outside edge travels by half the total Gaussian expansion.
    // Scale the slab without resizing the refraction map or the layout box.
    const spread = baseSize * (scalesBuf[0] - 1) - 2 * shiftsBuf[0];
    if (spread > spreadLimit) {
      const ratio = spreadLimit / spread;
      for (let i = 0; i < count; i += 1) {
        scalesBuf[i] = 1 + (scalesBuf[i] - 1) * ratio;
        shiftsBuf[i] *= ratio;
        liftsBuf[i] *= ratio;
      }
    }
    if (mouseX !== lastX) {
      const enteringHover = lastX === null;
      if (glass && scaleSpan > 0) {
        if (enteringHover)
          glass.classList.remove('dock-animating');
        glass.style.setProperty('--dock-stretch', (1 + Math.min(spread, spreadLimit) / restWidth).toFixed(5));
      }
      lastX = mouseX;
      for (let i = 0; i < count; i += 1) {
        const icon = cachedIcons[i];
        const scale = scalesBuf[i];
        const shift = shiftsBuf[i];
        const lift = liftsBuf[i];
        if (enteringHover)
          icon.classList.remove('dock-animating');
        const nextTransform = `translate3d(${shift.toFixed(2)}px, -${lift.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        if (icon.style.transform !== nextTransform)
          icon.style.transform = nextTransform;
        const nextZ = String(10 + Math.round(scale * 10));
        if (icon.style.zIndex !== nextZ)
          icon.style.zIndex = nextZ;
      }
    }
    const nearestDist = nearestIndex >= 0 ? Math.abs(mouseX - restCenters[nearestIndex]) * invFit : Infinity;
    if (showLabels && pointerActive)
      updateHover(nearestDist < range * 0.65 ? nearestIndex : -1, invFit);
  };
  const collapse = () => { cancelFrame(); stopPointer(); resetIcons(); };
  const resetLabels = (focus = null) => {
    stopPointer();
    focusedIcon = focus;
    setLabel(null);
    hoverGroup.reset();
  };
  const hideDock = () => { cancelFrame(); resetLabels(); resetIcons(); };
  el.addEventListener(win.PointerEvent ? 'pointermove' : 'mousemove', (event) => {
    if ((event.pointerType && event.pointerType !== 'mouse') || event.sourceCapabilities?.firesTouchEvents)
      return;
    if (focusedIcon) {
      focusedIcon = null;
      setLabel(null);
    }
    pointerActive = true;
    pendingX = event.clientX;
    if (animationFrame === null)
      animationFrame = win.requestAnimationFrame(() => { animationFrame = null; updateDock(pendingX); });
  }, { signal });
  el.addEventListener(win.PointerEvent ? 'pointerleave' : 'mouseleave', collapse, { signal });
  el.addEventListener('pointercancel', collapse, { signal });
  const refreshGeometry = () => { collapse(); queueGeometry(); };
  win.addEventListener('blur', hideDock, { signal });
  win.addEventListener('pagehide', hideDock, { signal });
  // Keep the magnified icon in place until the window has measured its origin.
  el.addEventListener('click', () => resetLabels(), { signal, capture: true });
  if (win.PointerEvent) {
    el.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse')
        hideDock();
    }, { signal });
  }
  else {
    el.addEventListener('touchstart', hideDock, { signal, passive: true });
  }
  el.addEventListener('focusin', (event) => {
    const icon = getIcons().find((candidate) => candidate === event.target || candidate.contains?.(event.target));
    if (!icon || event.target.matches?.(':focus-visible') === false)
      return;
    collapse();
    focusedIcon = icon;
    if (settings.showLabels)
      setLabel(icon);
  }, { signal });
  el.addEventListener('focusout', (event) => {
    if (event.target !== focusedIcon && !focusedIcon?.contains?.(event.target))
      return;
    setLabel(null);
    focusedIcon = null;
  }, { signal });
  const refreshSettings = () => {
    if (disposed)
      return;
    settings = applySettings();
    if (!settings.showLabels)
      resetLabels(focusedIcon);
    else if (focusedIcon)
      setLabel(focusedIcon);
    signature = itemSignature();
    refreshGeometry();
  };
  el.addEventListener(DOCK_RUNTIME_SYNC_EVENT, refreshSettings, { signal });
  win.addEventListener('resize', refreshGeometry, { signal });
  touchDock?.addEventListener('change', refreshSettings, { signal });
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
    glass?.style.removeProperty('--dock-stretch');
    glass?.classList.remove('dock-animating');
    resetLabels();
    cancelFrame();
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
  queueGeometry();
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
