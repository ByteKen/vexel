import { create } from 'zustand';
import { defaultProtectionLevels } from '@/lib/risk/risk-utils';
import type { ISeriesApi } from 'lightweight-charts';
import type { Position, SymbolSpec } from '@/lib/market/market.types';
import type { ActiveSlTpDrag } from './drawing-drag-utils';
import type { PositionBadgeHitBox } from './primitives/position-line-badges-renderer';

export interface PriceBounds {
  from: number;
  to: number;
}

export interface LiveBidAsk {
  bid: number;
  ask: number;
}

/**
 * Picks a visible, valid initial price when spawning a new draggable SL or TP line from
 * the chart position bar (18% / 22% of the visible chart height so it works on any zoom & asset).
 */
export function computeSpawnPrice(
  pos: Pick<Position, 'side' | 'entry'>,
  field: 'sl' | 'tp',
  visibleRange: PriceBounds | null,
  quote: LiveBidAsk | null,
  spec: SymbolSpec,
): number {
  const isLong = pos.side === 'LONG';
  const liveRef = quote
    ? (isLong ? (field === 'sl' ? quote.bid : quote.ask) : (field === 'sl' ? quote.ask : quote.bid))
    : 0;
  const anchor = liveRef > 0 ? liveRef : pos.entry;
  const spread = quote && quote.ask > quote.bid ? quote.ask - quote.bid : 0;
  const minDist = Math.max(spread * 2, spec.pipSize * 8);
  const dir = (isLong && field === 'tp') || (!isLong && field === 'sl') ? 1 : -1;

  if (visibleRange && Number.isFinite(visibleRange.from) && Number.isFinite(visibleRange.to) && visibleRange.to > visibleRange.from) {
    const span = visibleRange.to - visibleRange.from;
    const rawOffset = Math.max(minDist, span * (field === 'sl' ? 0.18 : 0.22));
    const candidate = anchor + dir * rawOffset;
    const minY = visibleRange.from + span * 0.06;
    const maxY = visibleRange.to - span * 0.06;
    const clamped = dir > 0 ? Math.min(maxY, candidate) : Math.max(minY, candidate);
    const finalPrice = dir > 0 ? Math.max(anchor + minDist, clamped) : Math.min(anchor - minDist, clamped);
    if (finalPrice > 0) return Number(finalPrice.toFixed(spec.precision));
  }

  const fallback = defaultProtectionLevels(anchor, pos.side, spec)[field];
  return Number(Math.max(spec.pipSize, fallback).toFixed(spec.precision));
}

export function validateDraftProtection(
  pos: Pick<Position, 'side' | 'entry'>,
  sl: number,
  tp: number,
  quote: LiveBidAsk | null,
): string | null {
  const bid = quote && quote.bid > 0 ? quote.bid : pos.entry;
  const ask = quote && quote.ask > 0 ? quote.ask : pos.entry;
  if (pos.side === 'LONG') {
    if (sl > 0 && sl >= bid) return 'BUY SL must stay below Bid';
    if (tp > 0 && tp <= ask) return 'BUY TP must stay above Ask';
  } else {
    if (sl > 0 && sl <= ask) return 'SELL SL must stay above Ask';
    if (tp > 0 && tp >= bid) return 'SELL TP must stay below Bid';
  }
  return null;
}

interface PositionBarStore {
  selectedId: string | null;
  hoveredId: string | null;
  draftSl: number | null;
  draftTp: number | null;
  saving: boolean;
  error: string | null;
  select: (id: string) => void;
  setHovered: (id: string | null) => void;
  clear: () => void;
  setDraftField: (field: 'sl' | 'tp', price: number | null) => void;
  resetDraft: () => void;
  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
}

export const usePositionBarStore = create<PositionBarStore>((set, get) => ({
  selectedId: null,
  hoveredId: null,
  draftSl: null,
  draftTp: null,
  saving: false,
  error: null,
  select: (id) => {
    if (get().selectedId === id) return;
    set({ selectedId: id, draftSl: null, draftTp: null, saving: false, error: null });
  },
  setHovered: (id) => {
    if (get().hoveredId === id) return;
    set({ hoveredId: id });
  },
  clear: () => set({ selectedId: null, draftSl: null, draftTp: null, saving: false, error: null }),
  setDraftField: (field, price) =>
    set(field === 'sl' ? { draftSl: price, error: null } : { draftTp: price, error: null }),
  resetDraft: () => set({ draftSl: null, draftTp: null, error: null }),
  setSaving: (saving) => set({ saving }),
  setError: (error) => set({ error }),
}));

export type PositionPointerHit =
  | { kind: 'drag'; drag: ActiveSlTpDrag }
  | { kind: 'entry'; positionId: string };

/**
 * Decides whether a position pointer hit should take priority over a drawing under the cursor:
 * direct pill clicks always win; otherwise drawings beat passive entry lines, and drawing handles
 * or the currently selected drawing beat even an active SL/TP drag line.
 */
export function shouldPositionHitPreemptDrawing(
  badgeHit: PositionBadgeHitBox | null,
  posHit: PositionPointerHit | null,
  drawingHit: { drawingId: string; handle: string } | null,
  selectedDrawingId: string | null,
): boolean {
  if (!posHit) return false;
  if (!drawingHit || badgeHit !== null) return true;
  if (posHit.kind === 'drag') {
    return drawingHit.drawingId !== selectedDrawingId && drawingHit.handle === 'body';
  }
  return false;
}

/** Unified hit-test across inline position capsules and horizontal entry/SL/TP lines. */
export function resolvePositionPointerHit(
  positions: readonly Position[],
  symbol: SymbolSpec['code'],
  series: ISeriesApi<'Candlestick'>,
  y: number,
  badgeHit: PositionBadgeHitBox | null,
  bar: Pick<PositionBarStore, 'selectedId' | 'draftSl' | 'draftTp'>,
): PositionPointerHit | null {
  if (badgeHit?.kind === 'entry') return { kind: 'entry', positionId: badgeHit.positionId };
  if (bar.selectedId) {
    const sel = positions.find((p) => p.id === bar.selectedId && p.symbol === symbol);
    if (sel) {
      if (badgeHit && (badgeHit.kind === 'sl' || badgeHit.kind === 'tp') && badgeHit.positionId === sel.id) {
        const field = badgeHit.kind;
        const val = (field === 'sl' ? bar.draftSl : bar.draftTp) ?? sel[field];
        if (val > 0) return { kind: 'drag', drag: { positionId: sel.id, field, price: val, y, entry: sel.entry, lots: sel.lots, side: sel.side, isDraft: true } };
      }
      for (const field of ['sl', 'tp'] as const) {
        const val = (field === 'sl' ? bar.draftSl : bar.draftTp) ?? sel[field];
        if (val <= 0) continue;
        const ly = series.priceToCoordinate(val);
        if (ly !== null && Math.abs(Number(ly) - y) <= 8) {
          return { kind: 'drag', drag: { positionId: sel.id, field, price: val, y: Number(ly), entry: sel.entry, lots: sel.lots, side: sel.side, isDraft: true } };
        }
      }
    }
  }
  for (const pos of positions) {
    if (pos.symbol !== symbol || pos.entry <= 0) continue;
    const ly = series.priceToCoordinate(pos.entry);
    if (ly !== null && Math.abs(Number(ly) - y) <= 8) return { kind: 'entry', positionId: pos.id };
  }
  return null;
}
