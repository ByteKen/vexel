import { useEffect, useRef, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { getBrokerOffsetSec, subscribeBrokerOffset } from '@/lib/market/chart-time-utils';
import { formatHeaderClock } from '@/lib/market/header-clock-utils';
import { cn } from '@/lib/utils';
import {
  CHART_TIMEZONE_OPTIONS,
  useChartAppearanceStore,
} from '@/stores/chart-appearance-state';

export function HeaderClockView() {
  const timezone = useChartAppearanceStore((s) => s.appearance.timezone);
  const updateAppearance = useChartAppearanceStore((s) => s.updateAppearance);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [brokerOffset, setBrokerOffset] = useState<number | null>(() => getBrokerOffsetSec());
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let intervalId: number | null = null;
    const msToNextSec = Math.max(20, 1000 - (Date.now() % 1000));
    const timeoutId = window.setTimeout(() => {
      setNowMs(Date.now());
      intervalId = window.setInterval(() => setNowMs(Date.now()), 1000);
    }, msToNextSec);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => subscribeBrokerOffset(() => setBrokerOffset(getBrokerOffsetSec())), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const readout = formatHeaderClock(nowMs, timezone, brokerOffset);

  return (
    <div
      ref={rootRef}
      onMouseDown={(e) => e.stopPropagation()}
      className="relative shrink-0"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={readout.tooltip}
        className={cn(
          'flex h-[30px] items-center gap-1.5 rounded-[4px] border px-2.5 font-num text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus whitespace-nowrap cursor-pointer',
          open
            ? 'border-line-focus bg-hover text-ink'
            : 'border-line bg-surface-deep text-ink hover:border-line-focus hover:bg-elevated',
        )}
      >
        <Clock className="h-3 w-3 shrink-0 text-ink-muted" />
        <span className="font-medium text-ink">{readout.timeText}</span>
        <span className="hidden lg:inline text-ink-muted">·</span>
        <span className="hidden lg:inline text-[10px] text-ink-secondary">{readout.tzTag}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Chart timezone"
          className="absolute right-0 top-[35px] z-50 w-56 overflow-hidden rounded-[6px] border border-line-focus bg-elevated py-1 shadow-[0_14px_34px_rgba(0,0,0,0.86)]"
        >
          <div className="px-2.5 py-1 text-[9.5px] font-medium uppercase tracking-[0.07em] text-ink-muted">
            Display Timezone
          </div>
          {CHART_TIMEZONE_OPTIONS.map((opt) => {
            const active = opt.id === timezone;
            const preview = formatHeaderClock(nowMs, opt.id, brokerOffset);
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  updateAppearance({ timezone: opt.id });
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer',
                  active ? 'bg-active text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Check className={cn('h-3 w-3 shrink-0', active ? 'text-accent-bright opacity-100' : 'opacity-0')} />
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="shrink-0 font-num text-[10px] text-ink-muted">
                  {preview.timeText.replace(/:\d{2}\s/, ' ')}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
