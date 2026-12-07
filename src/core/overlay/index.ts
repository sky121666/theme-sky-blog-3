import { isPointerInsideSafeTriangle, type Point2D, type RectBounds } from './safe-polygon.ts';
export { isPointerInsideSafeTriangle, type Point2D, type RectBounds } from './safe-polygon.ts';
export { computeAnchoredPosition, type AnchoredPosition, type AnchorOptions, type AnchorTriggerRect, type OverlayPlacement } from './positioning.ts';
export { createHoverDelayGroup, type HoverDelayGroup, type HoverDelayGroupOptions } from './hover-group.ts';
export { applyPopoverStagger, createOverlayStack, globalOverlayStack, openOverlay, type FocusableLike, type OverlayConfig, type OverlayHandle, type OverlayStack } from './stack.ts';
export interface RoamingMenuController {
  openRoot(menuId: string): void;
  hoverRoot(menuId: string): boolean;
  closeAll(): void;
  isArmed(): boolean;
  getActiveRoot(): string | null;
  openSubmenu(submenuId: string, rect: RectBounds, pointer: Point2D, timestampMs?: number): void;
  tryHoverSiblingSubmenu(nextSubmenuId: string, pointer: Point2D, timestampMs?: number): boolean;
  getActiveSubmenu(): string | null;
}
export function createRoamingMenuController(options?: {
  graceMs?: number;
}): RoamingMenuController {
  const graceMs = options?.graceMs ?? 180;
  let activeRoot: string | null = null;
  let activeSubmenu: string | null = null;
  let submenuRect: RectBounds | null = null;
  let lastSubmenuAnchor: Point2D | null = null;
  let lastSubmenuOpenedAt = 0;
  return {
    openRoot(menuId) { activeRoot = menuId; activeSubmenu = null; submenuRect = null; lastSubmenuAnchor = null; },
    hoverRoot(menuId) {
      if (!activeRoot)
        return false;
      if (activeRoot !== menuId) {
        activeRoot = menuId;
        activeSubmenu = null;
        submenuRect = null;
        lastSubmenuAnchor = null;
      }
      return true;
    }, closeAll() { activeRoot = null; activeSubmenu = null; submenuRect = null; lastSubmenuAnchor = null; }, isArmed() { return activeRoot !== null; }, getActiveRoot() { return activeRoot; },
    openSubmenu(submenuId, rect, pointer, timestampMs = Date.now()) { activeSubmenu = submenuId; submenuRect = rect; lastSubmenuAnchor = pointer; lastSubmenuOpenedAt = timestampMs; },
    tryHoverSiblingSubmenu(nextSubmenuId, pointer, timestampMs = Date.now()) {
      if (activeSubmenu && activeSubmenu !== nextSubmenuId && submenuRect && lastSubmenuAnchor && isPointerInsideSafeTriangle(lastSubmenuAnchor, pointer, submenuRect, timestampMs - lastSubmenuOpenedAt, graceMs)) {
        return false;
      }
      activeSubmenu = nextSubmenuId;
      lastSubmenuAnchor = pointer;
      lastSubmenuOpenedAt = timestampMs;
      return true;
    }, getActiveSubmenu() { return activeSubmenu; }
  };
}
