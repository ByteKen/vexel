import { Check, Code2, Download, Eye, EyeOff, Play, RotateCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BacktestBarsPicker } from './backtest-bars-picker';
import { BacktestStrategyPicker } from './backtest-strategy-picker';
import type { DateCoverageInfo } from './backtest-view-utils';
import type { Timeframe } from '@/lib/market/market.types';
import type { SavedScript } from '@/lib/script/script.types';

export type BacktestSubTab = 'overview' | 'trades' | 'settings';

interface BacktestToolbarProps {
  scripts: readonly SavedScript[];
  activeScript: SavedScript | null;
  subTab: BacktestSubTab;
  hasReport: boolean;
  tradeCount: number;
  loadedBars: number;
  effectiveBars: number;
  maxBars: number | null;
  dateCoverage: DateCoverageInfo;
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
  onSelectBarWindow: (target: number | null) => void;
  onFetchToFromDate: () => void;
  onClearDateRange: () => void;
  onImportCsvClick: () => void;
  onClearCsv: () => void;
  onExportCsv: () => void;
  onToggleChartOverlay: () => void;
  onRun: () => void;
  onCloseBacktest: () => void;
}

export function BacktestToolbar(props: BacktestToolbarProps) {
  const {
    scripts, activeScript, subTab, hasReport, tradeCount, loadedBars, effectiveBars, maxBars,
    dateCoverage, dataSource, csvName, symbol, timeframe, connected, loadingHistory, historyProgress,
    canExport, onChartVisible, justRanMs, onSelectScript, onEditScript, onSelectSubTab,
    onSelectBarWindow, onFetchToFromDate, onClearDateRange, onImportCsvClick, onClearCsv,
    onExportCsv, onToggleChartOverlay, onRun, onCloseBacktest,
  } = props;

  const showPrimaryRunInToolbar = hasReport || subTab === 'settings';

  return (
    <div className="flex h-[34px] shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-line bg-surface px-2.5">
      <div className="flex shrink-0 items-center gap-1.5">
        <BacktestStrategyPicker
          scripts={scripts}
          activeScript={activeScript}
          onSelect={onSelectScript}
          onEdit={onEditScript}
        />

        {activeScript && (
          <button
            type="button"
            title="Edit strategy code in Script Editor"
            onClick={() => onEditScript(activeScript.id)}
            className="inline-flex h-[24px] items-center gap-1 rounded-[5px] border border-line bg-elevated/50 px-2 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:bg-elevated hover:text-ink cursor-pointer"
          >
            <Code2 className="h-3 w-3" />
            <span className="hidden xl:inline">Code</span>
          </button>
        )}

        <div className="mx-0.5 h-3.5 w-px bg-line-muted" />

        <div className="flex items-center rounded-[5px] border border-line bg-surface-deep/90 p-0.5 text-[10px]">
          {([
            { id: 'overview', label: 'Overview', count: null },
            { id: 'trades', label: 'Trades', count: hasReport ? tradeCount : null },
            { id: 'settings', label: 'Settings', count: null },
          ] as const).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectSubTab(t.id)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-[3.5px] px-2.5 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-elevated text-ink shadow-xs ring-1 ring-inset ring-line-focus/60'
                    : 'text-ink-muted hover:text-ink-secondary',
                )}
              >
                <span>{t.label}</span>
                {t.count !== null && (
                  <span className={cn('font-num text-[9px]', active ? 'text-ink-secondary' : 'text-ink-muted')}>
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <BacktestBarsPicker
          symbol={symbol}
          timeframe={timeframe}
          dataSource={dataSource}
          csvName={csvName}
          loadedBars={loadedBars}
          effectiveBars={effectiveBars}
          maxBars={maxBars}
          dateCoverage={dateCoverage}
          connected={connected}
          loadingHistory={loadingHistory}
          historyProgress={historyProgress}
          onSelectBarWindow={onSelectBarWindow}
          onFetchToFromDate={onFetchToFromDate}
          onClearDateRange={onClearDateRange}
          onImportCsvClick={onImportCsvClick}
          onClearCsv={onClearCsv}
        />

        {activeScript && (
          <button
            type="button"
            onClick={onToggleChartOverlay}
            title={onChartVisible ? 'Hide strategy overlays & signals on chart' : 'Show strategy overlays & signals on chart'}
            className={cn(
              'inline-flex h-[24px] items-center gap-1.5 rounded-[5px] border px-2 text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap',
              onChartVisible
                ? 'border-bull/45 bg-bull/12 text-bull-bright hover:bg-bull/20'
                : 'border-line bg-elevated/40 text-ink-muted hover:border-line-focus hover:text-ink',
            )}
          >
            {onChartVisible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>Chart</span>
          </button>
        )}

        {canExport && (
          <button
            type="button"
            onClick={onExportCsv}
            title="Export simulated trade ledger to CSV"
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] border border-line bg-elevated/50 text-ink-secondary transition-colors hover:border-line-focus hover:bg-elevated hover:text-ink cursor-pointer"
          >
            <Download className="h-3 w-3" />
          </button>
        )}

        {showPrimaryRunInToolbar && (
          <button
            type="button"
            disabled={!activeScript}
            onClick={onRun}
            title={hasReport ? 'Re-run strategy backtest on latest candles' : 'Run strategy backtest'}
            className={cn(
              'inline-flex h-[24px] items-center gap-1.5 rounded-[5px] px-2.5 text-[10.5px] font-semibold transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap',
              justRanMs !== null
                ? 'border border-bull/55 bg-bull/15 text-bull-bright'
                : hasReport
                  ? 'border border-line-focus/70 bg-elevated text-ink hover:bg-hover'
                  : 'bg-white text-black hover:bg-neutral-200',
            )}
          >
            {justRanMs !== null ? (
              <>
                <Check className="h-3 w-3" />
                <span className="font-num">{Math.max(1, Math.round(justRanMs))}ms</span>
              </>
            ) : hasReport ? (
              <>
                <RotateCw className="h-3 w-3" />
                <span>Re-run</span>
              </>
            ) : (
              <>
                <Play className="h-2.5 w-2.5 fill-current" />
                <span>Run</span>
              </>
            )}
          </button>
        )}

        {(hasReport || onChartVisible) && (
          <button
            type="button"
            onClick={onCloseBacktest}
            title="Clear report & hide strategy visuals from chart"
            className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] border border-line bg-elevated/40 text-ink-muted transition-colors hover:border-bear/55 hover:bg-bear/12 hover:text-bear-bright cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}
