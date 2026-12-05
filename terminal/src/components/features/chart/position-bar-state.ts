import { create } from 'zustand';
import { defaultProtectionLevels } from '@/lib/risk/risk-utils';
import type { Position, SymbolSpec } from '@/lib/market/market.types';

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
  draftSl: number | null;
  draftTp: number | null;
  saving: boolean;
  error: string | null;
  select: (id: string) => void;
  clear: () => void;
  setDraftField: (field: 'sl' | 'tp', price: number | null) => void;
  resetDraft: () => void;
  setSaving: (saving: boolean) => void;
  setError: (error: string | null) => void;
}

export const usePositionBarStore = create<PositionBarStore>((set, get) => ({
  selectedId: null,
  draftSl: null,
  draftTp: null,
  saving: false,
  error: null,
  select: (id) => {
    if (get().selectedId === id) return;
    set({ selectedId: id, draftSl: null, draftTp: null, saving: false, error: null });
  },
  clear: () => set({ selectedId: null, draftSl: null, draftTp: null, saving: false, error: null }),
  setDraftField: (field, price) =>
    set(field === 'sl' ? { draftSl: price, error: null } : { draftTp: price, error: null }),
  resetDraft: () => set({ draftSl: null, draftTp: null, error: null }),
  setSaving: (saving) => set({ saving }),
  setError: (error) => set({ error }),
}));
