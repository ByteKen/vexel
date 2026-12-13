import { clipSegmentToViewport, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import {
  TEXT_BOX_PAD_X,
  TEXT_BOX_PAD_Y,
  buildTextCanvasFont,
  measureTextBox,
} from '@/lib/drawings/text-geometry-utils';
import { drawBadge, drawHandle } from './drawing-canvas-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';

export function renderTextDrawing(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  selected: boolean,
  hovered: boolean,
  isEditing: boolean,
): void {
  if (isEditing) return;

  ctx.save();
  ctx.setLineDash([]);
  ctx.font = buildTextCanvasFont(d);
  const box = measureTextBox(d, 'Text', (line) => ctx.measureText(line).width);

  if (
    p1.x + box.width < -20 ||
    p1.x > canvasWidth + 20 ||
    p1.y + box.height < -20 ||
    p1.y > canvasHeight + 20
  ) {
    ctx.restore();
    return;
  }

  if (selected || hovered) {
    const left = Math.round(p1.x) + 0.5;
    const top = Math.round(p1.y) + 0.5;
    ctx.setLineDash(selected ? [] : [4, 3]);
    ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = selected ? 1.5 : 1.1;
    ctx.strokeRect(left, top, Math.round(box.width), Math.round(box.height));
    ctx.setLineDash([]);
  }

  ctx.fillStyle = d.color || '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 3;
  for (let i = 0; i < box.lines.length; i++) {
    const lineY = p1.y + TEXT_BOX_PAD_Y + i * box.lineHeight + box.lineHeight / 2;
    ctx.fillText(box.lines[i], p1.x + TEXT_BOX_PAD_X, lineY);
  }
  ctx.shadowBlur = 0;

  if (d.pinnedToAgent) {
    drawBadge(ctx, '◆', p1.x + box.width + 6, p1.y + 8, 'rgba(0,0,0,0.88)', '#ffffff', '#525252');
  }
  ctx.restore();
}

export function renderMultilineCallout(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  selected: boolean,
  hovered: boolean,
  showHandles: boolean,
  isEditing: boolean,
): void {
  const seg = clipSegmentToViewport(p1, p2, canvasWidth, canvasHeight);
  ctx.save();
  ctx.setLineDash([]);
  ctx.font = buildTextCanvasFont(d);
  const box = measureTextBox(d, 'Callout', (line) => ctx.measureText(line).width);
  const p2Vis =
    p2.x + box.width >= -20 &&
    p2.x <= canvasWidth + 20 &&
    p2.y + box.height >= -20 &&
    p2.y <= canvasHeight + 20;

  if (!seg && !p2Vis) {
    ctx.restore();
    return;
  }

  ctx.strokeStyle = d.color || '#ffffff';
  ctx.lineWidth = 1.2;
  if (seg) {
    ctx.beginPath();
    ctx.moveTo(seg.start.x, seg.start.y);
    ctx.lineTo(seg.end.x, seg.end.y);
    ctx.stroke();
  }
  if (isPointVisible(p1, canvasWidth, canvasHeight, 6)) {
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = d.color || '#ffffff';
    ctx.fill();
  }

  if (p2Vis && !isEditing) {
    ctx.fillStyle = 'rgba(10, 10, 10, 0.92)';
    ctx.strokeStyle = selected ? '#ffffff' : hovered ? 'rgba(255, 255, 255, 0.55)' : '#3d3d3d';
    ctx.lineWidth = selected ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(p2.x, p2.y, box.width, box.height, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = d.color || '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < box.lines.length; i++) {
      const lineY = p2.y + TEXT_BOX_PAD_Y + i * box.lineHeight + box.lineHeight / 2;
      ctx.fillText(box.lines[i], p2.x + TEXT_BOX_PAD_X, lineY);
    }

    if (d.pinnedToAgent) {
      drawBadge(ctx, '◆', p2.x + box.width + 6, p2.y + 8, 'rgba(0,0,0,0.88)', '#ffffff', '#525252');
    }
  }
  ctx.restore();

  if (showHandles && !isEditing) {
    if (isPointVisible(p1, canvasWidth, canvasHeight)) drawHandle(ctx, p1.x, p1.y, d.color);
    if (isPointVisible(p2, canvasWidth, canvasHeight)) drawHandle(ctx, p2.x, p2.y, d.color);
  }
}
