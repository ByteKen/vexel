import {
  AlertCircle, Code2, Database, EyeOff, FlaskConical, Play, SlidersHorizontal, Upload, Wallet,
} from 'lucide-react';
import type { BacktestConfig } from '@/lib/backtest/backtest.types';

interface BacktestIdleStateProps {
  scriptName: string | null;
  scriptBuiltin: boolean;
  scriptEnabledOnChart: boolean;
  barCount: number;
  loadedBarCount: number;
  dateRangeActive: boolean;
  sourceLabel: string;
  isCsvSource: boolean;
  config: BacktestConfig;
  onRun: () => void;
  onEditScript: () => void;
  onHideChartVisuals: () => void;
  onImportCsv: () => void;
  onOpenSettings: () => void;
}

export function BacktestIdleState({
  scriptName,
  scriptBuiltin,
  scriptEnabledOnChart,
  barCount,
  loadedBarCount,
  dateRangeActive,
  sourceLabel,
  isCsvSource,
  config,
  onRun,
  onEditScript,
  onHideChartVisuals,
  onImportCsv,
  onOpenSettings,
}: BacktestIdleStateProps) {
  const barsSubLabel = dateRangeActive
    ? `${barCount.toLocaleString()} in date window (${loadedBarCount.toLocaleString()} loaded)`
    : barCount < loadedBarCount
      ? `${barCount.toLocaleString()} of ${loadedBarCount.toLocaleString()} loaded · Import CSV`
      : `${barCount.toLocaleString()} bars · Click to import CSV`;
  const dateLabel = config.fromDate || config.toDate
    ? `${config.fromDate || 'Start'} → ${config.toDate || 'Now'}`
    : `${config.spreadPips}p spr · $${config.commissionPerLot}/lot · ${config.slippagePips}p slip`;

  return (
    <div className="flex h-full min-h-0 items-center justify-center overflow-auto bg-surface-deep/45 p-3">
      <div className="w-full max-w-[640px] rounded-[8px] border border-line bg-surface p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-line bg-elevated text-ink-secondary">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12px] font-semibold text-ink">
                  {scriptName ?? 'No strategy script selected'}
                </span>
                {scriptName && (
                  <span className="shrink-0 rounded-[3px] border border-line-muted bg-surface-deep px-1.5 py-px text-[8.5px] font-medium uppercase tracking-[0.05em] text-ink-muted">
                    {scriptBuiltin ? 'Built-in' : 'Custom'}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-ink-muted">
                <span>SL-first intrabar simulation · Zero live MT5 orders</span>
                {scriptName && (
                  <button
                    type="button"
                    onClick={onEditScript}
                    className="inline-flex items-center gap-1 text-ink-secondary transition-colors hover:text-ink cursor-pointer"
                  >
                    <Code2 className="h-2.5 w-2.5" />
                    <span>Edit code</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {scriptEnabledOnChart && (
              <button
                type="button"
                onClick={onHideChartVisuals}
                className="inline-flex h-[28px] items-center gap-1.5 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-bear/50 hover:text-bear-bright cursor-pointer"
              >
                <EyeOff className="h-3 w-3" />
                <span>Hide Visuals</span>
              </button>
            )}
            <button
              type="button"
              disabled={!scriptName}
              onClick={onRun}
              className="inline-flex h-[28px] items-center gap-1.5 rounded-[5px] bg-white px-3.5 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Run Backtest</span>
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <SpecCard
            icon={<Database className="h-3 w-3" />}
            label={isCsvSource ? 'CSV Dataset' : 'Market Data'}
            primary={sourceLabel}
            secondary={barsSubLabel}
            onClick={onImportCsv}
          />
          <SpecCard
            icon={<Wallet className="h-3 w-3" />}
            label="Capital & Sizing"
            primary={`$${config.initialCapital.toLocaleString()}`}
            secondary={`${config.defaultLots} ${config.sizingMode} default`}
            onClick={onOpenSettings}
          />
          <SpecCard
            icon={<SlidersHorizontal className="h-3 w-3" />}
            label={config.fromDate || config.toDate ? 'Date Window' : 'Execution Costs'}
            primary={config.fromDate || config.toDate ? 'Filtered Range' : `${config.spreadPips}p · $${config.commissionPerLot}/lot`}
            secondary={dateLabel}
            onClick={onOpenSettings}
          />
        </div>
      </div>
    </div>
  );
}

function SpecCard({
  icon,
  label,
  primary,
  secondary,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  primary: string;
  secondary: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col justify-between rounded-[6px] border border-line bg-elevated/60 px-2.5 py-2 text-left transition-colors hover:border-line-focus hover:bg-elevated cursor-pointer"
    >
      <span className="inline-flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted group-hover:text-ink-secondary">
        {icon}
        {label}
      </span>
      <span className="mt-1 truncate font-num text-[11.5px] font-semibold text-ink">
        {primary}
      </span>
      <span className="mt-0.5 truncate font-num text-[9.5px] text-ink-muted">
        {secondary}
      </span>
    </button>
  );
}

export function BacktestErrorState({
  message,
  dateRangeActive,
  canFetchToDate,
  onClearDateRange,
  onFetchToFromDate,
  onImportCsv,
  onOpenScriptEditor,
}: {
  message: string;
  dateRangeActive?: boolean;
  canFetchToDate?: boolean;
  onClearDateRange?: () => void;
  onFetchToFromDate?: () => void;
  onImportCsv: () => void;
  onOpenScriptEditor: () => void;
}) {
  return (
    <div className="flex h-full items-center justify-center bg-surface-deep/45 p-3">
      <div className="flex w-full max-w-[540px] flex-col gap-2.5 rounded-[8px] border border-amber-500/35 bg-surface p-3.5">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold text-ink">Backtest could not complete</div>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-amber-200/90">{message}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-line-muted pt-2.5">
          {canFetchToDate && onFetchToFromDate && (
            <button
              type="button"
              onClick={onFetchToFromDate}
              className="inline-flex h-[26px] items-center gap-1.5 rounded-[5px] border border-amber-500/45 bg-amber-500/12 px-2.5 text-[10.5px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20 cursor-pointer"
            >
              <Database className="h-3 w-3" />
              <span>Fetch to Date</span>
            </button>
          )}
          {dateRangeActive && onClearDateRange && (
            <button
              type="button"
              onClick={onClearDateRange}
              className="inline-flex h-[26px] items-center gap-1.5 rounded-[5px] bg-white px-3 text-[10.5px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
            >
              <span>Clear Date Range</span>
            </button>
          )}
          <button
            type="button"
            onClick={onImportCsv}
            className="inline-flex h-[26px] items-center gap-1.5 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
          >
            <Upload className="h-3 w-3" />
            <span>Import CSV</span>
          </button>
          {!dateRangeActive && (
            <button
              type="button"
              onClick={onOpenScriptEditor}
              className="inline-flex h-[26px] items-center gap-1.5 rounded-[5px] bg-white px-3 text-[10.5px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
            >
              <Code2 className="h-3 w-3" />
              <span>Open Script Editor</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
