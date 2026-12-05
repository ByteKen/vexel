import { logicalToScreenX, timeToLogicalIndex } from '@/lib/drawings/drawing-clip-utils';
import type { IChartApi, ISeriesApi, Logical, UTCTimestamp } from 'lightweight-charts';
import type { ChartPoint, DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { Bar } from '@/lib/market/market.types';

export interface CoordContext {
  chart: IChartApi;
  series: ISeriesApi<'Candlestick'>;
  bars: Bar[];
  stepSec: number;
}

export function timeToX(ctx: CoordContext, time: number): number | null {
  const ts = ctx.chart.timeScale();
  const exact = ts.timeToCoordinate(time as UTCTimestamp);
  if (exact !== null && Number.isFinite(Number(exact))) return Number(exact);

  const logical = timeToLogicalIndex(ctx.bars, ctx.stepSec, time);
  if (logical === null) return null;

  const intCoord = (idx: number): number | null => {
    const c = ts.logicalToCoordinate(idx as Logical);
    return c !== null ? Number(c) : null;
  };
  return logicalToScreenX(logical, intCoord);
}

export function xToTime(ctx: CoordContext, x: number): number | null {
  const ts = ctx.chart.timeScale();
  const logical = ts.coordinateToLogical(x);
  const { bars, stepSec } = ctx;
  if (logical === null || bars.length === 0) return null;

  const idx = Number(logical);
  const rounded = Math.round(idx);
  if (rounded >= 0 && rounded < bars.length) {
    return bars[rounded].time;
  }
  if (rounded < 0) {
    return Math.round(bars[0].time + rounded * stepSec);
  }
  const lastIdx = bars.length - 1;
  return Math.round(bars[lastIdx].time + (rounded - lastIdx) * stepSec);
}

export function nearestBarAtX(ctx: CoordContext, x: number): Bar | undefined {
  const logical = ctx.chart.timeScale().coordinateToLogical(x);
  if (logical === null || ctx.bars.length === 0) return undefined;
  const idx = Math.round(Number(logical));
  if (idx < 0 || idx >= ctx.bars.length) return undefined;
  return ctx.bars[idx];
}

export function pointToScreen(ctx: CoordContext, pt: ChartPoint): ScreenPoint | null {
  const x = timeToX(ctx, pt.time);
  const y = ctx.series.priceToCoordinate(pt.price);
  if (x === null || y === null) return null;
  const ny = Number(y);
  if (!Number.isFinite(x) || !Number.isFinite(ny)) return null;
  return { x, y: ny };
}

export function screenToPoint(ctx: CoordContext, x: number, y: number): ChartPoint | null {
  const time = xToTime(ctx, x);
  const price = ctx.series.coordinateToPrice(y);
  if (time === null || price === null) return null;
  return { time, price: Number(price) };
}

export function projectDrawing(
  ctx: CoordContext,
  drawing: DrawingItem,
  canvasWidth: number,
  canvasHeight = 900,
): ProjectedDrawingCoords {
  let p1 = pointToScreen(ctx, drawing.p1);
  if (!p1 && drawing.kind === 'horizontal') {
    const rawY = ctx.series.priceToCoordinate(drawing.p1.price);
    if (rawY !== null && Number.isFinite(Number(rawY))) {
      p1 = { x: canvasWidth / 2, y: Number(rawY) };
    }
  }
  const p2 = drawing.p2 ? pointToScreen(ctx, drawing.p2) : null;
  const slRaw = drawing.slPrice !== undefined ? ctx.series.priceToCoordinate(drawing.slPrice) : null;
  const tpRaw = drawing.tpPrice !== undefined ? ctx.series.priceToCoordinate(drawing.tpPrice) : null;
  const path = drawing.path
    ? drawing.path
        .map((pt) => pointToScreen(ctx, pt))
        .filter((pt): pt is ScreenPoint => pt !== null)
    : undefined;

  return {
    p1,
    p2,
    slY: slRaw !== null && Number.isFinite(Number(slRaw)) ? Number(slRaw) : null,
    tpY: tpRaw !== null && Number.isFinite(Number(tpRaw)) ? Number(tpRaw) : null,
    path,
    canvasWidth,
    canvasHeight,
  };
}
