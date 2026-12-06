import { isFibThreeClickKind, resolveFibConfig } from './fib-presets';
import type { DrawingItem, ScreenPoint } from './drawing.types';
import type { HitResult, ProjectedDrawingCoords } from './drawing-geometry-utils';
import type { FibLabelFormat } from './fib.types';

const PHI = (1 + Math.sqrt(5)) / 2;
const SPIRAL_K = (2 * Math.log(PHI)) / Math.PI;

export function computeFibRetracementPrice(p1Price: number, p2Price: number, ratio: number, reverse = false): number {
  const r = reverse ? 1 - ratio : ratio;
  return p2Price - (p2Price - p1Price) * r;
}

export function computeFibExtensionPrice(a: number, b: number, c: number, ratio: number, reverse = false): number {
  const leg = b - a;
  return reverse ? c - leg * ratio : c + leg * ratio;
}

export function formatFibRatioLabel(ratio: number, format: FibLabelFormat): string {
  if (format === 'none') return '';
  return format === 'percent' ? `${Number((ratio * 100).toFixed(2))}%` : `${Number(ratio.toFixed(3))}`;
}

const GANN_LABELS: ReadonlyArray<[number, string]> = [
  [0.125, '1/8'], [0.25, '1/4'], [0.333, '1/3'], [0.5, '1/2'],
  [1, '1/1'], [2, '2/1'], [3, '3/1'], [4, '4/1'], [8, '8/1'],
];

export function formatGannFanRatio(ratio: number): string {
  const match = GANN_LABELS.find(([val]) => Math.abs(ratio - val) < 0.015);
  return match ? match[1] : `${Number(ratio.toFixed(3))}`;
}

/** Projects a ray from `origin` through `target` far past viewport bounds for clean clipping. */
export function rayFarPoint(origin: ScreenPoint, target: ScreenPoint, span: number): ScreenPoint {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return target;
  const scale = Math.max(span * 2.5, 4000) / len;
  return { x: origin.x + dx * scale, y: origin.y + dy * scale };
}

/** Pixel-locked 1:1 square corner preserving drag quadrant from `a` toward `b`. */
export function computeFixedSquareCorner(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const side = Math.max(12, Math.abs(dx), Math.abs(dy));
  return { x: a.x + (dx >= 0 ? side : -side), y: a.y + (dy >= 0 ? side : -side) };
}

/** Samples a golden logarithmic spiral anchored at `origin` passing near `anchor` at theta = 0. */
export function computeGoldenSpiralPoints(origin: ScreenPoint, anchor: ScreenPoint, turns = 3.25, steps = 180): ScreenPoint[] {
  const dx = anchor.x - origin.x; const dy = anchor.y - origin.y;
  const baseAngle = Math.atan2(dy, dx);
  const r0 = Math.max(4, Math.hypot(dx, dy) * 0.14);
  const maxTheta = turns * Math.PI * 2;
  const out: ScreenPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * maxTheta;
    const r = r0 * Math.exp(SPIRAL_K * theta);
    if (r > 6000) break;
    out.push({ x: origin.x + Math.cos(baseAngle + theta) * r, y: origin.y + Math.sin(baseAngle + theta) * r });
  }
  return out;
}

export function resolveFibSpanX(xA: number, xB: number, canvasWidth: number, extendMode: 'none' | 'left' | 'right' | 'both', minWidth = 16): { left: number; right: number } {
  const lo = Math.min(xA, xB);
  const hi = Math.max(lo + minWidth, Math.max(xA, xB));
  return { left: extendMode === 'left' || extendMode === 'both' ? 0 : lo, right: extendMode === 'right' || extendMode === 'both' ? canvasWidth : hi };
}

function dist(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distSeg(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function lineEndpoints(a: ScreenPoint, b: ScreenPoint, span: number, left: boolean, right: boolean): [ScreenPoint, ScreenPoint] {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return [a, b];
  const s = Math.max(span * 2.5, 4000) / len;
  return [
    left ? { x: a.x - dx * s, y: a.y - dy * s } : a,
    right ? { x: b.x + dx * s, y: b.y + dy * s } : b,
  ];
}

export function hitTestFibOrGann(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  coords: ProjectedDrawingCoords,
  handleHitPx: number,
  lineHitPx: number,
): HitResult | null {
  const { id, kind: k } = drawing;
  const { p1, p2, path, canvasWidth, canvasHeight = 900 } = coords;
  const cfg = resolveFibConfig(drawing);
  const enabled = cfg.levels.filter((l) => l.enabled);
  const span = Math.max(canvasWidth, canvasHeight);

  if (isFibThreeClickKind(k)) {
    if (!path || path.length < 2) return null;
    for (let i = 0; i < path.length; i++) {
      const hd = dist(cursor, path[i]);
      if (hd <= handleHitPx) return { drawingId: id, handle: `pt:${i}`, distance: hd };
    }
    const [a, b, c = b] = path;
    if (k === 'fib-extension') {
      const { left, right } = resolveFibSpanX(c.x, Math.max(b.x, c.x + Math.max(90, Math.abs(b.x - a.x))), canvasWidth, cfg.extendMode);
      if (distSeg(cursor, a, b) <= lineHitPx || distSeg(cursor, b, c) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
      if (cursor.x >= left - 4 && cursor.x <= right + 4) {
        const legY = b.y - a.y;
        for (const l of enabled) {
          const ly = cfg.reverse ? c.y - legY * l.ratio : c.y + legY * l.ratio;
          if (Math.abs(cursor.y - ly) <= lineHitPx) return { drawingId: id, handle: 'body', distance: Math.abs(cursor.y - ly) };
        }
      }
      return null;
    }
    if (k === 'fib-channel') {
      const ox = c.x - a.x; const oy = c.y - a.y;
      const extL = cfg.extendMode === 'left' || cfg.extendMode === 'both';
      const extR = cfg.extendMode === 'right' || cfg.extendMode === 'both';
      for (const l of enabled) {
        const r = cfg.reverse ? 1 - l.ratio : l.ratio;
        const [s, e] = lineEndpoints({ x: a.x + ox * r, y: a.y + oy * r }, { x: b.x + ox * r, y: b.y + oy * r }, span, extL, extR);
        const d = distSeg(cursor, s, e);
        if (d <= lineHitPx) return { drawingId: id, handle: 'body', distance: d };
      }
      return null;
    }
    if (k === 'fib-trend-time') {
      const dx = b.x - a.x;
      if (distSeg(cursor, a, b) <= lineHitPx || distSeg(cursor, b, c) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
      for (const l of enabled) {
        const vx = c.x + dx * (cfg.reverse ? -l.ratio : l.ratio);
        if (Math.abs(cursor.x - vx) <= lineHitPx) return { drawingId: id, handle: 'body', distance: Math.abs(cursor.x - vx) };
      }
      return null;
    }
    if (k === 'fib-wedge') {
      if (distSeg(cursor, a, b) <= lineHitPx || distSeg(cursor, a, c) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
      const rad = Math.max(dist(a, b), dist(a, c));
      const dc = dist(cursor, a);
      for (const l of enabled) {
        if (Math.abs(dc - rad * Math.abs(l.ratio)) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 4 };
      }
      return null;
    }
    // pitchfan
    const mid = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    if (distSeg(cursor, b, c) <= lineHitPx || distSeg(cursor, a, rayFarPoint(a, mid, span)) <= lineHitPx) {
      return { drawingId: id, handle: 'body', distance: 3 };
    }
    const hx = (b.x - c.x) / 2; const hy = (b.y - c.y) / 2;
    for (const l of enabled) {
      const d1 = distSeg(cursor, a, rayFarPoint(a, { x: mid.x + hx * l.ratio, y: mid.y + hy * l.ratio }, span));
      const d2 = distSeg(cursor, a, rayFarPoint(a, { x: mid.x - hx * l.ratio, y: mid.y - hy * l.ratio }, span));
      if (Math.min(d1, d2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: Math.min(d1, d2) };
    }
    return null;
  }

  if (!p1 || !p2) return null;
  if (dist(cursor, p1) <= handleHitPx) return { drawingId: id, handle: 'p1', distance: dist(cursor, p1) };
  if (dist(cursor, p2) <= handleHitPx) return { drawingId: id, handle: 'p2', distance: dist(cursor, p2) };

  if (k === 'fib') {
    const { left, right } = resolveFibSpanX(p1.x, p2.x, canvasWidth, cfg.extendMode);
    if (cfg.showTrendLine && distSeg(cursor, p1, p2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    if (cursor.x < left - 4 || cursor.x > right + 4) return null;
    const ys = enabled.map((l) => p2.y - (p2.y - p1.y) * (cfg.reverse ? 1 - l.ratio : l.ratio));
    for (const ly of ys) if (Math.abs(cursor.y - ly) <= lineHitPx) return { drawingId: id, handle: 'body', distance: Math.abs(cursor.y - ly) };
    if (ys.length >= 2 && cfg.showBackground && cursor.y >= Math.min(...ys) && cursor.y <= Math.max(...ys)) {
      return { drawingId: id, handle: 'body', distance: 6 };
    }
    return null;
  }
  if (k === 'fib-time-zone') {
    const dx = p2.x - p1.x;
    if (distSeg(cursor, p1, p2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    for (const l of enabled) {
      const vx = p1.x + dx * (cfg.reverse ? -l.ratio : l.ratio);
      if (Math.abs(cursor.x - vx) <= lineHitPx) return { drawingId: id, handle: 'body', distance: Math.abs(cursor.x - vx) };
    }
    return null;
  }
  if (k === 'fib-circles' || k === 'fib-arcs') {
    const center = k === 'fib-circles' ? p1 : p2;
    const baseR = dist(p1, p2);
    const dc = dist(cursor, center);
    if (distSeg(cursor, p1, p2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    for (const l of enabled) {
      if (Math.abs(dc - baseR * Math.abs(l.ratio)) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    }
    return null;
  }
  if (k === 'fib-spiral') {
    if (distSeg(cursor, p1, p2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    const pts = computeGoldenSpiralPoints(p1, p2, 3.25, 120);
    for (let i = 1; i < pts.length; i++) if (distSeg(cursor, pts[i - 1], pts[i]) <= lineHitPx + 1) return { drawingId: id, handle: 'body', distance: 3 };
    return null;
  }
  if (k === 'fib-speed-fan' || k === 'gann-fan') {
    if (distSeg(cursor, p1, p2) <= lineHitPx) return { drawingId: id, handle: 'body', distance: 3 };
    const dx = p2.x - p1.x; const dy = p2.y - p1.y;
    for (const l of enabled) {
      const targets = k === 'fib-speed-fan'
        ? [{ x: p2.x, y: p1.y + dy * l.ratio }, { x: p1.x + dx * l.ratio, y: p2.y }]
        : [{ x: p1.x + dx, y: p1.y + dy * l.ratio }];
      for (const t of targets) {
        const d = distSeg(cursor, p1, rayFarPoint(p1, t, span));
        if (d <= lineHitPx) return { drawingId: id, handle: 'body', distance: d };
      }
    }
    return null;
  }
  // gann-box, gann-square, gann-square-fixed
  const corner = k === 'gann-square-fixed' ? computeFixedSquareCorner(p1, p2) : p2;
  const minX = Math.min(p1.x, corner.x); const maxX = Math.max(p1.x, corner.x);
  const minY = Math.min(p1.y, corner.y); const maxY = Math.max(p1.y, corner.y);
  return cursor.x >= minX - 4 && cursor.x <= maxX + 4 && cursor.y >= minY - 4 && cursor.y <= maxY + 4
    ? { drawingId: id, handle: 'body', distance: 5 }
    : null;
}
