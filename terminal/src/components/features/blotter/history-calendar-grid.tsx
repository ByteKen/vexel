import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatCompactSignedMoney } from '@/lib/history/performance-calendar-utils';
import { cn } from '@/lib/utils';
import type { CalendarDayCell, MonthCalendarData } from '@/lib/history/performance-calendar-utils';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface HistoryCalendarGridProps {
  data: MonthCalendarData;
  selectedDateKey: string | null;
  onSelectDay: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
}

function dayCellStyle(cell: CalendarDayCell): React.CSSProperties | undefined {
  if (!cell.inMonth || cell.tradeCount === 0) return undefined;
  if (cell.netPnl > 0.004) {
    return {
      backgroundColor: `rgba(8, 153, 129, ${(0.09 + cell.intensity * 0.2).toFixed(3)})`,
      borderColor: `rgba(8, 153, 129, ${(0.3 + cell.intensity * 0.42).toFixed(3)})`,
    };
  }
  if (cell.netPnl < -0.004) {
    return {
      backgroundColor: `rgba(242, 54, 69, ${(0.09 + cell.intensity * 0.2).toFixed(3)})`,
      borderColor: `rgba(242, 54, 69, ${(0.3 + cell.intensity * 0.42).toFixed(3)})`,
    };
  }
  return undefined;
}

export function HistoryCalendarGrid({
  data,
  selectedDateKey,
  onSelectDay,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
}: HistoryCalendarGridProps) {
  const { monthSummary } = data;
  const monthTone =
    monthSummary.netPnl > 0.004
      ? 'text-bull-bright'
      : monthSummary.netPnl < -0.004
        ? 'text-bear-bright'
        : 'text-ink-secondary';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Previous month"
            className="flex h-7 w-7 items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <h3 className="min-w-[144px] text-center text-[13px] font-semibold tracking-[-0.01em] text-ink">
            {MONTH_NAMES[data.monthIndex]} {data.year}
          </h3>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="flex h-7 w-7 items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onJumpToday}
            className="ml-1 h-7 rounded-[4px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
          >
            Today
          </button>
        </div>

        <div className="flex items-center gap-3 font-num text-[10.5px]">
          <span className={cn('font-semibold', monthTone)}>
            {formatCompactSignedMoney(monthSummary.netPnl)}
          </span>
          <span className="text-ink-muted">
            {monthSummary.tradingDays} {monthSummary.tradingDays === 1 ? 'day' : 'days'} ·{' '}
            {monthSummary.totalTrades} {monthSummary.totalTrades === 1 ? 'trade' : 'trades'}
          </span>
          {monthSummary.wins + monthSummary.losses > 0 && (
            <span className="rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 text-[9.5px] text-ink-secondary">
              {monthSummary.winRatePct.toFixed(0)}% WR
            </span>
          )}
        </div>
      </div>

      <div className="grid min-w-[540px] grid-cols-[repeat(7,minmax(0,1fr))_82px] gap-1.5">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="pb-1 text-center text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted"
          >
            {day}
          </div>
        ))}
        <div className="pb-1 text-center text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          Week
        </div>

        {data.weeks.map((week) => (
          <div key={week.label} className="contents">
            {week.days.map((cell) => {
              const selected = selectedDateKey === cell.dateKey;
              const isWin = cell.netPnl > 0.004;
              const isLoss = cell.netPnl < -0.004;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => onSelectDay(cell.dateKey)}
                  style={dayCellStyle(cell)}
                  className={cn(
                    'flex min-h-[74px] flex-col justify-between rounded-[5px] border p-2 text-left transition-all cursor-pointer',
                    cell.inMonth
                      ? 'border-line-muted bg-surface-deep hover:border-line-focus'
                      : 'border-line-muted/40 bg-surface/40 opacity-35 hover:opacity-60',
                    cell.inMonth && cell.tradeCount > 0 && !isWin && !isLoss && 'border-line bg-elevated',
                    selected && 'ring-1 ring-white border-white/80',
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={cn(
                        'font-num text-[10px] leading-none',
                        cell.isToday
                          ? 'rounded-full bg-white px-1.5 py-0.5 font-bold text-black'
                          : cell.inMonth
                            ? 'text-ink-secondary'
                            : 'text-ink-muted',
                      )}
                    >
                      {cell.dayOfMonth}
                    </span>
                    {cell.tradeCount > 0 && cell.inMonth && (
                      <span className="font-num text-[9px] text-ink-muted">{cell.tradeCount}t</span>
                    )}
                  </div>

                  {cell.tradeCount > 0 ? (
                    <div className="mt-1 flex flex-col">
                      <span
                        className={cn(
                          'truncate font-num text-[11.5px] font-semibold leading-tight',
                          isWin ? 'text-bull-bright' : isLoss ? 'text-bear-bright' : 'text-ink',
                        )}
                      >
                        {formatCompactSignedMoney(cell.netPnl)}
                      </span>
                      <span className="mt-0.5 font-num text-[8.5px] text-ink-secondary/80">
                        {cell.wins}W {cell.losses}L · {cell.winRatePct.toFixed(0)}%
                      </span>
                    </div>
                  ) : (
                    <span className="font-num text-[9px] text-ink-muted/30">—</span>
                  )}
                </button>
              );
            })}

            <div className="flex min-h-[74px] flex-col justify-between rounded-[5px] border border-line bg-elevated/80 p-2">
              <span className="font-num text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                {week.label}
              </span>
              {week.tradeCount > 0 ? (
                <div className="flex flex-col">
                  <span
                    className={cn(
                      'truncate font-num text-[11px] font-semibold leading-tight',
                      week.netPnl > 0.004
                        ? 'text-bull-bright'
                        : week.netPnl < -0.004
                          ? 'text-bear-bright'
                          : 'text-ink',
                    )}
                  >
                    {formatCompactSignedMoney(week.netPnl)}
                  </span>
                  <span className="mt-0.5 font-num text-[8.5px] text-ink-muted">
                    {week.tradingDays}d · {week.tradeCount}t
                  </span>
                </div>
              ) : (
                <span className="font-num text-[9px] text-ink-muted/40">$0.00</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-ink-muted">
        <div className="flex items-center gap-1.5">
          <span>Loss</span>
          <span className="h-2.5 w-3.5 rounded-[2px] border border-bear/70 bg-bear/30" />
          <span className="h-2.5 w-3.5 rounded-[2px] border border-bear/40 bg-bear/12" />
          <span className="h-2.5 w-3.5 rounded-[2px] border border-line bg-surface-deep" />
          <span className="h-2.5 w-3.5 rounded-[2px] border border-bull/40 bg-bull/12" />
          <span className="h-2.5 w-3.5 rounded-[2px] border border-bull/70 bg-bull/30" />
          <span>Win</span>
        </div>
        {data.undatedCount > 0 && (
          <span>
            {data.undatedCount} legacy closed {data.undatedCount === 1 ? 'trade lacks' : 'trades lack'} a date (visible in All Trades).
          </span>
        )}
      </div>
    </div>
  );
}
