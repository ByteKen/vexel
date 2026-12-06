import { clipSegmentToViewport, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import { computeMeasureMetrics, formatElapsedDuration } from '@/lib/drawings/drawing-geometry-utils';
import { evaluateForecastStatus, generateGhostFeedBars } from '@/lib/drawings/forecast-volume-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { applyDash, drawBadge, drawHandle, hexToRgba } from './drawing-canvas-utils';
import { drawArrowHead } from './drawing-extra-renderers';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';

function drawGhostCandles(
  ctx: CanvasRenderingContext2D,
  candles: Array<{ x: number; oY: number; hY: number; lY: number; cY: number; up: boolean }>,
  barWidth: number,
  tintColor: string,
  w: number,
): void {
  const useCustom = tintColor.toLowerCase() !== '#ffffff' && tintColor.toLowerCase() !== '#9598a1';
  const bodyW = Math.max(2, Math.min(14, barWidth * 0.68));
  ctx.setLineDash([]);
  for (const c of candles) {
    if (c.x < -16 || c.x > w + 16) continue;
    const base = useCustom ? tintColor : c.up ? '#089981' : '#f23645';
    ctx.strokeStyle = hexToRgba(base, 0.72);
    ctx.lineWidth = 1;
    const rx = Math.round(c.x) + 0.5;
    ctx.beginPath(); ctx.moveTo(rx, c.hY); ctx.lineTo(rx, c.lY); ctx.stroke();

    const top = Math.min(c.oY, c.cY);
    const bh = Math.max(1.5, Math.abs(c.cY - c.oY));
    ctx.fillStyle = hexToRgba(base, c.up ? 0.36 : 0.42);
    ctx.fillRect(c.x - bodyW / 2, top, bodyW, bh);
    ctx.strokeRect(c.x - bodyW / 2 + 0.5, top + 0.5, Math.max(1, bodyW - 1), bh);
  }
}

export function renderForecastTool(
  ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, p2: ScreenPoint,
  w: number, h: number, spec: SymbolSpec, stepSec: number, bars: readonly Bar[], showHandles: boolean,
): void {
  if (!d.p2) return;
  const status = evaluateForecastStatus(bars, d.p1, d.p2);
  const m = computeMeasureMetrics(d.p1, d.p2, spec, stepSec);
  const up = m.deltaPrice >= 0;
  const accent = status === 'SUCCESS' ? '#089981' : status === 'FAILURE' ? '#f23645' : up ? '#089981' : '#f23645';

  const left = Math.max(-4, Math.min(p1.x, p2.x));
  const right = Math.min(w + 4, Math.max(p1.x, p2.x));
  const top = Math.max(-4, Math.min(p1.y, p2.y));
  const bot = Math.min(h + 4, Math.max(p1.y, p2.y));
  if (right > left && bot > top) {
    ctx.fillStyle = hexToRgba(accent, status === 'IN_PROGRESS' ? 0.08 : 0.13);
    ctx.fillRect(left, top, right - left, bot - top);
    ctx.strokeStyle = hexToRgba(accent, 0.42);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(left + 0.5, top + 0.5, right - left, bot - top);
  }

  // Target horizontal boundary line
  if (p2.y >= -10 && p2.y <= h + 10) {
    ctx.strokeStyle = hexToRgba(accent, 0.85);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(left, Math.round(p2.y) + 0.5); ctx.lineTo(right, Math.round(p2.y) + 0.5); ctx.stroke();
  }

  // Forecast directional arrow
  const seg = clipSegmentToViewport(p1, p2, w, h, 10);
  if (seg) {
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1.8, d.lineWidth + 0.4);
    applyDash(ctx, d.lineStyle);
    ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();
    if (isPointVisible(p2, w, h, 16)) drawArrowHead(ctx, p1, p2, accent, 10);
  }

  const tag = status === 'SUCCESS' ? '✓ SUCCESS' : status === 'FAILURE' ? '✕ FAILURE' : 'FORECAST';
  const sign = up ? '+' : '';
  const txt = `${tag} · ${formatPrice(d.p2.price, spec.precision)} (${sign}${m.deltaPct.toFixed(2)}% · ${m.deltaPips.toFixed(0)}p · ${m.barCount}b ${formatElapsedDuration(m.elapsedSec)})`;
  const bx = Math.max(8, Math.min(w - 280, Math.min(p1.x, p2.x)));
  const by = Math.max(14, Math.min(h - 14, up ? Math.min(p1.y, p2.y) - 14 : Math.max(p1.y, p2.y) + 14));
  drawBadge(ctx, txt, bx, by, 'rgba(8,8,8,0.92)', '#ffffff', accent);

  if (showHandles) {
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, accent);
    if (isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, accent);
  }
}

export function renderBarsPattern(
  ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, p2: ScreenPoint,
  w: number, h: number, bars: readonly Bar[], isDraft: boolean, showHandles: boolean,
): void {
  if (!d.p2) return;
  const left = Math.min(p1.x, p2.x); const right = Math.max(p1.x, p2.x);
  const top = Math.min(p1.y, p2.y); const bot = Math.max(p1.y, p2.y);

  // During draft selection before capture, highlight source candle slice
  if (isDraft || !d.patternBars || d.patternBars.length < 2) {
    const loT = Math.min(d.p1.time, d.p2.time); const hiT = Math.max(d.p1.time, d.p2.time);
    const count = bars.filter((b) => b.time >= loT && b.time <= hiT).length;
    ctx.fillStyle = hexToRgba('#00bcd4', 0.1);
    ctx.fillRect(Math.max(0, left), 0, Math.max(2, Math.min(w, right) - Math.max(0, left)), h);
    ctx.strokeStyle = hexToRgba('#00bcd4', 0.75);
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(left + 0.5, 0); ctx.lineTo(left + 0.5, h);
    ctx.moveTo(right + 0.5, 0); ctx.lineTo(right + 0.5, h);
    ctx.stroke();
    drawBadge(ctx, `Bars pattern · ${count} bars selected`, Math.max(8, Math.min(w - 190, left + 8)), Math.max(24, Math.min(h - 24, p2.y - 16)), '#080808', '#00bcd4', '#00bcd4');
    return;
  }

  const bw = Math.max(8, right - left);
  const bh = Math.max(6, bot - top);
  const n = d.patternBars.length;
  const stepX = bw / Math.max(1, n - 1);
  const mapY = (norm: number) => bot - norm * bh;
  const candles = d.patternBars.map((pb, i) => ({
    x: left + i * stepX,
    oY: mapY(pb.o),
    hY: mapY(pb.h),
    lY: mapY(pb.l),
    cY: mapY(pb.c),
    up: pb.c >= pb.o,
  }));

  if (showHandles) {
    ctx.fillStyle = hexToRgba(d.color, 0.05);
    ctx.fillRect(left, top, bw, bh);
    ctx.strokeStyle = hexToRgba(d.color, 0.45);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(left + 0.5, top + 0.5, bw, bh);
  }
  drawGhostCandles(ctx, candles, n > 1 ? stepX : 8, d.color, w);
  if (showHandles) {
    drawBadge(ctx, `Pattern (${n}b)`, Math.max(6, left + 4), Math.max(12, top - 10), 'rgba(8,8,8,0.86)', d.color, hexToRgba(d.color, 0.5));
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#2962ff');
    if (isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, '#2962ff');
  }
}

export function renderGhostFeed(
  ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, p2: ScreenPoint,
  w: number, h: number, bars: readonly Bar[], stepSec: number,
  priceToY: (price: number) => number | null, timeToX: (time: number) => number | null, showHandles: boolean,
): void {
  if (!d.p2) return;
  const tail = bars.slice(-40);
  const avgRange = tail.length > 0 ? tail.reduce((s, b) => s + (b.high - b.low), 0) / tail.length : Math.abs(d.p2.price - d.p1.price) * 0.08;
  const synth = generateGhostFeedBars(d.id, d.p1, d.p2, stepSec, avgRange);

  // Subtle dashed directional guide
  const seg = clipSegmentToViewport(p1, p2, w, h, 8);
  if (seg) {
    ctx.strokeStyle = hexToRgba(d.color, showHandles ? 0.55 : 0.28);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();
  }

  const projected: Array<{ x: number; oY: number; hY: number; lY: number; cY: number; up: boolean }> = [];
  for (let i = 0; i < synth.length; i++) {
    const b = synth[i];
    const x = timeToX(b.time) ?? (p1.x + ((p2.x - p1.x) * (i + 1)) / synth.length);
    const oY = priceToY(b.open); const hY = priceToY(b.high); const lY = priceToY(b.low); const cY = priceToY(b.close);
    if (oY === null || hY === null || lY === null || cY === null) continue;
    projected.push({ x, oY, hY, lY, cY, up: b.close >= b.open });
  }
  const spacing = projected.length >= 2 ? Math.abs(projected[1].x - projected[0].x) : 8;
  drawGhostCandles(ctx, projected, spacing, d.color, w);

  if (showHandles) {
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#2962ff');
    if (isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, '#2962ff');
  }
}

export function renderSectorTool(
  ctx: CanvasRenderingContext2D, d: DrawingItem, path: readonly ScreenPoint[],
  w: number, h: number, showHandles: boolean,
): void {
  if (path.length < 2) return;
  const [a, b, c] = path;
  const rad = Math.hypot(b.x - a.x, b.y - a.y);
  if (!c) {
    ctx.strokeStyle = d.color; ctx.lineWidth = d.lineWidth; applyDash(ctx, d.lineStyle);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (showHandles) { drawHandle(ctx, a.x, a.y, '#2962ff'); drawHandle(ctx, b.x, b.y, '#2962ff'); }
    return;
  }
  const a1 = Math.atan2(b.y - a.y, b.x - a.x);
  let delta = Math.atan2(c.y - a.y, c.x - a.x) - a1;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const ccw = delta < 0;
  const a2 = a1 + delta;

  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.arc(a.x, a.y, Math.max(1, rad), a1, a2, ccw);
  ctx.closePath();
  ctx.fillStyle = hexToRgba(d.color, d.opacity || 0.14);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(d.color, 0.92);
  ctx.lineWidth = d.lineWidth;
  applyDash(ctx, d.lineStyle);
  ctx.stroke();

  const deg = Math.abs((delta * 180) / Math.PI);
  const midA = a1 + delta / 2;
  const lr = Math.min(rad * 0.58, Math.max(24, rad - 18));
  if (showHandles || deg >= 1) {
    drawBadge(ctx, `${deg.toFixed(1)}°`, a.x + Math.cos(midA) * lr - 16, a.y + Math.sin(midA) * lr, 'rgba(8,8,8,0.86)', d.color, hexToRgba(d.color, 0.45));
  }
  if (showHandles) {
    for (const pt of path) if (isPointVisible(pt, w, h)) drawHandle(ctx, pt.x, pt.y, '#2962ff');
  }
}
