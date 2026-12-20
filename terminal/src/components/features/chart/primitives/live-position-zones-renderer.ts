import { clipHorizontalRange, clipVerticalRange } from '@/lib/drawings/drawing-clip-utils';
import {
  computeLivePositionMetrics,
  resolveLivePositionTimeBounds,
} from '@/lib/drawings/live-position-zone-utils';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { drawBadge } from './drawing-canvas-utils';
import { timeToX } from './chart-coord-utils';
import type { LivePositionOverlay } from '@/lib/drawings/live-position-zone-utils';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';
import type { CoordContext } from './chart-coord-utils';

const LIVE_POS_MIN_WIDTH_PX = 76;

function drawLine(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, h: number): void {
  if (y < -4 || y > h + 4) return;
  ctx.beginPath();
  ctx.moveTo(x1, Math.round(y) + 0.5);
  ctx.lineTo(x2, Math.round(y) + 0.5);
  ctx.stroke();
}

function resolveMarkPrice(item: LivePositionOverlay, bars: readonly Bar[]): number {
  const q = tickBus.getLatest(item.symbol);
  if (q && q.bid > 0 && q.ask > 0) return item.side === 'LONG' ? q.bid : q.ask;
  return bars[bars.length - 1]?.close ?? item.entry;
}

interface ProjectedZoneBox {
  left: number;
  right: number;
  width: number;
  entryY: number;
  slY: number | null;
  tpY: number | null;
  markY: number | null;
  markPrice: number;
}

function projectLiveZoneBox(
  item: LivePositionOverlay,
  coordCtx: CoordContext,
  canvasWidth: number,
  isReplay: boolean,
  priceToY: (price: number) => number | null,
): ProjectedZoneBox | null {
  const bounds = resolveLivePositionTimeBounds(
    item.openedAtUtc,
    coordCtx.bars,
    coordCtx.stepSec,
    getBrokerOffsetSec(),
    isReplay,
  );
  if (!bounds) return null;

  const rawX1 = timeToX(coordCtx, bounds.startTime);
  const rawX2 = timeToX(coordCtx, bounds.endTime);
  const entryY = priceToY(item.entry);
  if (rawX1 === null || rawX2 === null || entryY === null || !Number.isFinite(entryY)) return null;

  const visX = clipHorizontalRange(rawX1, rawX2, canvasWidth, {
    minWidth: LIVE_POS_MIN_WIDTH_PX,
    anchorLeft: true,
    pad: 4,
  });
  if (!visX) return null;

  const slY = item.sl > 0 ? priceToY(item.sl) : null;
  const tpY = item.tp > 0 ? priceToY(item.tp) : null;
  const markPrice = resolveMarkPrice(item, coordCtx.bars);
  const markY = priceToY(markPrice);
  return {
    left: visX.left,
    right: visX.right,
    width: visX.width,
    entryY,
    slY: slY !== null && Number.isFinite(slY) ? slY : null,
    tpY: tpY !== null && Number.isFinite(tpY) ? tpY : null,
    markY: markY !== null && Number.isFinite(markY) ? markY : null,
    markPrice,
  };
}

/** Draws translucent green TP / red SL fills and live progress band behind candles. */
export function renderLivePositionZonesBg(
  ctx: CanvasRenderingContext2D,
  positions: readonly LivePositionOverlay[],
  coordCtx: CoordContext,
  canvasWidth: number,
  canvasHeight: number,
  spec: SymbolSpec,
  isReplay: boolean,
  priceToY: (price: number) => number | null,
): void {
  if (positions.length === 0) return;

  for (const item of positions) {
    const box = projectLiveZoneBox(item, coordCtx, canvasWidth, isReplay, priceToY);
    if (!box) continue;
    const metrics = computeLivePositionMetrics(item, box.markPrice, spec);
    if (!metrics.shouldRenderZone) continue;

    ctx.save();
    const emphasis = item.selected || item.slStaged || item.tpStaged;
    const zoneAlpha = emphasis ? 0.16 : 0.11;

    if (box.tpY !== null) {
      const tpZone = clipVerticalRange(box.entryY, box.tpY, canvasHeight, 0, 4);
      if (tpZone) {
        ctx.fillStyle = `rgba(8, 153, 129, ${item.tpStaged ? 0.2 : zoneAlpha})`;
        ctx.fillRect(box.left, tpZone.top, box.width, tpZone.height);
      }
    }

    if (box.slY !== null) {
      const slZone = clipVerticalRange(box.entryY, box.slY, canvasHeight, 0, 4);
      if (slZone) {
        ctx.fillStyle = `rgba(242, 54, 69, ${item.slStaged ? 0.2 : zoneAlpha})`;
        ctx.fillRect(box.left, slZone.top, box.width, slZone.height);
      }
    }

    // Live mark-price progress highlight clamped within the active zone
    if (box.markY !== null && Math.abs(box.markY - box.entryY) >= 0.5) {
      let clampedMarkY = box.markY;
      if (metrics.inProfit && box.tpY !== null) {
        clampedMarkY = metrics.isLong ? Math.max(box.tpY, clampedMarkY) : Math.min(box.tpY, clampedMarkY);
      } else if (!metrics.inProfit && box.slY !== null) {
        clampedMarkY = metrics.isLong ? Math.min(box.slY, clampedMarkY) : Math.max(box.slY, clampedMarkY);
      }
      const prog = clipVerticalRange(box.entryY, clampedMarkY, canvasHeight, 0, 4);
      if (prog) {
        ctx.fillStyle = metrics.inProfit ? 'rgba(8, 153, 129, 0.22)' : 'rgba(242, 54, 69, 0.22)';
        ctx.fillRect(box.left, prog.top, box.width, prog.height);
      }
    }

    // Subtle box borders
    const topY = Math.min(box.entryY, box.tpY ?? box.entryY, box.slY ?? box.entryY);
    const botY = Math.max(box.entryY, box.tpY ?? box.entryY, box.slY ?? box.entryY);
    const spanV = clipVerticalRange(topY, botY, canvasHeight, 0, 4);
    if (spanV) {
      ctx.strokeStyle = emphasis ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.11)';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(Math.round(box.left) + 0.5, spanV.top);
      ctx.lineTo(Math.round(box.left) + 0.5, spanV.top + spanV.height);
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.lineWidth = emphasis ? 1.25 : 1;
    if (box.tpY !== null) {
      ctx.strokeStyle = item.tpStaged ? 'rgba(15, 179, 151, 0.85)' : 'rgba(8, 153, 129, 0.52)';
      drawLine(ctx, box.left, box.right, box.tpY, canvasHeight);
    }
    if (box.slY !== null) {
      ctx.strokeStyle = item.slStaged ? 'rgba(245, 80, 94, 0.85)' : 'rgba(242, 54, 69, 0.52)';
      drawLine(ctx, box.left, box.right, box.slY, canvasHeight);
    }
    ctx.restore();
  }
}

/** Draws compact live R:R, TP, and SL badges along the active position zone edge. */
export function renderLivePositionZonesOverlay(
  ctx: CanvasRenderingContext2D,
  positions: readonly LivePositionOverlay[],
  coordCtx: CoordContext,
  canvasWidth: number,
  canvasHeight: number,
  spec: SymbolSpec,
  isReplay: boolean,
  priceToY: (price: number) => number | null,
): void {
  if (positions.length === 0) return;

  ctx.save();
  ctx.font = '500 10px "JetBrains Mono", monospace';
  const lastBar = coordCtx.bars[coordCtx.bars.length - 1];
  const rawLastBarX = lastBar ? timeToX(coordCtx, lastBar.time) : null;
  const clearMinX = rawLastBarX !== null && Number.isFinite(rawLastBarX) ? rawLastBarX + 12 : null;

  for (const item of positions) {
    const box = projectLiveZoneBox(item, coordCtx, canvasWidth, isReplay, priceToY);
    if (!box) continue;
    const metrics = computeLivePositionMetrics(item, box.markPrice, spec);
    if (!metrics.shouldRenderZone) continue;

    // Place badges in open future space to the right of the live candles so price action is never obscured
    const placeX = (text: string) => {
      const bw = ctx.measureText(text).width + 10;
      const outsideRight = box.right + 8;
      if (outsideRight + bw <= canvasWidth - 6) return outsideRight;
      const minX = clearMinX ?? box.left + 8;
      const insideRight = Math.min(canvasWidth - bw - 6, box.right - bw - 6);
      if (insideRight >= minX) return insideRight;
      return Math.max(6, Math.min(canvasWidth - bw - 6, minX));
    };

    if (box.entryY >= 10 && box.entryY <= canvasHeight - 10) {
      drawBadge(
        ctx,
        metrics.entryLabel,
        placeX(metrics.entryLabel),
        box.entryY,
        'rgba(10, 10, 14, 0.92)',
        metrics.inProfit ? '#e8faf5' : '#fcebec',
        item.selected ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.16)',
      );
    }
    if (box.tpY !== null && metrics.tpLabel && box.tpY >= 10 && box.tpY <= canvasHeight - 10) {
      drawBadge(ctx, metrics.tpLabel, placeX(metrics.tpLabel), box.tpY, 'rgba(8, 26, 22, 0.92)', '#0fb397', '#089981');
    }
    if (box.slY !== null && metrics.slLabel && box.slY >= 10 && box.slY <= canvasHeight - 10) {
      drawBadge(ctx, metrics.slLabel, placeX(metrics.slLabel), box.slY, 'rgba(32, 10, 13, 0.92)', '#f5505e', '#f23645');
    }
  }
  ctx.restore();
}
