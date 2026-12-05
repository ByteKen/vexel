import type { BoxHandleId, ChartPoint, DrawingItem, DrawingKind, HandleId, ScreenPoint } from './drawing.types';

export interface BoxHandlePoint {
  id: BoxHandleId;
  x: number;
  y: number;
  shape: 'circle' | 'square';
}

const BOX_KINDS: ReadonlySet<DrawingKind> = new Set([
  'rectangle',
  'order-block',
  'fvg',
  'price-range',
  'date-range',
  'date-price-range',
]);

export function isBoxDrawingKind(kind: DrawingKind): boolean {
  return BOX_KINDS.has(kind);
}

export function isBoxHandle(handle: HandleId): handle is BoxHandleId {
  return (
    handle === 'tl' || handle === 'tr' || handle === 'bl' || handle === 'br' ||
    handle === 'top' || handle === 'bottom' || handle === 'left' || handle === 'right'
  );
}

/**
 * Computes TradingView-style 8 box resize handle screen positions:
 * 4 circular corners (`tl`, `tr`, `bl`, `br`) + 4 rounded-square side midpoints (`top`, `bottom`, `left`, `right`).
 */
export function computeBoxHandlePoints(
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  extendRight: boolean,
): BoxHandlePoint[] {
  const left = Math.min(p1.x, p2.x);
  const right = extendRight ? Math.max(p1.x, p2.x, canvasWidth) : Math.max(p1.x, p2.x);
  const top = Math.min(p1.y, p2.y);
  const bottom = Math.max(p1.y, p2.y);
  const width = right - left;
  const height = bottom - top;
  const midY = (top + bottom) / 2;
  const visLeft = Math.max(0, left);
  const visRight = Math.min(canvasWidth, right);
  const midX = extendRight && visRight > visLeft ? (visLeft + visRight) / 2 : (left + right) / 2;

  const handles: BoxHandlePoint[] = [
    { id: 'tl', x: left, y: top, shape: 'circle' },
    { id: 'bl', x: left, y: bottom, shape: 'circle' },
  ];
  if (!extendRight) {
    handles.push(
      { id: 'tr', x: right, y: top, shape: 'circle' },
      { id: 'br', x: right, y: bottom, shape: 'circle' },
    );
  }
  if (width >= 20) {
    handles.push(
      { id: 'top', x: midX, y: top, shape: 'square' },
      { id: 'bottom', x: midX, y: bottom, shape: 'square' },
    );
  }
  if (height >= 16) {
    handles.push({ id: 'left', x: left, y: midY, shape: 'square' });
    if (!extendRight) {
      handles.push({ id: 'right', x: right, y: midY, shape: 'square' });
    }
  }
  return handles;
}

/** Hit-tests box corners, side midpoint squares, direct border edges, then interior body. */
export function hitTestBoxDrawing(
  cursor: ScreenPoint,
  drawingId: string,
  p1: ScreenPoint,
  p2: ScreenPoint,
  canvasWidth: number,
  extendRight: boolean,
  handleHitPx = 9,
  edgeHitPx = 5,
): { drawingId: string; handle: HandleId; distance: number } | null {
  const handles = computeBoxHandlePoints(p1, p2, canvasWidth, extendRight);
  // Check corners first, then side midpoint handles
  for (const h of handles) {
    const d = Math.hypot(cursor.x - h.x, cursor.y - h.y);
    if (d <= handleHitPx) return { drawingId, handle: h.id, distance: d };
  }

  const rawMinX = Math.min(p1.x, p2.x);
  const rawMaxX = extendRight ? Math.max(p1.x, p2.x, canvasWidth) : Math.max(p1.x, p2.x);
  const halfMin = rawMaxX - rawMinX < 6 ? 3 : 0;
  const minX = rawMinX - halfMin;
  const maxX = rawMaxX + halfMin;
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);

  const withinX = cursor.x >= minX - edgeHitPx && cursor.x <= maxX + edgeHitPx;
  const withinY = cursor.y >= minY - edgeHitPx && cursor.y <= maxY + edgeHitPx;
  if (!withinX || !withinY) return null;

  // Direct border line grabs so any side can be adjusted along its full length
  const dTop = Math.abs(cursor.y - minY);
  const dBot = Math.abs(cursor.y - maxY);
  const dLeft = Math.abs(cursor.x - minX);
  const dRight = extendRight ? Infinity : Math.abs(cursor.x - maxX);
  const bestEdge = Math.min(dTop, dBot, dLeft, dRight);
  if (bestEdge <= edgeHitPx && (maxX - minX >= 10 || maxY - minY >= 10)) {
    if (bestEdge === dTop) return { drawingId, handle: 'top', distance: dTop };
    if (bestEdge === dBot) return { drawingId, handle: 'bottom', distance: dBot };
    if (bestEdge === dLeft) return { drawingId, handle: 'left', distance: dLeft };
    return { drawingId, handle: 'right', distance: dRight };
  }

  return cursor.x >= minX - 3 && cursor.x <= maxX + 3 && cursor.y >= minY - 3 && cursor.y <= maxY + 3
    ? { drawingId, handle: 'body', distance: 5 }
    : null;
}

/** Resizes only the dragged edge(s) of a 2-anchor box while preserving `p1`/`p2` anchor roles. */
export function applyBoxHandleResize(
  snapshot: DrawingItem,
  handle: BoxHandleId,
  next: ChartPoint,
  precision: number,
): Partial<DrawingItem> {
  if (!snapshot.p2) return {};
  const rnd = (n: number) => Number(n.toFixed(precision));
  const p1 = { ...snapshot.p1 };
  const p2 = { ...snapshot.p2 };
  const p1IsLeft = snapshot.p1.time <= snapshot.p2.time;
  const p1IsTop = snapshot.p1.price >= snapshot.p2.price;

  const setLeft = (t: number) => { if (p1IsLeft) p1.time = t; else p2.time = t; };
  const setRight = (t: number) => { if (p1IsLeft) p2.time = t; else p1.time = t; };
  const setTop = (pr: number) => { if (p1IsTop) p1.price = pr; else p2.price = pr; };
  const setBottom = (pr: number) => { if (p1IsTop) p2.price = pr; else p1.price = pr; };

  const price = rnd(next.price);
  if (handle === 'left' || handle === 'tl' || handle === 'bl') setLeft(next.time);
  if (handle === 'right' || handle === 'tr' || handle === 'br') setRight(next.time);
  if (handle === 'top' || handle === 'tl' || handle === 'tr') setTop(price);
  if (handle === 'bottom' || handle === 'bl' || handle === 'br') setBottom(price);
  return { p1, p2 };
}
