import {
  clipHorizontalRange,
  clipParallelChannelToViewport,
  clipVerticalRange,
  isPointVisible,
} from '@/lib/drawings/drawing-clip-utils';
import { computeMeasureMetrics, formatElapsedDuration } from '@/lib/drawings/drawing-geometry-utils';
import {
  EMOJI_FONT_STACK,
  EMOJI_ROTATE_HANDLE_OFFSET,
  ensureTwemojiFontLoaded,
  resolveEmojiGlyph,
  resolveEmojiHalfExtent,
  resolveEmojiOpacity,
  resolveEmojiRotationDeg,
  resolveEmojiSizePx,
} from '@/lib/drawings/emoji-geometry-utils';
import { drawBadge, drawBoxHandles, drawHandle, hexToRgba } from './drawing-canvas-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';

export function drawArrowHead(ctx: CanvasRenderingContext2D, from: ScreenPoint, to: ScreenPoint, color: string, size = 9): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - size * Math.cos(angle - Math.PI / 6), to.y - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(to.x - size * Math.cos(angle + Math.PI / 6), to.y - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function renderParallelChannel(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  slY: number | null,
  canvasWidth: number,
  canvasHeight: number,
  showHandles: boolean,
): void {
  const dy = slY !== null ? slY - p1.y : 36;
  const ch = clipParallelChannelToViewport(p1, p2, dy, canvasWidth, canvasHeight);
  if (!ch) return;

  ctx.save();
  ctx.fillStyle = hexToRgba(d.color, d.opacity || 0.08);
  ctx.beginPath();
  ctx.moveTo(ch.a1.x, ch.a1.y);
  ctx.lineTo(ch.a2.x, ch.a2.y);
  ctx.lineTo(ch.b2.x, ch.b2.y);
  ctx.lineTo(ch.b1.x, ch.b1.y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = d.color;
  ctx.beginPath();
  ctx.moveTo(ch.a1.x, ch.a1.y);
  ctx.lineTo(ch.a2.x, ch.a2.y);
  ctx.moveTo(ch.b1.x, ch.b1.y);
  ctx.lineTo(ch.b2.x, ch.b2.y);
  ctx.stroke();

  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = hexToRgba(d.color, 0.48);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ch.a1.x, ch.a1.y + dy / 2);
  ctx.lineTo(ch.a2.x, ch.a2.y + dy / 2);
  ctx.stroke();
  ctx.restore();

  if (showHandles) {
    if (isPointVisible(p1, canvasWidth, canvasHeight)) drawHandle(ctx, p1.x, p1.y, d.color);
    if (isPointVisible(p2, canvasWidth, canvasHeight)) drawHandle(ctx, p2.x, p2.y, d.color);
    const mid = { x: (ch.b1.x + ch.b2.x) / 2, y: (ch.b1.y + ch.b2.y) / 2 };
    if (isPointVisible(mid, canvasWidth, canvasHeight)) drawHandle(ctx, mid.x, mid.y, d.color);
  }
}

export function renderRangeTool(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  spec: SymbolSpec,
  stepSec: number,
  showHandles: boolean,
  isEditing = false,
): void {
  if (!d.p2) return;
  const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, { minWidth: 6, pad: 4 });
  const visY = clipVerticalRange(p1.y, p2.y, canvasHeight, 4, 4);
  if (!visX || !visY) return;

  const m = computeMeasureMetrics(d.p1, d.p2, spec, stepSec);
  const up = m.deltaPrice >= 0;
  const isDateOnly = d.kind === 'date-range';
  const accent = isDateOnly ? (d.color || '#9a9a9a') : up ? '#089981' : '#f23645';

  ctx.save();
  ctx.fillStyle = isDateOnly
    ? hexToRgba(d.color || '#ffffff', d.opacity > 0 && d.opacity <= 0.35 ? d.opacity : 0.06)
    : up
      ? 'rgba(8,153,129,0.13)'
      : 'rgba(242,54,69,0.13)';
  ctx.fillRect(visX.left, visY.top, visX.width, visY.height);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(visX.left + 0.5, visY.top + 0.5, visX.width, visY.height);
  ctx.setLineDash([]);

  // Center guide arrows matching TradingView Price / Date range styling
  if (d.kind !== 'date-range' && visY.height > 16) {
    const cx = (Math.max(0, visX.left) + Math.min(canvasWidth, visX.right)) / 2;
    const fromY = p2.y >= p1.y ? visY.top : visY.bottom;
    const toY = p2.y >= p1.y ? visY.bottom : visY.top;
    ctx.beginPath(); ctx.moveTo(cx, fromY); ctx.lineTo(cx, toY); ctx.stroke();
    drawArrowHead(ctx, { x: cx, y: fromY }, { x: cx, y: toY }, accent, 7);
  }
  if (d.kind !== 'price-range' && visX.width > 16) {
    const cy = (Math.max(0, visY.top) + Math.min(canvasHeight, visY.bottom)) / 2;
    const fromX = p2.x >= p1.x ? visX.left : visX.right;
    const toX = p2.x >= p1.x ? visX.right : visX.left;
    ctx.beginPath(); ctx.moveTo(fromX, cy); ctx.lineTo(toX, cy); ctx.stroke();
    drawArrowHead(ctx, { x: fromX, y: cy }, { x: toX, y: cy }, accent, 7);
  }
  ctx.restore();

  const dur = formatElapsedDuration(m.elapsedSec);
  const sign = up ? '+' : '';
  const pricePart = `${sign}${m.deltaPrice.toFixed(spec.precision)} (${sign}${m.deltaPct.toFixed(2)}%) · ${m.deltaPips.toFixed(0)}p`;
  const datePart = `${m.barCount} bars · ${dur}`;
  const baseLabel =
    d.kind === 'price-range' ? pricePart : d.kind === 'date-range' ? datePart : `${pricePart} | ${datePart}`;
  const label = d.label ? `${d.label} · ${baseLabel}` : baseLabel;
  const estW = label.length * 6 + 16;
  const tagX = Math.max(8, Math.min(canvasWidth - estW, visX.left + visX.width / 2 - estW / 2));
  const rawTagY = d.kind === 'date-range' ? visY.bottom + 12 : up ? visY.top - 12 : visY.bottom + 12;
  const tagY = Math.max(12, Math.min(canvasHeight - 12, rawTagY));
  if (!isEditing) {
    drawBadge(ctx, `${d.pinnedToAgent ? '◆ ' : ''}${label}`, tagX, tagY, '#050505', '#ffffff', accent);
  }

  if (showHandles) {
    drawBoxHandles(ctx, p1, p2, canvasWidth, canvasHeight, false);
  }
}

export function renderEmojiDrawing(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  selected: boolean,
  hovered: boolean,
  requestRedraw?: () => void,
): void {
  ensureTwemojiFontLoaded(requestRedraw);
  const size = resolveEmojiSizePx(d);
  const half = resolveEmojiHalfExtent(size);
  const rotDeg = resolveEmojiRotationDeg(d);
  const bound = half + EMOJI_ROTATE_HANDLE_OFFSET + 16;
  if (p1.x + bound < 0 || p1.x - bound > canvasWidth || p1.y + bound < 0 || p1.y - bound > canvasHeight) {
    return;
  }

  ctx.save();
  ctx.translate(p1.x, p1.y);
  if (rotDeg !== 0) ctx.rotate((rotDeg * Math.PI) / 180);

  ctx.globalAlpha = resolveEmojiOpacity(d);
  const glyphPx = Math.max(14, Math.round(size * 0.82));
  ctx.font = `${glyphPx}px ${EMOJI_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(resolveEmojiGlyph(d), 0, glyphPx * 0.05);
  ctx.globalAlpha = 1;

  if (selected || hovered) {
    const left = Math.round(-half) + 0.5;
    const top = Math.round(-half) + 0.5;
    const span = Math.round(half * 2);
    ctx.setLineDash(selected ? [] : [4, 3]);
    ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = selected ? 1.5 : 1.15;
    ctx.strokeRect(left, top, span, span);
    ctx.setLineDash([]);
    if (selected) {
      const knobY = -half - EMOJI_ROTATE_HANDLE_OFFSET;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, -half);
      ctx.lineTo(0, knobY + 5);
      ctx.stroke();

      ctx.fillStyle = '#0b0c10';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      for (const [cx, cy] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, knobY, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, knobY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  if (selected && rotDeg !== 0) {
    drawBadge(ctx, `${rotDeg}°`, p1.x + half + 10, p1.y - half - 4, 'rgba(10,10,14,0.88)', '#e5e5e5', '#404040');
  }
  if (d.pinnedToAgent) {
    drawBadge(ctx, '◆', p1.x + half + 6, p1.y + half, 'rgba(0,0,0,0.88)', '#ffffff', '#525252');
  }
}
