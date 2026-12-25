import { isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import { drawStyledDrawingLabel, resolveDrawingLabelStyle } from '@/lib/drawings/drawing-label-render-utils';
import {
  arcControlPoint,
  computeEllipseParams,
  computeRotatedRectCorners,
  defaultDoubleCurveControls,
} from '@/lib/drawings/shape-geometry-utils';
import { drawHandle, hexToRgba } from './drawing-canvas-utils';
import { drawArrowHead } from './drawing-extra-renderers';
import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';

function drawVertices(ctx: CanvasRenderingContext2D, pts: readonly ScreenPoint[], color: string, w: number, h: number): void {
  for (const pt of pts) {
    if (isPointVisible(pt, w, h, 14)) drawHandle(ctx, pt.x, pt.y, color);
  }
}

function drawOptionalLabel(ctx: CanvasRenderingContext2D, d: DrawingItem, x: number, y: number, w: number, h: number): void {
  const tag = [d.pinnedToAgent ? '◆' : '', d.label].filter(Boolean).join(' ');
  if (!tag || x < -160 || x > w + 40 || y < -24 || y > h + 24) return;
  const st = resolveDrawingLabelStyle(d);
  drawStyledDrawingLabel(ctx, tag, x, y, d.color, st, 'left', 'middle');
}

function drawGuideLine(ctx: CanvasRenderingContext2D, a: ScreenPoint, b: ScreenPoint, color: string): void {
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = hexToRgba(color, 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

function renderArrowMark(ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, w: number, h: number, showHandles: boolean): void {
  if (!isPointVisible(p1, w, h, 36)) return;
  const dir = d.kind === 'arrow-mark-up' ? 1 : -1;
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p1.x + 10, p1.y + dir * 12);
  ctx.lineTo(p1.x + 4, p1.y + dir * 12);
  ctx.lineTo(p1.x + 4, p1.y + dir * 24);
  ctx.lineTo(p1.x - 4, p1.y + dir * 24);
  ctx.lineTo(p1.x - 4, p1.y + dir * 12);
  ctx.lineTo(p1.x - 10, p1.y + dir * 12);
  ctx.closePath();
  ctx.fillStyle = d.color;
  ctx.fill();
  ctx.strokeStyle = showHandles ? '#ffffff' : 'rgba(0,0,0,0.55)';
  ctx.lineWidth = showHandles ? 1.5 : 1;
  ctx.stroke();
  ctx.restore();
  drawOptionalLabel(ctx, d, p1.x - 18, p1.y + dir * 35, w, h);
}

function renderArrowMarker(ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, p2: ScreenPoint, w: number, h: number, showHandles: boolean): void {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) {
    if (showHandles) drawVertices(ctx, [p1], d.color, w, h);
    return;
  }
  const ux = dx / len; const uy = dy / len;
  const nx = -uy; const ny = ux;
  const headLen = Math.min(22, Math.max(10, len * 0.28));
  const headW = Math.min(11, Math.max(6, headLen * 0.52));
  const neckW = headW * 0.42;
  const baseW = Math.max(1.4, neckW * 0.32);
  const bx = p2.x - ux * headLen;
  const by = p2.y - uy * headLen;

  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(p1.x + nx * baseW, p1.y + ny * baseW);
  ctx.lineTo(bx + nx * neckW, by + ny * neckW);
  ctx.lineTo(bx + nx * headW, by + ny * headW);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(bx - nx * headW, by - ny * headW);
  ctx.lineTo(bx - nx * neckW, by - ny * neckW);
  ctx.lineTo(p1.x - nx * baseW, p1.y - ny * baseW);
  ctx.closePath();
  ctx.fillStyle = hexToRgba(d.color, 0.85);
  ctx.fill();
  ctx.strokeStyle = showHandles ? '#ffffff' : d.color;
  ctx.lineWidth = showHandles ? 1.3 : 1;
  ctx.stroke();
  ctx.restore();
  drawOptionalLabel(ctx, d, (p1.x + p2.x) / 2 - 20, (p1.y + p2.y) / 2 - 14, w, h);
  if (showHandles) drawVertices(ctx, [p1, p2], d.color, w, h);
}

export function renderArrowOrShape(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
  showHandles: boolean,
  isDraft: boolean,
  isEditing = false,
): void {
  const { p1, p2, path, canvasWidth: w, canvasHeight: h = 900 } = coords;
  if (!p1) return;
  const fillCol = hexToRgba(d.color, d.opacity || 0.1);
  const strokeCol = hexToRgba(d.color, showHandles ? 0.96 : 0.78);

  if (d.kind === 'arrow-mark-up' || d.kind === 'arrow-mark-down') {
    renderArrowMark(ctx, d, p1, w, h, showHandles);
    return;
  }
  if (d.kind === 'arrow-marker') {
    if (p2) renderArrowMarker(ctx, d, p1, p2, w, h, showHandles);
    return;
  }
  if (d.kind === 'circle') {
    if (!p2) return;
    const r = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (r < 1) return;
    ctx.beginPath(); ctx.arc(p1.x, p1.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fillCol; ctx.fill();
    ctx.strokeStyle = strokeCol; ctx.stroke();
    if (showHandles) { drawGuideLine(ctx, p1, p2, d.color); drawVertices(ctx, [p1, p2], d.color, w, h); }
    drawOptionalLabel(ctx, d, p1.x - 16, p1.y - r - 12, w, h);
    return;
  }

  const pts = path && path.length > 0 ? path : p2 ? [p1, p2] : [p1];
  if (pts.length < 2) {
    if (showHandles) drawVertices(ctx, pts, d.color, w, h);
    return;
  }

  if (d.kind === 'rotated-rectangle') {
    if (pts.length >= 3) {
      const c = computeRotatedRectCorners(pts[0], pts[1], pts[2]);
      ctx.beginPath();
      ctx.moveTo(c[0].x, c[0].y); ctx.lineTo(c[1].x, c[1].y); ctx.lineTo(c[2].x, c[2].y); ctx.lineTo(c[3].x, c[3].y);
      ctx.closePath();
      ctx.fillStyle = fillCol; ctx.fill(); ctx.strokeStyle = strokeCol; ctx.stroke();
      drawOptionalLabel(ctx, d, (c[0].x + c[2].x) / 2 - 18, (c[0].y + c[2].y) / 2, w, h);
    } else {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.stroke();
    }
    if (showHandles) drawVertices(ctx, pts, d.color, w, h);
    return;
  }

  if (d.kind === 'ellipse') {
    const e = computeEllipseParams(pts[0], pts[1], pts[2]);
    ctx.beginPath(); ctx.ellipse(e.cx, e.cy, e.rx, e.ry, e.angle, 0, Math.PI * 2);
    ctx.fillStyle = fillCol; ctx.fill(); ctx.strokeStyle = strokeCol; ctx.stroke();
    if (showHandles) { drawGuideLine(ctx, pts[0], pts[1], d.color); drawVertices(ctx, pts, d.color, w, h); }
    drawOptionalLabel(ctx, d, e.cx - 18, e.cy - e.ry - 12, w, h);
    return;
  }

  if (d.kind === 'triangle') {
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y);
    if (pts.length >= 3) {
      ctx.lineTo(pts[2].x, pts[2].y); ctx.closePath();
      ctx.fillStyle = fillCol; ctx.fill();
      drawOptionalLabel(ctx, d, (pts[0].x + pts[1].x + pts[2].x) / 3 - 18, (pts[0].y + pts[1].y + pts[2].y) / 3, w, h);
    }
    ctx.strokeStyle = strokeCol; ctx.stroke();
    if (showHandles) drawVertices(ctx, pts, d.color, w, h);
    return;
  }

  if (d.kind === 'arc') {
    if (pts.length >= 3) {
      const ctrl = arcControlPoint(pts[0], pts[1], pts[2]);
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.quadraticCurveTo(ctrl.x, ctrl.y, pts[1].x, pts[1].y);
      ctx.fillStyle = fillCol; ctx.fill();
      ctx.strokeStyle = strokeCol; ctx.stroke();
      if (showHandles) drawGuideLine(ctx, pts[0], pts[1], d.color);
      drawOptionalLabel(ctx, d, pts[2].x - 16, pts[2].y - 12, w, h);
    } else {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.stroke();
    }
    if (showHandles) drawVertices(ctx, pts, d.color, w, h);
    return;
  }

  if (d.kind === 'curve') {
    if (pts.length >= 3) {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.quadraticCurveTo(pts[2].x, pts[2].y, pts[1].x, pts[1].y);
      ctx.strokeStyle = strokeCol; ctx.stroke();
      if (showHandles) { drawGuideLine(ctx, pts[0], pts[2], d.color); drawGuideLine(ctx, pts[1], pts[2], d.color); }
      drawOptionalLabel(ctx, d, pts[2].x - 16, pts[2].y - 12, w, h);
    } else {
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.stroke();
    }
    if (showHandles) drawVertices(ctx, pts, d.color, w, h);
    return;
  }

  if (d.kind === 'double-curve') {
    const [fc1, fc2] = defaultDoubleCurveControls(pts[0], pts[1]);
    const c1 = pts[2] ?? fc1;
    const c2 = pts[3] ?? fc2;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, pts[1].x, pts[1].y);
    ctx.strokeStyle = strokeCol; ctx.stroke();
    if (showHandles) {
      drawGuideLine(ctx, pts[0], c1, d.color);
      drawGuideLine(ctx, pts[1], c2, d.color);
      drawVertices(ctx, pts, d.color, w, h);
    }
    drawOptionalLabel(ctx, d, (pts[0].x + pts[1].x) / 2 - 18, (pts[0].y + pts[1].y) / 2 - 14, w, h);
    return;
  }

  // path & polyline
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (d.kind === 'polyline' && d.closed && pts.length >= 3) {
    ctx.closePath();
    ctx.fillStyle = fillCol; ctx.fill();
  }
  ctx.strokeStyle = strokeCol; ctx.stroke();

  if (d.kind === 'path' && pts.length >= 2) {
    const tail = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    if (Math.hypot(tail.x - prev.x, tail.y - prev.y) > 2) drawArrowHead(ctx, prev, tail, d.color, 9);
  }
  if (isDraft && d.kind === 'polyline' && pts.length >= 4 && Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y) <= 12) {
    ctx.save(); ctx.setLineDash([]); ctx.strokeStyle = '#089981'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, 7, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  const labelPt = d.kind === 'path' ? pts[pts.length - 1] : pts[0];
  if (!isEditing) drawOptionalLabel(ctx, d, labelPt.x + 8, labelPt.y - 12, w, h);
  if (showHandles) drawVertices(ctx, pts, d.color, w, h);
}
