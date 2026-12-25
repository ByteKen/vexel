import {
  clipHorizontalRange,
  clipSegmentToViewport,
  clipVerticalRange,
  isPointVisible,
} from '@/lib/drawings/drawing-clip-utils';
import { resolvePositionStyle } from '@/lib/drawings/drawing-style-utils';
import { evaluatePositionTrail } from '@/lib/drawings/position-trail-utils';
import { drawBadge, drawHandle, hexToRgba } from './drawing-canvas-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { Bar } from '@/lib/market/market.types';

export const POSITION_MIN_WIDTH_PX = 88;

function drawChevron(ctx: CanvasRenderingContext2D, x: number, y: number, down: boolean, color: string): void {
  const dir = down ? 1 : -1;
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4.5, y - 4 * dir);
  ctx.lineTo(x, y);
  ctx.lineTo(x + 4.5, y - 4 * dir);
  ctx.stroke();
  ctx.restore();
}

function drawHLineIfVisible(ctx: CanvasRenderingContext2D, left: number, right: number, y: number, h: number): void {
  if (y < -4 || y > h + 4) return;
  ctx.beginPath();
  ctx.moveTo(left, Math.round(y) + 0.5);
  ctx.lineTo(right, Math.round(y) + 0.5);
  ctx.stroke();
}

export function renderPositionZonesBg(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  slY: number,
  tpY: number,
  canvasWidth: number,
  canvasHeight: number,
  bars: Bar[],
  stepSec: number,
  priceToY: (price: number) => number | null,
): void {
  if (!d.p2 || d.slPrice === undefined || d.tpPrice === undefined) return;
  const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, {
    minWidth: POSITION_MIN_WIDTH_PX,
    anchorLeft: true,
    pad: 4,
  });
  if (!visX) return;

  const entryY = p1.y;
  const isShort = d.kind === 'short-position' || d.tpPrice < d.p1.price;
  const ps = resolvePositionStyle(d);

  ctx.save();
  const tpZone = clipVerticalRange(entryY, tpY, canvasHeight, 0, 4);
  if (tpZone) {
    ctx.fillStyle = hexToRgba(ps.tpColor, ps.zoneOpacity);
    ctx.fillRect(visX.left, tpZone.top, visX.width, tpZone.height);
  }
  const slZone = clipVerticalRange(entryY, slY, canvasHeight, 0, 4);
  if (slZone) {
    ctx.fillStyle = hexToRgba(ps.slColor, ps.zoneOpacity);
    ctx.fillRect(visX.left, slZone.top, visX.width, slZone.height);
  }

  const trail = ps.showTrail
    ? evaluatePositionTrail(bars, d.p1.time, d.p2.time, d.p1.price, d.slPrice, d.tpPrice, isShort, stepSec)
    : null;
  if (trail) {
    const curY = priceToY(trail.clampedPrice);
    if (curY !== null && Number.isFinite(curY)) {
      const band = clipVerticalRange(entryY, curY, canvasHeight, 0, 4);
      if (band && Math.abs(curY - entryY) >= 0.5) {
        ctx.fillStyle = hexToRgba(trail.inProfit ? ps.tpColor : ps.slColor, Math.min(0.55, ps.zoneOpacity + 0.1));
        ctx.fillRect(visX.left, band.top, visX.width, band.height);
      }
      ctx.strokeStyle = hexToRgba(trail.inProfit ? ps.tpColor : ps.slColor, 0.52);
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      drawHLineIfVisible(ctx, visX.left, visX.right, curY, canvasHeight);
    }
  }

  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = hexToRgba(ps.tpColor, 0.55);
  drawHLineIfVisible(ctx, visX.left, visX.right, tpY, canvasHeight);
  ctx.strokeStyle = hexToRgba(ps.slColor, 0.55);
  drawHLineIfVisible(ctx, visX.left, visX.right, slY, canvasHeight);
  ctx.strokeStyle = hexToRgba(ps.entryColor, 0.58);
  drawHLineIfVisible(ctx, visX.left, visX.right, entryY, canvasHeight);
  ctx.restore();
}

export function renderPositionRrOverlay(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  slY: number,
  tpY: number,
  canvasWidth: number,
  canvasHeight: number,
  pipSize: number,
  bars: Bar[],
  stepSec: number,
  priceToY: (price: number) => number | null,
  timeToX: (time: number) => number | null,
  showTooltip: boolean,
): void {
  if (!d.p2 || d.slPrice === undefined || d.tpPrice === undefined) return;
  const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, {
    minWidth: POSITION_MIN_WIDTH_PX,
    anchorLeft: true,
    pad: 4,
  });
  if (!visX) return;

  const entryY = p1.y;
  const isShort = d.kind === 'short-position' || d.tpPrice < d.p1.price;
  const ps = resolvePositionStyle(d);
  const trail = ps.showTrail
    ? evaluatePositionTrail(bars, d.p1.time, d.p2.time, d.p1.price, d.slPrice, d.tpPrice, isShort, stepSec)
    : null;

  if (trail) {
    const exitY = priceToY(trail.clampedPrice);
    const rawExitX = timeToX(trail.exitTime);
    const rawTrigX = timeToX(trail.triggerTime);
    if (exitY !== null && rawExitX !== null && Number.isFinite(exitY) && Number.isFinite(rawExitX)) {
      const startX =
        rawTrigX !== null && Number.isFinite(rawTrigX)
          ? Math.min(visX.rawRight, Math.max(visX.rawLeft, rawTrigX))
          : visX.rawLeft;
      const exitX = Math.min(visX.rawRight, Math.max(visX.rawLeft, rawExitX));
      const arrowColor =
        trail.status === 'TP_HIT'
          ? '#0fb397'
          : trail.status === 'STOP_HIT'
            ? '#f5505e'
            : 'rgba(190, 190, 190, 0.72)';
      if (Math.hypot(exitX - startX, exitY - entryY) >= 4) {
        const clipped = clipSegmentToViewport(
          { x: startX, y: entryY },
          { x: exitX, y: exitY },
          canvasWidth,
          canvasHeight,
        );
        if (clipped) {
          ctx.save();
          ctx.strokeStyle = arrowColor;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(clipped.start.x, clipped.start.y);
          ctx.lineTo(clipped.end.x, clipped.end.y);
          ctx.stroke();
          ctx.restore();
        }
        if (isPointVisible({ x: exitX, y: exitY }, canvasWidth, canvasHeight, 8)) {
          drawChevron(ctx, exitX, exitY, exitY >= entryY, arrowColor);
        }
      }
    }
  }

  if (!showTooltip) return;

  ctx.setLineDash([]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = ps.tpColor;
  drawHLineIfVisible(ctx, visX.left, visX.right, tpY, canvasHeight);
  ctx.strokeStyle = ps.slColor;
  drawHLineIfVisible(ctx, visX.left, visX.right, slY, canvasHeight);
  ctx.strokeStyle = ps.entryColor;
  drawHLineIfVisible(ctx, visX.left, visX.right, entryY, canvasHeight);

  const risk = Math.abs(d.p1.price - d.slPrice);
  const reward = Math.abs(d.tpPrice - d.p1.price);
  const rr = risk > 0 ? reward / risk : 0;
  const tpPct = d.p1.price > 0 ? (reward / d.p1.price) * 100 : 0;
  const slPct = d.p1.price > 0 ? (risk / d.p1.price) * 100 : 0;

  const trailTag = trail
    ? trail.status === 'TP_HIT'
      ? ` · TP +${trail.rMultiple.toFixed(2)}R`
      : trail.status === 'STOP_HIT'
        ? ` · SL ${trail.rMultiple.toFixed(2)}R`
        : ` · ${trail.deltaPrice >= 0 ? '+' : ''}${(trail.deltaPrice / pipSize).toFixed(0)}p (${trail.rMultiple >= 0 ? '+' : ''}${trail.rMultiple.toFixed(2)}R)`
    : '';

  const entryTxt = `${d.pinnedToAgent ? '◆ ' : ''}${isShort ? 'SHORT' : 'LONG'} · R:R ${rr.toFixed(2)}${trailTag}`;
  const tpTxt = `TP +${(reward / pipSize).toFixed(0)}p (${tpPct.toFixed(2)}%)`;
  const slTxt = `SL -${(risk / pipSize).toFixed(0)}p (${slPct.toFixed(2)}%)`;

  ctx.font = '500 10px "JetBrains Mono", monospace';
  const clampedL = Math.max(0, visX.left);
  const clampedR = Math.min(canvasWidth, visX.right);
  const placeX = (text: string) => {
    const bw = ctx.measureText(text).width + 10;
    const rightOut = visX.rawRight + 8;
    if (!visX.clippedRight && rightOut + bw <= canvasWidth - 4) return rightOut;
    return Math.max(clampedL + 6, Math.min(canvasWidth - bw - 6, clampedR - bw - 8));
  };

  if (entryY >= 6 && entryY <= canvasHeight - 6) {
    drawBadge(ctx, entryTxt, placeX(entryTxt), entryY, 'rgba(8,8,8,0.94)', '#ffffff', '#444444');
  }
  if (tpY >= 6 && tpY <= canvasHeight - 6) {
    drawBadge(ctx, tpTxt, placeX(tpTxt), tpY, 'rgba(8,26,22,0.94)', '#0fb397', '#089981');
  }
  if (slY >= 6 && slY <= canvasHeight - 6) {
    drawBadge(ctx, slTxt, placeX(slTxt), slY, 'rgba(32,10,13,0.94)', '#f5505e', '#f23645');
  }

  const midX = (clampedL + clampedR) / 2;
  if (isPointVisible({ x: visX.rawLeft, y: entryY }, canvasWidth, canvasHeight)) {
    drawHandle(ctx, visX.rawLeft, entryY, '#ffffff');
  }
  if (isPointVisible({ x: visX.rawRight, y: entryY }, canvasWidth, canvasHeight)) {
    drawHandle(ctx, visX.rawRight, entryY, '#ffffff');
  }
  if (tpY >= -6 && tpY <= canvasHeight + 6) drawHandle(ctx, midX, tpY, '#089981');
  if (slY >= -6 && slY <= canvasHeight + 6) drawHandle(ctx, midX, slY, '#f23645');
}
