import {
  CHART_TIMEZONE_OPTIONS,
  resolveTimezoneOffsetMin,
} from '@/stores/chart-appearance-state';
import { formatClock12hWithSeconds } from './chart-time-utils';
import type { ChartTimezoneId } from '@/stores/chart-appearance-state';

export interface HeaderClockReadout {
  timeText: string;
  tzTag: string;
  tooltip: string;
}

export function formatUtcOffsetTag(offsetMin: number): string {
  if (offsetMin === 0) return 'UTC';
  const sign = offsetMin > 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offsetMin));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats the live header clock using the exact same offset convention as the chart X-axis
 * (`chart-time-utils.ts`), ensuring top-bar time and candle timestamps always agree 1:1.
 */
export function formatHeaderClock(
  nowMs: number,
  tzId: ChartTimezoneId,
  brokerOffsetSec: number | null,
): HeaderClockReadout {
  const opt = CHART_TIMEZONE_OPTIONS.find((o) => o.id === tzId);
  const resolved = resolveTimezoneOffsetMin(tzId);

  if (resolved === 'broker') {
    if (brokerOffsetSec !== null && Number.isFinite(brokerOffsetSec)) {
      const dt = new Date(nowMs + brokerOffsetSec * 1000);
      const offsetMin = Math.round(brokerOffsetSec / 60);
      return {
        timeText: formatClock12hWithSeconds(dt.getUTCHours(), dt.getUTCMinutes(), dt.getUTCSeconds()),
        tzTag: `MT5 ${formatUtcOffsetTag(offsetMin)}`,
        tooltip: `MT5 Broker Server Time (${formatUtcOffsetTag(offsetMin)}) — Click to switch timezone`,
      };
    }
    const dt = new Date(nowMs);
    return {
      timeText: formatClock12hWithSeconds(dt.getUTCHours(), dt.getUTCMinutes(), dt.getUTCSeconds()),
      tzTag: 'MT5',
      tooltip: 'MT5 Broker Server Time (awaiting live tick offset) — Click to switch timezone',
    };
  }

  if (typeof resolved === 'number') {
    const dt = new Date(nowMs + resolved * 60_000);
    const shortTag =
      tzId === 'america_ny'
        ? 'NY'
        : tzId === 'europe_london'
          ? 'LDN'
          : tzId === 'asia_tokyo'
            ? 'TYO'
            : formatUtcOffsetTag(resolved);
    return {
      timeText: formatClock12hWithSeconds(dt.getUTCHours(), dt.getUTCMinutes(), dt.getUTCSeconds()),
      tzTag: shortTag,
      tooltip: `${opt?.label ?? formatUtcOffsetTag(resolved)} — Click to switch timezone`,
    };
  }

  const dt = new Date(nowMs);
  const localOffMin = -dt.getTimezoneOffset();
  const tag = formatUtcOffsetTag(localOffMin);
  return {
    timeText: formatClock12hWithSeconds(dt.getHours(), dt.getMinutes(), dt.getSeconds()),
    tzTag: tag,
    tooltip: `Local System Time (${tag}) — Click to switch timezone`,
  };
}
