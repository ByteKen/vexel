import { getTimeframeSeconds } from './timeframe-utils';
import type { Bar, Timeframe } from './market.types';

export interface LinePoint {
  time: number;
  value: number;
}

export interface MarketDataset {
  bars: Bar[];
  ema21: LinePoint[];
  vwap: LinePoint[];
  sparkline: number[];
  openDayPrice: number;
}

export const EMPTY_DATASET: MarketDataset = {
  bars: [],
  ema21: [],
  vwap: [],
  sparkline: [],
  openDayPrice: 0,
};

export function timeframeSeconds(tf: Timeframe): number {
  return getTimeframeSeconds(tf);
}

export function buildMarketDataset(rawBars: Bar[], precision: number): MarketDataset {
  if (rawBars.length === 0) return EMPTY_DATASET;

  const sorted = [...rawBars].sort((a, b) => a.time - b.time);
  const bars: Bar[] = [];
  for (const bar of sorted) {
    if (bars.length > 0 && bars[bars.length - 1].time === bar.time) {
      bars[bars.length - 1] = bar;
    } else {
      bars.push(bar);
    }
  }

  const ema21: LinePoint[] = [];
  const vwap: LinePoint[] = [];
  const k = 2 / (21 + 1);
  let emaVal = bars[0].close;
  let currentDay = Math.floor(bars[0].time / 86_400);
  let cumPv = 0;
  let cumVol = 0;
  let openDayPrice = bars[0].open;

  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const day = Math.floor(b.time / 86_400);
    if (day !== currentDay) {
      currentDay = day;
      cumPv = 0;
      cumVol = 0;
      openDayPrice = b.open;
    }

    emaVal = i === 0 ? b.close : b.close * k + emaVal * (1 - k);
    const typical = (b.high + b.low + b.close) / 3;
    const vol = Math.max(b.volume, 1);
    cumPv += typical * vol;
    cumVol += vol;

    ema21.push({ time: b.time, value: Number(emaVal.toFixed(precision)) });
    vwap.push({ time: b.time, value: Number((cumPv / cumVol).toFixed(precision)) });
  }

  const sparkline = bars.slice(-32).map((b) => b.close);
  return { bars, ema21, vwap, sparkline, openDayPrice };
}

export function mergeHistoricalBars(
  existing: Bar[],
  older: Bar[],
  maxBars = 20_000,
): { bars: Bar[]; addedCount: number } {
  if (older.length === 0) return { bars: existing, addedCount: 0 };
  if (existing.length === 0) {
    const sorted = [...older].sort((a, b) => a.time - b.time);
    const dedup: Bar[] = [];
    for (const b of sorted) {
      if (dedup.length > 0 && dedup[dedup.length - 1].time === b.time) dedup[dedup.length - 1] = b;
      else dedup.push(b);
    }
    const kept = dedup.length > maxBars ? dedup.slice(dedup.length - maxBars) : dedup;
    return { bars: kept, addedCount: kept.length };
  }
  const firstTime = existing[0].time;
  const strictlyOlder = older.filter((b) => b.time > 0 && b.time < firstTime).sort((a, b) => a.time - b.time);
  if (strictlyOlder.length === 0) return { bars: existing, addedCount: 0 };
  const prefix: Bar[] = [];
  for (const b of strictlyOlder) {
    if (prefix.length > 0 && prefix[prefix.length - 1].time === b.time) prefix[prefix.length - 1] = b;
    else prefix.push(b);
  }
  const headroom = Math.max(0, maxBars - existing.length);
  if (headroom === 0) return { bars: existing, addedCount: 0 };
  const keptPrefix = prefix.length > headroom ? prefix.slice(prefix.length - headroom) : prefix;
  return { bars: [...keptPrefix, ...existing], addedCount: keptPrefix.length };
}

export function mergeTailBars(existing: Bar[], latest: Bar[], maxBars = 20_000): Bar[] {
  if (latest.length === 0) return existing;
  if (existing.length === 0) return latest.length > maxBars ? latest.slice(latest.length - maxBars) : latest;
  const sortedLatest = [...latest].sort((a, b) => a.time - b.time);
  const cutoff = sortedLatest[0].time;
  const olderPrefix = existing.filter((b) => b.time < cutoff);
  const combined = [...olderPrefix, ...sortedLatest];
  return combined.length > maxBars ? combined.slice(combined.length - maxBars) : combined;
}

export function upsertLiveBar(bars: Bar[], incoming: Bar): Bar[] {
  if (bars.length === 0) return [incoming];
  const last = bars[bars.length - 1];
  if (incoming.time < last.time) return bars;
  if (incoming.time === last.time) {
    bars[bars.length - 1] = incoming;
    return bars;
  }
  bars.push(incoming);
  return bars;
}

/**
 * Verifies an incoming live tick bar belongs to the currently active chart timeframe,
 * rejecting trailing ticks emitted right before the MT5 EA finishes switching `g_tf`.
 */
export function barTimeMatchesTimeframe(
  barTimeSec: number,
  stepSec: number,
  lastBarTimeSec = 0,
  brokerNowMs = 0,
): boolean {
  if (barTimeSec <= 0 || stepSec <= 0) return false;
  if (lastBarTimeSec > 0 && barTimeSec < lastBarTimeSec) return false;

  if (stepSec >= 2_592_000) {
    // Monthly / multi-month bars align to the 1st of a UTC calendar month at 00:00
    const d = new Date(barTimeSec * 1000);
    return d.getUTCDate() === 1 && d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  }

  if (stepSec >= 604_800 && stepSec % 604_800 === 0) {
    // MT5 weekly bars open on Sunday 00:00 broker time (1970-01-01 was Thursday)
    if (lastBarTimeSec > 0) return (barTimeSec - lastBarTimeSec) % stepSec === 0;
    return (barTimeSec + 3 * 86_400) % stepSec === 0;
  }

  const aligned =
    86_400 % stepSec === 0 || stepSec >= 86_400
      ? barTimeSec % stepSec === 0
      : (barTimeSec % 86_400) % stepSec === 0;
  if (!aligned) return false;

  if (brokerNowMs > 0) {
    const nowSec = Math.floor(brokerNowMs / 1000);
    // Reject stale higher-TF bars (e.g. a 15m 14:00 bar arriving while viewing 1m at 14:07)
    if (nowSec >= barTimeSec && nowSec - barTimeSec >= stepSec + 2) {
      return false;
    }
  }
  return true;
}

export function computeRemainingBarSeconds(
  barTimeSec: number,
  stepSec: number,
  brokerNowMs: number,
): number {
  if (barTimeSec <= 0 || stepSec <= 0) return 0;
  const nowSec = brokerNowMs / 1000;
  if (nowSec < barTimeSec) return stepSec;
  return Math.max(0, Math.ceil(barTimeSec + stepSec - nowSec));
}

export function formatBarCountdown(remainingSec: number): string {
  const s = Math.max(0, Math.floor(remainingSec));
  if (s >= 86_400) {
    const d = Math.floor(s / 86_400);
    const h = Math.floor((s % 86_400) / 3_600);
    const m = Math.floor((s % 3_600) / 60);
    return `${d}d ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const h = Math.floor(s / 3_600);
  const m = Math.floor((s % 3_600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const BAR_CLOSE_GRACE_SEC = 15;
export const LIVE_TICK_STALE_MS = 180_000;

export interface BarCountdownInput {
  lastBarTimeSec: number;
  stepSec: number;
  utcNowMs: number;
  brokerOffsetSec: number | null;
  connected: boolean;
  lastTickBrokerMs: number | null;
  lastLiveTickLocalMs: number | null;
}

/**
 * Returns the formatted bar countdown label only when the symbol feed is live and the
 * latest candle has not already expired (hides countdown on weekends, rollover pauses,
 * holidays, and disconnected sessions instead of looping on the local wall clock).
 */
export function resolveBarCountdownText(input: BarCountdownInput): string {
  const {
    lastBarTimeSec,
    stepSec,
    utcNowMs,
    brokerOffsetSec,
    connected,
    lastTickBrokerMs,
    lastLiveTickLocalMs,
  } = input;
  if (!connected || lastBarTimeSec <= 0 || stepSec <= 0) return '';

  const localTickAgeMs = lastLiveTickLocalMs !== null ? utcNowMs - lastLiveTickLocalMs : Infinity;
  const hasRecentLiveTick = localTickAgeMs >= 0 && localTickAgeMs <= LIVE_TICK_STALE_MS;

  let brokerNowMs: number;
  if (brokerOffsetSec !== null) {
    brokerNowMs = utcNowMs + brokerOffsetSec * 1000;
  } else if (hasRecentLiveTick && lastTickBrokerMs !== null) {
    brokerNowMs = lastTickBrokerMs + localTickAgeMs;
  } else {
    return '';
  }

  if (brokerNowMs / 1000 >= lastBarTimeSec + stepSec + BAR_CLOSE_GRACE_SEC) {
    return '';
  }

  if (!hasRecentLiveTick) {
    if (lastTickBrokerMs === null) return '';
    const tickAgeMs = brokerNowMs - lastTickBrokerMs;
    if (tickAgeMs > LIVE_TICK_STALE_MS || tickAgeMs < -LIVE_TICK_STALE_MS) {
      return '';
    }
  }

  return formatBarCountdown(computeRemainingBarSeconds(lastBarTimeSec, stepSec, brokerNowMs));
}
