import { getTimeframeSeconds } from './timeframe-utils';
import type { Timeframe } from './market.types';

const OFFSET_STORAGE_KEY = 'vexel.broker.offset.v1';
const MAX_OFFSET_SEC = 14 * 3_600;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Default number of future bar slots kept visible to the right of the latest candle. */
export const DEFAULT_RIGHT_GAP_BARS = 32;

const offsetListeners = new Set<() => void>();
const prevSymbolTicks = new Map<string, { brokerMs: number; utcNowMs: number }>();
let cachedBrokerOffsetSec: number | null = loadSavedBrokerOffset();

function loadSavedBrokerOffset(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(OFFSET_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_OFFSET_SEC) return null;
    const snapped = Math.round(parsed / 1800) * 1800;
    return snapped === 0 ? 0 : snapped;
  } catch {
    return null;
  }
}

function saveBrokerOffset(offsetSec: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(OFFSET_STORAGE_KEY, String(offsetSec));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

/**
 * Estimates the MT5 broker server clock offset relative to true UTC (`brokerSec - utcSec`),
 * snapped to the nearest 30-minute timezone increment. Returns `null` for stale/weekend ticks.
 */
export function estimateBrokerOffsetSec(brokerTimeSec: number, utcNowMs = Date.now()): number | null {
  if (!Number.isFinite(brokerTimeSec) || brokerTimeSec <= 0) return null;
  const diff = brokerTimeSec - utcNowMs / 1000;
  if (Math.abs(diff) > MAX_OFFSET_SEC) return null;
  const snapped = Math.round(diff / 1800) * 1800;
  return snapped === 0 ? 0 : snapped;
}

export function getBrokerOffsetSec(): number | null {
  return cachedBrokerOffsetSec;
}

export function recordBrokerTickTime(
  brokerMs: number,
  utcNowMs = Date.now(),
  symbolKey = '__default__',
): boolean {
  if (!Number.isFinite(brokerMs) || brokerMs <= 0) return false;
  const prev = prevSymbolTicks.get(symbolKey);
  prevSymbolTicks.set(symbolKey, { brokerMs, utcNowMs });
  // Require two advancing ticks in lockstep with wall-clock time so frozen weekend
  // quotes or switching across symbols with different Friday closes cannot drift the offset.
  if (!prev) return false;
  const brokerDelta = brokerMs - prev.brokerMs;
  const localDelta = utcNowMs - prev.utcNowMs;
  if (brokerDelta <= 0 || localDelta <= 0 || Math.abs(brokerDelta - localDelta) > 15_000) {
    return false;
  }
  const next = estimateBrokerOffsetSec(brokerMs / 1000, utcNowMs);
  if (next === null || next === cachedBrokerOffsetSec) return false;
  cachedBrokerOffsetSec = next;
  saveBrokerOffset(next);
  for (const fn of offsetListeners) fn();
  return true;
}

export function subscribeBrokerOffset(listener: () => void): () => void {
  offsetListeners.add(listener);
  return () => { offsetListeners.delete(listener); };
}

/** Converts a 24-hour `(hours, minutes)` pair into a crisp 12-hour AM/PM string. */
export function formatClock12h(hours24: number, minutes: number, compactWholeHour = false): string {
  const hNorm = ((Math.floor(hours24) % 24) + 24) % 24;
  const mNorm = ((Math.floor(minutes) % 60) + 60) % 60;
  const period = hNorm >= 12 ? 'PM' : 'AM';
  const h12 = hNorm % 12 || 12;
  if (compactWholeHour && mNorm === 0) return `${h12} ${period}`;
  return `${h12}:${String(mNorm).padStart(2, '0')} ${period}`;
}

export function formatClock12hWithSeconds(hours24: number, minutes: number, seconds: number): string {
  const hNorm = ((Math.floor(hours24) % 24) + 24) % 24;
  const mNorm = ((Math.floor(minutes) % 60) + 60) % 60;
  const sNorm = ((Math.floor(seconds) % 60) + 60) % 60;
  const period = hNorm >= 12 ? 'PM' : 'AM';
  const h12 = hNorm % 12 || 12;
  return `${h12}:${String(mNorm).padStart(2, '0')}:${String(sNorm).padStart(2, '0')} ${period}`;
}

function readDisplayParts(
  chartSec: number,
  brokerOffsetSec: number | null,
  useUtcCalendar: boolean,
  tzOverride: number | 'broker' | null = null,
) {
  if (useUtcCalendar || tzOverride === 'broker' || brokerOffsetSec === null) {
    const dt = new Date(chartSec * 1000);
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth(),
      day: dt.getUTCDate(),
      hours: dt.getUTCHours(),
      minutes: dt.getUTCMinutes(),
      seconds: dt.getUTCSeconds(),
    };
  }
  const utcSec = chartSec - brokerOffsetSec;
  if (typeof tzOverride === 'number') {
    const dt = new Date((utcSec + tzOverride * 60) * 1000);
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth(),
      day: dt.getUTCDate(),
      hours: dt.getUTCHours(),
      minutes: dt.getUTCMinutes(),
      seconds: dt.getUTCSeconds(),
    };
  }
  const dt = new Date(utcSec * 1000);
  return {
    year: dt.getFullYear(),
    month: dt.getMonth(),
    day: dt.getDate(),
    hours: dt.getHours(),
    minutes: dt.getMinutes(),
    seconds: dt.getSeconds(),
  };
}

/**
 * Formats lightweight-charts bottom axis tick marks in 12-hour AM/PM clock format.
 * `tickMarkType`: 0=Year, 1=Month, 2=DayOfMonth, 3=Time, 4=TimeWithSeconds.
 */
export function formatTickMark12h(
  chartSec: number,
  tickMarkType: number,
  brokerOffsetSec: number | null,
  isDailyOrHigher: boolean,
  tzOverride: number | 'broker' | null = null,
): string {
  const p = readDisplayParts(chartSec, brokerOffsetSec, isDailyOrHigher, tzOverride);
  if (tickMarkType === 0) return String(p.year);
  if (tickMarkType === 1) return MONTHS_SHORT[p.month] ?? '';
  if (tickMarkType === 2) return `${MONTHS_SHORT[p.month]} ${p.day}`;
  if (tickMarkType === 4) return formatClock12hWithSeconds(p.hours, p.minutes, p.seconds);
  return formatClock12h(p.hours, p.minutes, true);
}

/** Formats lightweight-charts crosshair tooltip timestamp in full 12-hour AM/PM format. */
export function formatCrosshairTime12h(
  chartSec: number,
  brokerOffsetSec: number | null,
  isDailyOrHigher: boolean,
  tzOverride: number | 'broker' | null = null,
): string {
  const p = readDisplayParts(chartSec, brokerOffsetSec, isDailyOrHigher, tzOverride);
  if (isDailyOrHigher) {
    return `${MONTHS_SHORT[p.month]} ${p.day}, ${p.year}`;
  }
  return `${MONTHS_SHORT[p.month]} ${p.day}, ${formatClock12h(p.hours, p.minutes, false)}`;
}

export function futureBarCount(timeframe: Timeframe): number {
  const sec = getTimeframeSeconds(timeframe);
  if (sec <= 120) return 120;
  if (sec <= 600) return 144;
  if (sec <= 2_700) return 128;
  if (sec <= 7_200) return 120;
  if (sec <= 43_200) return 64;
  if (sec <= 172_800) return 45;
  if (sec <= 1_209_600) return 26;
  return 18;
}

export function buildFutureWhitespace(
  lastBarTimeSec: number,
  stepSec: number,
  count: number,
): Array<{ time: number }> {
  if (lastBarTimeSec <= 0 || stepSec <= 0 || count <= 0) return [];
  const out: Array<{ time: number }> = new Array(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = { time: lastBarTimeSec + (i + 1) * stepSec };
  }
  return out;
}

/** Projects a true UTC epoch timestamp (ms) into MT5 chart `bar.time` space (seconds). */
export function eventUtcMsToChartSec(eventUtcMs: number, brokerOffsetSec: number | null): number {
  return Math.floor(eventUtcMs / 1000) + (brokerOffsetSec ?? 0);
}

/** Snaps a chart timestamp (seconds) to the start of its containing bar interval. */
export function snapEventToBarSlot(chartSec: number, stepSec: number): number {
  if (stepSec <= 0) return chartSec;
  return Math.floor(chartSec / stepSec) * stepSec;
}
