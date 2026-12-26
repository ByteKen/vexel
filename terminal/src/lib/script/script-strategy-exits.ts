import { asStr } from './script-outputs';
import { asNum } from './script-ta';
import type { Bar } from '@/lib/market/market.types';
import type { ArgGetter } from './script-outputs';
import type { TradeExitReason } from '@/lib/backtest/backtest.types';

export interface PendingExit {
  id: string;
  fromEntry: string | null;
  limit: number | null;
  stop: number | null;
  profitTicks: number | null;
  lossTicks: number | null;
  trailPrice: number | null;
  trailPoints: number | null;
  trailOffset: number | null;
  trailActivated: boolean;
  trailStop: number | null;
  comment: string | null;
}

export interface ExitHit {
  fillPrice: number;
  label: string;
  reason: TradeExitReason;
}

/** Parses `strategy.exit(...)` arguments while preserving active trailing-stop ratchet state. */
export function buildPendingExit(getArg: ArgGetter, prev?: PendingExit): PendingExit {
  const id = asStr(getArg(0, 'id')) ?? 'Exit';
  const trailPrice = asNum(getArg(8, 'trail_price'));
  const trailPoints = asNum(getArg(9, 'trail_points'));
  const trailOffset = asNum(getArg(10, 'trail_offset'));
  const keepTrail = Boolean(prev && prev.trailActivated && trailOffset !== null && trailOffset > 0);
  return {
    id,
    fromEntry: asStr(getArg(1, 'from_entry')),
    profitTicks: asNum(getArg(4, 'profit')),
    limit: asNum(getArg(5, 'limit')),
    lossTicks: asNum(getArg(6, 'loss')),
    stop: asNum(getArg(7, 'stop')),
    trailPrice,
    trailPoints,
    trailOffset,
    trailActivated: keepTrail ? Boolean(prev?.trailActivated) : false,
    trailStop: keepTrail ? (prev?.trailStop ?? null) : null,
    comment: asStr(getArg(12, 'comment')),
  };
}

/** Evaluates static SL/TP and non-repainting trailing stops conservatively (SL-first, ratchets after bar). */
export function evaluatePendingExitsOnBar(params: {
  pendingExits: PendingExit[];
  activeEntryId: string | null;
  positionSize: number;
  avgPrice: number;
  halfSpread: number;
  bar: Bar;
  mintick: number;
  onUpdateLevels: (sl: number | null, tp: number | null) => void;
}): ExitHit | null {
  const { pendingExits, activeEntryId, positionSize, avgPrice, halfSpread, bar, mintick, onUpdateLevels } = params;
  if (positionSize === 0 || pendingExits.length === 0) return null;
  const isLong = positionSize > 0;

  for (const ex of pendingExits) {
    if (ex.fromEntry && activeEntryId && ex.fromEntry !== activeEntryId) continue;
    const baseStop = ex.stop ?? (ex.lossTicks !== null ? avgPrice + (isLong ? -ex.lossTicks : ex.lossTicks) * mintick : null);
    const limitPx = ex.limit ?? (ex.profitTicks !== null ? avgPrice + (isLong ? ex.profitTicks : -ex.profitTicks) * mintick : null);

    let stopPx = baseStop;
    if (ex.trailActivated && ex.trailStop !== null) {
      stopPx = stopPx === null ? ex.trailStop : (isLong ? Math.max(stopPx, ex.trailStop) : Math.min(stopPx, ex.trailStop));
    }
    onUpdateLevels(stopPx, limitPx);

    const hitStop = stopPx !== null && (isLong ? bar.low - halfSpread <= stopPx : bar.high + halfSpread >= stopPx);
    const hitLimit = limitPx !== null && (isLong ? bar.high - halfSpread >= limitPx : bar.low + halfSpread <= limitPx);
    if (hitStop && stopPx !== null) {
      const fillPrice = isLong ? Math.min(bar.open, stopPx) : Math.max(bar.open, stopPx);
      const isTrail = ex.trailActivated && ex.trailStop !== null && (baseStop === null || Math.abs(stopPx - ex.trailStop) < 1e-9);
      return { fillPrice, label: ex.comment || ex.id || (isTrail ? 'Trail' : 'SL'), reason: 'sl' };
    }
    if (hitLimit && limitPx !== null) {
      const fillPrice = isLong ? Math.max(bar.open, limitPx) : Math.min(bar.open, limitPx);
      return { fillPrice, label: ex.comment || ex.id || 'TP', reason: 'tp' };
    }

    // Advance trailing stop AFTER checking current bar's stop/limit so there is zero intrabar lookahead.
    if (ex.trailOffset !== null && ex.trailOffset > 0) {
      const trigger = ex.trailPrice !== null
        ? ex.trailPrice
        : ex.trailPoints !== null
          ? avgPrice + (isLong ? ex.trailPoints : -ex.trailPoints) * mintick
          : null;
      if (!ex.trailActivated && (trigger === null || (isLong ? bar.high >= trigger : bar.low <= trigger))) {
        ex.trailActivated = true;
      }
      if (ex.trailActivated) {
        const offsetPx = ex.trailOffset * mintick;
        const cand = isLong ? bar.high - offsetPx : bar.low + offsetPx;
        ex.trailStop = ex.trailStop === null ? cand : (isLong ? Math.max(ex.trailStop, cand) : Math.min(ex.trailStop, cand));
        const nextSl = baseStop === null ? ex.trailStop : (isLong ? Math.max(baseStop, ex.trailStop) : Math.min(baseStop, ex.trailStop));
        onUpdateLevels(nextSl, limitPx);
      }
    }
  }
  return null;
}

/** Resolves the protective stop price for an open entry from its matching `strategy.exit` brackets. */
export function resolveInitialStopPrice(
  pendingExits: readonly PendingExit[],
  activeEntryId: string | null,
  isLong: boolean,
  avgPrice: number,
  mintick: number,
): number | null {
  for (const ex of pendingExits) {
    if (ex.fromEntry && activeEntryId && ex.fromEntry !== activeEntryId) continue;
    const stopPx = ex.stop
      ?? (ex.lossTicks !== null && ex.lossTicks > 0 ? avgPrice + (isLong ? -ex.lossTicks : ex.lossTicks) * mintick : null)
      ?? (ex.trailOffset !== null && ex.trailOffset > 0 ? avgPrice + (isLong ? -ex.trailOffset : ex.trailOffset) * mintick : null);
    if (stopPx !== null && Number.isFinite(stopPx) && (isLong ? stopPx < avgPrice : stopPx > avgPrice)) {
      return stopPx;
    }
  }
  return null;
}

/** Computes broker-stepped lot size risking `riskPct`% of equity across `stopDist` price units. */
export function computeRiskSizedLots(
  equity: number,
  riskPct: number,
  stopDist: number,
  pnlMult: number,
): number | null {
  if (!Number.isFinite(equity) || equity <= 0 || riskPct <= 0 || stopDist <= 0 || pnlMult <= 0) return null;
  const rawLots = (equity * (riskPct / 100)) / (stopDist * pnlMult);
  if (!Number.isFinite(rawLots) || rawLots <= 0) return null;
  return Math.max(0.01, Math.min(100, Math.round(rawLots * 100) / 100));
}

/** Computes realistic exit fill price without double-charging half-spread on SL triggers. */
export function resolveExitFillPrice(
  rawExitPrice: number,
  wasLong: boolean,
  kind: TradeExitReason,
  halfSpread: number,
  slippage: number,
): number {
  if (kind === 'tp') return rawExitPrice;
  if (kind === 'sl') return wasLong ? rawExitPrice - slippage : rawExitPrice + slippage;
  return wasLong ? rawExitPrice - halfSpread - slippage : rawExitPrice + halfSpread + slippage;
}

/** Resolves initial protective SL and optional Risk-% lot sizing on entry bars. */
export function resolveEntryRiskUpdate(params: {
  pendingExits: readonly PendingExit[];
  activeEntryId: string | null;
  positionSize: number;
  avgPrice: number;
  initialSl: number;
  riskPct: number;
  riskSizedThisEntry: boolean;
  equity: number;
  pnlMult: number;
  mintick: number;
}): { initialSl?: number; activeSl?: number; positionSize?: number; riskSized?: boolean } | null {
  if (params.positionSize === 0) return null;
  const needsSl = params.initialSl === 0;
  const needsSize = params.riskPct > 0 && !params.riskSizedThisEntry;
  if (!needsSl && !needsSize) return null;
  const isLong = params.positionSize > 0;
  const slPx = resolveInitialStopPrice(params.pendingExits, params.activeEntryId, isLong, params.avgPrice, params.mintick);
  if (slPx === null) return null;
  const out: { initialSl?: number; activeSl?: number; positionSize?: number; riskSized?: boolean } = {
    activeSl: slPx,
    ...(needsSl ? { initialSl: slPx } : {}),
  };
  if (needsSize) {
    const lots = computeRiskSizedLots(params.equity, params.riskPct, Math.abs(params.avgPrice - slPx), params.pnlMult);
    if (lots !== null) { out.positionSize = (isLong ? 1 : -1) * lots; out.riskSized = true; }
  }
  return out;
}
