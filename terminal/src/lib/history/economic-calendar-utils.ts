import { stripBrokerSuffix } from '@/constants/symbols';
import { formatClock12h } from '@/lib/market/chart-time-utils';
import type { EconomicCalendarEvent, EconomicCalendarResponse } from '@/lib/bridge/mt5-mappers';

export const ECON_CACHE_TTL_MS = 60 * 60_000;
const STORAGE_PREFIX = 'vexel.econ.calendar.v1.';

export const ECON_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'NZD', 'CNY',
] as const;

export type NormalizedImpact = 'high' | 'medium' | 'low' | 'holiday';

const USD_PREFIXES = [
  'XAU', 'GOLD', 'XAG', 'SILVER', 'WTI', 'BRENT', 'XTI', 'XBR',
  'NAS100', 'US100', 'USTEC', 'NDX', 'US30', 'DJ30', 'WS30',
  'US500', 'SPX', 'SP500', 'BTC', 'BITCOIN', 'ETH', 'SOL', 'XRP',
];

export function symbolCurrencies(symbol: string): string[] {
  const base = stripBrokerSuffix(symbol).toUpperCase();
  if (!base) return [];
  if (base.startsWith('GER40') || base.startsWith('DE40') || base.startsWith('DAX')) return ['EUR'];
  if (base.startsWith('UK100') || base.startsWith('FTSE')) return ['GBP'];
  if (base.startsWith('JP225') || base.startsWith('NK225') || base.startsWith('NIKKEI')) return ['JPY'];
  if (base.includes('OIL') || USD_PREFIXES.some((p) => base.startsWith(p))) return ['USD'];
  if (/^[A-Z]{6}$/.test(base)) {
    const c1 = base.slice(0, 3);
    const c2 = base.slice(3, 6);
    return c1 === c2 ? [c1] : [c1, c2];
  }
  return [];
}

export function normalizeImpact(impact: string): NormalizedImpact {
  const norm = impact.trim().toLowerCase();
  if (norm === 'high') return 'high';
  if (norm === 'medium' || norm === 'med') return 'medium';
  if (norm === 'holiday' || norm === 'non-economic') return 'holiday';
  return 'low';
}

export function parseEventTimeMs(iso: string): number | null {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function isSameLocalDay(aMs: number, bMs: number): boolean {
  const a = new Date(aMs);
  const b = new Date(bMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatEventDayTime(eventMs: number, nowMs: number): { dayLabel: string; timeLabel: string } {
  const dt = new Date(eventMs);
  const timeLabel = formatClock12h(dt.getHours(), dt.getMinutes(), false);

  if (isSameLocalDay(eventMs, nowMs)) return { dayLabel: 'Today', timeLabel };
  if (isSameLocalDay(eventMs, nowMs + 86_400_000)) return { dayLabel: 'Tmrw', timeLabel };
  if (isSameLocalDay(eventMs, nowMs - 86_400_000)) return { dayLabel: 'Yest', timeLabel };

  const dayLabel = dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return { dayLabel, timeLabel };
}

export function formatEventCountdown(eventMs: number, nowMs: number): string {
  const diffMin = Math.round((eventMs - nowMs) / 60_000);
  if (diffMin < -1) return 'Past';
  if (diffMin <= 1) return 'Now';
  if (diffMin < 60) return `in ${diffMin}m`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hrs < 24) return mins > 0 ? `in ${hrs}h ${mins}m` : `in ${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH > 0 ? `in ${days}d ${remH}h` : `in ${days}d`;
}

export function formatCacheAge(fetchedAtMs: number, nowMs: number): string {
  if (!fetchedAtMs || fetchedAtMs <= 0) return 'not synced';
  const diffSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));
  if (diffSec < 45) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function isEconCacheFresh(fetchedAtMs: number, nowMs = Date.now()): boolean {
  return fetchedAtMs > 0 && nowMs - fetchedAtMs < ECON_CACHE_TTL_MS;
}

export function countTodayHighImpact(events: EconomicCalendarEvent[], nowMs = Date.now()): number {
  let count = 0;
  for (const ev of events) {
    if (normalizeImpact(ev.impact) !== 'high') continue;
    const ms = parseEventTimeMs(ev.date);
    if (ms !== null && isSameLocalDay(ms, nowMs) && ms >= nowMs - 60_000) {
      count += 1;
    }
  }
  return count;
}

export function loadCachedEconCalendar(week: 'this' | 'next'): EconomicCalendarResponse | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${week}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EconomicCalendarResponse>;
    if (!parsed || !Array.isArray(parsed.events) || typeof parsed.fetchedAtMs !== 'number') {
      return null;
    }
    return {
      week,
      source: typeof parsed.source === 'string' ? parsed.source : 'ForexFactory (FairEconomy JSON)',
      fetchedAtMs: parsed.fetchedAtMs,
      cached: true,
      notice: null,
      events: parsed.events,
    };
  } catch {
    return null;
  }
}

export function saveCachedEconCalendar(res: EconomicCalendarResponse): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const weekKey = res.week === 'next' ? 'next' : 'this';
    window.localStorage.setItem(`${STORAGE_PREFIX}${weekKey}`, JSON.stringify(res));
  } catch {
    // Ignore quota / privacy mode errors
  }
}
