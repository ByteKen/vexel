import { getSymbolSpec } from '@/constants/symbols';
import { calculatePositionPnl } from '@/lib/risk/risk-utils';
import type { Position, SymbolCode } from '@/lib/market/market.types';

export type BulkCloseScope = 'all' | 'symbol' | 'profit' | 'loss';

export interface BulkCloseCounts {
  all: number;
  symbol: number;
  profit: number;
  loss: number;
}

export function resolvePositionPnl(
  pos: Position,
  getMark: (symbol: SymbolCode) => number | null | undefined,
): number {
  const mark = getMark(pos.symbol);
  if (typeof mark === 'number' && Number.isFinite(mark) && mark > 0) {
    return calculatePositionPnl(pos, mark, getSymbolSpec(pos.symbol));
  }
  return pos.profit ?? 0;
}

export function selectPositionsForCloseScope(
  positions: readonly Position[],
  scope: BulkCloseScope,
  activeSymbol: SymbolCode,
  getMark: (symbol: SymbolCode) => number | null | undefined,
): Position[] {
  if (scope === 'all') return [...positions];
  if (scope === 'symbol') return positions.filter((p) => p.symbol === activeSymbol);
  if (scope === 'profit') return positions.filter((p) => resolvePositionPnl(p, getMark) > 0);
  return positions.filter((p) => resolvePositionPnl(p, getMark) < 0);
}

export function computeBulkCloseCounts(
  positions: readonly Position[],
  activeSymbol: SymbolCode,
  getMark: (symbol: SymbolCode) => number | null | undefined,
): BulkCloseCounts {
  let symbol = 0;
  let profit = 0;
  let loss = 0;
  for (const pos of positions) {
    if (pos.symbol === activeSymbol) symbol++;
    const pnl = resolvePositionPnl(pos, getMark);
    if (pnl > 0) profit++;
    else if (pnl < 0) loss++;
  }
  return { all: positions.length, symbol, profit, loss };
}
