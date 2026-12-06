import type { Bar } from '@/lib/market/market.types';
import type { ChartPoint, DrawingItem, DrawingKind, PatternBar, ScreenPoint } from './drawing.types';
import type { HitResult, ProjectedDrawingCoords } from './drawing-geometry-utils';

export { computeAnchoredVwap, computeVolumeProfile } from './volume-profile-utils';
export type { VolumeProfileResult, VolumeProfileRow, VwapPoint } from './volume-profile-utils';

const FV_KINDS = new Set<DrawingKind>([
  'forecast', 'bars-pattern', 'ghost-feed', 'sector', 'anchored-vwap', 'frvp', 'anchored-vp',
]);

export function isForecastOrVolumeKind(kind: DrawingKind): boolean {
  return FV_KINDS.has(kind);
}

export type ForecastStatus = 'SUCCESS' | 'FAILURE' | 'IN_PROGRESS';

export function evaluateForecastStatus(bars: readonly Bar[], p1: ChartPoint, p2: ChartPoint): ForecastStatus {
  if (bars.length === 0) return 'IN_PROGRESS';
  const startT = Math.min(p1.time, p2.time);
  const endT = Math.max(p1.time, p2.time);
  const bull = p2.price >= p1.price;
  for (const b of bars) {
    if (b.time <= startT || b.time > endT) continue;
    if (bull ? b.high >= p2.price : b.low <= p2.price) return 'SUCCESS';
  }
  return bars[bars.length - 1].time >= endT ? 'FAILURE' : 'IN_PROGRESS';
}

export function captureBarsPattern(
  bars: readonly Bar[],
  tA: number,
  tB: number,
  stepSec: number,
): { patternBars: PatternBar[]; p1: ChartPoint; p2: ChartPoint } | null {
  const loT = Math.min(tA, tB);
  const hiT = Math.max(tA, tB);
  const slice = bars.filter((b) => b.time >= loT && b.time <= hiT).slice(0, 240);
  if (slice.length < 2) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const b of slice) { if (b.low < lo) lo = b.low; if (b.high > hi) hi = b.high; }
  const span = Math.max(1e-9, hi - lo);
  const patternBars: PatternBar[] = slice.map((b) => ({
    o: (b.open - lo) / span,
    h: (b.high - lo) / span,
    l: (b.low - lo) / span,
    c: (b.close - lo) / span,
  }));
  // Shift pattern directly after the source range, aligning first cloned open with last source close
  const last = slice[slice.length - 1];
  const priceShift = last.close - slice[0].open;
  const dur = Math.max(stepSec * slice.length, last.time - slice[0].time);
  const startT = last.time + stepSec;
  return {
    patternBars,
    p1: { time: startT, price: lo + priceShift },
    p2: { time: startT + dur, price: hi + priceShift },
  };
}

function hashSeed(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function nextRand(state: { s: number }): number {
  state.s = (state.s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.s ^ (state.s >>> 15), 1 | state.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function generateGhostFeedBars(
  seedKey: string,
  p1: ChartPoint,
  p2: ChartPoint,
  stepSec: number,
  avgRange: number,
): Bar[] {
  const safeStep = Math.max(1, stepSec);
  const rawCount = Math.round(Math.abs(p2.time - p1.time) / safeStep);
  const count = Math.max(3, Math.min(140, rawCount));
  const dir = p2.time >= p1.time ? 1 : -1;
  const totalDelta = p2.price - p1.price;
  const vol = Math.max(Math.abs(totalDelta) * 0.14, avgRange * 0.65, 1e-6);
  const rng = { s: hashSeed(seedKey) };
  const bars: Bar[] = [];
  let prev = p1.price;

  for (let i = 0; i < count; i++) {
    const frac = (i + 1) / count;
    const guide = p1.price + totalDelta * frac;
    const pull = (guide - prev) * 0.42;
    const noise = i === count - 1 ? 0 : (nextRand(rng) - 0.5) * 2 * vol;
    const close = i === count - 1 ? p2.price : prev + pull + noise;
    const bodyHi = Math.max(prev, close);
    const bodyLo = Math.min(prev, close);
    const high = bodyHi + nextRand(rng) * vol * 0.65;
    const low = bodyLo - nextRand(rng) * vol * 0.65;
    bars.push({ time: p1.time + dir * (i + 1) * safeStep, open: prev, high, low, close, volume: 1 });
    prev = close;
  }
  return bars;
}

export function hitTestForecastOrVolume(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  coords: ProjectedDrawingCoords,
  handleHitPx: number,
  lineHitPx: number,
): HitResult | null {
  const { id, kind: k } = drawing;
  const { p1, p2, path, slY, tpY, canvasWidth } = coords;
  if (!p1) return null;
  const inVpY = slY === null || tpY === null || (cursor.y >= Math.min(slY, tpY) - 4 && cursor.y <= Math.max(slY, tpY) + 4);

  if (k === 'anchored-vwap' || k === 'anchored-vp') {
    if (Math.hypot(cursor.x - p1.x, cursor.y - p1.y) <= handleHitPx + 3) return { drawingId: id, handle: 'p1', distance: 0 };
    if (Math.abs(cursor.x - p1.x) <= lineHitPx + 2) return { drawingId: id, handle: 'p1', distance: Math.abs(cursor.x - p1.x) };
    if (k === 'anchored-vp' && inVpY && cursor.x >= p1.x && cursor.x <= Math.min(canvasWidth, p1.x + 140)) {
      return { drawingId: id, handle: 'body', distance: 6 };
    }
    return null;
  }

  if (k === 'sector') {
    if (!path || path.length < 2) return null;
    for (let i = 0; i < path.length; i++) {
      const hd = Math.hypot(cursor.x - path[i].x, cursor.y - path[i].y);
      if (hd <= handleHitPx) return { drawingId: id, handle: `pt:${i}`, distance: hd };
    }
    const [a, b, c = b] = path;
    const rad = Math.hypot(b.x - a.x, b.y - a.y);
    const dc = Math.hypot(cursor.x - a.x, cursor.y - a.y);
    if (dc <= rad + lineHitPx) {
      const a1 = Math.atan2(b.y - a.y, b.x - a.x);
      let delta = Math.atan2(c.y - a.y, c.x - a.x) - a1;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      let cur = Math.atan2(cursor.y - a.y, cursor.x - a.x) - a1;
      while (cur > Math.PI) cur -= Math.PI * 2;
      while (cur < -Math.PI) cur += Math.PI * 2;
      const inArc = delta >= 0 ? cur >= -0.08 && cur <= delta + 0.08 : cur <= 0.08 && cur >= delta - 0.08;
      if (inArc) return { drawingId: id, handle: 'body', distance: 4 };
    }
    return null;
  }

  if (!p2) return null;
  if (Math.hypot(cursor.x - p1.x, cursor.y - p1.y) <= handleHitPx) return { drawingId: id, handle: 'p1', distance: 0 };
  if (Math.hypot(cursor.x - p2.x, cursor.y - p2.y) <= handleHitPx) return { drawingId: id, handle: 'p2', distance: 0 };

  const minX = Math.min(p1.x, p2.x); const maxX = Math.max(p1.x, p2.x);
  if (k === 'frvp') {
    if (Math.abs(cursor.x - p1.x) <= lineHitPx) return { drawingId: id, handle: 'p1', distance: Math.abs(cursor.x - p1.x) };
    if (Math.abs(cursor.x - p2.x) <= lineHitPx) return { drawingId: id, handle: 'p2', distance: Math.abs(cursor.x - p2.x) };
    return inVpY && cursor.x >= minX - 3 && cursor.x <= maxX + 3 ? { drawingId: id, handle: 'body', distance: 5 } : null;
  }
  const minY = Math.min(p1.y, p2.y); const maxY = Math.max(p1.y, p2.y);
  return cursor.x >= minX - 8 && cursor.x <= maxX + 8 && cursor.y >= minY - 12 && cursor.y <= maxY + 12
    ? { drawingId: id, handle: 'body', distance: 4 }
    : null;
}
