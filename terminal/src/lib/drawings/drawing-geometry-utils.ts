import { hitTestBoxDrawing, isBoxDrawingKind } from './box-handle-utils';
import { hitTestDrawingBadge } from './drawing-label-utils';
import { FIB_RATIOS } from './drawing.types';
import { hitTestEmojiDrawing } from './emoji-geometry-utils';
import { hitTestFibOrGann } from './fib-geometry-utils';
import { isFibOrGannKind } from './fib-presets';
import { hitTestForecastOrVolume, isForecastOrVolumeKind } from './forecast-volume-utils';
import { hitTestArrowOrShape, isArrowOrShapeKind } from './shape-geometry-utils';
import { hitTestTextBox } from './text-geometry-utils';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';
import type { ChartPoint, DrawingItem, HandleId, ScreenPoint } from './drawing.types';

export interface HitResult {
  drawingId: string;
  handle: HandleId;
  distance: number;
}

export interface MagnetSnapResult {
  price: number;
  snapped: boolean;
  anchorType?: 'O' | 'H' | 'L' | 'C';
}

export interface ProjectedDrawingCoords {
  p1: ScreenPoint | null;
  p2: ScreenPoint | null;
  slY: number | null;
  tpY: number | null;
  path?: ScreenPoint[];
  canvasWidth: number;
  canvasHeight?: number;
}

const HANDLE_HIT_PX = 9;
const LINE_HIT_PX = 7;

export function distanceBetween(a: ScreenPoint, b: ScreenPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distanceToSegment(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return distanceBetween(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function extendLineEndpoints(
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  extendLeft: boolean,
  extendRight: boolean,
): { start: ScreenPoint; end: ScreenPoint } {
  const dx = p2.x - p1.x;
  if (Math.abs(dx) < 0.001) return { start: p1, end: p2 };
  const slope = (p2.y - p1.y) / dx;
  let start = p1;
  let end = p2;
  if (extendLeft) start = { x: 0, y: p1.y + slope * (0 - p1.x) };
  if (extendRight) {
    const edgeX = dx > 0 ? canvasWidth : 0;
    end = { x: edgeX, y: p1.y + slope * (edgeX - p1.x) };
  }
  if (extendLeft && extendRight) {
    start = { x: 0, y: p1.y + slope * (0 - p1.x) };
    end = { x: canvasWidth, y: p1.y + slope * (canvasWidth - p1.x) };
  }
  return { start, end };
}

export function snapPriceToOhlc(
  rawPrice: number,
  rawY: number,
  bar: Bar | undefined,
  priceToY: (price: number) => number | null,
  thresholdPx = 14,
): MagnetSnapResult {
  if (!bar) return { price: rawPrice, snapped: false };
  const candidates: Array<{ type: 'O' | 'H' | 'L' | 'C'; price: number }> = [
    { type: 'H', price: bar.high },
    { type: 'L', price: bar.low },
    { type: 'O', price: bar.open },
    { type: 'C', price: bar.close },
  ];
  let best: MagnetSnapResult = { price: rawPrice, snapped: false };
  let bestDist = thresholdPx;
  for (const cand of candidates) {
    const y = priceToY(cand.price);
    if (y === null) continue;
    const dist = Math.abs(y - rawY);
    if (dist < bestDist) {
      bestDist = dist;
      best = { price: cand.price, snapped: true, anchorType: cand.type };
    }
  }
  return best;
}

export function hitTestDrawing(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  coords: ProjectedDrawingCoords,
): HitResult | null {
  const { p1, p2, slY, tpY, canvasWidth } = coords;
  if (!p1) return null;
  const k = drawing.kind;

  if (k === 'horizontal') {
    const d = Math.abs(cursor.y - p1.y);
    return d <= LINE_HIT_PX ? { drawingId: drawing.id, handle: 'body', distance: d } : hitTestDrawingBadge(cursor, drawing, coords);
  }
  if (k === 'horizontal-ray') {
    if (distanceBetween(cursor, p1) <= HANDLE_HIT_PX) return { drawingId: drawing.id, handle: 'p1', distance: 0 };
    const d = Math.abs(cursor.y - p1.y);
    return cursor.x >= p1.x - 4 && d <= LINE_HIT_PX ? { drawingId: drawing.id, handle: 'body', distance: d } : hitTestDrawingBadge(cursor, drawing, coords);
  }
  if (k === 'vertical') {
    const d = Math.abs(cursor.x - p1.x);
    return d <= LINE_HIT_PX ? { drawingId: drawing.id, handle: 'body', distance: d } : hitTestDrawingBadge(cursor, drawing, coords);
  }
  if (k === 'cross-line') {
    if (distanceBetween(cursor, p1) <= HANDLE_HIT_PX) return { drawingId: drawing.id, handle: 'p1', distance: 0 };
    const d = Math.min(Math.abs(cursor.x - p1.x), Math.abs(cursor.y - p1.y));
    return d <= LINE_HIT_PX ? { drawingId: drawing.id, handle: 'body', distance: d } : hitTestDrawingBadge(cursor, drawing, coords);
  }
  if (k === 'text') return hitTestTextBox(cursor, drawing, p1, 'body', 'Text');
  if (k === 'emoji') return hitTestEmojiDrawing(cursor, drawing, p1);
  if ((k === 'brush' || k === 'highlighter') && coords.path && coords.path.length > 1) {
    let min = Infinity;
    for (let i = 1; i < coords.path.length; i++) min = Math.min(min, distanceToSegment(cursor, coords.path[i - 1], coords.path[i]));
    return min <= (k === 'highlighter' ? 11 : LINE_HIT_PX) ? { drawingId: drawing.id, handle: 'body', distance: min } : null;
  }
  if (isArrowOrShapeKind(k)) return hitTestArrowOrShape(cursor, drawing, coords, HANDLE_HIT_PX, LINE_HIT_PX) ?? hitTestDrawingBadge(cursor, drawing, coords);
  if (isFibOrGannKind(k)) return hitTestFibOrGann(cursor, drawing, coords, HANDLE_HIT_PX, LINE_HIT_PX);
  if (isForecastOrVolumeKind(k)) return hitTestForecastOrVolume(cursor, drawing, coords, HANDLE_HIT_PX, LINE_HIT_PX);
  if (!p2) return null;

  if (isBoxDrawingKind(k)) {
    return hitTestBoxDrawing(cursor, drawing.id, p1, p2, canvasWidth, drawing.extendRight, HANDLE_HIT_PX, 5) ?? hitTestDrawingBadge(cursor, drawing, coords);
  }

  if (distanceBetween(cursor, p1) <= HANDLE_HIT_PX) return { drawingId: drawing.id, handle: 'p1', distance: distanceBetween(cursor, p1) };
  if (distanceBetween(cursor, p2) <= HANDLE_HIT_PX) return { drawingId: drawing.id, handle: 'p2', distance: distanceBetween(cursor, p2) };

  if (k === 'position-rr' || k === 'long-position' || k === 'short-position') {
    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(minX + 88, Math.max(p1.x, p2.x));
    const visL = Math.max(0, minX);
    const visR = Math.min(canvasWidth, maxX);
    const midX = visR >= visL ? (visL + visR) / 2 : (minX + maxX) / 2;
    if (distanceBetween(cursor, { x: maxX, y: p1.y }) <= HANDLE_HIT_PX) {
      return { drawingId: drawing.id, handle: 'p2', distance: 0 };
    }
    if (tpY !== null && (Math.hypot(cursor.x - midX, cursor.y - tpY) <= HANDLE_HIT_PX + 3 || (cursor.x >= minX && cursor.x <= maxX && Math.abs(cursor.y - tpY) <= LINE_HIT_PX))) {
      return { drawingId: drawing.id, handle: 'tp', distance: Math.abs(cursor.y - tpY) };
    }
    if (slY !== null && (Math.hypot(cursor.x - midX, cursor.y - slY) <= HANDLE_HIT_PX + 3 || (cursor.x >= minX && cursor.x <= maxX && Math.abs(cursor.y - slY) <= LINE_HIT_PX))) {
      return { drawingId: drawing.id, handle: 'sl', distance: Math.abs(cursor.y - slY) };
    }
    const top = Math.min(p1.y, tpY ?? p1.y, slY ?? p1.y);
    const bot = Math.max(p1.y, tpY ?? p1.y, slY ?? p1.y);
    return cursor.x >= minX && cursor.x <= maxX && cursor.y >= top && cursor.y <= bot
      ? { drawingId: drawing.id, handle: 'body', distance: 4 } : null;
  }

  if (k === 'parallel-channel') {
    const offsetY = slY !== null ? slY - p1.y : 36;
    const midHandle = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 + offsetY };
    if (distanceBetween(cursor, midHandle) <= HANDLE_HIT_PX + 2) return { drawingId: drawing.id, handle: 'sl', distance: 0 };
    const d1 = distanceToSegment(cursor, p1, p2);
    const d2 = distanceToSegment(cursor, { x: p1.x, y: p1.y + offsetY }, { x: p2.x, y: p2.y + offsetY });
    const d = Math.min(d1, d2);
    return d <= LINE_HIT_PX + 2 ? { drawingId: drawing.id, handle: 'body', distance: d } : null;
  }

  if (k === 'trendline' || k === 'ray' || k === 'extended-line' || k === 'arrow' || k === 'callout') {
    const { start, end } = extendLineEndpoints(p1, p2, canvasWidth, k === 'extended-line', k === 'ray' || k === 'extended-line' || (k === 'trendline' && drawing.extendRight));
    if (k === 'callout') {
      const boxHit = hitTestTextBox(cursor, drawing, p2, 'p2', 'Callout');
      if (boxHit) return boxHit;
    }
    const dist = distanceToSegment(cursor, start, end);
    return dist <= LINE_HIT_PX ? { drawingId: drawing.id, handle: 'body', distance: dist } : hitTestDrawingBadge(cursor, drawing, coords);
  }

  const rawMinX = Math.min(p1.x, p2.x);
  const rawMaxX = drawing.extendRight ? Math.max(p1.x, p2.x, canvasWidth) : Math.max(p1.x, p2.x);
  const pad = rawMaxX - rawMinX < 6 ? 6 : 3;
  return cursor.x >= rawMinX - pad && cursor.x <= rawMaxX + pad && cursor.y >= Math.min(p1.y, p2.y) - 3 && cursor.y <= Math.max(p1.y, p2.y) + 3
    ? { drawingId: drawing.id, handle: 'body', distance: 5 } : null;
}

export function computeFibLevels(p1Price: number, p2Price: number): Array<{ ratio: number; price: number }> {
  const diff = p2Price - p1Price;
  return FIB_RATIOS.map((ratio) => ({ ratio, price: p2Price - diff * ratio }));
}

export function computeMeasureMetrics(
  p1: ChartPoint,
  p2: ChartPoint,
  spec: Pick<SymbolSpec, 'pipSize'>,
  stepSeconds: number,
): { deltaPrice: number; deltaPips: number; deltaPct: number; barCount: number; elapsedSec: number } {
  const deltaPrice = p2.price - p1.price;
  const deltaPips = spec.pipSize > 0 ? deltaPrice / spec.pipSize : 0;
  const deltaPct = p1.price > 0 ? (deltaPrice / p1.price) * 100 : 0;
  const elapsedSec = Math.abs(p2.time - p1.time);
  const barCount = stepSeconds > 0 ? Math.round(elapsedSec / stepSeconds) : 0;
  return { deltaPrice, deltaPips, deltaPct, barCount, elapsedSec };
}

export function formatElapsedDuration(totalSec: number): string {
  const mins = Math.round(Math.abs(totalSec) / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return mins % 60 > 0 ? `${hrs}h ${mins % 60}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  return hrs % 24 > 0 ? `${days}d ${hrs % 24}h` : `${days}d`;
}

export function serializePinnedDrawingsForAgent(drawings: DrawingItem[], precision: number) {
  return drawings.filter((d) => d.pinnedToAgent).map((d) => {
    const round = (n: number) => Number(n.toFixed(precision));
    const base: Record<string, unknown> = { id: d.id, type: d.kind.toUpperCase().replace(/-/g, '_'), tf: d.timeframe, label: d.label || undefined };
    if (d.kind === 'horizontal' || d.kind === 'horizontal-ray' || d.kind === 'cross-line' || d.kind === 'text' || d.kind === 'emoji') {
      base.price = round(d.p1.price);
      if (d.kind === 'emoji') base.time = d.p1.time;
    } else if (d.kind === 'vertical') {
      base.time = d.p1.time;
    } else if (d.kind === 'position-rr' || d.kind === 'long-position' || d.kind === 'short-position') {
      base.entry = round(d.p1.price);
      base.sl = d.slPrice !== undefined ? round(d.slPrice) : undefined;
      base.tp = d.tpPrice !== undefined ? round(d.tpPrice) : undefined;
      const risk = Math.abs(d.p1.price - (d.slPrice ?? d.p1.price));
      const reward = Math.abs((d.tpPrice ?? d.p1.price) - d.p1.price);
      base.rr = risk > 0 ? Number((reward / risk).toFixed(2)) : 0;
    } else if (d.p2) {
      const lo = Math.min(d.p1.price, d.p2.price);
      const hi = Math.max(d.p1.price, d.p2.price);
      base.range = [round(lo), round(hi)];
      if (d.kind === 'fvg' || d.kind === 'order-block') base.mid_ce = round((lo + hi) / 2);
    }
    return base;
  });
}
