import type { Bar } from '@/lib/market/market.types';

export type PositionTrailStatus = 'OPEN' | 'TP_HIT' | 'STOP_HIT';

export interface PositionTrailResult {
  status: PositionTrailStatus;
  triggerTime: number;
  exitTime: number;
  exitPrice: number;
  clampedPrice: number;
  inProfit: boolean;
  deltaPrice: number;
  rMultiple: number;
}

/**
 * Evaluates TradingView-style price progress across a Long or Short Position box's time window.
 * Returns null until a candle inside `[startTime, endTime]` actually touches (or gaps across) `entry`.
 */
export function evaluatePositionTrail(
  bars: Bar[],
  startTime: number,
  endTime: number,
  entry: number,
  sl: number,
  tp: number,
  isShort: boolean,
  stepSec = 0,
): PositionTrailResult | null {
  if (bars.length === 0) return null;
  const loT = Math.min(startTime, endTime);
  const hiT = Math.max(startTime, endTime);
  const risk = Math.abs(entry - sl);
  const minBound = Math.min(sl, tp);
  const maxBound = Math.max(sl, tp);
  const clamp = (p: number) => Math.min(maxBound, Math.max(minBound, p));
  const calcR = (signedDelta: number) => (risk > 0 ? signedDelta / risk : 0);

  let triggered = false;
  let triggerTime = 0;
  let prevInWindow: Bar | null = null;
  let lastBar: Bar | null = null;

  for (const b of bars) {
    // Include higher-TF candle whose span `[b.time, b.time + stepSec)` contains `loT`
    const containsStart = stepSec > 0 && b.time < loT && b.time + stepSec > loT;
    if (b.time < loT && !containsStart) continue;
    if (b.time > hiT) break;

    if (!triggered) {
      const touchedBar = b.low <= entry && b.high >= entry;
      const gappedAcross =
        prevInWindow !== null &&
        ((prevInWindow.close < entry && b.open >= entry) ||
          (prevInWindow.close > entry && b.open <= entry));
      if (!touchedBar && !gappedAcross) {
        prevInWindow = b;
        continue;
      }
      triggered = true;
      triggerTime = b.time;
    }

    prevInWindow = b;
    lastBar = b;
    // Skip wick hit checks on a partial entry candle because its high/low may predate `loT`
    if (containsStart) continue;

    if (!isShort) {
      if (b.low <= sl) {
        const delta = sl - entry;
        return {
          status: 'STOP_HIT', triggerTime, exitTime: b.time, exitPrice: sl, clampedPrice: sl,
          inProfit: false, deltaPrice: delta, rMultiple: calcR(delta),
        };
      }
      if (b.high >= tp) {
        const delta = tp - entry;
        return {
          status: 'TP_HIT', triggerTime, exitTime: b.time, exitPrice: tp, clampedPrice: tp,
          inProfit: true, deltaPrice: delta, rMultiple: calcR(delta),
        };
      }
    } else {
      if (b.high >= sl) {
        const delta = entry - sl;
        return {
          status: 'STOP_HIT', triggerTime, exitTime: b.time, exitPrice: sl, clampedPrice: sl,
          inProfit: false, deltaPrice: delta, rMultiple: calcR(delta),
        };
      }
      if (b.low <= tp) {
        const delta = entry - tp;
        return {
          status: 'TP_HIT', triggerTime, exitTime: b.time, exitPrice: tp, clampedPrice: tp,
          inProfit: true, deltaPrice: delta, rMultiple: calcR(delta),
        };
      }
    }
  }

  if (!triggered || !lastBar) return null;
  const exitPrice = lastBar.close;
  const signedDelta = isShort ? entry - exitPrice : exitPrice - entry;
  return {
    status: 'OPEN',
    triggerTime,
    exitTime: lastBar.time,
    exitPrice,
    clampedPrice: clamp(exitPrice),
    inProfit: signedDelta >= 0,
    deltaPrice: signedDelta,
    rMultiple: calcR(signedDelta),
  };
}
