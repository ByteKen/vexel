import { applyBoxHandleResize, isBoxHandle } from '@/lib/drawings/box-handle-utils';
import type { ISeriesApi } from 'lightweight-charts';
import type { ChartPoint, DrawingItem, DrawingKind, HandleId } from '@/lib/drawings/drawing.types';
import type { Position, SymbolSpec, Timeframe } from '@/lib/market/market.types';

export interface ActiveSlTpDrag {
  positionId: string;
  field: 'sl' | 'tp';
  price: number;
  y: number;
  entry: number;
  lots: number;
  side: 'LONG' | 'SHORT';
  isDraft?: boolean;
}

export interface PositionDraftOverlay {
  selectedId: string | null;
  draftSl: number | null;
  draftTp: number | null;
}

export function isSingleClickTool(kind: DrawingKind): boolean {
  return (
    kind === 'horizontal' ||
    kind === 'horizontal-ray' ||
    kind === 'vertical' ||
    kind === 'cross-line' ||
    kind === 'text' ||
    kind === 'long-position' ||
    kind === 'short-position' ||
    kind === 'position-rr'
  );
}

export function isFreehandTool(kind: DrawingKind): boolean {
  return kind === 'brush' || kind === 'highlighter';
}

export function cursorForHandle(handle: HandleId, dragging = false): string {
  if (handle === 'tl' || handle === 'br') return 'nwse-resize';
  if (handle === 'tr' || handle === 'bl') return 'nesw-resize';
  if (handle === 'top' || handle === 'bottom' || handle === 'sl' || handle === 'tp') return 'ns-resize';
  if (handle === 'left' || handle === 'right') return 'ew-resize';
  if (handle === 'body') return dragging ? 'grabbing' : 'move';
  return dragging ? 'grabbing' : 'grab';
}

export function createDraftItem(
  kind: DrawingKind,
  symbol: SymbolSpec['code'],
  timeframe: Timeframe,
  pt: ChartPoint,
  spec: SymbolSpec,
  stepSec: number,
): DrawingItem {
  const rnd = (n: number) => Number(n.toFixed(spec.precision));
  const isLong = kind === 'long-position' || kind === 'position-rr';
  const isShort = kind === 'short-position';
  const isPos = isLong || isShort;
  const isChannel = kind === 'parallel-channel';
  const noP2 =
    kind === 'horizontal' ||
    kind === 'horizontal-ray' ||
    kind === 'vertical' ||
    kind === 'cross-line' ||
    kind === 'text';

  let slPrice: number | undefined;
  let tpPrice: number | undefined;
  if (isLong) {
    slPrice = rnd(pt.price - spec.pipSize * 45);
    tpPrice = rnd(pt.price + spec.pipSize * 135);
  } else if (isShort) {
    slPrice = rnd(pt.price + spec.pipSize * 45);
    tpPrice = rnd(pt.price - spec.pipSize * 135);
  } else if (isChannel) {
    slPrice = rnd(pt.price - spec.pipSize * 40);
  }

  const label =
    kind === 'order-block'
      ? `${timeframe} OB`
      : kind === 'fvg'
        ? `${timeframe} FVG`
        : kind === 'text'
          ? 'Text'
          : kind === 'callout'
            ? 'Callout'
            : '';

  return {
    id: `drw-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    symbol,
    timeframe,
    kind,
    p1: pt,
    p2: isPos ? { time: pt.time + stepSec * 14, price: pt.price } : noP2 ? undefined : pt,
    slPrice,
    tpPrice,
    path: isFreehandTool(kind) ? [pt] : undefined,
    color: kind === 'order-block' ? '#089981' : kind === 'highlighter' ? '#e5b84b' : '#ffffff',
    opacity: kind === 'highlighter' ? 0.28 : kind === 'fvg' ? 0.06 : kind === 'rectangle' || isChannel ? 0.08 : 0.1,
    lineWidth: kind === 'highlighter' ? 1.5 : 1.25,
    lineStyle: kind === 'fvg' ? 'dashed' : 'solid',
    extendRight: kind === 'horizontal' || kind === 'horizontal-ray' || kind === 'ray' || kind === 'extended-line',
    label,
    locked: false,
    pinnedToAgent: false,
    createdAtMs: Date.now(),
  };
}

export function computeDrawingMovePatch(
  snapshot: DrawingItem,
  handle: HandleId,
  origin: ChartPoint,
  next: ChartPoint,
  precision: number,
): Partial<DrawingItem> {
  if (isBoxHandle(handle)) {
    return applyBoxHandleResize(snapshot, handle, next, precision);
  }
  const rnd = (n: number) => Number(n.toFixed(precision));
  const dp = next.price - origin.price;
  if (handle === 'p1') return { p1: next };
  if (handle === 'p2') return { p2: next };
  if (handle === 'tp') return { tpPrice: rnd(next.price) };
  if (handle === 'sl') {
    if (snapshot.kind === 'parallel-channel' && snapshot.slPrice !== undefined) {
      return { slPrice: rnd(snapshot.slPrice + dp) };
    }
    return { slPrice: rnd(next.price) };
  }

  const dt = next.time - origin.time;
  return {
    p1: { time: snapshot.p1.time + dt, price: rnd(snapshot.p1.price + dp) },
    p2: snapshot.p2 ? { time: snapshot.p2.time + dt, price: rnd(snapshot.p2.price + dp) } : undefined,
    slPrice: snapshot.slPrice !== undefined ? rnd(snapshot.slPrice + dp) : undefined,
    tpPrice: snapshot.tpPrice !== undefined ? rnd(snapshot.tpPrice + dp) : undefined,
    path: snapshot.path?.map((p) => ({ time: p.time + dt, price: p.price + dp })),
  };
}

export function hitOpenPositionLine(
  positions: Position[],
  symbol: SymbolSpec['code'],
  series: ISeriesApi<'Candlestick'>,
  y: number,
  draft?: PositionDraftOverlay,
): ActiveSlTpDrag | null {
  for (const pos of positions) {
    if (pos.symbol !== symbol) continue;
    const hasDraft = Boolean(draft && draft.selectedId === pos.id && (draft.draftSl !== null || draft.draftTp !== null));
    for (const field of ['sl', 'tp'] as const) {
      const staged = draft && draft.selectedId === pos.id ? (field === 'sl' ? draft.draftSl : draft.draftTp) : null;
      const val = staged !== null ? staged : pos[field];
      if (val <= 0) continue;
      const ly = series.priceToCoordinate(val);
      if (ly !== null && Math.abs(Number(ly) - y) <= 8) {
        return {
          positionId: pos.id, field, price: val, y: Number(ly),
          entry: pos.entry, lots: pos.lots, side: pos.side, isDraft: hasDraft,
        };
      }
    }
  }
  return null;
}

export function hitPositionEntryLine(
  positions: Position[],
  symbol: SymbolSpec['code'],
  series: ISeriesApi<'Candlestick'>,
  y: number,
): Position | null {
  for (const pos of positions) {
    if (pos.symbol !== symbol || pos.entry <= 0) continue;
    const ly = series.priceToCoordinate(pos.entry);
    if (ly !== null && Math.abs(Number(ly) - y) <= 8) return pos;
  }
  return null;
}
