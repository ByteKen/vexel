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
      <div className="apple-ring-border w-full max-w-[648px] rounded-[21px] p-[2px] shadow-[0_14px_38px_rgba(0,0,0,0.45)]">
        <div className="w-full rounded-[19px] bg-surface/98 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.12] bg-elevated text-ink-secondary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                <FlaskConical className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[12px] font-semibold text-ink">
                    {scriptName ?? 'No strategy script selected'}
                  </span>
                  {scriptName && (
                    <span className="shrink-0 rounded-full border border-white/[0.1] bg-surface-deep px-2 py-px text-[8.5px] font-medium uppercase tracking-[0.05em] text-ink-muted">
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
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-line bg-elevated px-3 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-bear/50 hover:text-bear-bright cursor-pointer"
                >
                  <EyeOff className="h-3 w-3" />
                  <span>Hide Visuals</span>
                </button>
              )}
              <button
                type="button"
                disabled={!scriptName}
                onClick={onRun}
                className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-white px-4 text-[11px] font-semibold text-black shadow-[0_2px_10px_rgba(255,255,255,0.14)] transition-all hover:bg-neutral-200 active:scale-[0.98] disabled:opacity-40 cursor-pointer"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Run Backtest</span>
              </button>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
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
              secondary={config.sizingMode === 'risk' ? `${config.riskPct}% risk / trade` : `${config.defaultLots} ${config.sizingMode} default`}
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
      className="group flex flex-col justify-between rounded-[12px] border border-white/[0.08] bg-elevated/55 px-3 py-2.5 text-left transition-all hover:border-white/[0.18] hover:bg-elevated cursor-pointer"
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
