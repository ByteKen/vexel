import { AlertCircle, EyeOff, Play, Settings2, Upload } from 'lucide-react';

interface BacktestIdleStateProps {
  scriptName: string | null;
  scriptEnabledOnChart: boolean;
  barCount: number;
  sourceLabel: string;
  initialCapital: number;
  onRun: () => void;
  onHideChartVisuals: () => void;
  onImportCsv: () => void;
  onOpenSettings: () => void;
}

export function BacktestIdleState({
  scriptName,
  scriptEnabledOnChart,
  barCount,
  sourceLabel,
  initialCapital,
  onRun,
  onHideChartVisuals,
  onImportCsv,
  onOpenSettings,
}: BacktestIdleStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center">
      <div className="text-[11.5px] font-medium text-ink">
        {scriptName ? `Ready to test ${scriptName}` : 'No strategy script selected'}
      </div>
      <div className="font-num text-[10px] text-ink-muted">
        {barCount.toLocaleString()} bars on {sourceLabel} · Capital ${initialCapital.toLocaleString()}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          disabled={!scriptName}
          onClick={onRun}
          className="inline-flex items-center gap-1.5 rounded-[4px] bg-white px-3 py-1 text-[10.5px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Run Backtest</span>
        </button>
        {scriptEnabledOnChart && (
          <button
            type="button"
            onClick={onHideChartVisuals}
            className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[10.5px] text-ink-secondary hover:border-bear/50 hover:text-bear-bright cursor-pointer"
          >
            <EyeOff className="h-3 w-3" />
            <span>Remove Chart Visuals</span>
          </button>
        )}
        <button
          type="button"
          onClick={onImportCsv}
          className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[10.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <Upload className="h-3 w-3" />
          <span>Import CSV</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[10.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <Settings2 className="h-3 w-3" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );
}

export function BacktestErrorState({
  message,
  onImportCsv,
  onOpenScriptEditor,
}: {
  message: string;
  onImportCsv: () => void;
  onOpenScriptEditor: () => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
        <AlertCircle className="h-3.5 w-3.5" />
        {message}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onImportCsv}
          className="rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[10.5px] text-ink hover:border-line-focus cursor-pointer"
        >
          Import CSV Candles
        </button>
        <button
          type="button"
          onClick={onOpenScriptEditor}
          className="rounded-[4px] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
        >
          Open Script Editor
        </button>
      </div>
    </div>
  );
}
