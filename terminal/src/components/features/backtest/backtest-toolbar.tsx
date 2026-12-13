import {
  Check, Code2, Database, Download, Eye, EyeOff, Loader2, Play, RotateCw, Rewind, Upload, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Timeframe } from '@/lib/market/market.types';
import type { SavedScript } from '@/lib/script/script.types';

export type BacktestSubTab = 'overview' | 'trades' | 'settings';

interface BacktestToolbarProps {
  scripts: readonly SavedScript[];
  activeScript: SavedScript | null;
  subTab: BacktestSubTab;
  hasReport: boolean;
  tradeCount: number;
  barCount: number;
  dataSource: 'mt5' | 'csv';
  csvName: string | null;
  symbol: string;
  timeframe: Timeframe;
  connected: boolean;
  loadingHistory: boolean;
  historyProgress: string | null;
  canExport: boolean;
  onChartVisible: boolean;
  justRanMs: number | null;
  onSelectScript: (id: string) => void;
  onEditScript: (id: string) => void;
  onSelectSubTab: (tab: BacktestSubTab) => void;
  onLoadMore: () => void;
  onImportCsvClick: () => void;
  onClearCsv: () => void;
  onLaunchReplay: () => void;
  onExportCsv: () => void;
  onToggleChartOverlay: () => void;
  onRun: () => void;
  onCloseBacktest: () => void;
}

export function BacktestToolbar(props: BacktestToolbarProps) {
  const {
    scripts, activeScript, subTab, hasReport, tradeCount, barCount, dataSource, csvName,
    symbol, timeframe, connected, loadingHistory, historyProgress, canExport, onChartVisible,
    justRanMs, onSelectScript, onEditScript, onSelectSubTab, onLoadMore, onImportCsvClick,
    onClearCsv, onLaunchReplay, onExportCsv, onToggleChartOverlay, onRun, onCloseBacktest,
  } = props;

  return (
    <div className="flex h-[30px] shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-line bg-[#0e0e0e] px-2">
      <div className="flex shrink-0 items-center gap-1.5">
        <select
          aria-label="Strategy script"
          value={activeScript?.id ?? ''}
          onChange={(e) => onSelectScript(e.target.value)}
          className="h-[22px] max-w-[170px] truncate rounded-[3px] border border-line bg-[#141414] px-1.5 text-[10.5px] font-medium text-ink outline-none hover:border-line-focus cursor-pointer"
        >
          {scripts.map((s) => (
            <option key={s.id} value={s.id} className="bg-[#121212]">
              {s.name}{s.builtin ? ' (Built-in)' : ''}
            </option>
          ))}
        </select>

        {activeScript && (
          <button
            type="button"
            title="Edit strategy code in Script tab"
            onClick={() => onEditScript(activeScript.id)}
            className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Code2 className="h-3 w-3" />
            <span className="hidden 2xl:inline">Edit</span>
          </button>
        )}

        <div className="ml-0.5 flex rounded-[3px] border border-line bg-surface-deep p-0.5 text-[9.5px]">
          {([
            { id: 'overview', label: 'Overview' },
            { id: 'trades', label: hasReport ? `Trades (${tradeCount})` : 'Trades' },
            { id: 'settings', label: 'Settings' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectSubTab(t.id)}
              className={cn(
                'rounded-[2px] px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap',
                subTab === t.id ? 'bg-white text-black font-semibold' : 'text-ink-muted hover:text-ink',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span
          title={`${barCount.toLocaleString()} bars · ${dataSource === 'csv' && csvName ? csvName : `${symbol} ${timeframe}`}`}
          className="hidden xl:inline font-num text-[9.5px] text-ink-muted whitespace-nowrap"
        >
          {historyProgress ?? `${barCount.toLocaleString()} bars`}
        </span>

        {dataSource === 'csv' && csvName ? (
          <button
            type="button"
            onClick={onClearCsv}
            title="Clear CSV and switch back to MT5 bars"
            className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-amber-500/50 bg-amber-500/12 px-1.5 font-num text-[9.5px] text-amber-300 cursor-pointer"
          >
            <span>CSV</span>
            <X className="h-2.5 w-2.5" />
          </button>
        ) : (
          connected && (
            <button
              type="button"
              disabled={loadingHistory}
              onClick={onLoadMore}
              title="Fetch deeper MT5 history (up to 20,000 bars)"
              className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line px-1.5 font-num text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              {loadingHistory ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Database className="h-2.5 w-2.5" />}
              <span>+5k</span>
            </button>
          )
        )}

        <button
          type="button"
          onClick={onImportCsvClick}
          title="Import local CSV/TSV OHLCV data for offline backtesting"
          className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <Upload className="h-2.5 w-2.5" />
          <span className="hidden lg:inline">CSV</span>
        </button>

        <button
          type="button"
          disabled={barCount < 2}
          onClick={onLaunchReplay}
          title="Watch this strategy execute candle-by-candle in Bar Replay"
          className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-amber-500/45 bg-amber-500/10 px-1.5 text-[9.5px] font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-40 cursor-pointer whitespace-nowrap"
        >
          <Rewind className="h-2.5 w-2.5" />
          <span className="hidden md:inline">Replay</span>
        </button>

        {activeScript && (
          <button
            type="button"
            onClick={onToggleChartOverlay}
            title={onChartVisible ? 'Hide strategy lines & trade markers from chart' : 'Show strategy lines & trade markers on chart'}
            className={cn(
              'inline-flex h-[22px] items-center gap-1 rounded-[3px] border px-1.5 text-[9.5px] font-medium transition-colors cursor-pointer whitespace-nowrap',
              onChartVisible
                ? 'border-bull/45 bg-bull/12 text-bull-bright hover:bg-bull/20'
                : 'border-line text-ink-muted hover:border-line-focus hover:text-ink',
            )}
          >
            {onChartVisible ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
            <span>Chart</span>
          </button>
        )}

        {canExport && (
          <button
            type="button"
            onClick={onExportCsv}
            title="Export simulated trade ledger to CSV"
            className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-line text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Download className="h-3 w-3" />
          </button>
        )}

        <button
          type="button"
          disabled={!activeScript}
          onClick={onRun}
          title={hasReport ? 'Re-run strategy backtest on latest candles' : 'Run strategy backtest and plot signals on chart'}
          className={cn(
            'inline-flex h-[22px] items-center gap-1 rounded-[3px] px-2 text-[9.5px] font-semibold transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap',
            justRanMs !== null
              ? 'border border-bull/55 bg-bull/15 text-bull-bright'
              : hasReport
                ? 'border border-line bg-elevated text-ink hover:border-line-focus'
                : 'bg-white text-black hover:bg-neutral-200',
          )}
        >
          {justRanMs !== null ? (
            <>
              <Check className="h-2.5 w-2.5" />
              <span className="font-num">{Math.max(1, Math.round(justRanMs))}ms</span>
            </>
          ) : hasReport ? (
            <>
              <RotateCw className="h-2.5 w-2.5" />
              <span>Re-run</span>
            </>
          ) : (
            <>
              <Play className="h-2.5 w-2.5 fill-current" />
              <span>Run</span>
            </>
          )}
        </button>

        {(hasReport || onChartVisible) && (
          <button
            type="button"
            onClick={onCloseBacktest}
            title="Close backtest report & remove strategy visuals from chart"
            className="inline-flex h-[22px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] font-medium text-ink-secondary transition-colors hover:border-bear/55 hover:bg-bear/12 hover:text-bear-bright cursor-pointer whitespace-nowrap"
          >
            <X className="h-2.5 w-2.5" />
            <span>Close</span>
          </button>
        )}
      </div>
    </div>
  );
}
