import type { DrawingItem, LabelAlignH, LabelAlignV, ScreenPoint } from './drawing.types';

export interface ResolvedLabelStyle {
  alignH: LabelAlignH;
  alignV: LabelAlignV;
  showBg: boolean;
  fontSize: number;
  fontBold: boolean;
  fontItalic: boolean;
}

const LEFT_DEFAULT_KINDS = new Set<DrawingItem['kind']>([
  'horizontal',
  'horizontal-ray',
  'rectangle',
  'order-block',
  'fvg',
]);

/** Resolves drawing label placement and background style (transparent text by default, no black pill). */
export function resolveDrawingLabelStyle(d: Pick<DrawingItem, 'kind' | 'labelAlignH' | 'labelAlignV' | 'labelBg' | 'fontSize' | 'fontBold' | 'fontItalic'>): ResolvedLabelStyle {
  return {
    alignH: d.labelAlignH ?? (LEFT_DEFAULT_KINDS.has(d.kind) ? 'left' : 'center'),
    alignV: d.labelAlignV ?? 'top',
    showBg: d.labelBg === true,
    fontSize: d.fontSize ?? 11,
    fontBold: Boolean(d.fontBold),
    fontItalic: Boolean(d.fontItalic),
  };
}

export interface LineLabelAnchor {
  x: number;
  y: number;
  textAlign: CanvasTextAlign;
}

/** Computes screen anchor for labels attached to a horizontal line / ray. */
export function computeHorizontalLabelAnchor(
  startX: number,
  canvasWidth: number,
  y: number,
  alignH: LabelAlignH,
  alignV: LabelAlignV,
): LineLabelAnchor {
  const leftEdge = Math.max(8, startX + 8);
  const rightEdge = Math.max(leftEdge, canvasWidth - 10);
  const x = alignH === 'left' ? leftEdge : alignH === 'right' ? rightEdge : (leftEdge + rightEdge) / 2;
  const dy = alignV === 'top' ? -10 : alignV === 'bottom' ? 11 : 0;
  return { x, y: y + dy, textAlign: alignH };
}

/** Computes screen anchor along a trendline / ray / extended line / arrow segment (normalized left-to-right). */
export function computeSegmentLabelAnchor(
  a: ScreenPoint,
  b: ScreenPoint,
  canvasWidth: number,
  canvasHeight: number,
  alignH: LabelAlignH,
  alignV: LabelAlignV,
): LineLabelAnchor {
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  const t = alignH === 'left' ? 0.06 : alignH === 'right' ? 0.94 : 0.5;
  const rawX = left.x + (right.x - left.x) * t;
  const rawY = left.y + (right.y - left.y) * t;
  const dy = alignV === 'top' ? -11 : alignV === 'bottom' ? 12 : 0;
  const x = Math.max(10, Math.min(canvasWidth - 10, rawX));
  const y = Math.max(12, Math.min(canvasHeight - 12, rawY + dy));
  return { x, y, textAlign: alignH };
}

/** Computes screen anchor for labels attached to vertical / cross lines. */
export function computeVerticalLabelAnchor(
  x: number,
  yRef: number,
  canvasHeight: number,
  alignH: LabelAlignH,
  alignV: LabelAlignV,
): LineLabelAnchor {
  const y = alignV === 'top' ? 20 : alignV === 'bottom' ? Math.max(20, canvasHeight - 20) : Math.min(canvasHeight - 18, Math.max(20, yRef - 12));
  const textAlign: CanvasTextAlign = alignH === 'left' ? 'right' : 'left';
  const ax = alignH === 'left' ? x - 7 : x + 7;
  return { x: ax, y, textAlign };
}

/** Renders single-line or multi-line drawing labels cleanly with optional background pill. */
export function drawStyledDrawingLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  style: ResolvedLabelStyle,
  textAlign: CanvasTextAlign = style.alignH,
  textBaseline: CanvasTextBaseline = 'middle',
): void {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.length === 0) return;

  ctx.save();
  ctx.setLineDash([]);
  const weight = style.fontBold ? '700' : '500';
  const italic = style.fontItalic ? 'italic ' : '';
  ctx.font = `${italic}${weight} ${style.fontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = textAlign;
  ctx.textBaseline = textBaseline;

  const lineH = Math.round(style.fontSize * 1.32);
  let maxW = 0;
  for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
  const totalH = lineH * lines.length;

  let startY = y;
  if (textBaseline === 'middle' && lines.length > 1) {
    startY = y - ((lines.length - 1) * lineH) / 2;
  } else if (textBaseline === 'bottom' && lines.length > 1) {
    startY = y - (lines.length - 1) * lineH;
  }

  if (style.showBg) {
    const padX = 5;
    const padY = 3;
    const boxW = maxW + padX * 2;
    const boxH = totalH + padY * 2;
    const boxX = textAlign === 'center' ? x - boxW / 2 : textAlign === 'right' ? x - boxW + padX : x - padX;
    const boxY =
      textBaseline === 'top'
        ? startY - padY
        : textBaseline === 'bottom'
          ? startY - style.fontSize - padY
          : startY - lineH / 2 - padY;

    ctx.fillStyle = 'rgba(12, 12, 16, 0.82)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 3);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
  }

  ctx.fillStyle = color;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x, startY + i * lineH);
  }
  ctx.restore();
}
