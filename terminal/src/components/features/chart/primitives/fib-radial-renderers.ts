import { clipSegmentToViewport, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import { computeGoldenSpiralPoints, formatFibRatioLabel, rayFarPoint } from '@/lib/drawings/fib-geometry-utils';
import { applyDash, drawHandle, hexToRgba } from './drawing-canvas-utils';
import { drawFibTrendLine } from './fib-linear-renderers';
import type { ScreenPoint } from '@/lib/drawings/drawing.types';
import type { FibConfig } from '@/lib/drawings/fib.types';

function drawHandles(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], w: number, h: number): void {
  for (const pt of pts) if (isPointVisible(pt, w, h)) drawHandle(ctx, pt.x, pt.y, '#2962ff');
}

function drawRay(
  ctx: CanvasRenderingContext2D, origin: ScreenPoint, target: ScreenPoint, span: number, w: number, h: number,
  color: string, width: number, style: FibConfig['levelsLineStyle'], label?: string,
): void {
  const seg = clipSegmentToViewport(origin, rayFarPoint(origin, target, span), w, h, 8);
  if (!seg) return;
  ctx.strokeStyle = hexToRgba(color, 0.85);
  ctx.lineWidth = width;
  applyDash(ctx, style);
  ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();
  if (label) {
    ctx.setLineDash([]);
    ctx.fillStyle = hexToRgba(color, 0.92);
    const lx = Math.max(6, Math.min(w - 42, target.x + 4));
    const ly = Math.max(12, Math.min(h - 8, target.y - 4));
    ctx.fillText(label, lx, ly);
  }
}

export function renderFibSpeedFan(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, p1: ScreenPoint, p2: ScreenPoint, w: number, h: number, showHandles: boolean,
): void {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const span = Math.max(w, h);
  const enabled = cfg.levels.filter((l) => l.enabled);

  // Reference bounding grid box
  ctx.save();
  ctx.strokeStyle = hexToRgba(cfg.trendLineColor, 0.35);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.strokeRect(Math.min(p1.x, p2.x) + 0.5, Math.min(p1.y, p2.y) + 0.5, Math.abs(dx), Math.abs(dy));
  ctx.restore();

  if (cfg.showBackground && cfg.backgroundOpacity > 0) {
    ctx.fillStyle = hexToRgba(cfg.trendLineColor, cfg.backgroundOpacity * 0.7);
    ctx.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(dx), Math.abs(dy));
  }

  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  drawFibTrendLine(ctx, [p1, p2], cfg, w, h);
  for (const lvl of enabled) {
    const r = cfg.reverse ? 1 - lvl.ratio : lvl.ratio;
    const lbl = cfg.showLabels && cfg.labelFormat !== 'none' ? formatFibRatioLabel(lvl.ratio, cfg.labelFormat) : undefined;
    drawRay(ctx, p1, { x: p2.x, y: p1.y + dy * r }, span, w, h, lvl.color, cfg.levelsLineWidth, cfg.levelsLineStyle, lbl);
    drawRay(ctx, p1, { x: p1.x + dx * r, y: p2.y }, span, w, h, lvl.color, cfg.levelsLineWidth, cfg.levelsLineStyle, lbl);
  }
  if (showHandles) drawHandles(ctx, [p1, p2], w, h);
}

export function renderFibCircles(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, p1: ScreenPoint, p2: ScreenPoint, w: number, h: number, showHandles: boolean,
): void {
  const baseR = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const enabled = cfg.levels.filter((l) => l.enabled).sort((a, b) => Math.abs(b.ratio) - Math.abs(a.ratio));
  drawFibTrendLine(ctx, [p1, p2], cfg, w, h);
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  for (const lvl of enabled) {
    const r = baseR * Math.abs(lvl.ratio);
    if (r < 1 || r > 8000) continue;
    ctx.beginPath(); ctx.arc(p1.x, p1.y, r, 0, Math.PI * 2);
    if (cfg.showBackground && cfg.backgroundOpacity > 0) {
      ctx.fillStyle = hexToRgba(lvl.color, cfg.backgroundOpacity * 0.55);
      ctx.fill();
    }
    ctx.strokeStyle = hexToRgba(lvl.color, 0.84);
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, cfg.levelsLineStyle);
    ctx.stroke();
    if (cfg.showLabels && cfg.labelFormat !== 'none') {
      const ly = p1.y - r - 3;
      if (ly >= 10 && ly <= h - 6 && p1.x >= -30 && p1.x <= w + 30) {
        ctx.setLineDash([]);
        ctx.fillStyle = hexToRgba(lvl.color, 0.92);
        ctx.fillText(formatFibRatioLabel(lvl.ratio, cfg.labelFormat), p1.x + 3, ly);
      }
    }
  }
  if (showHandles) drawHandles(ctx, [p1, p2], w, h);
}

export function renderFibSpiral(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, p1: ScreenPoint, p2: ScreenPoint, w: number, h: number, showHandles: boolean,
): void {
  drawFibTrendLine(ctx, [p1, p2], cfg, w, h);
  const pts = computeGoldenSpiralPoints(p1, p2, 3.25, 180);
  const color = cfg.levels.find((l) => l.enabled)?.color ?? '#ffffff';
  ctx.strokeStyle = hexToRgba(color, 0.9);
  ctx.lineWidth = Math.max(1.2, cfg.levelsLineWidth);
  applyDash(ctx, cfg.levelsLineStyle);
  ctx.beginPath();
  let drew = false;
  for (let i = 1; i < pts.length; i++) {
    const seg = clipSegmentToViewport(pts[i - 1], pts[i], w, h, 16);
    if (!seg) continue;
    ctx.moveTo(seg.start.x, seg.start.y);
    ctx.lineTo(seg.end.x, seg.end.y);
    drew = true;
  }
  if (drew) ctx.stroke();
  if (showHandles) drawHandles(ctx, [p1, p2], w, h);
}

export function renderFibArcs(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, p1: ScreenPoint, p2: ScreenPoint, w: number, h: number, showHandles: boolean,
): void {
  const baseR = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const upMove = p2.y < p1.y;
  const startA = upMove ? 0 : Math.PI;
  const endA = upMove ? Math.PI : Math.PI * 2;
  drawFibTrendLine(ctx, [p1, p2], cfg, w, h);
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  const enabled = cfg.levels.filter((l) => l.enabled).sort((a, b) => Math.abs(b.ratio) - Math.abs(a.ratio));
  for (const lvl of enabled) {
    const r = baseR * Math.abs(lvl.ratio);
    if (r < 1 || r > 8000) continue;
    ctx.beginPath(); ctx.arc(p2.x, p2.y, r, startA, endA);
    if (cfg.showBackground && cfg.backgroundOpacity > 0) {
      ctx.fillStyle = hexToRgba(lvl.color, cfg.backgroundOpacity * 0.5);
      ctx.fill();
    }
    ctx.strokeStyle = hexToRgba(lvl.color, 0.85);
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, cfg.levelsLineStyle);
    ctx.stroke();
    if (cfg.showLabels && cfg.labelFormat !== 'none') {
      const ly = upMove ? p2.y + r + 11 : p2.y - r - 4;
      if (ly >= 10 && ly <= h - 4 && p2.x >= -30 && p2.x <= w + 30) {
        ctx.setLineDash([]);
        ctx.fillStyle = hexToRgba(lvl.color, 0.92);
        ctx.fillText(formatFibRatioLabel(lvl.ratio, cfg.labelFormat), p2.x - 12, ly);
      }
    }
  }
  if (showHandles) drawHandles(ctx, [p1, p2], w, h);
}

export function renderFibWedge(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, path: readonly ScreenPoint[], w: number, h: number, showHandles: boolean,
): void {
  if (path.length < 2) return;
  const [a, b, c] = path;
  ctx.strokeStyle = hexToRgba(cfg.trendLineColor, 0.85);
  ctx.lineWidth = Math.max(1.1, cfg.levelsLineWidth);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  if (c) { ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); }
  ctx.stroke();

  if (c) {
    const rad = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y));
    const a1 = Math.atan2(b.y - a.y, b.x - a.x);
    let delta = Math.atan2(c.y - a.y, c.x - a.x) - a1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const ccw = delta < 0;
    const a2 = a1 + delta;
    const midA = a1 + delta / 2;

    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    const enabled = cfg.levels.filter((l) => l.enabled).sort((u, v) => Math.abs(v.ratio) - Math.abs(u.ratio));
    for (const lvl of enabled) {
      const r = rad * Math.abs(lvl.ratio);
      if (r < 2 || r > 8000) continue;
      if (cfg.showBackground && cfg.backgroundOpacity > 0) {
        ctx.fillStyle = hexToRgba(lvl.color, cfg.backgroundOpacity * 0.55);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.arc(a.x, a.y, r, a1, a2, ccw); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = hexToRgba(lvl.color, 0.88);
      ctx.lineWidth = cfg.levelsLineWidth;
      applyDash(ctx, cfg.levelsLineStyle);
      ctx.beginPath(); ctx.arc(a.x, a.y, r, a1, a2, ccw); ctx.stroke();
      if (cfg.showLabels && cfg.labelFormat !== 'none') {
        ctx.setLineDash([]);
        ctx.fillStyle = hexToRgba(lvl.color, 0.92);
        ctx.fillText(formatFibRatioLabel(lvl.ratio, cfg.labelFormat), a.x + Math.cos(midA) * r + 3, a.y + Math.sin(midA) * r - 3);
      }
    }
  }
  if (showHandles) drawHandles(ctx, path, w, h);
}

export function renderPitchfan(
  ctx: CanvasRenderingContext2D, cfg: FibConfig, path: readonly ScreenPoint[], w: number, h: number, showHandles: boolean,
): void {
  if (path.length < 2) return;
  const [a, b, c] = path;
  const span = Math.max(w, h);
  if (!c) {
    drawFibTrendLine(ctx, [a, b], { ...cfg, showTrendLine: true }, w, h);
    if (showHandles) drawHandles(ctx, path, w, h);
    return;
  }
  const mid = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
  const hx = (b.x - c.x) / 2;
  const hy = (b.y - c.y) / 2;
  drawFibTrendLine(ctx, [b, c], { ...cfg, showTrendLine: true }, w, h);
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  drawRay(ctx, a, mid, span, w, h, '#f23645', Math.max(1.2, cfg.levelsLineWidth), 'solid', cfg.showLabels ? '0' : undefined);
  for (const lvl of cfg.levels.filter((l) => l.enabled)) {
    const t1 = { x: mid.x + hx * lvl.ratio, y: mid.y + hy * lvl.ratio };
    const t2 = { x: mid.x - hx * lvl.ratio, y: mid.y - hy * lvl.ratio };
    if (cfg.showBackground && cfg.backgroundOpacity > 0) {
      const f1 = rayFarPoint(a, t1, span); const f2 = rayFarPoint(a, t2, span);
      ctx.fillStyle = hexToRgba(lvl.color, cfg.backgroundOpacity * 0.4);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(f1.x, f1.y); ctx.lineTo(f2.x, f2.y); ctx.closePath(); ctx.fill();
    }
    const lbl = cfg.showLabels && cfg.labelFormat !== 'none' ? formatFibRatioLabel(lvl.ratio, cfg.labelFormat) : undefined;
    drawRay(ctx, a, t1, span, w, h, lvl.color, cfg.levelsLineWidth, cfg.levelsLineStyle, lbl);
    drawRay(ctx, a, t2, span, w, h, lvl.color, cfg.levelsLineWidth, cfg.levelsLineStyle, lbl);
  }
  if (showHandles) drawHandles(ctx, path, w, h);
}
