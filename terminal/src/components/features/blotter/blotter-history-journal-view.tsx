import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, RefreshCw } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { formatHistoryRangeLabel, HISTORY_RANGE_OPTIONS } from '@/lib/history/history-format-utils';
import { formatTradeTimestamp, parseTradeDate, summarizeTrades } from '@/lib/history/performance-calendar-utils';
import { formatPrice, formatRMultiple, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';

export { TradeJournalView } from './blotter-journal-view';

const PAGE_SIZE = 40;
const DAY_MS = 86_400_000;

interface TradeHistoryTableProps {
  records: TradeHistoryRecord[];
  compact?: boolean;
  connected?: boolean;
  eaOutdated?: boolean;
  loadedDays?: number;
  syncingExternal?: boolean;
  onSync?: () => void;
  onLoadRange?: (days: number) => void;
  onOpenCalendar?: () => void;
  onUpdateEa?: () => void;
}

const HistoryRow = memo(function HistoryRow({ rec }: { rec: TradeHistoryRecord }) {
  const p = getSymbolSpec(rec.symbol).precision;
  const win = rec.realizedPnl > 0.004;
  const loss = rec.realizedPnl < -0.004;
  const tone = win ? 'text-bull-bright' : loss ? 'text-bear-bright' : 'text-ink-secondary';
  return (
    <tr className="border-b border-line-muted/70 hover:bg-hover/40">
      <td className="px-3 py-1.5 text-[10px] text-ink-muted">{formatTradeTimestamp(rec.closedAtUtc)}</td>
      <td className="px-2 py-1.5 font-sans font-semibold text-ink">
        <span className="inline-flex items-center gap-1.5">
          <SymbolIcon symbol={rec.symbol} size="xs" />
          {rec.symbol}
        </span>
      </td>
      <td className="px-2 py-1.5">
        <span className={cn('rounded-[3px] px-1.5 py-0.5 text-[9px] font-semibold', rec.side === 'LONG' ? 'bg-bull/18 text-bull-bright' : 'bg-bear/18 text-bear-bright')}>
          {rec.side}
        </span>
      </td>
      <td className="px-2 py-1.5 text-right text-ink">{rec.lots.toFixed(2)}</td>
      <td className="px-2 py-1.5 text-right text-ink-secondary">{formatPrice(rec.entry, p)}</td>
      <td className="px-2 py-1.5 text-right text-ink">{formatPrice(rec.exit, p)}</td>
      <td className={cn('px-2 py-1.5 text-right font-medium', rec.rMultiple !== 0 ? tone : 'text-ink-muted')}>
        {rec.rMultiple !== 0 ? formatRMultiple(rec.rMultiple) : '—'}
      </td>
      <td className={cn('px-2 py-1.5 text-right font-semibold', tone)}>{formatSignedMoney(rec.realizedPnl)}</td>
      <td className="px-3 py-1.5 font-sans text-[10.5px] text-ink-secondary">{rec.note ?? '—'}</td>
    </tr>
  );
});

export function TradeHistoryTableView({
  records, compact = true, connected = false, eaOutdated = false,
  loadedDays = 90, syncingExternal = false, onSync, onLoadRange, onOpenCalendar, onUpdateEa,
}: TradeHistoryTableProps) {
  const [selectedDays, setSelectedDays] = useState<number>(compact ? 90 : 1825);
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const syncing = syncingLocal || syncingExternal;

  const scopedRecords = useMemo(() => {
    if (!compact || selectedDays >= 1825) return records;
    const cutoffMs = Date.now() - selectedDays * DAY_MS;
    return records.filter((rec) => {
      const dt = parseTradeDate(rec.closedAtUtc);
      return dt ? dt.getTime() >= cutoffMs : true;
    });
  }, [compact, records, selectedDays]);

  const hiddenOlderCount = records.length - scopedRecords.length;
  const visibleRecords = useMemo(() => scopedRecords.slice(0, visibleCount), [scopedRecords, visibleCount]);
  const remainingCount = Math.max(0, scopedRecords.length - visibleRecords.length);
  const summary = useMemo(() => summarizeTrades(scopedRecords), [scopedRecords]);

  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [selectedDays, compact]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || remainingCount === 0 || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(scopedRecords.length, prev + PAGE_SIZE));
        }
      },
      { rootMargin: '120px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [remainingCount, scopedRecords.length]);

  const handleSelectRange = (days: number) => {
    setSelectedDays(days);
    if (onLoadRange && days > loadedDays && connected) {
      onLoadRange(days);
    }
  };

  const handleSync = () => {
    if (!onSync || syncing) return;
    setSyncingLocal(true);
    onSync();
    window.setTimeout(() => setSyncingLocal(false), 450);
  };

  return (
    <div className="flex flex-col">
      {compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-muted bg-surface-deep/70 px-3 py-1.5 text-[10px]">
          <div className="flex flex-wrap items-center gap-3 font-num">
            {scopedRecords.length > 0 ? (
              <>
                <span className="text-ink-muted">
                  NET{' '}
                  <span className={cn('font-semibold', summary.netPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
                    {formatSignedMoney(summary.netPnl)}
                  </span>
                </span>
                <span className="text-ink-muted">
                  WR <span className="text-ink">{summary.winRatePct.toFixed(0)}%</span>{' '}
                  (<span className="text-bull-bright">{summary.wins}W</span> /{' '}
                  <span className="text-bear-bright">{summary.losses}L</span>)
                </span>
                <span className="hidden sm:inline text-ink-muted">
                  PF{' '}
                  <span className="text-ink">
                    {summary.profitFactor === null ? '—' : Number.isFinite(summary.profitFactor) ? summary.profitFactor.toFixed(2) : '∞'}
                  </span>
                </span>
                <span className="hidden md:inline text-ink-muted">
                  {visibleRecords.length}/{scopedRecords.length} shown
                </span>
              </>
            ) : (
              <span className="font-sans text-ink-muted">
                {eaOutdated
                  ? 'EA v1.42 recommended for 90-day default MT5 closed-deal sync.'
                  : hiddenOlderCount > 0
                    ? `No deals in last ${formatHistoryRangeLabel(selectedDays)} (${hiddenOlderCount} older saved).`
                    : 'Syncs last 3M of closed MT5 deals automatically; pick 6M / 1Y / All to load older.'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {onLoadRange && (
              <div className="flex rounded-[3px] border border-line bg-elevated p-0.5 font-num text-[9.5px]">
                {HISTORY_RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    disabled={syncing && opt.days > loadedDays}
                    onClick={() => handleSelectRange(opt.days)}
                    title={opt.days > loadedDays ? `Fetch last ${opt.label} from MT5` : `Show last ${opt.label}`}
                    className={cn(
                      'rounded-[2px] px-1.5 py-0.5 font-medium transition-colors cursor-pointer disabled:opacity-40',
                      selectedDays === opt.days
                        ? 'bg-white text-black font-semibold'
                        : 'text-ink-muted hover:text-ink',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
            {eaOutdated && onUpdateEa && (
              <button type="button" onClick={onUpdateEa} className="h-[22px] rounded-[3px] border border-line bg-elevated px-2 text-[9.5px] font-medium text-ink hover:border-line-focus cursor-pointer">
                Update EA
              </button>
            )}
            {onSync && (
              <button type="button" disabled={!connected || syncing} onClick={handleSync} className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line bg-elevated px-2 text-[9.5px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer">
                <RefreshCw className={cn('h-2.5 w-2.5', syncing && 'animate-spin')} /> Sync
              </button>
            )}
            {onOpenCalendar && (
              <button type="button" onClick={onOpenCalendar} className="inline-flex h-[22px] items-center gap-1 rounded-[3px] bg-white px-2 text-[9.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">
                <CalendarDays className="h-2.5 w-2.5" /> Performance Calendar
              </button>
            )}
          </div>
        </div>
      )}

      <table className="w-full border-collapse text-left font-num text-[11px]">
        <thead className="sticky top-0 z-10 bg-surface font-sans text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          <tr className="border-b border-line-muted">
            <th className="px-3 py-1.5">Closed</th>
            <th className="px-2 py-1.5">Symbol</th>
            <th className="px-2 py-1.5">Side</th>
            <th className="px-2 py-1.5 text-right">Lots</th>
            <th className="px-2 py-1.5 text-right">Entry</th>
            <th className="px-2 py-1.5 text-right">Exit</th>
            <th className="px-2 py-1.5 text-right">R-Mult</th>
            <th className="px-2 py-1.5 text-right">Realized</th>
            <th className="px-3 py-1.5">Note</th>
          </tr>
        </thead>
        <tbody>
          {visibleRecords.length === 0 ? (
            <tr>
              <td colSpan={9} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
                {hiddenOlderCount > 0 ? (
                  <span>
                    No closed trades in the last {formatHistoryRangeLabel(selectedDays)} ({hiddenOlderCount} older saved).{' '}
                    <button type="button" onClick={() => handleSelectRange(1825)} className="underline text-ink hover:text-neutral-300 cursor-pointer">
                      Show All
                    </button>
                  </span>
                ) : (
                  'No closed trades in this window. Closed MT5 deals (manual, SL, or TP) sync here automatically.'
                )}
              </td>
            </tr>
          ) : (
            visibleRecords.map((rec) => <HistoryRow key={rec.id} rec={rec} />)
          )}
        </tbody>
      </table>

      {remainingCount > 0 && (
        <div ref={sentinelRef} className="flex items-center justify-center border-t border-line-muted/60 py-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(scopedRecords.length, prev + PAGE_SIZE))}
            className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-elevated px-2.5 py-1 font-num text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <ChevronDown className="h-3 w-3" />
            Load {Math.min(PAGE_SIZE, remainingCount)} more ({remainingCount} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
