export interface Point2D {
  x: number;
  y: number;
}
export interface RectBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
function cross(a: Point2D, b: Point2D, c: Point2D): number { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
function pointInTriangle(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const d1 = cross(p, a, b);
  const d2 = cross(p, b, c);
  const d3 = cross(p, c, a);
  const hasNeg = d1 < -1e-6 || d2 < -1e-6 || d3 < -1e-6;
  const hasPos = d1 > 1e-6 || d2 > 1e-6 || d3 > 1e-6;
  return !(hasNeg && hasPos);
}
export function isPointerInsideSafeTriangle(prev: Point2D, curr: Point2D, submenuRect: RectBounds, elapsedMs: number, graceMs = 180): boolean {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > graceMs) {
    return false;
  }
  const pad = 6;
  const opensRight = submenuRect.left >= prev.x;
  if (opensRight) {
    if (curr.x <= prev.x + 1)
      return false;
    const topCorner: Point2D = { x: submenuRect.left, y: submenuRect.top - pad };
    const bottomCorner: Point2D = { x: submenuRect.left, y: submenuRect.bottom + pad };
    return pointInTriangle(curr, prev, topCorner, bottomCorner);
  }
  if (curr.x >= prev.x - 1)
    return false;
  const topCorner: Point2D = { x: submenuRect.right, y: submenuRect.top - pad };
  const bottomCorner: Point2D = { x: submenuRect.right, y: submenuRect.bottom + pad };
  return pointInTriangle(curr, prev, topCorner, bottomCorner);
}
