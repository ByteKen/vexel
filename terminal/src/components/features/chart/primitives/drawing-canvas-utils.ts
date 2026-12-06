import { computeBoxHandlePoints } from '@/lib/drawings/box-handle-utils';
import { clipHorizontalRange, clipVerticalRange, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import { computeMeasureMetrics } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem, LineStrokeStyle, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255,255,255,${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function applyDash(ctx: CanvasRenderingContext2D, style: LineStrokeStyle): void {
  if (style === 'dashed') ctx.setLineDash([6, 4]);
  else if (style === 'dotted') ctx.setLineDash([2, 3]);
  else ctx.setLineDash([]);
}

export function drawHandle(ctx: CanvasRenderingContext2D, x: number, y: number, color = '#ffffff'): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#000000';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.restore();
}

/** Draws TradingView-style 8 resize handles: 4 circular corners + 4 rounded-square edge midpoints. */
export function drawBoxHandles(
  ctx: CanvasRenderingContext2D,
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  extendRight: boolean,
  accent = '#2962ff',
): void {
  const handles = computeBoxHandlePoints(p1, p2, canvasWidth, extendRight);
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = '#0b0c10';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  for (const h of handles) {
    if (!isPointVisible({ x: h.x, y: h.y }, canvasWidth, canvasHeight, 10)) continue;
    ctx.beginPath();
    if (h.shape === 'circle') {
      ctx.arc(h.x, h.y, 4.6, 0, Math.PI * 2);
    } else {
      ctx.roundRect(h.x - 4.5, h.y - 4.5, 9, 9, 2.4);
    }
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg = 'rgba(0,0,0,0.84)',
  fg = '#e5e5e5',
  border = '#333333',
): void {
  ctx.save();
  ctx.font = '500 10px "JetBrains Mono", monospace';
  const w = ctx.measureText(text).width + 10;
  const h = 16;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y - h / 2, w, h, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + 5, y + 0.5);
  ctx.restore();
}

export function renderMeasureDrawing(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  spec: SymbolSpec,
  stepSec: number,
): void {
  if (!d.p2) return;
  const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, { minWidth: 2, pad: 4 });
  const visY = clipVerticalRange(p1.y, p2.y, canvasHeight, 2, 4);
  if (!visX || !visY) return;
  const m = computeMeasureMetrics(d.p1, d.p2, spec, stepSec);
  const up = m.deltaPrice >= 0;
  const accent = up ? '#089981' : '#f23645';

  ctx.fillStyle = up ? 'rgba(8,153,129,0.14)' : 'rgba(242,54,69,0.14)';
  ctx.fillRect(visX.left, visY.top, visX.width, visY.height);
  ctx.strokeStyle = accent;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(visX.left, visY.top, visX.width, visY.height);

  const txt = `${up ? '+' : ''}${m.deltaPrice.toFixed(spec.precision)} (${up ? '+' : ''}${m.deltaPct.toFixed(2)}%) · ${m.deltaPips.toFixed(0)}p · ${m.barCount} bars`;
  const bx = Math.max(8, Math.min(canvasWidth - 200, visX.left + Math.max(0, visX.width / 2 - 90)));
  const by = Math.max(12, Math.min(canvasHeight - 12, up ? visY.top - 12 : visY.bottom + 12));
  drawBadge(ctx, txt, bx, by, '#000000', '#ffffff', accent);
}
