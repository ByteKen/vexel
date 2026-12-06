import { clipSegmentToViewport, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import {
  computeFixedSquareCorner,
  formatFibRatioLabel,
  formatGannFanRatio,
  rayFarPoint,
} from '@/lib/drawings/fib-geometry-utils';
import { applyDash, drawHandle, hexToRgba } from './drawing-canvas-utils';
import type { ScreenPoint } from '@/lib/drawings/drawing.types';
import type { FibConfig } from '@/lib/drawings/fib.types';

function drawSeg(
  ctx: CanvasRenderingContext2D,
  a: ScreenPoint,
  b: ScreenPoint,
  w: number,
  h: number,
  color: string,
  width: number,
  dash: number[] = [],
): void {
  const seg = clipSegmentToViewport(a, b, w, h, 6);
  if (!seg) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(seg.start.x, seg.start.y);
  ctx.lineTo(seg.end.x, seg.end.y);
  ctx.stroke();
}

export function renderGannBoxOrSquare(
  ctx: CanvasRenderingContext2D,
  mode: 'box' | 'square' | 'square-fixed',
  cfg: FibConfig,
  p1: ScreenPoint,
  p2: ScreenPoint,
  w: number,
  h: number,
  showHandles: boolean,
): void {
  const corner = mode === 'square-fixed' ? computeFixedSquareCorner(p1, p2) : p2;
  const left = Math.min(p1.x, corner.x);
  const right = Math.max(p1.x, corner.x);
  const top = Math.min(p1.y, corner.y);
  const bottom = Math.max(p1.y, corner.y);
  const bw = right - left;
  const bh = bottom - top;
  if (bw < 1 && bh < 1) return;

  const enabled = cfg.levels.filter((l) => l.enabled).sort((a, b) => a.ratio - b.ratio);

  // Translucent shaded bands inside box
  if (cfg.showBackground && cfg.backgroundOpacity > 0 && enabled.length >= 2) {
    for (let i = 0; i < enabled.length - 1; i++) {
      const y1 = top + bh * enabled[i].ratio;
      const y2 = top + bh * enabled[i + 1].ratio;
      const clampedT = Math.max(0, Math.min(y1, y2));
      const clampedB = Math.min(h, Math.max(y1, y2));
      const clampedL = Math.max(0, left);
      const clampedR = Math.min(w, right);
      if (clampedB > clampedT && clampedR > clampedL) {
        ctx.fillStyle = hexToRgba(enabled[i + 1].color, cfg.backgroundOpacity);
        ctx.fillRect(clampedL, clampedT, clampedR - clampedL, clampedB - clampedT);
      }
    }
  }

  // Horizontal price & vertical time division grid
  ctx.font = '500 9px "JetBrains Mono", monospace';
  for (const lvl of enabled) {
    const r = cfg.reverse ? 1 - lvl.ratio : lvl.ratio;
    const gy = Math.round(top + bh * r) + 0.5;
    const gx = Math.round(left + bw * r) + 0.5;
    const stroke = hexToRgba(lvl.color, 0.78);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = cfg.levelsLineWidth;
    applyDash(ctx, lvl.ratio === 0 || lvl.ratio === 1 ? 'solid' : cfg.levelsLineStyle);
    if (gy >= -6 && gy <= h + 6) {
      ctx.beginPath(); ctx.moveTo(Math.max(-4, left), gy); ctx.lineTo(Math.min(w + 4, right), gy); ctx.stroke();
    }
    if (gx >= -6 && gx <= w + 6) {
      ctx.beginPath(); ctx.moveTo(gx, Math.max(-4, top)); ctx.lineTo(gx, Math.min(h + 4, bottom)); ctx.stroke();
    }
    if (cfg.showLabels && cfg.labelFormat !== 'none') {
      const lbl = formatFibRatioLabel(lvl.ratio, cfg.labelFormat);
      ctx.setLineDash([]);
      ctx.fillStyle = hexToRgba(lvl.color, 0.9);
      if (gy >= 10 && gy <= h - 4 && left >= -30 && left <= w - 20) ctx.fillText(lbl, Math.max(4, left + 3), gy - 3);
      if (lvl.ratio > 0 && lvl.ratio < 1 && gx >= 4 && gx <= w - 26 && bottom >= 12 && bottom <= h + 12) {
        ctx.fillText(lbl, gx + 2, Math.min(h - 4, bottom - 3));
      }
    }
  }

  // Internal Gann fan diagonals for Square & Box
  const tl = { x: left, y: top }; const tr = { x: right, y: top };
  const bl = { x: left, y: bottom }; const br = { x: right, y: bottom };
  if (cfg.showTrendLine || mode !== 'box') {
    const diagCol = hexToRgba(cfg.trendLineColor, 0.58);
    drawSeg(ctx, bl, tr, w, h, diagCol, 1);
    drawSeg(ctx, tl, br, w, h, diagCol, 1);
    if (mode !== 'box') {
      const midT = { x: left + bw / 2, y: top }; const midB = { x: left + bw / 2, y: bottom };
      const midL = { x: left, y: top + bh / 2 }; const midR = { x: right, y: top + bh / 2 };
      const fanCol = hexToRgba(cfg.trendLineColor, 0.42);
      drawSeg(ctx, bl, midT, w, h, fanCol, 1, [3, 3]);
      drawSeg(ctx, bl, midR, w, h, fanCol, 1, [3, 3]);
      drawSeg(ctx, tl, midB, w, h, fanCol, 1, [3, 3]);
      drawSeg(ctx, tl, midR, w, h, fanCol, 1, [3, 3]);
      // Inscribed Gann diamond
      drawSeg(ctx, midT, midR, w, h, hexToRgba('#ffffff', 0.28), 1);
      drawSeg(ctx, midR, midB, w, h, hexToRgba('#ffffff', 0.28), 1);
      drawSeg(ctx, midB, midL, w, h, hexToRgba('#ffffff', 0.28), 1);
      drawSeg(ctx, midL, midT, w, h, hexToRgba('#ffffff', 0.28), 1);
      // Concentric quarter-ellipses clipped inside the square
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, bw, bh);
      ctx.clip();
      for (const frac of [0.5, 1]) {
        ctx.beginPath();
        ctx.ellipse(left, bottom, Math.max(1, bw * frac), Math.max(1, bh * frac), 0, -Math.PI / 2, 0);
        ctx.strokeStyle = hexToRgba('#00bcd4', 0.36);
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Outer crisp border
  ctx.setLineDash([]);
  ctx.strokeStyle = hexToRgba('#d1d4dc', 0.55);
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, bw, bh);

  if (showHandles) {
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#2962ff');
    if (isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, '#2962ff');
    if (mode === 'square-fixed' && isPointVisible(corner, w, h)) drawHandle(ctx, corner.x, corner.y, '#9598a1');
  }
}

export function renderGannFan(
  ctx: CanvasRenderingContext2D,
  cfg: FibConfig,
  p1: ScreenPoint,
  p2: ScreenPoint,
  w: number,
  h: number,
  showHandles: boolean,
): void {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const span = Math.max(w, h);
  const enabled = cfg.levels
    .filter((l) => l.enabled && l.ratio > 0)
    .sort((a, b) => a.ratio - b.ratio);

  const rays = enabled.map((lvl) => {
    const target = { x: p1.x + dx, y: p1.y + dy * lvl.ratio };
    return { lvl, target, far: rayFarPoint(p1, target, span) };
  });

  if (cfg.showBackground && cfg.backgroundOpacity > 0 && rays.length >= 2) {
    for (let i = 0; i < rays.length - 1; i++) {
      ctx.fillStyle = hexToRgba(rays[i + 1].lvl.color, cfg.backgroundOpacity);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(rays[i].far.x, rays[i].far.y);
      ctx.lineTo(rays[i + 1].far.x, rays[i + 1].far.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  for (const r of rays) {
    const seg = clipSegmentToViewport(p1, r.far, w, h, 8);
    if (!seg) continue;
    const isOneByOne = Math.abs(r.lvl.ratio - 1) < 0.015;
    ctx.strokeStyle = hexToRgba(r.lvl.color, isOneByOne ? 0.96 : 0.8);
    ctx.lineWidth = isOneByOne ? Math.max(1.5, cfg.levelsLineWidth + 0.4) : cfg.levelsLineWidth;
    applyDash(ctx, isOneByOne ? 'solid' : cfg.levelsLineStyle);
    ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();

    if (cfg.showLabels && cfg.labelFormat !== 'none') {
      const lx = seg.start.x + (seg.end.x - seg.start.x) * 0.72;
      const ly = seg.start.y + (seg.end.y - seg.start.y) * 0.72;
      if (lx >= 8 && lx <= w - 32 && ly >= 14 && ly <= h - 8) {
        ctx.setLineDash([]);
        ctx.fillStyle = hexToRgba(r.lvl.color, 0.95);
        ctx.fillText(formatGannFanRatio(r.lvl.ratio), lx + 4, ly - 4);
      }
    }
  }

  if (showHandles) {
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#2962ff');
    if (isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, '#2962ff');
  }
}
