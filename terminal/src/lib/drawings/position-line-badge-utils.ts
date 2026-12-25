import { calculatePositionPnl, formatSignedMoney } from '@/lib/risk/risk-utils';
import type { Position, SymbolCode, SymbolSpec } from '@/lib/market/market.types';

export interface PositionBadgeInput {
  id: string;
  symbol: SymbolCode;
  side: 'LONG' | 'SHORT';
  lots: number;
  entry: number;
  sl: number;
  tp: number;
  selected: boolean;
  hovered: boolean;
  slStaged: boolean;
  tpStaged: boolean;
}

export interface PositionLineMetrics {
  sideLabel: 'BUY' | 'SELL';
  lotsText: string;
  pnlUsd: number;
  pnlText: string;
  pnlTone: 'bull' | 'bear' | 'flat';
  liveMetricText: string;
  tpPayoutText: string | null;
  tpSecondaryText: string | null;
  slRiskText: string | null;
  slSecondaryText: string | null;
}

export interface PillLayoutInput {
  id: string;
  rawY: number;
  priority: number;
}

export interface PillLayoutSlot {
  id: string;
  y: number;
  rawY: number;
  shifted: boolean;
}

export function buildPositionBadgeInputs(
  positions: readonly Position[],
  symbol: SymbolCode,
  selectedId: string | null,
  hoveredId: string | null,
  draftSl: number | null,
  draftTp: number | null,
): PositionBadgeInput[] {
  const out: PositionBadgeInput[] = [];
  for (const pos of positions) {
    if (pos.symbol !== symbol || pos.entry <= 0) continue;
    const selected = pos.id === selectedId;
    const effSl = selected && draftSl !== null ? draftSl : pos.sl;
    const effTp = selected && draftTp !== null ? draftTp : pos.tp;
    out.push({
      id: pos.id,
      symbol: pos.symbol,
      side: pos.side,
      lots: pos.lots,
      entry: pos.entry,
      sl: effSl,
      tp: effTp,
      selected,
      hovered: pos.id === hoveredId,
      slStaged: selected && draftSl !== null && draftSl !== pos.sl,
      tpStaged: selected && draftTp !== null && draftTp !== pos.tp,
    });
  }
  return out;
}

/** Shows TP/SL pills always for a single position, or only for the active/hovered layer when stacked. */
export function shouldShowProtectionBadges(
  totalPositionsOnSymbol: number,
  item: Pick<PositionBadgeInput, 'selected' | 'hovered' | 'slStaged' | 'tpStaged'>,
): boolean {
  if (totalPositionsOnSymbol <= 1) return true;
  return item.selected || item.hovered || item.slStaged || item.tpStaged;
}

function formatSignedR(r: number): string {
  const rounded = Math.abs(r) < 0.005 ? 0 : r;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
  return `${sign}${Math.abs(rounded).toFixed(2)}R`;
}

function formatSignedPips(pips: number): string {
  const abs = Math.round(Math.abs(pips));
  const sign = abs === 0 ? '' : pips > 0 ? '+' : '-';
  return `${sign}${abs}p`;
}

export function computePositionLineMetrics(
  item: Pick<PositionBadgeInput, 'side' | 'lots' | 'entry' | 'sl' | 'tp'>,
  markPrice: number,
  spec: SymbolSpec,
): PositionLineMetrics {
  const isLong = item.side === 'LONG';
  const dir = isLong ? 1 : -1;
  const pip = spec.pipSize > 0 ? spec.pipSize : 0.01;
  const price = Number.isFinite(markPrice) && markPrice > 0 ? markPrice : item.entry;

  const pnlUsd = calculatePositionPnl({ side: item.side, lots: item.lots, entry: item.entry }, price, spec);
  const pnlTone: 'bull' | 'bear' | 'flat' = pnlUsd > 0.005 ? 'bull' : pnlUsd < -0.005 ? 'bear' : 'flat';

  const slDist = item.sl > 0 ? Math.abs(item.entry - item.sl) : 0;
  const validSl = item.sl > 0 && (isLong ? item.sl < item.entry : item.sl > item.entry) && slDist > 0;
  const liveSignedDist = (price - item.entry) * dir;
  const liveMetricText = validSl
    ? formatSignedR(liveSignedDist / slDist)
    : formatSignedPips(liveSignedDist / pip);

  let tpPayoutText: string | null = null;
  let tpSecondaryText: string | null = null;
  if (item.tp > 0) {
    const tpUsd = calculatePositionPnl({ side: item.side, lots: item.lots, entry: item.entry }, item.tp, spec);
    const tpPips = ((item.tp - item.entry) * dir) / pip;
    tpPayoutText = formatSignedMoney(tpUsd);
    if (validSl) {
      const rr = Math.abs(item.tp - item.entry) / slDist;
      tpSecondaryText = `${rr.toFixed(rr >= 10 ? 1 : 2).replace(/\.00$/, '.0')}R`;
    } else {
      tpSecondaryText = formatSignedPips(tpPips);
    }
  }

  let slRiskText: string | null = null;
  let slSecondaryText: string | null = null;
  if (item.sl > 0) {
    const slUsd = calculatePositionPnl({ side: item.side, lots: item.lots, entry: item.entry }, item.sl, spec);
    const slPips = ((item.sl - item.entry) * dir) / pip;
    slRiskText = formatSignedMoney(slUsd);
    slSecondaryText = formatSignedPips(slPips);
  }

  return {
    sideLabel: isLong ? 'BUY' : 'SELL',
    lotsText: item.lots.toFixed(2),
    pnlUsd,
    pnlText: formatSignedMoney(pnlUsd),
    pnlTone,
    liveMetricText,
    tpPayoutText,
    tpSecondaryText,
    slRiskText,
    slSecondaryText,
  };
}

/**
 * Resolves vertical collisions between tightly layered position pills while keeping
 * each pill as close as possible to its true price coordinate and inside `[minY, maxY]`.
 */
export function layoutStackedPills(
  items: readonly PillLayoutInput[],
  pillHeight: number,
  minY: number,
  maxY: number,
  gap = 3,
): Map<string, PillLayoutSlot> {
  const result = new Map<string, PillLayoutSlot>();
  if (items.length === 0) return result;
  const spacing = pillHeight + gap;
  const lo = Math.min(minY, maxY);
  const hi = Math.max(minY, maxY);

  const sorted = [...items].sort((a, b) => a.rawY - b.rawY || b.priority - a.priority);
  const ys = sorted.map((it) => Math.max(lo, Math.min(hi, it.rawY)));

  // Forward pass: push overlapping lower pills downward
  for (let i = 1; i < ys.length; i++) {
    if (ys[i] - ys[i - 1] < spacing) ys[i] = ys[i - 1] + spacing;
  }

  // Backward clamp & pull-up pass if pushed past bottom bound
  if (ys[ys.length - 1] > hi) {
    ys[ys.length - 1] = hi;
    for (let i = ys.length - 2; i >= 0; i--) {
      if (ys[i + 1] - ys[i] < spacing) ys[i] = ys[i + 1] - spacing;
    }
  }

  // Final top bound clamp
  if (ys[0] < lo) {
    ys[0] = lo;
    for (let i = 1; i < ys.length; i++) {
      if (ys[i] - ys[i - 1] < spacing) ys[i] = ys[i - 1] + spacing;
    }
  }

  // Gentle re-centering of any contiguous shifted cluster around its weighted anchor
  let start = 0;
  while (start < sorted.length) {
    let end = start;
    while (end + 1 < sorted.length && ys[end + 1] - ys[end] <= spacing + 0.5) end++;
    if (end > start) {
      let weightedRaw = 0;
      let weightedCur = 0;
      let weightSum = 0;
      for (let i = start; i <= end; i++) {
        const w = 1 + sorted[i].priority * 2;
        weightedRaw += sorted[i].rawY * w;
        weightedCur += ys[i] * w;
        weightSum += w;
      }
      let delta = (weightedRaw - weightedCur) / weightSum;
      const minBound = start > 0 ? ys[start - 1] + spacing : lo;
      const maxBound = end < sorted.length - 1 ? ys[end + 1] - spacing : hi;
      delta = Math.max(minBound - ys[start], Math.min(maxBound - ys[end], delta));
      if (Math.abs(delta) > 0.25) {
        for (let i = start; i <= end; i++) ys[i] += delta;
      }
    }
    start = end + 1;
  }

  for (let i = 0; i < sorted.length; i++) {
    const it = sorted[i];
    const finalY = Math.round(ys[i]);
    result.set(it.id, {
      id: it.id,
      y: finalY,
      rawY: it.rawY,
      shifted: Math.abs(finalY - it.rawY) >= 2.5,
    });
  }
  return result;
}
