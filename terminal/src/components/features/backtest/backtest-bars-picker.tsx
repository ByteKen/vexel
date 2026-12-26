import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarRange, ChevronDown, Database, Loader2, Minus, Plus, Upload, X } from 'lucide-react';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { cn } from '@/lib/utils';
import { useBacktestStore } from '@/stores/backtest-state';
import {
  BAR_WINDOW_PRESETS, fmtBarsCompact, MIN_BACKTEST_BARS, stepDownBarWindow, stepUpBarWindow,
} from './backtest-view-utils';
import type { DateCoverageInfo } from './backtest-view-utils';
import type { Timeframe } from '@/lib/market/market.types';

const MAX_WEB_BARS = 20_000;
const MAX_DEEP_BARS = 200_000;

interface BacktestBarsPickerProps {
  symbol: string;
  timeframe: Timeframe;
  dataSource: 'mt5' | 'csv';
  csvName: string | null;
  loadedBars: number;
  warehouseBars: number;
  effectiveBars: number;
  maxBars: number | null;
  dateCoverage: DateCoverageInfo;
  connected: boolean;
  loadingHistory: boolean;
  historyProgress: string | null;
  onSelectBarWindow: (target: number | null) => void;
  onFetchToFromDate: () => void;
  onClearDateRange: () => void;
  onImportCsvClick: () => void;
  onClearCsv: () => void;
}

export function BacktestBarsPicker(props: BacktestBarsPickerProps) {
  const {
    symbol, timeframe, dataSource, csvName, loadedBars, warehouseBars, effectiveBars, maxBars, dateCoverage,
    connected, loadingHistory, historyProgress, onSelectBarWindow, onFetchToFromDate,
    onClearDateRange, onImportCsvClick, onClearCsv,
  } = props;

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ right: number; bottom: number } | null>(null);
  const [customInput, setCustomInput] = useState('');
  const historyNotice = useBacktestStore((s) => s.historyNotice);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isCsv = dataSource === 'csv' && csvName !== null;
  const { dateRangeActive, matchedBars, needsEarlierHistory } = dateCoverage;
  const ceiling = isTauriRuntime() ? MAX_DEEP_BARS : MAX_WEB_BARS;
  const maxCap = isCsv ? loadedBars : connected ? Math.max(loadedBars, ceiling) : loadedBars;
  const isSliced = !dateRangeActive && maxBars !== null && effectiveBars < loadedBars;
  const canDeduct = !loadingHistory && !dateRangeActive && effectiveBars > MIN_BACKTEST_BARS;
  const canAdd = !loadingHistory && (dateRangeActive ? loadedBars < maxCap : effectiveBars < maxCap);
  const nextDown = stepDownBarWindow(effectiveBars);
  const nextUp = stepUpBarWindow(dateRangeActive ? loadedBars : effectiveBars, maxCap);

  useEffect(() => {
    if (!open) return;
    setCustomInput(String(effectiveBars || 1_500));
    const syncPos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) setCoords({ right: Math.max(8, window.innerWidth - rect.right), bottom: Math.max(8, window.innerHeight - rect.top + 6) });
    };
    syncPos();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('resize', syncPos); window.addEventListener('mousedown', onDown); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('resize', syncPos); window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open, effectiveBars]);

  const applyCustom = () => {
    const parsed = Math.round(Number(customInput));
    if (!Number.isFinite(parsed) || parsed < MIN_BACKTEST_BARS) return;
    if (dateRangeActive) onClearDateRange();
    onSelectBarWindow(Math.min(Math.max(MIN_BACKTEST_BARS, parsed), Math.max(MIN_BACKTEST_BARS, maxCap)));
    setOpen(false);
  };

  const countText = historyProgress
    ?? (dateRangeActive ? `${matchedBars.toLocaleString()} in dates`
      : isSliced ? `${effectiveBars.toLocaleString()} / ${fmtBarsCompact(loadedBars)}` : `${effectiveBars.toLocaleString()} bars`);

  return (
    <>
      <div className="flex h-[24px] items-center overflow-hidden rounded-[5px] border border-line bg-surface-deep/80 font-num text-[10px]">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={dateRangeActive
            ? `Date filter active: ${matchedBars.toLocaleString()} bars in range (using all ${loadedBars.toLocaleString()} loaded bars for indicator warmup).`
            : `${effectiveBars.toLocaleString()} of ${loadedBars.toLocaleString()} loaded bars. Click to adjust sample size.`}
          className={cn(
            'inline-flex h-full items-center gap-1.5 px-2 transition-colors hover:bg-elevated cursor-pointer whitespace-nowrap',
            isCsv ? 'bg-amber-500/10 text-amber-300' : 'text-ink-muted hover:text-ink',
          )}
        >
          {dateRangeActive && <CalendarRange className={cn('h-2.5 w-2.5 shrink-0', needsEarlierHistory ? 'text-amber-300' : 'text-ink-secondary')} />}
          <span className={cn('hidden lg:inline', isCsv ? 'max-w-[92px] truncate text-amber-300' : 'text-ink-secondary')}>
            {isCsv ? csvName : `${symbol} ${timeframe}`}
          </span>
          <span className="hidden lg:inline">·</span>
          <span className={cn((isSliced || dateRangeActive) && !isCsv && 'text-ink')}>{countText}</span>
          <ChevronDown className={cn('h-2.5 w-2.5 shrink-0 opacity-70 transition-transform', open && 'rotate-180')} />
        </button>

        {needsEarlierHistory && connected && !isCsv && (
          <button
            type="button"
            disabled={loadingHistory}
            onClick={onFetchToFromDate}
            title="Fetch earlier MT5 candles to cover your From Date (plus warmup)"
            className="inline-flex h-full items-center gap-1 border-l border-amber-500/35 bg-amber-500/12 px-2 font-sans text-[9.5px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            {loadingHistory ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Database className="h-2.5 w-2.5" />}
            <span>Fetch to Date</span>
          </button>
        )}

        <button
          type="button"
          disabled={!canDeduct}
          onClick={() => onSelectBarWindow(nextDown)}
          title={dateRangeActive ? 'Date Range is active — clear dates to slice by bar count' : canDeduct ? `Reduce sample to ${nextDown.toLocaleString()} bars` : `Minimum ${MIN_BACKTEST_BARS} bars`}
          className="flex h-full w-[22px] items-center justify-center border-l border-line-muted text-ink-secondary transition-colors hover:bg-elevated hover:text-ink disabled:opacity-35 cursor-pointer"
        >
          <Minus className="h-2.5 w-2.5" />
        </button>

        <button
          type="button"
          disabled={!canAdd}
          onClick={() => onSelectBarWindow(nextUp)}
          title={loadingHistory ? 'Loading historical bars…' : canAdd ? `Expand to ${nextUp.toLocaleString()} bars` : `Maximum ${maxCap.toLocaleString()} bars reached`}
          className="flex h-full w-[22px] items-center justify-center border-l border-line-muted text-ink-secondary transition-colors hover:bg-elevated hover:text-ink disabled:opacity-35 cursor-pointer"
        >
          {loadingHistory ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Plus className="h-2.5 w-2.5" />}
        </button>

        {isCsv && (
          <button
            type="button"
            onClick={onClearCsv}
            title="Clear CSV and switch back to MT5 bars"
            className="flex h-full w-[22px] items-center justify-center border-l border-line-muted text-amber-300 transition-colors hover:bg-amber-500/20 cursor-pointer"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onImportCsvClick}
          title="Import local CSV/TSV OHLCV bars for offline backtesting"
          className="inline-flex h-full items-center gap-1 border-l border-line-muted px-2 font-sans text-[10px] text-ink-secondary transition-colors hover:bg-elevated hover:text-ink cursor-pointer"
        >
          <Upload className="h-2.5 w-2.5" />
          <span className="hidden xl:inline">CSV</span>
        </button>
      </div>

      {open && coords && createPortal(
        <div
          ref={menuRef}
          style={{ right: coords.right, bottom: coords.bottom }}
          className="fixed z-50 w-[268px] overflow-hidden rounded-[8px] border border-line bg-surface p-2.5 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">Sample Window</span>
            <span className="font-num text-[9.5px] text-ink-secondary">
              {dateRangeActive ? `${matchedBars.toLocaleString()} in dates` : `${effectiveBars.toLocaleString()}`} / {loadedBars.toLocaleString()} loaded
            </span>
          </div>

          {dateRangeActive && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-[5px] border border-line bg-elevated/70 px-2 py-1.5 text-[9.5px] text-ink-secondary">
              <span>Date filter active — all loaded bars used for warmup.</span>
              <button
                type="button"
                onClick={() => { onClearDateRange(); setOpen(false); }}
                className="shrink-0 rounded-[3px] border border-line px-1.5 py-0.5 text-[9px] text-ink hover:border-line-focus cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          <div className="mt-2 grid grid-cols-4 gap-1">
            {BAR_WINDOW_PRESETS.filter((p) => p <= ceiling || p <= loadedBars).map((preset) => {
              const needsFetch = preset > loadedBars;
              const disabled = loadingHistory || (needsFetch && (isCsv || !connected));
              const active = !dateRangeActive && effectiveBars === preset && (maxBars === preset || preset === loadedBars);
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={disabled}
                  onClick={() => { if (dateRangeActive && preset <= loadedBars) onClearDateRange(); onSelectBarWindow(preset); setOpen(false); }}
                  className={cn(
                    'inline-flex h-[24px] items-center justify-center gap-1 rounded-[4px] border font-num text-[10px] transition-colors disabled:opacity-35 cursor-pointer',
                    active ? 'border-line-focus bg-elevated font-semibold text-ink' : 'border-line-muted bg-surface-deep text-ink-secondary hover:border-line hover:text-ink',
                  )}
                >
                  <span>{fmtBarsCompact(preset)}</span>
                  {needsFetch && !disabled && <Database className="h-2.5 w-2.5 opacity-60" />}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loadingHistory || loadedBars === 0}
            onClick={() => { onSelectBarWindow(null); setOpen(false); }}
            className={cn(
              'mt-1.5 flex h-[24px] w-full items-center justify-between rounded-[4px] border px-2 font-num text-[10px] transition-colors cursor-pointer',
              maxBars === null ? 'border-line-focus bg-elevated font-semibold text-ink' : 'border-line-muted bg-surface-deep text-ink-secondary hover:border-line hover:text-ink',
            )}
          >
            <span className="font-sans">{warehouseBars > 20_000 && !isCsv ? 'All SQLite bars' : 'All loaded bars'}</span>
            <span>{loadedBars.toLocaleString()}</span>
          </button>

          {historyNotice && !isCsv && (
            <div className="mt-2 rounded-[5px] border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[9.5px] leading-snug text-amber-200">{historyNotice}</div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); applyCustom(); }} className="mt-2 flex items-center gap-1.5 border-t border-line-muted pt-2">
            <input
              type="number" min={MIN_BACKTEST_BARS} max={Math.max(MIN_BACKTEST_BARS, maxCap)} step={50}
              value={customInput} onChange={(e) => setCustomInput(e.target.value)} placeholder="Custom bars"
              className="h-[24px] min-w-0 flex-1 rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
            />
            <button type="submit" disabled={loadingHistory} className="h-[24px] rounded-[4px] bg-white px-2.5 text-[10px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer">
              Apply
            </button>
          </form>
        </div>,
        document.body,
      )}
    </>
  );
}
