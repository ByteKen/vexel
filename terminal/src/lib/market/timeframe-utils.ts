import type { Bar, Timeframe } from './market.types';

export type TimeframeCategory = 'minutes' | 'hours' | 'days';
export type TimeframeUnit = 'm' | 'H' | 'D' | 'W' | 'M';

export interface TimeframeDef {
  readonly id: Timeframe;
  readonly label: string;
  readonly longLabel: string;
  readonly category: TimeframeCategory;
  readonly seconds: number;
  readonly native: boolean;
  readonly wireTf: string;
}

export interface ParsedTimeframe {
  readonly id: Timeframe;
  readonly count: number;
  readonly unit: TimeframeUnit;
  readonly seconds: number;
  readonly category: TimeframeCategory;
}

export interface TimeframeFetchPlan {
  readonly targetTf: Timeframe;
  readonly nativeTf: Timeframe;
  readonly wireTf: string;
  readonly ratio: number;
  readonly isResampled: boolean;
}

const MAX_BY_UNIT: Record<TimeframeUnit, number> = { m: 1440, H: 168, D: 365, W: 52, M: 24 };
const UNIT_SECONDS: Record<TimeframeUnit, number> = { m: 60, H: 3_600, D: 86_400, W: 604_800, M: 2_592_000 };
const SUNDAY_OFFSET_SEC = 3 * 86_400; // 1970-01-01 was Thursday

const NATIVE_MIN_BASES = [30, 20, 15, 12, 10, 6, 5, 4, 3, 2, 1] as const;
const NATIVE_HOUR_BASES = [12, 8, 6, 4, 3, 2, 1] as const;

function mk(id: string, longLabel: string, category: TimeframeCategory, seconds: number, native = true, wireTf = id): TimeframeDef {
  return { id, label: id, longLabel, category, seconds, native, wireTf };
}

/** All 21 native MT5 timeframes plus preset 45m (cleanly resampled from 15m × 3). */
export const TIMEFRAME_CATALOG: readonly TimeframeDef[] = [
  mk('1m', '1 minute', 'minutes', 60),
  mk('2m', '2 minutes', 'minutes', 120),
  mk('3m', '3 minutes', 'minutes', 180),
  mk('4m', '4 minutes', 'minutes', 240),
  mk('5m', '5 minutes', 'minutes', 300),
  mk('6m', '6 minutes', 'minutes', 360),
  mk('10m', '10 minutes', 'minutes', 600),
  mk('12m', '12 minutes', 'minutes', 720),
  mk('15m', '15 minutes', 'minutes', 900),
  mk('20m', '20 minutes', 'minutes', 1_200),
  mk('30m', '30 minutes', 'minutes', 1_800),
  mk('45m', '45 minutes', 'minutes', 2_700, false, '15m'),
  mk('1H', '1 hour', 'hours', 3_600),
  mk('2H', '2 hours', 'hours', 7_200),
  mk('3H', '3 hours', 'hours', 10_800),
  mk('4H', '4 hours', 'hours', 14_400),
  mk('6H', '6 hours', 'hours', 21_600),
  mk('8H', '8 hours', 'hours', 28_800),
  mk('12H', '12 hours', 'hours', 43_200),
  mk('1D', '1 day', 'days', 86_400),
  mk('1W', '1 week', 'days', 604_800),
  mk('1M', '1 month', 'days', 2_592_000, true, 'MN1'),
];

export const DEFAULT_FAVORITE_TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D', '1W'];

const CATALOG_MAP = new Map<string, TimeframeDef>(TIMEFRAME_CATALOG.map((d) => [d.id, d]));

/** Parses a canonical or user-supplied interval (case-sensitive: `1m` = minute, `1M` = month). */
export function parseTimeframeSpec(raw: string): ParsedTimeframe | null {
  const s = raw.trim();
  if (!s) return null;
  if (s === 'MN' || s === 'MN1' || s === 'mn1') {
    return { id: '1M', count: 1, unit: 'M', seconds: UNIT_SECONDS.M, category: 'days' };
  }
  const m = /^(\d+)\s*(m|M|mo|MO|h|H|d|D|w|W)$/.exec(s);
  if (!m) return null;
  const count = Number.parseInt(m[1], 10);
  const rawUnit = m[2];
  const unit: TimeframeUnit =
    rawUnit === 'm' ? 'm'
      : rawUnit === 'M' || rawUnit === 'mo' || rawUnit === 'MO' ? 'M'
        : rawUnit.toUpperCase() as 'H' | 'D' | 'W';
  if (!Number.isInteger(count) || count < 1 || count > MAX_BY_UNIT[unit]) return null;
  const id = `${count}${unit}`;
  const category: TimeframeCategory = unit === 'm' ? 'minutes' : unit === 'H' ? 'hours' : 'days';
  return { id, count, unit, seconds: count * UNIT_SECONDS[unit], category };
}

export function canonicalizeTimeframe(raw: string): Timeframe | null {
  return parseTimeframeSpec(raw)?.id ?? null;
}

export function isValidTimeframe(raw: string): boolean {
  return parseTimeframeSpec(raw) !== null;
}

export function isPresetTimeframe(tf: string): boolean {
  return CATALOG_MAP.has(tf);
}

export function getTimeframeSeconds(tf: Timeframe): number {
  return CATALOG_MAP.get(tf)?.seconds ?? parseTimeframeSpec(tf)?.seconds ?? 900;
}

export function formatTimeframeLong(tf: Timeframe): string {
  const preset = CATALOG_MAP.get(tf);
  if (preset) return preset.longLabel;
  const p = parseTimeframeSpec(tf);
  if (!p) return tf;
  const singular: Record<TimeframeUnit, string> = { m: 'minute', H: 'hour', D: 'day', W: 'week', M: 'month' };
  return `${p.count} ${singular[p.unit]}${p.count === 1 ? '' : 's'}`;
}

export function sortTimeframes(list: readonly Timeframe[]): Timeframe[] {
  return [...list].sort((a, b) => getTimeframeSeconds(a) - getTimeframeSeconds(b) || a.localeCompare(b));
}

/** Resolves the largest clean native MT5 base timeframe to fetch & stream for any interval. */
export function resolveFetchPlan(tf: Timeframe): TimeframeFetchPlan {
  const preset = CATALOG_MAP.get(tf);
  if (preset?.native) {
    return { targetTf: preset.id, nativeTf: preset.id, wireTf: preset.wireTf, ratio: 1, isResampled: false };
  }
  const p = parseTimeframeSpec(tf);
  if (!p) return { targetTf: '15m', nativeTf: '15m', wireTf: '15m', ratio: 1, isResampled: false };

  if (p.unit === 'm') {
    if (p.count % 60 === 0) {
      const hrs = p.count / 60;
      const hb = NATIVE_HOUR_BASES.find((h) => hrs % h === 0) ?? 1;
      const nativeTf = `${hb}H`;
      return { targetTf: p.id, nativeTf, wireTf: nativeTf, ratio: hrs / hb, isResampled: hrs !== hb };
    }
    const mb = NATIVE_MIN_BASES.find((b) => p.count % b === 0) ?? 1;
    const nativeTf = `${mb}m`;
    return { targetTf: p.id, nativeTf, wireTf: nativeTf, ratio: p.count / mb, isResampled: p.count !== mb };
  }
  if (p.unit === 'H') {
    if (p.count % 24 === 0) {
      const days = p.count / 24;
      return { targetTf: p.id, nativeTf: '1D', wireTf: '1D', ratio: days, isResampled: days !== 1 };
    }
    const hb = NATIVE_HOUR_BASES.find((h) => p.count % h === 0) ?? 1;
    const nativeTf = `${hb}H`;
    return { targetTf: p.id, nativeTf, wireTf: nativeTf, ratio: p.count / hb, isResampled: p.count !== hb };
  }
  if (p.unit === 'D') return { targetTf: p.id, nativeTf: '1D', wireTf: '1D', ratio: p.count, isResampled: p.count !== 1 };
  if (p.unit === 'W') return { targetTf: p.id, nativeTf: '1W', wireTf: '1W', ratio: p.count, isResampled: p.count !== 1 };
  return { targetTf: p.id, nativeTf: '1M', wireTf: 'MN1', ratio: p.count, isResampled: p.count !== 1 };
}

/** Maps a base-bar unix timestamp (broker seconds) into its target interval bucket open time. */
export function bucketBarTime(timeSec: number, tf: Timeframe): number {
  const p = parseTimeframeSpec(tf);
  if (!p) return timeSec;
  if (p.unit === 'M') {
    const d = new Date(timeSec * 1000);
    const mo = Math.floor(d.getUTCMonth() / p.count) * p.count;
    return Math.floor(Date.UTC(d.getUTCFullYear(), mo, 1) / 1000);
  }
  if (p.unit === 'W') {
    const span = p.count * 604_800;
    return Math.floor((timeSec + SUNDAY_OFFSET_SEC) / span) * span - SUNDAY_OFFSET_SEC;
  }
  if (p.unit === 'D') {
    const span = p.count * 86_400;
    return Math.floor(timeSec / span) * span;
  }
  const step = p.seconds;
  if (86_400 % step === 0 || step >= 86_400) return Math.floor(timeSec / step) * step;
  const dayStart = Math.floor(timeSec / 86_400) * 86_400;
  return dayStart + Math.floor((timeSec - dayStart) / step) * step;
}

/** Aggregates native MT5 OHLCV bars into a higher or custom timeframe cleanly. */
export function resampleBars(bars: readonly Bar[], tf: Timeframe): Bar[] {
  if (bars.length === 0) return [];
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const out: Bar[] = [];
  for (const b of sorted) {
    const bucket = bucketBarTime(b.time, tf);
    const prev = out[out.length - 1];
    if (prev && prev.time === bucket) {
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
    } else {
      out.push({ time: bucket, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
    }
  }
  return out;
}

/** Merges a live native-base bar + bid tick into a resampled active candle, rolling over on bucket change. */
export function mergeLiveTickIntoResampledBar(lastBar: Bar, baseBar: Bar, bid: number, tf: Timeframe): Bar {
  const bucket = bucketBarTime(baseBar.time, tf);
  if (bucket > lastBar.time) {
    return {
      time: bucket,
      open: baseBar.open,
      high: Math.max(baseBar.high, bid),
      low: Math.min(baseBar.low, bid),
      close: bid,
      volume: baseBar.volume,
    };
  }
  return {
    ...lastBar,
    high: Math.max(lastBar.high, baseBar.high, bid),
    low: Math.min(lastBar.low, baseBar.low, bid),
    close: bid,
  };
}
