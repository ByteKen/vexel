import { CalendarDays, ListFilter, RefreshCw, Share2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ModalTab = 'calendar' | 'trades';
export type KpiScope = 'month' | 'all';

interface HistoryCalendarHeaderProps {
  connected: boolean;
  accountLabel: string;
  totalCount: number;
  loadedRangeLabel: string;
  symbolOptions: string[];
  symbolFilter: string;
  scope: KpiScope;
  view: ModalTab;
  syncing: boolean;
  onScopeChange: (scope: KpiScope) => void;
  onSymbolChange: (symbol: string) => void;
  onViewChange: (view: ModalTab) => void;
  onSync: () => void;
  onShare: () => void;
  onClose: () => void;
}

export function HistoryCalendarHeader({
  connected,
  accountLabel,
  totalCount,
  loadedRangeLabel,
  symbolOptions,
  symbolFilter,
  scope,
  view,
  syncing,
  onScopeChange,
  onSymbolChange,
  onViewChange,
  onSync,
  onShare,
  onClose,
}: HistoryCalendarHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
      <div className="flex items-center gap-2.5">
        <CalendarDays className="h-4 w-4 text-ink" />
        <div>
          <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Performance Calendar &amp; Trade History
          </h2>
          <p className="text-[10px] text-ink-muted">
            {connected
              ? syncing
                ? `Loading ${loadedRangeLabel} MT5 deal window · ${accountLabel}…`
                : `Live MT5 deal ledger · ${accountLabel} · ${loadedRangeLabel} window loaded`
              : 'Saved local ledger · Connect MT5 to sync closed deals'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-[4px] border border-line bg-elevated p-0.5 text-[10px]">
          {(['month', 'all'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onScopeChange(k)}
              className={cn(
                'rounded-[3px] px-2 py-0.5 font-medium transition-colors cursor-pointer',
                scope === k ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
              )}
            >
              {k === 'month' ? 'Month' : 'All'}
            </button>
          ))}
        </div>

        <select
          value={symbolFilter}
          onChange={(e) => onSymbolChange(e.target.value)}
          className="h-[26px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10px] text-ink outline-none focus:border-line-focus"
        >
          <option value="ALL">All Symbols ({totalCount})</option>
          {symbolOptions.map((sym) => (
            <option key={sym} value={sym}>{sym}</option>
          ))}
        </select>

        <div className="flex rounded-[4px] border border-line bg-elevated p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => onViewChange('calendar')}
            className={cn(
              'inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 font-medium transition-colors cursor-pointer',
              view === 'calendar' ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
            )}
          >
            <CalendarDays className="h-3 w-3" /> Calendar
          </button>
          <button
            type="button"
            onClick={() => onViewChange('trades')}
            className={cn(
              'inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 font-medium transition-colors cursor-pointer',
              view === 'trades' ? 'bg-white text-black' : 'text-ink-secondary hover:text-ink',
            )}
          >
            <ListFilter className="h-3 w-3" /> All Trades
          </button>
        </div>

        <button
          type="button"
          onClick={onShare}
          title="Share Monthly Performance Card"
          className="inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <Share2 className="h-3 w-3" /> Share
        </button>

        <button
          type="button"
          disabled={!connected || syncing}
          onClick={onSync}
          className="inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw className={cn('h-3 w-3', syncing && 'animate-spin')} /> Sync MT5
        </button>

        <button
          type="button"
          aria-label="Close performance calendar"
          onClick={onClose}
          className="flex h-[26px] w-[26px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
