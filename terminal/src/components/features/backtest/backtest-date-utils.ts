import type { Bar } from '@/lib/market/market.types';

export interface DateCoverageInfo {
  dateRangeActive: boolean;
  fromTime: number | null;
  toTime: number | null;
  earliestBarTime: number | null;
  latestBarTime: number | null;
  matchedBars: number;
  needsEarlierHistory: boolean;
}

export function parseDateBoundaryUtc(dateStr: string, endOfDay: boolean): number | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const suffix = endOfDay ? 'T23:59:59Z' : 'T00:00:00Z';
  const ms = Date.parse(trimmed.includes('T') ? trimmed : `${trimmed}${suffix}`);
  if (!Number.isFinite(ms)) return null;
  const sec = Math.floor(ms / 1000);
  // Guard against partial years while typing (e.g., "0002-01-01")
  return sec >= 631_152_000 ? sec : null;
}

export function toIsoDateUtc(unixSec: number | null): string | undefined {
  if (unixSec === null || !Number.isFinite(unixSec) || unixSec <= 0) return undefined;
  return new Date(unixSec * 1000).toISOString().slice(0, 10);
}

export function clampBacktestDatePatch(
  field: 'fromDate' | 'toDate',
  rawValue: string,
  current: { fromDate: string; toDate: string },
  bounds: { minDate?: string; maxDate?: string },
): Partial<{ fromDate: string; toDate: string }> {
  const val = rawValue.trim();
  if (!val) return { [field]: '' };
  if (parseDateBoundaryUtc(val, false) === null) return { [field]: val };

  let next = val;
  if (bounds.maxDate && next > bounds.maxDate) next = bounds.maxDate;
  if (bounds.minDate && next < bounds.minDate) next = bounds.minDate;

  if (field === 'fromDate') {
    if (current.toDate && parseDateBoundaryUtc(current.toDate, true) !== null && next > current.toDate) {
      next = current.toDate;
    }
    return { fromDate: next };
  }

  if (current.fromDate && parseDateBoundaryUtc(current.fromDate, false) !== null && next < current.fromDate) {
    next = current.fromDate;
  }
  return { toDate: next };
}

export function computeDateCoverage(
  bars: readonly Bar[],
  fromDate: string,
  toDate: string,
): DateCoverageInfo {
  const fromTime = parseDateBoundaryUtc(fromDate, false);
  const toTime = parseDateBoundaryUtc(toDate, true);
  const dateRangeActive = fromTime !== null || toTime !== null;
  const earliestBarTime = bars.length > 0 ? bars[0].time : null;
  const latestBarTime = bars.length > 0 ? bars[bars.length - 1].time : null;
  let matchedBars = bars.length;
  if (dateRangeActive) {
    matchedBars = 0;
    for (const b of bars) {
      if (fromTime !== null && b.time < fromTime) continue;
      if (toTime !== null && b.time > toTime) continue;
      matchedBars += 1;
    }
  }
  const needsEarlierHistory = fromTime !== null && earliestBarTime !== null && earliestBarTime > fromTime;
  return { dateRangeActive, fromTime, toTime, earliestBarTime, latestBarTime, matchedBars, needsEarlierHistory };
}
