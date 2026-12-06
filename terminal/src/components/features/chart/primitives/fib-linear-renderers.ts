import { clipSegmentToViewport, clipVerticalRange, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import {
  computeFibExtensionPrice,
  computeFibRetracementPrice,
  formatFibRatioLabel,
  resolveFibSpanX,
} from '@/lib/drawings/fib-geometry-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { applyDash, drawHandle, hexToRgba } from './drawing-canvas-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { FibConfig } from '@/lib/drawings/fib.types';

export function drawFibTrendLine(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], cfg: FibConfig, w: number, h: number): void {
  if (!cfg.showTrendLine || pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = hexToRgba(cfg.trendLineColor, 0.85);
  ctx.lineWidth = 1;
  applyDash(ctx, cfg.trendLineStyle);
  ctx.beginPath();
  for (let i = 1; i < pts.length; i++) {
    const seg = clipSegmentToViewport(pts[i - 1], pts[i], w, h, 8);
    if (!seg) continue;
    ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawHorizontalLevels(
  ctx: CanvasRenderingContext2D, cfg: FibConfig,
  rows: Array<{ ratio: number; price: number; color: string; y: number }>,
  left: number, right: number, canvasWidth: number, canvasHeight: number, precision: number,
): void {
  const visL = Math.max(-4, left);
  const visR = Math.min(canvasWidth + 4, right);
  if (visR <= visL) return;
  const visW = visR - visL;

  if (cfg.showBackground && cfg.backgroundOpacity > 0 && rows.length >= 2) {
    const sorted = [...rows].sort((a, b) => a.y - b.y);
    for (let i = 0; i < sorted.length - 1; i++) {
      const band = clipVerticalRange(sorted[i].y, sorted[i + 1].y, canvasHeight, 0, 4);
      if (!band) continue;
      ctx.fillStyle = hexToRgba(sorted[i + 1].color, cfg.backgroundOpacity);
      ctx.fillRect(visL, band.top, visW, band.height);
    }
  }

  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.textBaseline = 'alphabetic';
  const align = cfg.labelAlign;
  ctx.textAlign = align;
  const textX =
    align === 'right'
      ? Math.min(canvasWidth - 6, visR - 6)
      : align === 'center'
        ? (visL + visR) / 2
        : Math.max(6, visL + 6);

  for (const row of rows) {
    if (row.y < -18 || row.y > canvasHeight + 18) continue;
    const y = Math.round(row.y) + 0.5;
    ctx.strokeStyle = hexToRgba(row.color, 0.88);
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, cfg.levelsLineStyle);
    ctx.beginPath();
    ctx.moveTo(visL, y);
    ctx.lineTo(visR, y);
    ctx.stroke();

    if (cfg.showLabels && (cfg.labelFormat !== 'none' || cfg.showPrices)) {
      const ratioTxt = formatFibRatioLabel(row.ratio, cfg.labelFormat);
      const priceTxt = cfg.showPrices ? `(${formatPrice(row.price, precision)})` : '';
      const txt = [ratioTxt, priceTxt].filter(Boolean).join(' ');
      if (txt) {
        ctx.setLineDash([]);
        ctx.fillStyle = hexToRgba(row.color, 0.94);
        ctx.fillText(txt, textX, y - 4);
      }
    }
  }
  ctx.textAlign = 'left';
}

export function renderFibRetracement(
  ctx: CanvasRenderingContext2D, d: DrawingItem, cfg: FibConfig, p1: ScreenPoint, p2: ScreenPoint,
  canvasWidth: number, canvasHeight: number, precision: number, priceToY: (price: number) => number | null, showHandles: boolean,
): void {
  if (!d.p2) return;
  const { left, right } = resolveFibSpanX(p1.x, p2.x, canvasWidth, cfg.extendMode);
  const rows: Array<{ ratio: number; price: number; color: string; y: number }> = [];
  for (const lvl of cfg.levels) {
    if (!lvl.enabled) continue;
    const price = computeFibRetracementPrice(d.p1.price, d.p2.price, lvl.ratio, cfg.reverse);
    const y = priceToY(price);
    if (y !== null) rows.push({ ratio: lvl.ratio, price, color: lvl.color, y });
  }
  drawHorizontalLevels(ctx, cfg, rows, left, right, canvasWidth, canvasHeight, precision);
  drawFibTrendLine(ctx, [p1, p2], cfg, canvasWidth, canvasHeight);
  if (showHandles) {
    if (isPointVisible(p1, canvasWidth, canvasHeight)) drawHandle(ctx, p1.x, p1.y, '#2962ff');
    if (isPointVisible(p2, canvasWidth, canvasHeight)) drawHandle(ctx, p2.x, p2.y, '#2962ff');
  }
}

export function renderFibExtension(
  ctx: CanvasRenderingContext2D, d: DrawingItem, cfg: FibConfig, path: readonly ScreenPoint[],
  canvasWidth: number, canvasHeight: number, precision: number, priceToY: (price: number) => number | null, showHandles: boolean,
): void {
  if (path.length < 2 || !d.path || d.path.length < 2) return;
  const [a, b, c = b] = path;
  const [pa, pb, pc = pb] = d.path;
  drawFibTrendLine(ctx, path.length >= 3 ? [a, b, c] : [a, b], { ...cfg, showTrendLine: true }, canvasWidth, canvasHeight);

  if (path.length >= 3) {
    const endX = Math.max(b.x, c.x + Math.max(90, Math.abs(b.x - a.x)));
    const { left, right } = resolveFibSpanX(c.x, endX, canvasWidth, cfg.extendMode);
    const rows: Array<{ ratio: number; price: number; color: string; y: number }> = [];
    for (const lvl of cfg.levels) {
      if (!lvl.enabled) continue;
      const price = computeFibExtensionPrice(pa.price, pb.price, pc.price, lvl.ratio, cfg.reverse);
      const y = priceToY(price);
      if (y !== null) rows.push({ ratio: lvl.ratio, price, color: lvl.color, y });
    }
    drawHorizontalLevels(ctx, cfg, rows, left, right, canvasWidth, canvasHeight, precision);
  }
  if (showHandles) {
    for (const pt of path) if (isPointVisible(pt, canvasWidth, canvasHeight)) drawHandle(ctx, pt.x, pt.y, '#2962ff');
  }
}

export function renderFibChannel(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, path: readonly ScreenPoint[], canvasWidth: number, canvasHeight: number, showHandles: boolean,
): void {
  if (path.length < 2) return;
  const [a, b, c] = path;
  const ox = c ? c.x - a.x : 0;
  const oy = c ? c.y - a.y : 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(1e-3, Math.hypot(dx, dy));
  const ext = Math.max(canvasWidth, canvasHeight) * 2.5;
  const extL = cfg.extendMode === 'left' || cfg.extendMode === 'both';
  const extR = cfg.extendMode === 'right' || cfg.extendMode === 'both';

  const makeLine = (ratio: number): [ScreenPoint, ScreenPoint] => {
    const r = cfg.reverse ? 1 - ratio : ratio;
    const s0 = { x: a.x + ox * r, y: a.y + oy * r };
    const e0 = { x: b.x + ox * r, y: b.y + oy * r };
    return [
      extL ? { x: s0.x - (dx / len) * ext, y: s0.y - (dy / len) * ext } : s0,
      extR ? { x: e0.x + (dx / len) * ext, y: e0.y + (dy / len) * ext } : e0,
    ];
  };

  const enabled = cfg.levels.filter((l) => l.enabled).sort((u, v) => u.ratio - v.ratio);
  if (c && cfg.showBackground && cfg.backgroundOpacity > 0 && enabled.length >= 2) {
    for (let i = 0; i < enabled.length - 1; i++) {
      const [s1, e1] = makeLine(enabled[i].ratio);
      const [s2, e2] = makeLine(enabled[i + 1].ratio);
      ctx.fillStyle = hexToRgba(enabled[i + 1].color, cfg.backgroundOpacity);
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y); ctx.lineTo(e1.x, e1.y); ctx.lineTo(e2.x, e2.y); ctx.lineTo(s2.x, s2.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  const list = c ? enabled : [{ ratio: 0, color: enabled[0]?.color ?? '#ffffff', enabled: true }];
  for (const lvl of list) {
    const [s, e] = makeLine(lvl.ratio);
    const seg = clipSegmentToViewport(s, e, canvasWidth, canvasHeight, 8);
    if (!seg) continue;
    ctx.strokeStyle = hexToRgba(lvl.color, 0.88);
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, cfg.levelsLineStyle);
    ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();
    if (c && cfg.showLabels && cfg.labelFormat !== 'none') {
      const txt = formatFibRatioLabel(lvl.ratio, cfg.labelFormat);
      ctx.setLineDash([]);
      ctx.fillStyle = hexToRgba(lvl.color, 0.92);
      ctx.fillText(txt, Math.max(6, Math.min(canvasWidth - 44, seg.start.x + 6)), seg.start.y - 4);
    }
  }
  if (showHandles) {
    for (const pt of path) if (isPointVisible(pt, canvasWidth, canvasHeight)) drawHandle(ctx, pt.x, pt.y, '#2962ff');
  }
}

export function renderFibTimeLines(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, anchors: readonly ScreenPoint[], originX: number, stepDx: number,
  canvasWidth: number, canvasHeight: number, showHandles: boolean,
): void {
  drawFibTrendLine(ctx, anchors, cfg, canvasWidth, canvasHeight);
  const enabled = cfg.levels.filter((l) => l.enabled);
  const xs: Array<{ x: number; ratio: number; color: string }> = [];
  for (const lvl of enabled) {
    const x = originX + stepDx * (cfg.reverse ? -lvl.ratio : lvl.ratio);
    if (Number.isFinite(x)) xs.push({ x, ratio: lvl.ratio, color: lvl.color });
  }
  if (cfg.showBackground && cfg.backgroundOpacity > 0 && xs.length >= 2) {
    const sorted = [...xs].sort((u, v) => u.x - v.x);
    for (let i = 0; i < sorted.length - 1; i++) {
      const l = Math.max(0, sorted[i].x);
      const r = Math.min(canvasWidth, sorted[i + 1].x);
      if (r <= l) continue;
      ctx.fillStyle = hexToRgba(sorted[i + 1].color, cfg.backgroundOpacity);
      ctx.fillRect(l, 0, r - l, canvasHeight);
    }
  }
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  for (const row of xs) {
    if (row.x < -8 || row.x > canvasWidth + 8) continue;
    const rx = Math.round(row.x) + 0.5;
    ctx.strokeStyle = hexToRgba(row.color, 0.84);
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, cfg.levelsLineStyle);
    ctx.beginPath(); ctx.moveTo(rx, 0); ctx.lineTo(rx, canvasHeight); ctx.stroke();
    if (cfg.showLabels && cfg.labelFormat !== 'none') {
      ctx.setLineDash([]);
      ctx.fillStyle = hexToRgba(row.color, 0.92);
      ctx.fillText(formatFibRatioLabel(row.ratio, cfg.labelFormat), rx + 4, canvasHeight - 10);
    }
  }
  if (showHandles) {
    for (const pt of anchors) if (isPointVisible(pt, canvasWidth, canvasHeight)) drawHandle(ctx, pt.x, pt.y, '#2962ff');
  }
}
