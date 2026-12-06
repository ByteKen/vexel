import { isFibThreeClickKind } from './fib-presets';
import type { DrawingItem, DrawingKind, HandleId, ScreenPoint } from './drawing.types';
import type { HitResult, ProjectedDrawingCoords } from './drawing-geometry-utils';

const ARROW_SHAPE_KINDS = new Set<DrawingKind>([
  'arrow-marker', 'arrow-mark-up', 'arrow-mark-down', 'rotated-rectangle',
  'path', 'circle', 'ellipse', 'polyline', 'triangle', 'arc', 'curve', 'double-curve',
]);

export function isArrowOrShapeKind(kind: DrawingKind): boolean {
  return ARROW_SHAPE_KINDS.has(kind);
}

export function isPolyClickTool(kind: DrawingKind): boolean {
  return kind === 'path' || kind === 'polyline';
}

const THREE_CLICK_KINDS = new Set<DrawingKind>(['rotated-rectangle', 'ellipse', 'triangle', 'arc', 'curve', 'sector']);

export function fixedClickPointCount(kind: DrawingKind): number | null {
  if (THREE_CLICK_KINDS.has(kind) || isFibThreeClickKind(kind)) return 3;
  return kind === 'double-curve' ? 4 : null;
}

export function isMultiPointTool(kind: DrawingKind): boolean {
  return isPolyClickTool(kind) || fixedClickPointCount(kind) !== null;
}

export function parsePathHandleIndex(handle: HandleId): number | null {
  if (!handle.startsWith('pt:')) return null;
  const idx = Number.parseInt(handle.slice(3), 10);
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}

function dist(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distSeg(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInPolygon(p: ScreenPoint, poly: readonly ScreenPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x; const yi = poly[i].y;
    const xj = poly[j].x; const yj = poly[j].y;
    const intersects = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function computeRotatedRectCorners(a: ScreenPoint, b: ScreenPoint, c: ScreenPoint): [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) {
    const h = c.y - a.y;
    return [a, b, { x: b.x, y: b.y + h }, { x: a.x, y: a.y + h }];
  }
  const nx = -dy / len;
  const ny = dx / len;
  const proj = (c.x - a.x) * nx + (c.y - a.y) * ny;
  const ox = nx * proj;
  const oy = ny * proj;
  return [a, b, { x: b.x + ox, y: b.y + oy }, { x: a.x + ox, y: a.y + oy }];
}

export function computeEllipseParams(a: ScreenPoint, b: ScreenPoint, c?: ScreenPoint): {
  cx: number; cy: number; rx: number; ry: number; angle: number;
} {
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const rx = Math.max(1, len / 2);
  const angle = Math.atan2(dy, dx);
  if (!c || len < 1e-3) return { cx, cy, rx, ry: Math.max(1, c ? dist(c, { x: cx, y: cy }) : rx * 0.52), angle };
  const nx = -dy / len;
  const ny = dx / len;
  const ry = Math.max(2, Math.abs((c.x - cx) * nx + (c.y - cy) * ny));
  return { cx, cy, rx, ry, angle };
}

/** Control point so the quadratic Bezier passes through `through` at t = 0.5. */
export function arcControlPoint(p0: ScreenPoint, p1: ScreenPoint, through: ScreenPoint): ScreenPoint {
  return {
    x: 2 * through.x - 0.5 * (p0.x + p1.x),
    y: 2 * through.y - 0.5 * (p0.y + p1.y),
  };
}

export function defaultDoubleCurveControls(p0: ScreenPoint, p1: ScreenPoint): [ScreenPoint, ScreenPoint] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const amp = Math.min(80, Math.max(18, len * 0.28));
  return [
    { x: p0.x + dx * 0.33 + nx * amp, y: p0.y + dy * 0.33 + ny * amp },
    { x: p0.x + dx * 0.67 - nx * amp, y: p0.y + dy * 0.67 - ny * amp },
  ];
}

export function sampleQuadBezier(p0: ScreenPoint, ctrl: ScreenPoint, p1: ScreenPoint, steps = 28): ScreenPoint[] {
  const out: ScreenPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p1.x,
      y: u * u * p0.y + 2 * u * t * ctrl.y + t * t * p1.y,
    });
  }
  return out;
}

export function sampleCubicBezier(p0: ScreenPoint, c1: ScreenPoint, c2: ScreenPoint, p1: ScreenPoint, steps = 32): ScreenPoint[] {
  const out: ScreenPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const uu = u * u;
    const tt = t * t;
    out.push({
      x: uu * u * p0.x + 3 * uu * t * c1.x + 3 * u * tt * c2.x + tt * t * p1.x,
      y: uu * u * p0.y + 3 * uu * t * c1.y + 3 * u * tt * c2.y + tt * t * p1.y,
    });
  }
  return out;
}

function minDistPolyline(p: ScreenPoint, pts: readonly ScreenPoint[], closed = false): number {
  let min = Infinity;
  for (let i = 1; i < pts.length; i++) min = Math.min(min, distSeg(p, pts[i - 1], pts[i]));
  if (closed && pts.length > 2) min = Math.min(min, distSeg(p, pts[pts.length - 1], pts[0]));
  return min;
}

export function hitTestArrowOrShape(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  coords: ProjectedDrawingCoords,
  handleHitPx: number,
  lineHitPx: number,
): HitResult | null {
  const k = drawing.kind;
  const id = drawing.id;
  const { p1, p2, path } = coords;
  if (!p1) return null;

  if (k === 'arrow-mark-up' || k === 'arrow-mark-down') {
    const cy = k === 'arrow-mark-up' ? p1.y + 13 : p1.y - 13;
    return Math.abs(cursor.x - p1.x) <= 13 && Math.abs(cursor.y - cy) <= 16
      ? { drawingId: id, handle: 'body', distance: dist(cursor, { x: p1.x, y: cy }) }
      : null;
  }

  if (k === 'arrow-marker') {
    if (!p2) return null;
    if (dist(cursor, p1) <= handleHitPx) return { drawingId: id, handle: 'p1', distance: dist(cursor, p1) };
    if (dist(cursor, p2) <= handleHitPx) return { drawingId: id, handle: 'p2', distance: dist(cursor, p2) };
    const d = distSeg(cursor, p1, p2);
    return d <= lineHitPx + 5 ? { drawingId: id, handle: 'body', distance: d } : null;
  }

  if (k === 'circle') {
    if (!p2) return null;
    if (dist(cursor, p1) <= handleHitPx) return { drawingId: id, handle: 'p1', distance: dist(cursor, p1) };
    if (dist(cursor, p2) <= handleHitPx) return { drawingId: id, handle: 'p2', distance: dist(cursor, p2) };
    const r = dist(p1, p2);
    const dc = dist(cursor, p1);
    return dc <= r + lineHitPx ? { drawingId: id, handle: 'body', distance: Math.abs(dc - r) } : null;
  }

  if (!path || path.length < 2) return null;
  for (let i = 0; i < path.length; i++) {
    const hd = dist(cursor, path[i]);
    if (hd <= handleHitPx) return { drawingId: id, handle: `pt:${i}`, distance: hd };
  }

  if ((k === 'rotated-rectangle' || k === 'triangle') && path.length >= 3) {
    const poly = k === 'rotated-rectangle' ? computeRotatedRectCorners(path[0], path[1], path[2]) : path.slice(0, 3);
    const edge = minDistPolyline(cursor, poly, true);
    return edge <= lineHitPx || pointInPolygon(cursor, poly) ? { drawingId: id, handle: 'body', distance: Math.min(edge, 4) } : null;
  }

  if (k === 'ellipse') {
    const { cx, cy, rx, ry, angle } = computeEllipseParams(path[0], path[1], path[2]);
    const cos = Math.cos(-angle); const sin = Math.sin(-angle);
    const lx = (cursor.x - cx) * cos - (cursor.y - cy) * sin;
    const ly = (cursor.x - cx) * sin + (cursor.y - cy) * cos;
    const norm = (lx * lx) / ((rx + lineHitPx) ** 2) + (ly * ly) / ((ry + lineHitPx) ** 2);
    return norm <= 1 ? { drawingId: id, handle: 'body', distance: 4 } : null;
  }

  if (k === 'arc' && path.length >= 3) {
    const pts = sampleQuadBezier(path[0], arcControlPoint(path[0], path[1], path[2]), path[1]);
    const d = Math.min(minDistPolyline(cursor, pts), distSeg(cursor, path[0], path[1]));
    return d <= lineHitPx || pointInPolygon(cursor, pts) ? { drawingId: id, handle: 'body', distance: Math.min(d, 4) } : null;
  }

  if (k === 'curve' && path.length >= 3) {
    const d = minDistPolyline(cursor, sampleQuadBezier(path[0], path[2], path[1]));
    return d <= lineHitPx + 1 ? { drawingId: id, handle: 'body', distance: d } : null;
  }

  if (k === 'double-curve') {
    const [fc1, fc2] = defaultDoubleCurveControls(path[0], path[1]);
    const c1 = path[2] ?? fc1;
    const c2 = path[3] ?? fc2;
    const d = minDistPolyline(cursor, sampleCubicBezier(path[0], c1, c2, path[1]));
    return d <= lineHitPx + 1 ? { drawingId: id, handle: 'body', distance: d } : null;
  }

  const closed = k === 'polyline' && Boolean(drawing.closed) && path.length >= 3;
  const d = minDistPolyline(cursor, path, closed);
  if (d <= lineHitPx + 1 || (closed && pointInPolygon(cursor, path))) {
    return { drawingId: id, handle: 'body', distance: Math.min(d, 4) };
  }
  return null;
}
