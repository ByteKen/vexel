import { calculatePositionPnl, formatMoney, formatSignedMoney } from '@/lib/risk/risk-utils';
import type { Bar, OrderSide, Position, SymbolCode, SymbolSpec } from '@/lib/market/market.types';

export interface LivePositionOverlay {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  lots: number;
  entry: number;
  sl: number;
  tp: number;
  slStaged: boolean;
  tpStaged: boolean;
  selected: boolean;
  openedAtUtc: string;
  profit?: number;
}

export interface LivePositionMetrics {
  hasSl: boolean;
  hasTp: boolean;
  shouldRenderZone: boolean;
  isLong: boolean;
  isBreakeven: boolean;
  riskPips: number | null;
  rewardPips: number | null;
  riskUsd: number | null;
  rewardUsd: number | null;
  rr: number | null;
  livePnl: number;
  rMultiple: number | null;
  inProfit: boolean;
  entryLabel: string;
  tpLabel: string | null;
  slLabel: string | null;
}

export function buildLivePositionOverlays(
  positions: readonly Position[],
  symbol: SymbolCode,
  selectedPosId: string | null,
  draftSl: number | null,
  draftTp: number | null,
): LivePositionOverlay[] {
  return positions
    .filter((p) => p.symbol === symbol)
    .map((pos) => {
      const selected = pos.id === selectedPosId;
      const sl = selected && draftSl !== null ? draftSl : pos.sl;
      const tp = selected && draftTp !== null ? draftTp : pos.tp;
      return {
        id: pos.id,
        symbol: pos.symbol,
        side: pos.side,
        lots: pos.lots,
        entry: pos.entry,
        sl,
        tp,
        slStaged: selected && draftSl !== null && Math.abs(draftSl - pos.sl) > 1e-9,
        tpStaged: selected && draftTp !== null && Math.abs(draftTp - pos.tp) > 1e-9,
        selected,
        openedAtUtc: pos.openedAtUtc,
        profit: pos.profit,
      };
    });
}

/**
 * Resolves the chart bar-time range `[startTime, endTime]` for a live position zone.
 * Anchors to exact open candle when a full ISO timestamp is available; otherwise frames
 * cleanly across the live right-hand bars so the zone is always legible.
 */
export function resolveLivePositionTimeBounds(
  openedAtUtc: string,
  bars: readonly Bar[],
  stepSec: number,
  brokerOffsetSec: number | null,
  isReplay: boolean,
): { startTime: number; endTime: number } | null {
  if (bars.length === 0 || stepSec <= 0) return null;
  const firstBar = bars[0];
  const lastBar = bars[bars.length - 1];
  const endTime = lastBar.time + stepSec * 12;

  const trimmed = openedAtUtc.trim();
  const hasFullDate = trimmed.includes('T') || /^\d{4}-\d{2}-\d{2}/.test(trimmed);
  if (hasFullDate) {
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms)) {
      const rawSec = Math.floor(ms / 1000);
      const chartSec = isReplay ? rawSec : rawSec + (brokerOffsetSec ?? 0);
      // Guard against bad clock skew pushing the box outside loaded candles
      const minBound = firstBar.time;
      const maxBound = lastBar.time;
      if (chartSec >= minBound - stepSec * 4 && chartSec <= maxBound + stepSec * 4) {
        const clamped = Math.max(minBound, Math.min(maxBound, chartSec));
        const snapped = Math.floor(clamped / stepSec) * stepSec;
        return { startTime: Math.min(snapped, lastBar.time), endTime };
      }
    }
  }

  return { startTime: Math.max(firstBar.time, lastBar.time - stepSec * 8), endTime };
}

export function computeLivePositionMetrics(
  item: LivePositionOverlay,
  markPrice: number,
  spec: SymbolSpec,
): LivePositionMetrics {
  const isLong = item.side === 'LONG';
  const hasSl = Number.isFinite(item.sl) && item.sl > 0;
  const hasTp = Number.isFinite(item.tp) && item.tp > 0;
  const pip = spec.pipSize > 0 ? spec.pipSize : 0.01;
  const beEps = Math.max(pip * 0.25, Math.pow(10, -(spec.precision + 1)));

  const slSigned = hasSl ? (isLong ? item.entry - item.sl : item.sl - item.entry) : null;
  const tpSigned = hasTp ? (isLong ? item.tp - item.entry : item.entry - item.tp) : null;
  const isBreakeven = Boolean(hasSl && Math.abs(item.sl - item.entry) <= beEps);

  const riskDist = hasSl ? Math.abs(item.entry - item.sl) : null;
  const rewardDist = hasTp ? Math.abs(item.tp - item.entry) : null;
  const riskPips = riskDist !== null ? riskDist / pip : null;
  const rewardPips = rewardDist !== null ? rewardDist / pip : null;
  const riskUsd = riskPips !== null ? riskPips * spec.pipValuePerLot * item.lots : null;
  const rewardUsd = rewardPips !== null ? rewardPips * spec.pipValuePerLot * item.lots : null;

  const validRisk = slSigned !== null && slSigned > beEps;
  const validReward = tpSigned !== null && tpSigned > beEps;
  const rr = validRisk && validReward ? tpSigned / slSigned : null;

  const deltaPrice = isLong ? markPrice - item.entry : item.entry - markPrice;
  const livePnl = calculatePositionPnl(item, markPrice, spec);
  const rMultiple = validRisk && slSigned ? deltaPrice / slSigned : null;
  const inProfit = deltaPrice >= 0;

  const sideTag = `${item.side} ${item.lots.toFixed(2)}`;
  const rrPart = rr !== null ? ` · R:R ${rr.toFixed(2)}` : '';
  const perfPart =
    rMultiple !== null
      ? ` · ${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R (${formatSignedMoney(livePnl)})`
      : ` · ${formatSignedMoney(livePnl)}`;
  const entryLabel = `${sideTag}${rrPart}${perfPart}`;

  let tpLabel: string | null = null;
  if (hasTp && rewardPips !== null && rewardUsd !== null) {
    const prefix = item.tpStaged ? 'TP · DRAG' : 'TP';
    const sign = (tpSigned ?? 0) >= 0 ? '+' : '-';
    tpLabel = `${prefix} ${sign}${Math.round(rewardPips)}p (${sign}${formatMoney(rewardUsd)})`;
  }

  let slLabel: string | null = null;
  if (hasSl && riskPips !== null && riskUsd !== null) {
    if (isBreakeven) {
      slLabel = item.slStaged ? 'SL · DRAG BE' : 'SL · BE';
    } else {
      const prefix = item.slStaged ? 'SL · DRAG' : 'SL';
      const lockedProfit = (slSigned ?? 0) < 0;
      const sign = lockedProfit ? '+' : '-';
      slLabel = `${prefix} ${sign}${Math.round(riskPips)}p (${sign}${formatMoney(riskUsd)})`;
    }
  }

  return {
    hasSl,
    hasTp,
    shouldRenderZone: hasSl || hasTp,
    isLong,
    isBreakeven,
    riskPips,
    rewardPips,
    riskUsd,
    rewardUsd,
    rr,
    livePnl,
    rMultiple,
    inProfit,
    entryLabel,
    tpLabel,
    slLabel,
  };
}
