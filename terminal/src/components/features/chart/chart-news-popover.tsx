import { ArrowUpRight } from 'lucide-react';
import { KNOWN_FLAG_CODES } from '@/components/shared/currency-flag-svgs';
import { CurrencyFlagBadge } from '@/components/shared/symbol-icon';
import { formatEventCountdown, formatEventDayTime } from '@/lib/history/economic-calendar-utils';
import { cn } from '@/lib/utils';
import type { ChartNewsCluster } from './chart-news-utils';

const POPOVER_W = 276;

interface ChartNewsPopoverProps {
  cluster: ChartNewsCluster;
  plotWidth: number;
  nowMs: number;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onOpenCalendar: () => void;
}

export function ChartNewsPopover({
  cluster,
  plotWidth,
  nowMs,
  onMouseEnter,
  onMouseLeave,
  onOpenCalendar,
}: ChartNewsPopoverProps) {
  const headerDt = formatEventDayTime(cluster.primaryMs, nowMs);
  const left = Math.max(8, Math.min(plotWidth - POPOVER_W - 8, cluster.x - POPOVER_W / 2));

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ width: POPOVER_W, left }}
      className="pointer-events-auto absolute bottom-[58px] z-30 overflow-hidden rounded-[6px] border border-line bg-elevated/96 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-line-muted bg-surface-deep/80 px-2.5 py-1.5 font-num text-[9.5px]">
        <span className="text-ink">
          {headerDt.dayLabel} · {headerDt.timeLabel}
        </span>
        <span
          className={cn(
            cluster.allPast
              ? 'text-ink-muted'
              : cluster.maxImpact === 'high'
                ? 'font-semibold text-bear-bright'
                : 'text-ink-secondary',
          )}
        >
          {formatEventCountdown(cluster.primaryMs, nowMs)}
        </span>
      </div>

      <div className="max-h-[180px] divide-y divide-line-muted/70 overflow-auto">
        {cluster.items.map((item, idx) => {
          const dt = formatEventDayTime(item.eventMs, nowMs);
          const isHigh = item.impact === 'high';
          return (
            <div key={`${item.ev.date}-${item.ccy}-${idx}`} className="flex flex-col gap-0.5 px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 font-num text-[9.5px] font-semibold text-ink">
                  {KNOWN_FLAG_CODES.has(item.ccy) && <CurrencyFlagBadge ccy={item.ccy} px={12} />}
                  {item.ccy}
                  <span
                    className={cn(
                      'rounded-[2px] border px-1 py-0.2 font-sans text-[7.5px] font-semibold',
                      isHigh
                        ? 'border-bear/40 bg-bear/18 text-bear-bright'
                        : 'border-amber-400/40 bg-amber-400/14 text-amber-300',
                    )}
                  >
                    {isHigh ? 'HIGH' : 'MED'}
                  </span>
                </span>
                <span className="font-num text-[9px] text-ink-muted">{dt.timeLabel}</span>
              </div>
              <p className="text-[10.5px] leading-snug text-ink">{item.ev.title}</p>
              {(item.ev.actual || item.ev.forecast || item.ev.previous) && (
                <div className="flex flex-wrap items-center gap-3 font-num text-[9px] text-ink-muted">
                  {item.ev.actual && (
                    <span>
                      Act <span className="font-semibold text-white">{item.ev.actual}</span>
                    </span>
                  )}
                  <span>
                    Fcst <span className="text-ink">{item.ev.forecast || '—'}</span>
                  </span>
                  <span>
                    Prev <span className="text-ink-secondary">{item.ev.previous || '—'}</span>
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onOpenCalendar}
        className="flex w-full items-center justify-between border-t border-line-muted bg-surface-deep/70 px-2.5 py-1 text-[9.5px] font-medium text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
      >
        <span>Open Economic Calendar</span>
        <ArrowUpRight className="h-3 w-3" />
      </button>
    </div>
  );
}
