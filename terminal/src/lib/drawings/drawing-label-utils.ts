import { clipHorizontalRange, clipVerticalRange } from './drawing-clip-utils';
import { extendLineEndpoints } from './drawing-geometry-utils';
import {
  computeHorizontalLabelAnchor,
  computeSegmentLabelAnchor,
  computeVerticalLabelAnchor,
  resolveDrawingLabelStyle,
} from './drawing-label-render-utils';
import { isFibOrGannKind } from './fib-presets';
import { isForecastOrVolumeKind } from './forecast-volume-utils';
import { isInlineTextKind } from './text-geometry-utils';
import type { DrawingItem, DrawingKind, HandleId, ScreenPoint } from './drawing.types';
import type { HitResult, ProjectedDrawingCoords } from './drawing-geometry-utils';

export interface LabelBadgeRect {
  x: number;
  y: number;
  width: number;
  height: number;
  handle: HandleId;
}

export interface InlineEditorPlacement {
  x: number;
  y: number;
  mode: 'text' | 'callout' | 'box' | 'badge';
  minWidth: number;
  maxWidth?: number;
  fontSize: number;
  multiline: boolean;
}

const BOX_TEXT_KINDS: ReadonlySet<DrawingKind> = new Set(['rectangle', 'order-block', 'fvg']);
const NON_LABEL_KINDS: ReadonlySet<DrawingKind> = new Set([
  'emoji', 'brush', 'highlighter', 'measure', 'position-rr', 'long-position', 'short-position',
]);

export function isBoxTextKind(kind: DrawingKind): boolean {
  return BOX_TEXT_KINDS.has(kind);
}

/** True for any drawing whose text/label can be edited directly on the chart via double-click. */
export function isEditableLabelKind(kind: DrawingKind): boolean {
  if (isInlineTextKind(kind) || isBoxTextKind(kind)) return true;
  if (NON_LABEL_KINDS.has(kind) || isFibOrGannKind(kind) || isForecastOrVolumeKind(kind)) return false;
  return true;
}

function badgeWidth(text: string): number {
  return Math.max(36, Math.ceil(text.length * 6.3 + 14));
}

function formattedTag(d: DrawingItem, fallback = ''): string {
  const lbl = d.label || fallback;
  return [d.pinnedToAgent ? '◆' : '', lbl].filter(Boolean).join(' ');
}

function rectFromAnchor(x: number, y: number, width: number, textAlign: CanvasTextAlign, handle: HandleId): LabelBadgeRect {
  const rx = textAlign === 'center' ? x - width / 2 : textAlign === 'right' ? x - width : x;
  return { x: rx, y: y - 9, width, height: 18, handle };
}

/** Computes the approximate screen bounding box of a drawing's rendered text badge (for hit-testing & inline editing). */
export function computeDrawingBadgeRect(
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
): LabelBadgeRect | null {
  const { p1, p2, path, canvasWidth, canvasHeight = 900 } = coords;
  if (!p1) return null;
  const k = d.kind;
  const st = resolveDrawingLabelStyle(d);

  if (k === 'horizontal' || k === 'horizontal-ray') {
    const tag = formattedTag(d);
    if (!tag) return null;
    const startX = k === 'horizontal-ray' ? Math.max(-4, p1.x) : 0;
    const pos = computeHorizontalLabelAnchor(startX, canvasWidth, Math.round(p1.y) + 0.5, st.alignH, st.alignV);
    return rectFromAnchor(pos.x, pos.y, badgeWidth(tag), pos.textAlign, 'body');
  }

  if (k === 'vertical' || k === 'cross-line') {
    const tag = formattedTag(d, d.pinnedToAgent ? (k === 'vertical' ? 'Time' : 'Cross') : '');
    if (!tag) return null;
    const pos = computeVerticalLabelAnchor(Math.round(p1.x) + 0.5, Math.round(p1.y) + 0.5, canvasHeight, st.alignH, st.alignV);
    return rectFromAnchor(pos.x, pos.y, badgeWidth(tag), pos.textAlign, 'body');
  }

  if ((k === 'path' || k === 'polyline') && path && path.length >= 2) {
    const tag = formattedTag(d);
    if (!tag) return null;
    const pt = k === 'path' ? path[path.length - 1] : path[0];
    return { x: pt.x + 8, y: pt.y - 20, width: badgeWidth(tag), height: 17, handle: 'body' };
  }

  if (k === 'arrow-mark-up' || k === 'arrow-mark-down') {
    const tag = formattedTag(d);
    if (!tag) return null;
    const dir = k === 'arrow-mark-up' ? 1 : -1;
    return { x: p1.x - 18, y: p1.y + dir * 35 - 9, width: badgeWidth(tag), height: 17, handle: 'p1' };
  }

  if (!p2) return null;

  if (k === 'trendline' || k === 'ray' || k === 'extended-line' || k === 'arrow') {
    const tag = formattedTag(d, d.pinnedToAgent ? 'Line' : '');
    if (!tag) return null;
    const ext = extendLineEndpoints(p1, p2, canvasWidth, k === 'extended-line', k === 'ray' || k === 'extended-line' || (k === 'trendline' && d.extendRight));
    const pos = computeSegmentLabelAnchor(ext.start, ext.end, canvasWidth, canvasHeight, st.alignH, st.alignV);
    return rectFromAnchor(pos.x, pos.y, badgeWidth(tag), pos.textAlign, 'body');
  }

  if (k === 'date-range' || k === 'price-range' || k === 'date-price-range') {
    const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, { minWidth: 6, pad: 4 });
    const visY = clipVerticalRange(p1.y, p2.y, canvasHeight, 4, 4);
    if (!visX || !visY) return null;
    const estW = Math.max(96, badgeWidth(d.label ? `${d.label} · 12 bars · 3h` : '12 bars · 3h'));
    const tagX = Math.max(8, Math.min(canvasWidth - estW, visX.left + visX.width / 2 - estW / 2));
    const up = d.p2 ? d.p2.price >= d.p1.price : true;
    const rawTagY = k === 'date-range' ? visY.bottom + 12 : up ? visY.top - 12 : visY.bottom + 12;
    const tagY = Math.max(12, Math.min(canvasHeight - 12, rawTagY));
    return { x: tagX, y: tagY - 9, width: estW, height: 18, handle: 'body' };
  }

  return null;
}

/** Allows clicking directly on any rendered drawing badge to select/drag its owning drawing. */
export function hitTestDrawingBadge(
  cursor: ScreenPoint,
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
): HitResult | null {
  const rect = computeDrawingBadgeRect(d, coords);
  if (!rect) return null;
  const pad = 4;
  const inside =
    cursor.x >= rect.x - pad &&
    cursor.x <= rect.x + rect.width + pad &&
    cursor.y >= rect.y - pad &&
    cursor.y <= rect.y + rect.height + pad;
  return inside ? { drawingId: d.id, handle: rect.handle, distance: 1 } : null;
}

/** Computes on-chart editor position & styling for text, callout, rectangles/zones, and labeled badges. */
export function resolveInlineEditorPlacement(
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
): InlineEditorPlacement | null {
  const { p1, p2, canvasWidth, canvasHeight = 900 } = coords;
  if (!p1) return null;

  if (d.kind === 'text') {
    return { x: p1.x, y: p1.y, mode: 'text', minWidth: 76, fontSize: d.fontSize ?? 14, multiline: true };
  }
  if (d.kind === 'callout') {
    const pt = p2 ?? p1;
    return { x: pt.x, y: pt.y, mode: 'callout', minWidth: 84, fontSize: d.fontSize ?? 14, multiline: true };
  }
  if (isBoxTextKind(d.kind) && p2) {
    const visX = clipHorizontalRange(p1.x, p2.x, canvasWidth, { minWidth: 6, extendRight: d.extendRight, pad: 4 });
    const visY = clipVerticalRange(p1.y, p2.y, canvasHeight, 2, 4);
    const left = visX ? visX.left : Math.min(p1.x, p2.x);
    const top = visY ? visY.top : Math.min(p1.y, p2.y);
    const boxW = visX ? visX.width : Math.abs(p2.x - p1.x);
    return {
      x: Math.max(4, left + 2),
      y: Math.max(4, top + 2),
      mode: 'box',
      minWidth: Math.max(96, Math.min(240, boxW - 8)),
      maxWidth: Math.max(220, Math.min(canvasWidth - 24, boxW + 120)),
      fontSize: d.fontSize ?? 11,
      multiline: true,
    };
  }

  const badge = computeDrawingBadgeRect(d, coords);
  if (badge) {
    return { x: badge.x, y: badge.y - 2, mode: 'badge', minWidth: Math.max(120, badge.width + 16), fontSize: 11, multiline: false };
  }

  const anchor = p2 ? { x: (p1.x + p2.x) / 2 - 48, y: (p1.y + p2.y) / 2 - 14 } : { x: p1.x + 8, y: p1.y - 18 };
  return { x: anchor.x, y: anchor.y, mode: 'badge', minWidth: 120, fontSize: 11, multiline: false };
}
