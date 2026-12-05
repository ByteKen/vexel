import { formatClock12h } from '@/lib/market/chart-time-utils';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseTradeDate(raw: string): Date | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  // Legacy HH:MM:SS timestamps have no calendar date
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) return null;
  const normalized = s.replace(/^(\d{4})\.(\d{2})\.(\d{2})/, '$1-$2-$3');
  const isoCandidate = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(normalized)
    ? `${normalized.replace(/\s+/, 'T')}Z`
    : /^\d{4}-\d{2}-\d{2}$/.test(normalized)
      ? `${normalized}T00:00:00`
      : normalized;
  const dt = new Date(isoCandidate);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatTradeTimestamp(raw: string): string {
  const dt = parseTradeDate(raw);
  if (!dt) return raw || '—';
  return `${MONTHS_SHORT[dt.getMonth()]} ${pad2(dt.getDate())} · ${formatClock12h(dt.getHours(), dt.getMinutes(), false)}`;
}

export function formatCompactSignedMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value > 0.004 ? '+' : value < -0.004 ? '-' : '';
  if (abs >= 100_000) return `${sign}$${(abs / 1_000).toFixed(0)}k`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(2)}k`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function isEaVersionOutdated(version: string | null | undefined, minMajor: number, minMinor: number): boolean {
  if (!version) return false;
  const m = version.trim().match(/^(\d+)\.(\d+)/);
  if (!m) return false;
  const maj = Number(m[1]);
  const min = Number(m[2]);
  return maj < minMajor || (maj === minMajor && min < minMinor);
}

export const HISTORY_RANGE_OPTIONS = [
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
  { label: 'All', days: 1825 },
] as const;

export function formatHistoryRangeLabel(days: number): string {
  if (days <= 90) return '3M';
  if (days <= 180) return '6M';
  if (days <= 365) return '1Y';
  if (days <= 730) return '2Y';
  if (days <= 1095) return '3Y';
  return 'All';
}

export function activeHistoryRangeTier(loadedDays: number): number {
  if (loadedDays <= 90) return 90;
  if (loadedDays <= 180) return 180;
  if (loadedDays <= 365) return 365;
  return 1825;
}

export function requiredDaysForMonth(year: number, monthIndex: number, nowMs = Date.now()): number {
  const ageDays = Math.ceil((nowMs - new Date(year, monthIndex, 1).getTime()) / 86_400_000);
  if (ageDays <= 90) return 90;
  if (ageDays <= 180) return 180;
  if (ageDays <= 365) return 365;
  if (ageDays <= 730) return 730;
  if (ageDays <= 1095) return 1095;
  return 1825;
}
