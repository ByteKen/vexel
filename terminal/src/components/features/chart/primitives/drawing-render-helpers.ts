import {
  clipHorizontalRange,
  clipSegmentToViewport,
  clipVerticalRange,
  isPointVisible,
} from '@/lib/drawings/drawing-clip-utils';
import { extendLineEndpoints } from '@/lib/drawings/drawing-geometry-utils';
import {
  computeHorizontalLabelAnchor,
  computeSegmentLabelAnchor,
  computeVerticalLabelAnchor,
  drawStyledDrawingLabel,
  resolveDrawingLabelStyle,
} from '@/lib/drawings/drawing-label-render-utils';
import { isFibOrGannKind } from '@/lib/drawings/fib-presets';
import { isForecastOrVolumeKind } from '@/lib/drawings/forecast-volume-utils';
import { isArrowOrShapeKind } from '@/lib/drawings/shape-geometry-utils';
import {
  applyDash,
  drawBadge,
  drawBoxHandles,
  drawHandle,
  hexToRgba,
  renderMeasureDrawing,
} from './drawing-canvas-utils';
import {
  drawArrowHead,
  renderEmojiDrawing,
  renderParallelChannel,
  renderRangeTool,
} from './drawing-extra-renderers';
import { renderFibOrGann } from './fib-gann-renderer';
import { renderPositionRrOverlay } from './position-rr-renderer';
import { renderArrowOrShape } from './shape-renderers';
import { renderMultilineCallout, renderTextDrawing } from './text-canvas-renderer';
import { renderForecastOrVolume } from './volume-profile-renderers';
import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';

export interface RenderOptions {
  selected: boolean;
  hovered: boolean;
  isDraft?: boolean;
  isEditing?: boolean;
  isReplay?: boolean;
  spec: SymbolSpec;
  stepSec: number;
  bars: Bar[];
  priceToY: (price: number) => number | null;
  timeToX: (time: number) => number | null;
  requestRedraw?: () => void;
}

export function renderDrawingItem(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
  opts: RenderOptions,
): void {
  const { p1, p2, slY, tpY, canvasWidth, canvasHeight = 900 } = coords;
  if (!p1) return;

  const showHandles = opts.selected || opts.hovered;
  ctx.save();
  ctx.strokeStyle = d.color;
  ctx.lineWidth = showHandles ? Math.max(1.6, d.lineWidth + 0.4) : d.lineWidth;
  applyDash(ctx, d.lineStyle);

  if (d.kind === 'horizontal' || d.kind === 'horizontal-ray') {
    const y = Math.round(p1.y) + 0.5;
    if (y >= -20 && y <= canvasHeight + 20) {
      const startX = d.kind === 'horizontal-ray' ? Math.max(-4, p1.x) : 0;
      if (startX <= canvasWidth + 4) {
        ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(canvasWidth, y); ctx.stroke();
        ctx.setLineDash([]);
        const tag = [d.pinnedToAgent ? '◆' : '', d.label].filter(Boolean).join(' ');
        if (tag && !opts.isEditing) {
          const st = resolveDrawingLabelStyle(d);
          const pos = computeHorizontalLabelAnchor(startX, canvasWidth, y, st.alignH, st.alignV);
          drawStyledDrawingLabel(ctx, tag, pos.x, pos.y, d.color, st, pos.textAlign, 'middle');
        }
        if (showHandles) {
          const hx = d.kind === 'horizontal-ray' ? p1.x : Math.min(canvasWidth - 60, Math.max(60, p1.x));
          if (hx >= -10 && hx <= canvasWidth + 10) drawHandle(ctx, hx, y, d.color);
        }
      }
    }
    ctx.restore();
    return;
  }

  if (d.kind === 'vertical' || d.kind === 'cross-line') {
    const x = Math.round(p1.x) + 0.5;
    const y = Math.round(p1.y) + 0.5;
    const vVis = x >= -8 && x <= canvasWidth + 8;
    const hVis = d.kind === 'cross-line' && y >= -8 && y <= canvasHeight + 8;
    if (vVis || hVis) {
      ctx.beginPath();
      if (vVis) { ctx.moveTo(x, 0); ctx.lineTo(x, canvasHeight); }
      if (hVis) { ctx.moveTo(0, y); ctx.lineTo(canvasWidth, y); }
      ctx.stroke();
      ctx.setLineDash([]);
      if (vVis && !opts.isEditing && (d.label || d.pinnedToAgent)) {
        const st = resolveDrawingLabelStyle(d);
        const pos = computeVerticalLabelAnchor(x, y, canvasHeight, st.alignH, st.alignV);
        drawStyledDrawingLabel(ctx, `${d.pinnedToAgent ? '◆ ' : ''}${d.label || (d.kind === 'vertical' ? 'Time' : 'Cross')}`, pos.x, pos.y, d.color, st, pos.textAlign, 'middle');
      }
      if (showHandles && isPointVisible({ x, y }, canvasWidth, canvasHeight)) drawHandle(ctx, x, y, d.color);
    }
    ctx.restore();
    return;
  }

  if (d.kind === 'text') {
    renderTextDrawing(ctx, d, p1, canvasWidth, canvasHeight, opts.selected, opts.hovered, Boolean(opts.isEditing));
    ctx.restore();
    return;
  }

  if (d.kind === 'emoji') {
    renderEmojiDrawing(ctx, d, p1, canvasWidth, canvasHeight, opts.selected, opts.hovered, opts.requestRedraw);
    ctx.restore();
    return;
  }

  if ((d.kind === 'brush' || d.kind === 'highlighter') && coords.path && coords.path.length > 1) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (d.kind === 'highlighter') {
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(12, d.lineWidth * 8);
      ctx.strokeStyle = hexToRgba(d.color, d.opacity || 0.28);
    }
    ctx.beginPath();
    let drewAny = false;
    for (let i = 1; i < coords.path.length; i++) {
      const seg = clipSegmentToViewport(coords.path[i - 1], coords.path[i], canvasWidth, canvasHeight, 20);
      if (!seg) continue;
      ctx.moveTo(seg.start.x, seg.start.y);
      ctx.lineTo(seg.end.x, seg.end.y);
      drewAny = true;
    }
    if (drewAny) ctx.stroke();
    ctx.restore();
    return;
  }

  if (isArrowOrShapeKind(d.kind)) {
    renderArrowOrShape(ctx, d, coords, showHandles, Boolean(opts.isDraft), Boolean(opts.isEditing));
    ctx.restore();
    return;
  }
  if (isFibOrGannKind(d.kind)) {
    renderFibOrGann(ctx, d, coords, opts.spec.precision, opts.priceToY, showHandles);
    ctx.restore();
    return;
  }
  if (isForecastOrVolumeKind(d.kind)) {
    renderForecastOrVolume(ctx, d, coords, opts, showHandles);
    ctx.restore();
    return;
  }

  if (!p2) { ctx.restore(); return; }

  if (d.kind === 'trendline' || d.kind === 'ray' || d.kind === 'extended-line' || d.kind === 'arrow') {
    const ext = extendLineEndpoints(p1, p2, canvasWidth, d.kind === 'extended-line', d.kind === 'ray' || d.kind === 'extended-line' || (d.kind === 'trendline' && d.extendRight));
    const seg = clipSegmentToViewport(ext.start, ext.end, canvasWidth, canvasHeight);
    if (seg) {
      ctx.beginPath(); ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y); ctx.stroke();
      if (d.kind === 'arrow' && isPointVisible(p2, canvasWidth, canvasHeight, 16)) {
        drawArrowHead(ctx, seg.start, p2, d.color, 9);
      }
      if (!opts.isEditing && (d.label || d.pinnedToAgent)) {
        const st = resolveDrawingLabelStyle(d);
        const pos = computeSegmentLabelAnchor(seg.start, seg.end, canvasWidth, canvasHeight, st.alignH, st.alignV);
        drawStyledDrawingLabel(ctx, `${d.pinnedToAgent ? '◆ ' : ''}${d.label || 'Line'}`, pos.x, pos.y, d.color, st, pos.textAlign, 'middle');
      }
    }
    if (showHandles) {
      if (isPointVisible(p1, canvasWidth, canvasHeight)) drawHandle(ctx, p1.x, p1.y, d.color);
      if (isPointVisible(p2, canvasWidth, canvasHeight)) drawHandle(ctx, p2.x, p2.y, d.color);
    }
  } else if (d.kind === 'parallel-channel') {
    renderParallelChannel(ctx, d, p1, p2, slY, canvasWidth, canvasHeight, showHandles);
  } else if (d.kind === 'callout') {
    renderMultilineCallout(ctx, d, p1, p2, canvasWidth, canvasHeight, opts.selected, opts.hovered, showHandles, Boolean(opts.isEditing));
  } else if (d.kind === 'rectangle' || d.kind === 'order-block' || d.kind === 'fvg') {
    const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, { minWidth: 6, extendRight: d.extendRight, pad: 4 });
    const visY = clipVerticalRange(p1.y, p2.y, canvasHeight, 2, 4);
    if (visX && visY) {
      ctx.fillStyle = hexToRgba(d.color, d.opacity || (d.kind === 'fvg' ? 0.06 : 0.1));
      ctx.fillRect(visX.left, visY.top, visX.width, visY.height);
      ctx.strokeStyle = hexToRgba(d.color, opts.selected ? 0.92 : 0.55);
      ctx.strokeRect(visX.left + 0.5, visY.top + 0.5, visX.width, visY.height);
      const rawH = Math.abs(p2.y - p1.y);
      const rawMidY = Math.round(Math.min(p1.y, p2.y) + rawH / 2) + 0.5;
      if ((d.kind === 'fvg' || (d.kind === 'order-block' && rawH > 22)) && rawMidY >= -4 && rawMidY <= canvasHeight + 4) {
        ctx.save(); ctx.setLineDash([3, 4]); ctx.strokeStyle = hexToRgba(d.color, 0.35); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(visX.left, rawMidY); ctx.lineTo(visX.right, rawMidY); ctx.stroke(); ctx.restore();
      }
      const text = [d.pinnedToAgent ? '◆' : '', d.label].filter(Boolean).join(' ');
      if (text && !opts.isEditing && visY.height >= 10) {
        const st = resolveDrawingLabelStyle(d);
        const leftX = Math.max(6, visX.left + 6);
        const rightX = Math.min(canvasWidth - 6, visX.right - 6);
        const tx = st.alignH === 'left' ? leftX : st.alignH === 'right' ? Math.max(leftX, rightX) : (Math.max(0, visX.left) + Math.min(canvasWidth, visX.right)) / 2;
        const ty = st.alignV === 'top' ? Math.max(4, visY.top + 5) : st.alignV === 'bottom' ? Math.min(canvasHeight - 4, visY.bottom - 5) : visY.top + visY.height / 2;
        const baseline: CanvasTextBaseline = st.alignV === 'top' ? 'top' : st.alignV === 'bottom' ? 'bottom' : 'middle';
        drawStyledDrawingLabel(ctx, text, tx, ty, hexToRgba(d.color, 0.92), st, st.alignH, baseline);
      }
    }
    if (showHandles) {
      drawBoxHandles(ctx, p1, p2, canvasWidth, canvasHeight, d.extendRight);
    }
  } else if ((d.kind === 'position-rr' || d.kind === 'long-position' || d.kind === 'short-position') && slY !== null && tpY !== null) {
    renderPositionRrOverlay(ctx, d, p1, p2, slY, tpY, canvasWidth, canvasHeight, opts.spec.pipSize, opts.bars, opts.stepSec, opts.priceToY, opts.timeToX, showHandles);
  } else if (d.kind === 'price-range' || d.kind === 'date-range' || d.kind === 'date-price-range') {
    renderRangeTool(ctx, d, p1, p2, canvasWidth, canvasHeight, opts.spec, opts.stepSec, showHandles, Boolean(opts.isEditing));
  } else if (d.kind === 'measure') {
    renderMeasureDrawing(ctx, d, p1, p2, canvasWidth, canvasHeight, opts.spec, opts.stepSec);
  }

  ctx.restore();
}

export function renderSnapIndicator(ctx: CanvasRenderingContext2D, point: ScreenPoint, anchorType: string): void {
  ctx.save();
  ctx.beginPath(); ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(point.x, point.y, 2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  drawBadge(ctx, anchorType, point.x + 10, point.y - 10, '#000000', '#ffffff', '#666666');
  ctx.restore();
}
