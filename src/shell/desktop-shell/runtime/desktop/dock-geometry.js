function finiteNumber(value, fallback) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }
function settingNumber(value, fallback, minimum, maximum, integer = true) {
  const parsed = integer ? Number.parseInt(value, 10) : Number.parseFloat(value);
  return clamp(Number.isFinite(parsed) && parsed !== 0 ? parsed : fallback, minimum, maximum);
}
export const TOUCH_DOCK_QUERY = '(hover: none) and (pointer: coarse) and (max-width: 640px)';
export function readDockSettings(dataset = {}, { reduceMotion = false, touch = false } = {}) {
  const ds = dataset || {};
  const enableMagnification = ds.magnification !== 'false' && !reduceMotion && !touch;
  const baseSize = settingNumber(ds.dockIconSize, 48, touch ? 44 : 36, 64);
  const iconGap = settingNumber(ds.dockIconGap, 4, 2, touch ? 4 : 12);
  const dockPadding = settingNumber(ds.dockPadding, 6, 4, touch ? 8 : 16);
  const magScale = settingNumber(ds.dockMagScale, 1.4, 1, 2, false);
  const glassBlur = settingNumber(ds.dockGlassBlur, 60, 20, 100);
  const glassOpacity = settingNumber(ds.dockGlassOpacity, 28, 10, 80);
  const maxSize = enableMagnification ? Math.round(baseSize * magScale) : baseSize;
  const maxLift = maxSize > baseSize ? Math.round(baseSize * 0.10) : 0;
  const glassHeight = baseSize + dockPadding * 2;
  return {
    enableMagnification,
    showLabels: ds.showLabels === 'true', baseSize, iconGap, dockPadding, glassBlur, glassOpacity, range: Math.round(baseSize * 2.9), maxLift, maxScale: maxSize / baseSize, glassHeight,
    barHeight: glassHeight + (enableMagnification ? Math.max(14, maxLift + 8) : 0)
  };
}
export function calculateDockGeometry(settings, { viewportWidth, iconCount, separatorWidths = [], bottomInset = 12 } = {}) {
  const { baseSize, iconGap, dockPadding, maxScale, maxLift, glassHeight } = settings;
  const count = Math.max(0, Math.floor(finiteNumber(iconCount, 0)));
  const widths = Array.isArray(separatorWidths)
    ? separatorWidths.map((width) => Math.max(0, finiteNumber(width, 0)))
    : [];
  const itemCount = count + widths.length;
  const naturalWidth = count * baseSize + widths.reduce((sum, width) => sum + width, 0)
    + iconGap * Math.max(0, itemCount - 1) + 2 * dockPadding;
  const magnificationHeadroom = settings.enableMagnification
    ? baseSize * (maxScale - 1) * 2 + 16
    : 0;
  const availableWidth = Math.max(1, finiteNumber(viewportWidth, 0) - 16);
  const fitScale = Math.min(1, availableWidth / (naturalWidth + magnificationHeadroom));
  const overhang = maxScale > 1
    ? Math.max(0, Math.round(baseSize * maxScale) + maxLift - baseSize - dockPadding)
    : 0;
  const desktopReserve = Math.max(0, finiteNumber(bottomInset, 12))
    + fitScale * glassHeight + Math.max(24, fitScale * overhang + 8);
  return { naturalWidth, fitScale, desktopReserve };
}
export function applyDockAppearance(element, settings) {
  element.style.setProperty('--dock-icon-size', `${settings.baseSize}px`);
  element.style.setProperty('--dock-gap', `${settings.iconGap}px`);
  element.style.setProperty('--dock-padding', `${settings.dockPadding}px`);
  element.style.setProperty('--dock-glass-height', `${settings.glassHeight}px`);
  element.style.setProperty('--dock-bar-height', `${settings.barHeight}px`);
  element.style.setProperty('--dock-blur', `${settings.glassBlur / 5}px`);
  element.style.setProperty('--dock-opacity', `${settings.glassOpacity / 100}`);
  element.style.setProperty('--dock-icon-radius', `${Math.round(settings.baseSize * 0.25)}px`);
  element.querySelectorAll('.dock-tooltip').forEach((tooltip) => {
    tooltip.hidden = !settings.showLabels; if (settings.showLabels)
      tooltip.style.removeProperty('display');
  });
}
export function solveGaussianDockFast(mouseX, restCenters, invFit, baseSize, range, negHalfInvSigmaSq, scaleSpan, liftFactor, outScales, outShifts, outLifts) {
  const n = restCenters.length;
  let totalExtra = 0;
  let nearestIndex = -1;
  let nearestDistance = Infinity;
  for (let i = 0; i < n; i += 1) {
    const diff = mouseX - restCenters[i];
    const distance = (diff < 0 ? -diff : diff) * invFit;
    const scale = scaleSpan > 0 && distance < range ? 1 + scaleSpan * Math.exp(distance * distance * negHalfInvSigmaSq) : 1;
    outScales[i] = scale;
    const s1 = scale - 1;
    outLifts[i] = s1 * liftFactor;
    totalExtra += baseSize * s1;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = i;
    }
  }
  let leftExtra = 0;
  const halfTotal = 0.5 * totalExtra;
  for (let i = 0; i < n; i += 1) {
    const extra = baseSize * (outScales[i] - 1);
    outShifts[i] = leftExtra + 0.5 * extra - halfTotal;
    leftExtra += extra;
  }
  return nearestIndex;
}
export function computeGaussianDockFrame({ mouseX, restCenters, fitScale = 1, baseSize = 48, range = 140, maxScale = 1.4, maxLift = 5, outScales, outShifts, outLifts }) {
  const invFit = fitScale > 0 ? 1 / fitScale : 1;
  const sigma = Math.max(1, range * 0.42);
  const negHalfInvSigmaSq = -0.5 / (sigma * sigma);
  const scaleSpan = Math.max(0, maxScale - 1);
  const liftFactor = scaleSpan > 0 ? maxLift / scaleSpan : 0;
  const index = solveGaussianDockFast(mouseX, restCenters, invFit, baseSize, range, negHalfInvSigmaSq, scaleSpan, liftFactor, outScales, outShifts, outLifts);
  const distance = index >= 0 ? Math.abs(mouseX - restCenters[index]) * invFit : Infinity;
  return { index, distance };
}
