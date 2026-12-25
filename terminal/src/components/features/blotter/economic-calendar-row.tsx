import { memo } from 'react';
import { KNOWN_FLAG_CODES } from '@/components/shared/currency-flag-svgs';
import { CurrencyFlagBadge } from '@/components/shared/symbol-icon';
import {
  formatEventCountdown,
  formatEventDayTime,
  normalizeImpact,
} from '@/lib/history/economic-calendar-utils';
import { cn } from '@/lib/utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

const IMPACT_META = {
  high: { label: 'HIGH', cls: 'bg-bear/18 text-bear-bright border border-bear/35' },
  medium: { label: 'MED', cls: 'bg-amber-400/14 text-amber-300 border border-amber-400/35' },
  low: { label: 'LOW', cls: 'bg-elevated text-ink-muted border border-line-muted' },
  holiday: { label: 'HOL', cls: 'bg-elevated text-ink-muted border border-line-muted' },
} as const;

interface CalendarEventRowProps {
  ev: EconomicCalendarEvent;
  eventMs: number | null;
  nowMs: number;
}

export const CalendarEventRow = memo(function CalendarEventRow({
  ev,
  eventMs,
  nowMs,
}: CalendarEventRowProps) {
  const badge = IMPACT_META[normalizeImpact(ev.impact)];
  const isPast = eventMs !== null && eventMs < nowMs - 60_000;
  const isSoon = eventMs !== null && !isPast && eventMs - nowMs <= 60 * 60_000;
  const ccy = ev.country.trim().toUpperCase();
  const dt = eventMs !== null ? formatEventDayTime(eventMs, nowMs) : { dayLabel: '—', timeLabel: '—' };
  const countdown = eventMs !== null ? formatEventCountdown(eventMs, nowMs) : '—';

  return (
    <tr className={cn('border-b border-line-muted/70 hover:bg-hover/40', isPast && 'opacity-45')}>
      <td className="whitespace-nowrap px-3 py-1.5 text-[10px] text-ink-secondary">
        <span className="text-ink-muted">{dt.dayLabel}</span> · <span className="text-ink">{dt.timeLabel}</span>
      </td>
      <td
        className={cn(
          'whitespace-nowrap px-2 py-1.5 text-[10px]',
          isSoon ? 'font-semibold text-bear-bright' : isPast ? 'text-ink-muted' : 'text-ink-secondary',
        )}
      >
        {countdown}
      </td>
      <td className="whitespace-nowrap px-2 py-1.5">
        <span className="inline-flex items-center gap-1.5 font-num text-[10.5px] font-semibold text-ink">
          {KNOWN_FLAG_CODES.has(ccy) ? (
            <CurrencyFlagBadge ccy={ccy} px={14} />
          ) : (
            <span className="inline-block h-3.5 w-3.5 rounded-full border border-line bg-elevated text-center text-[8px] leading-[13px] text-ink-muted">
              {ccy.slice(0, 1)}
            </span>
          )}
          {ccy || 'ALL'}
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-1.5">
        <span className={cn('inline-block rounded-[3px] px-1.5 py-0.5 font-sans text-[8.5px] font-semibold tracking-[0.05em]', badge.cls)}>
          {badge.label}
        </span>
      </td>
      <td className="max-w-[340px] truncate px-2 py-1.5 font-sans text-[11px] text-ink" title={ev.title}>
        {ev.title}
      </td>
      <td className={cn('whitespace-nowrap px-2 py-1.5 text-right font-semibold', ev.actual ? 'text-white' : 'text-ink-muted')}>
        {ev.actual || '—'}
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right text-ink">{ev.forecast || '—'}</td>
      <td className="whitespace-nowrap px-3 py-1.5 text-right text-ink-muted">{ev.previous || '—'}</td>
    </tr>
  );
});
