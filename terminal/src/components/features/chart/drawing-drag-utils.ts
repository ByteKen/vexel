import { DEFAULT_EMOJI_SIZE } from '@/constants/drawing-emojis';
import { applyBoxHandleResize, isBoxHandle } from '@/lib/drawings/box-handle-utils';
import { computeEmojiResizePx, isEmojiCornerHandle } from '@/lib/drawings/emoji-geometry-utils';
import { isFibOrGannKind } from '@/lib/drawings/fib-presets';
import { DEFAULT_TEXT_FONT_SIZE, isInlineTextKind } from '@/lib/drawings/text-geometry-utils';
import { isMultiPointTool, parsePathHandleIndex } from '@/lib/drawings/shape-geometry-utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import type { ISeriesApi } from 'lightweight-charts';
import type { ChartPoint, DrawingItem, DrawingKind, HandleId, ScreenPoint } from '@/lib/drawings/drawing.types';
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
    kind === 'emoji' ||
    kind === 'arrow-mark-up' ||
    kind === 'arrow-mark-down' ||
    kind === 'anchored-vwap' ||
    kind === 'anchored-vp' ||
    kind === 'long-position' ||
    kind === 'short-position' ||
    kind === 'position-rr'
  );
}

export function isFreehandTool(kind: DrawingKind): boolean {
  return kind === 'brush' || kind === 'highlighter';
}

export function cursorForHandle(handle: HandleId, dragging = false, kind?: DrawingKind): string {
  if (handle === 'tl' || handle === 'br') return 'nwse-resize';
  if (handle === 'tr' || handle === 'bl') return 'nesw-resize';
  if (handle === 'top' || handle === 'bottom' || handle === 'sl' || handle === 'tp') return 'ns-resize';
  if (handle === 'left' || handle === 'right') return 'ew-resize';
  if (kind === 'horizontal') return 'ns-resize';
  if (kind === 'vertical' || kind === 'anchored-vwap') return 'ew-resize';
  if ((kind === 'anchored-vp' || kind === 'frvp') && (handle === 'p1' || handle === 'p2')) return 'ew-resize';
  if ((kind === 'fib-time-zone' || kind === 'fib-trend-time') && handle === 'body') return 'ew-resize';
  if ((kind === 'position-rr' || kind === 'long-position' || kind === 'short-position') && handle === 'p2') return 'ew-resize';
  if (kind === 'cross-line') return 'move';
  if (handle === 'body') return dragging ? 'grabbing' : 'grab';
  return dragging ? 'grabbing' : 'pointer';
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
    kind === 'text' ||
    kind === 'emoji' ||
    kind === 'arrow-mark-up' ||
    kind === 'arrow-mark-down' ||
    kind === 'anchored-vwap' ||
    kind === 'anchored-vp';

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
        : kind === 'emoji'
          ? useDrawingPrefsStore.getState().selectedEmoji
          : '';

  const multi = isMultiPointTool(kind);
  const defaultColor =
    kind === 'order-block' || kind === 'arrow-mark-up' || kind === 'forecast'
      ? '#089981'
      : kind === 'arrow-mark-down'
        ? '#f23645'
        : kind === 'anchored-vwap' || kind === 'sector'
          ? '#2962ff'
          : kind === 'bars-pattern'
            ? '#00bcd4'
            : kind === 'ghost-feed'
              ? '#9598a1'
              : kind === 'highlighter'
                ? '#e5b84b'
                : '#ffffff';

  const fibConfig = isFibOrGannKind(kind)
    ? useFibTemplatesStore.getState().getInitialConfig(kind, defaultColor)
    : undefined;

  return {
    id: `drw-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    symbol,
    timeframe,
    kind,
    p1: pt,
    p2: isPos ? { time: pt.time + stepSec * 14, price: pt.price } : noP2 ? undefined : pt,
    slPrice,
    tpPrice,
    path: isFreehandTool(kind) ? [pt] : multi ? [pt, pt] : undefined,
    fibConfig,
    color: defaultColor,
    opacity: kind === 'emoji' ? 1 : kind === 'highlighter' ? 0.28 : kind === 'fvg' ? 0.06 : kind === 'rectangle' || isChannel ? 0.08 : 0.1,
    lineWidth: fibConfig ? fibConfig.levelsLineWidth : kind === 'highlighter' ? 1.5 : kind === 'arrow-marker' ? 2.2 : 1.25,
    lineStyle: fibConfig ? fibConfig.levelsLineStyle : kind === 'fvg' ? 'dashed' : 'solid',
    extendRight: fibConfig
      ? fibConfig.extendMode === 'right' || fibConfig.extendMode === 'both'
      : kind === 'horizontal' || kind === 'horizontal-ray' || kind === 'ray' || kind === 'extended-line',
    label,
    emojiSize: kind === 'emoji' ? DEFAULT_EMOJI_SIZE : undefined,
    fontSize: isInlineTextKind(kind) ? DEFAULT_TEXT_FONT_SIZE : undefined,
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
  screenResize?: { center: ScreenPoint | null; cursor: ScreenPoint },
  shiftTime?: (time: number) => number,
): Partial<DrawingItem> {
  if (snapshot.kind === 'emoji' && isEmojiCornerHandle(handle)) {
    return screenResize?.center ? { emojiSize: computeEmojiResizePx(screenResize.center, screenResize.cursor) } : {};
  }
  if (isBoxHandle(handle)) return applyBoxHandleResize(snapshot, handle, next, precision);
  const rnd = (n: number) => Number(n.toFixed(precision));
  const dp = next.price - origin.price;
  if (handle === 'p1') return { p1: next };
  if (handle === 'p2') return { p2: next };
  const pathIdx = parsePathHandleIndex(handle);
  if (pathIdx !== null && snapshot.path && pathIdx < snapshot.path.length) {
    const nextPath = snapshot.path.map((pt, i) => (i === pathIdx ? next : pt));
    return { path: nextPath, p1: nextPath[0] ?? snapshot.p1, p2: nextPath[1] ?? nextPath[0] ?? snapshot.p2 };
  }
  if (handle === 'tp') return { tpPrice: rnd(next.price) };
  if (handle === 'sl') {
    return snapshot.kind === 'parallel-channel' && snapshot.slPrice !== undefined
      ? { slPrice: rnd(snapshot.slPrice + dp) }
      : { slPrice: rnd(next.price) };
  }

  const dt = next.time - origin.time;
  const moveT = shiftTime ?? ((t: number) => t + dt);
  if (snapshot.kind === 'horizontal') return { p1: { time: snapshot.p1.time, price: rnd(snapshot.p1.price + dp) } };
  if (snapshot.kind === 'vertical') return { p1: { time: moveT(snapshot.p1.time), price: snapshot.p1.price } };
  return {
    p1: { time: moveT(snapshot.p1.time), price: rnd(snapshot.p1.price + dp) },
    p2: snapshot.p2 ? { time: moveT(snapshot.p2.time), price: rnd(snapshot.p2.price + dp) } : undefined,
    slPrice: snapshot.slPrice !== undefined ? rnd(snapshot.slPrice + dp) : undefined,
    tpPrice: snapshot.tpPrice !== undefined ? rnd(snapshot.tpPrice + dp) : undefined,
    path: snapshot.path?.map((p) => ({ time: moveT(p.time), price: rnd(p.price + dp) })),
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
