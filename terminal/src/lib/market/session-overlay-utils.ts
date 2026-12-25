import type { Bar } from '@/lib/market/market.types';

export type SessionKind = 'asia' | 'london' | 'ny';

export interface SessionOverlayConfig {
  enabled: boolean;
  showAsia: boolean;
  showLondon: boolean;
  showNewYork: boolean;
  showSessionRangeLines: boolean;
  showPdhPdl: boolean;
  showPwhPwl: boolean;
  showDailyWeeklyOpen: boolean;
  lookbackDays: number;
}

export const DEFAULT_SESSION_OVERLAY_CONFIG: SessionOverlayConfig = {
  enabled: false,
  showAsia: true,
  showLondon: true,
  showNewYork: true,
  showSessionRangeLines: true,
  showPdhPdl: true,
  showPwhPwl: true,
  showDailyWeeklyOpen: true,
  lookbackDays: 5,
};

export interface SessionBand {
  session: SessionKind;
  label: string;
  color: string;
  startTime: number;
  endTime: number;
  high: number;
  low: number;
}

export interface KeyLevelLine {
  id: 'PDH' | 'PDL' | 'PWH' | 'PWL' | 'DO' | 'WO';
  label: string;
  price: number;
  startTime: number;
  color: string;
  dashed: boolean;
}

export interface SessionOverlayGeometry {
  bands: SessionBand[];
  levels: KeyLevelLine[];
}

const SESSION_META: Record<SessionKind, { label: string; startH: number; endH: number; color: string }> = {
  asia: { label: 'ASIA', startH: 0, endH: 7, color: '#38bdf8' },
  london: { label: 'LDN', startH: 7, endH: 12, color: '#a78bfa' },
  ny: { label: 'NY', startH: 12, endH: 21, color: '#f59e0b' },
};

function utcDayIndex(barTime: number, brokerOffsetSec: number): number {
  return Math.floor((barTime - brokerOffsetSec) / 86_400);
}

/** Monday-aligned UTC week index (1970-01-01 was Thursday => +3 shifts Monday to 0). */
function utcWeekIndex(barTime: number, brokerOffsetSec: number): number {
  return Math.floor((utcDayIndex(barTime, brokerOffsetSec) + 3) / 7);
}

function utcHour(barTime: number, brokerOffsetSec: number): number {
  const sec = (((barTime - brokerOffsetSec) % 86_400) + 86_400) % 86_400;
  return Math.floor(sec / 3_600);
}

/** Computes Asia/London/NY session bands and PDH/PDL/PWH/PWL/DO/WO levels from chart bars. */
export function computeSessionOverlayGeometry(
  bars: readonly Bar[],
  brokerOffsetSec: number,
  config: SessionOverlayConfig,
  stepSec: number,
): SessionOverlayGeometry {
  if (!config.enabled || bars.length === 0) return { bands: [], levels: [] };

  const last = bars[bars.length - 1];
  const curDay = utcDayIndex(last.time, brokerOffsetSec);
  const curWeek = utcWeekIndex(last.time, brokerOffsetSec);
  const bands: SessionBand[] = [];
  const levels: KeyLevelLine[] = [];

  // 1. Intraday session killzone bands (only on < 1D timeframes)
  if (stepSec > 0 && stepSec < 86_400) {
    const enabledSessions: SessionKind[] = [];
    if (config.showAsia) enabledSessions.push('asia');
    if (config.showLondon) enabledSessions.push('london');
    if (config.showNewYork) enabledSessions.push('ny');

    if (enabledSessions.length > 0) {
      const uniqueDays: number[] = [];
      for (let i = bars.length - 1; i >= 0 && uniqueDays.length < Math.max(1, config.lookbackDays); i -= 1) {
        const d = utcDayIndex(bars[i].time, brokerOffsetSec);
        if (uniqueDays[uniqueDays.length - 1] !== d) uniqueDays.push(d);
      }
      const allowedDays = new Set(uniqueDays);

      const acc = new Map<string, SessionBand>();
      for (const b of bars) {
        const d = utcDayIndex(b.time, brokerOffsetSec);
        if (!allowedDays.has(d)) continue;
        const h = utcHour(b.time, brokerOffsetSec);
        for (const kind of enabledSessions) {
          const meta = SESSION_META[kind];
          if (h < meta.startH || h >= meta.endH) continue;
          const key = `${d}:${kind}`;
          const prev = acc.get(key);
          if (!prev) {
            acc.set(key, {
              session: kind,
              label: meta.label,
              color: meta.color,
              startTime: b.time,
              endTime: b.time + stepSec,
              high: b.high,
              low: b.low,
            });
          } else {
            prev.endTime = b.time + stepSec;
            if (b.high > prev.high) prev.high = b.high;
            if (b.low < prev.low) prev.low = b.low;
          }
        }
      }
      for (const band of acc.values()) bands.push(band);
      bands.sort((a, b) => a.startTime - b.startTime);
    }
  }

  // 2. Previous Day High / Low (most recent trading day strictly before curDay)
  if (config.showPdhPdl) {
    let prevDay: number | null = null;
    for (let i = bars.length - 1; i >= 0; i -= 1) {
      const d = utcDayIndex(bars[i].time, brokerOffsetSec);
      if (d < curDay) { prevDay = d; break; }
    }
    if (prevDay !== null) {
      let hiBar: Bar | null = null;
      let loBar: Bar | null = null;
      for (const b of bars) {
        if (utcDayIndex(b.time, brokerOffsetSec) !== prevDay) continue;
        if (!hiBar || b.high > hiBar.high) hiBar = b;
        if (!loBar || b.low < loBar.low) loBar = b;
      }
      if (hiBar) levels.push({ id: 'PDH', label: 'PDH', price: hiBar.high, startTime: hiBar.time, color: '#f59e0b', dashed: false });
      if (loBar) levels.push({ id: 'PDL', label: 'PDL', price: loBar.low, startTime: loBar.time, color: '#f59e0b', dashed: false });
    }
  }

  // 3. Previous Week High / Low (most recent trading week strictly before curWeek)
  if (config.showPwhPwl) {
    let prevWeek: number | null = null;
    for (let i = bars.length - 1; i >= 0; i -= 1) {
      const w = utcWeekIndex(bars[i].time, brokerOffsetSec);
      if (w < curWeek) { prevWeek = w; break; }
    }
    if (prevWeek !== null) {
      let hiBar: Bar | null = null;
      let loBar: Bar | null = null;
      for (const b of bars) {
        if (utcWeekIndex(b.time, brokerOffsetSec) !== prevWeek) continue;
        if (!hiBar || b.high > hiBar.high) hiBar = b;
        if (!loBar || b.low < loBar.low) loBar = b;
      }
      if (hiBar) levels.push({ id: 'PWH', label: 'PWH', price: hiBar.high, startTime: hiBar.time, color: '#a78bfa', dashed: true });
      if (loBar) levels.push({ id: 'PWL', label: 'PWL', price: loBar.low, startTime: loBar.time, color: '#a78bfa', dashed: true });
    }
  }

  // 4. Daily Open & Weekly Open
  if (config.showDailyWeeklyOpen) {
    const firstToday = bars.find((b) => utcDayIndex(b.time, brokerOffsetSec) === curDay);
    if (firstToday) {
      levels.push({ id: 'DO', label: 'DO', price: firstToday.open, startTime: firstToday.time, color: '#38bdf8', dashed: true });
    }
    const firstWeek = bars.find((b) => utcWeekIndex(b.time, brokerOffsetSec) === curWeek);
    if (firstWeek) {
      levels.push({ id: 'WO', label: 'WO', price: firstWeek.open, startTime: firstWeek.time, color: '#94a3b8', dashed: true });
    }
  }

  return { bands, levels };
}
