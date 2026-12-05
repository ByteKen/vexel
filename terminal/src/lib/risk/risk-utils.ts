import type { OrderSide, Position, RiskGuardConfig, SymbolSpec } from '@/lib/market/market.types';

export interface RiskCalculationInput {
  equity: number;
  riskPct: number;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  spec: SymbolSpec;
}

export interface RiskCalculationResult {
  stopPips: number;
  targetPips: number;
  suggestedLots: number;
  riskUsd: number;
  rewardUsd: number;
  riskRewardRatio: number;
  estimatedMargin: number;
}

const MIN_LOTS = 0.01;
const MAX_LOTS = 100;

export function calculatePips(from: number, to: number, pipSize: number): number {
  if (pipSize <= 0) return 0;
  return Math.abs(to - from) / pipSize;
}

export function roundLots(rawLots: number): number {
  const clamped = Math.min(MAX_LOTS, Math.max(MIN_LOTS, rawLots));
  return Math.round(clamped * 100) / 100;
}

export function calculateRiskMetrics(input: RiskCalculationInput): RiskCalculationResult {
  const { equity, riskPct, entry, stopLoss, takeProfit, spec } = input;
  const stopPips = calculatePips(entry, stopLoss, spec.pipSize);
  const targetPips = calculatePips(entry, takeProfit, spec.pipSize);
  const targetRiskUsd = Math.max(0, equity * (riskPct / 100));

  const rawLots =
    stopPips > 0 && spec.pipValuePerLot > 0
      ? targetRiskUsd / (stopPips * spec.pipValuePerLot)
      : MIN_LOTS;

  const suggestedLots = roundLots(rawLots);
  const riskUsd = stopPips * spec.pipValuePerLot * suggestedLots;
  const rewardUsd = targetPips * spec.pipValuePerLot * suggestedLots;
  const riskRewardRatio = stopPips > 0 ? targetPips / stopPips : 0;
  const estimatedMargin = suggestedLots * spec.marginPerLot;

  return {
    stopPips,
    targetPips,
    suggestedLots,
    riskUsd,
    rewardUsd,
    riskRewardRatio,
    estimatedMargin,
  };
}

export function calculatePositionPnl(
  position: Pick<Position, 'side' | 'lots' | 'entry'>,
  markPrice: number,
  spec: Pick<SymbolSpec, 'pipSize' | 'pipValuePerLot'>,
): number {
  const direction = position.side === 'LONG' ? 1 : -1;
  const deltaPips = ((markPrice - position.entry) * direction) / spec.pipSize;
  return deltaPips * spec.pipValuePerLot * position.lots;
}

export function calculateRMultiple(pnlUsd: number, riskUsd: number): number {
  if (riskUsd <= 0) return 0;
  return pnlUsd / riskUsd;
}

export function formatPrice(price: number, precision: number): string {
  return price.toLocaleString('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
}

export function formatMoney(value: number): string {
  return `$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSignedMoney(value: number): string {
  const sign = value >= 0 ? '+' : '-';
  return `${sign}${formatMoney(value)}`;
}

export function formatSignedPct(value: number): string {
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function formatRMultiple(value: number): string {
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}R`;
}

export function checkRiskGuards(
  lots: number,
  spreadPips: number,
  dailyDdUsedPct: number,
  guards: RiskGuardConfig,
): string | null {
  if (lots <= 0 || lots > guards.maxLots) {
    return `Lot size ${lots.toFixed(2)} exceeds guard max (${guards.maxLots.toFixed(2)}).`;
  }
  if (guards.spreadGuardEnabled !== false && spreadPips > guards.maxSpreadPips) {
    return `Spread ${spreadPips.toFixed(1)}p exceeds guard max (${guards.maxSpreadPips.toFixed(1)}p).`;
  }
  if (dailyDdUsedPct >= guards.maxDailyDrawdownPct) {
    return `Daily drawdown limit (${guards.maxDailyDrawdownPct.toFixed(1)}%) reached — locked.`;
  }
  return null;
}

export function defaultProtectionLevels(
  entry: number,
  side: OrderSide,
  spec: Pick<SymbolSpec, 'pipSize' | 'precision'>,
): { sl: number; tp: number } {
  const slDist = spec.pipSize * 45;
  const tpDist = spec.pipSize * 145;
  const dir = side === 'LONG' ? 1 : -1;
  return {
    sl: Number((entry - dir * slDist).toFixed(spec.precision)),
    tp: Number((entry + dir * tpDist).toFixed(spec.precision)),
  };
}
