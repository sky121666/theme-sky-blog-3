export type OverlayPlacement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';
export interface AnchorTriggerRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right?: number;
  bottom?: number;
}
export interface AnchorOptions {
  triggerRect: AnchorTriggerRect;
  floatingSize: {
    width: number;
    height: number;
  };
  viewport: {
    width: number;
    height: number;
  };
  preferredPlacement?: OverlayPlacement;
  offsetPx?: number;
  marginPx?: number;
}
export interface AnchoredPosition {
  x: number;
  y: number;
  placement: OverlayPlacement;
  transformOrigin: '0% 0%' | '100% 0%' | '0% 100%' | '100% 100%';
}
const ORIGIN_BY_PLACEMENT: Readonly<Record<OverlayPlacement, AnchoredPosition['transformOrigin']>> = Object.freeze({
  'bottom-start': '0% 0%', 'bottom-end': '100% 0%', 'top-start': '0% 100%',
  'top-end': '100% 100%'
});
export function computeAnchoredPosition(opts: AnchorOptions): AnchoredPosition {
  const { triggerRect, floatingSize, viewport, preferredPlacement = 'bottom-start', offsetPx = 6, marginPx = 8 } = opts;
  const right = triggerRect.right ?? triggerRect.left + triggerRect.width;
  const bottom = triggerRect.bottom ?? triggerRect.top + triggerRect.height;
  let vertical: 'bottom' | 'top' = preferredPlacement.startsWith('top') ? 'top' : 'bottom';
  let horizontal: 'start' | 'end' = preferredPlacement.endsWith('end') ? 'end' : 'start';
  const spaceBelow = viewport.height - bottom - offsetPx - marginPx;
  const spaceAbove = triggerRect.top - offsetPx - marginPx;
  if (vertical === 'bottom' && floatingSize.height > spaceBelow && spaceAbove > spaceBelow) {
    vertical = 'top';
  }
  else if (vertical === 'top' && floatingSize.height > spaceAbove && spaceBelow > spaceAbove) {
    vertical = 'bottom';
  }
  const spaceRightFromLeft = viewport.width - triggerRect.left - marginPx;
  const spaceLeftFromRight = right - marginPx;
  if (horizontal === 'start' && floatingSize.width > spaceRightFromLeft && spaceLeftFromRight >= floatingSize.width) {
    horizontal = 'end';
  }
  else if (horizontal === 'end' && floatingSize.width > spaceLeftFromRight && spaceRightFromLeft >= floatingSize.width) {
    horizontal = 'start';
  }
  const placement = `${vertical}-${horizontal}` as OverlayPlacement;
  const rawX = horizontal === 'start' ? triggerRect.left : right - floatingSize.width;
  const rawY = vertical === 'bottom' ? bottom + offsetPx : triggerRect.top - offsetPx - floatingSize.height;
  const maxX = Math.max(marginPx, viewport.width - floatingSize.width - marginPx);
  const maxY = Math.max(marginPx, viewport.height - floatingSize.height - marginPx);
  return {
    x: Math.min(maxX, Math.max(marginPx, Math.round(rawX))), y: Math.min(maxY, Math.max(marginPx, Math.round(rawY))), placement, transformOrigin: ORIGIN_BY_PLACEMENT[placement]
  };
}
