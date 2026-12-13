import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { tradesToCsv } from '@/lib/backtest/backtest-metrics';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';
import { isStrategyCode } from '@/lib/backtest/strategy-backtest-runner';
import { useBacktestStore } from '@/stores/backtest-state';
import { useReplayStore } from '@/stores/replay-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { BacktestErrorState, BacktestIdleState } from './backtest-empty-state';
import { BacktestOverviewView } from './backtest-overview-view';
import { BacktestSettingsPanel } from './backtest-settings-panel';
import { BacktestToolbar } from './backtest-toolbar';
import { BacktestTradesTable } from './backtest-trades-table';
import type { BacktestSubTab } from './backtest-toolbar';

export function StrategyTesterView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const setBlotterTab = useWorkspaceStore((s) => s.setBlotterTab);

  const scripts = useScriptStore((s) => s.scripts);
  const selectScript = useScriptStore((s) => s.selectScript);
  const setScriptEnabled = useScriptStore((s) => s.setScriptEnabled);

  const config = useBacktestStore((s) => s.config);
  const dataSource = useBacktestStore((s) => s.dataSource);
  const csvDataset = useBacktestStore((s) => s.csvDataset);
  const selectedScriptId = useBacktestStore((s) => s.selectedScriptId);
  const report = useBacktestStore((s) => s.report);
  const loadingHistory = useBacktestStore((s) => s.loadingHistory);
  const historyProgress = useBacktestStore((s) => s.historyProgress);
  const updateConfig = useBacktestStore((s) => s.updateConfig);
  const resetConfig = useBacktestStore((s) => s.resetConfig);
  const setSelectedScriptId = useBacktestStore((s) => s.setSelectedScriptId);
  const setCsvDataset = useBacktestStore((s) => s.setCsvDataset);
  const clearCsvDataset = useBacktestStore((s) => s.clearCsvDataset);
  const runBacktest = useBacktestStore((s) => s.runBacktest);
  const clearReport = useBacktestStore((s) => s.clearReport);
  const loadMoreHistory = useBacktestStore((s) => s.loadMoreHistory);
  const requestJumpToTime = useBacktestStore((s) => s.requestJumpToTime);

  const [subTab, setSubTab] = useState<BacktestSubTab>('overview');
  const [datasetVersion, setDatasetVersion] = useState(0);
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const [justRanMs, setJustRanMs] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<number | null>(null);

  const strategyScripts = useMemo(() => {
    const strats = scripts.filter((s) => isStrategyCode(s.code));
    return strats.length > 0 ? strats : scripts;
  }, [scripts]);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === selectedScriptId) ?? strategyScripts[0] ?? scripts[0] ?? null,
    [scripts, strategyScripts, selectedScriptId],
  );

  const activeCode = activeScript?.code ?? '';
  const activeInputsKey = JSON.stringify(activeScript?.inputOverrides ?? {});
  const hasReport = report !== null;
  const runSignature = `${activeScript?.id ?? ''}|${activeCode}|${activeInputsKey}|${JSON.stringify(config)}|${dataSource}|${csvDataset?.name ?? ''}|${symbol}|${timeframe}|${datasetVersion}`;
  const lastRunSigRef = useRef<string | null>(null);

  useEffect(() => subscribeMarketDataset(symbol, timeframe, () => setDatasetVersion((v) => v + 1)), [symbol, timeframe]);

  useEffect(() => () => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
  }, []);

  // Only auto-refresh when a backtest report is already active and inputs/bars actually changed.
  useEffect(() => {
    if (!hasReport || !activeScript) { lastRunSigRef.current = null; return; }
    if (lastRunSigRef.current === runSignature) return;
    lastRunSigRef.current = runSignature;
    runBacktest({ symbol, timeframe, script: activeScript });
  }, [hasReport, activeScript, runSignature, symbol, timeframe, runBacktest]);

  const spec = getSymbolSpec(symbol);
  const liveBars = getMarketDataset(symbol, timeframe).bars;
  const activeBars = dataSource === 'csv' && csvDataset ? csvDataset.bars : liveBars;

  const triggerRunFlash = (ms: number) => {
    setJustRanMs(ms);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setJustRanMs(null), 1100);
  };

  const handleRun = () => {
    if (!activeScript) return;
    if (!hasReport && !activeScript.enabled) setScriptEnabled(activeScript.id, true);
    lastRunSigRef.current = runSignature;
    const res = runBacktest({ symbol, timeframe, script: activeScript });
    if (subTab === 'settings') setSubTab('overview');
    triggerRunFlash(res.durationMs);
  };

  const handleSelectScript = (nextId: string) => {
    const prevId = activeScript?.id;
    const prevWasOnChart = Boolean(activeScript?.enabled);
    setSelectedScriptId(nextId);
    if (hasReport && prevId && prevId !== nextId && prevWasOnChart) {
      setScriptEnabled(prevId, false);
      setScriptEnabled(nextId, true);
    }
  };

  const handleCloseBacktest = () => {
    if (activeScript?.enabled) setScriptEnabled(activeScript.id, false);
    if (report?.scriptId && report.scriptId !== activeScript?.id) setScriptEnabled(report.scriptId, false);
    clearReport();
    setJustRanMs(null);
    if (subTab === 'trades') setSubTab('overview');
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = parseCsvOhlcv(await file.text(), file.name);
      setCsvErr(null);
      setCsvDataset(parsed);
    } catch (err) {
      setCsvErr(err instanceof Error ? err.message : 'Invalid CSV file');
    }
  };

  const handleExportCsv = () => {
    if (!report || report.trades.length === 0) return;
    const csv = tradesToCsv(report.trades, report.symbol, spec.precision);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vexel_backtest_${report.symbol}_${report.timeframe}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLaunchReplay = () => {
    if (activeBars.length < 2) return;
    if (activeScript && !activeScript.enabled) setScriptEnabled(activeScript.id, true);
    const label = dataSource === 'csv' && csvDataset ? `CSV: ${csvDataset.name}` : 'MT5';
    useReplayStore.getState().startReplayAt(Math.max(1, Math.floor(activeBars.length * 0.45)), activeBars, symbol, timeframe, label);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#080808]">
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={(e) => void handleCsvUpload(e)} />

      <BacktestToolbar
        scripts={strategyScripts}
        activeScript={activeScript}
        subTab={subTab}
        hasReport={hasReport}
        tradeCount={report?.trades.length ?? 0}
        barCount={activeBars.length}
        dataSource={dataSource}
        csvName={csvDataset?.name ?? null}
        symbol={symbol}
        timeframe={timeframe}
        connected={connected}
        loadingHistory={loadingHistory}
        historyProgress={historyProgress}
        canExport={Boolean(report && report.trades.length > 0)}
        onChartVisible={Boolean(activeScript?.enabled)}
        justRanMs={justRanMs}
        onSelectScript={handleSelectScript}
        onEditScript={(id) => { selectScript(id); setBlotterTab('script'); }}
        onSelectSubTab={setSubTab}
        onLoadMore={() => void loadMoreHistory(symbol, timeframe, Math.min(20_000, liveBars.length + 5_000))}
        onImportCsvClick={() => fileRef.current?.click()}
        onClearCsv={clearCsvDataset}
        onLaunchReplay={handleLaunchReplay}
        onExportCsv={handleExportCsv}
        onToggleChartOverlay={() => activeScript && setScriptEnabled(activeScript.id, !activeScript.enabled)}
        onRun={handleRun}
        onCloseBacktest={handleCloseBacktest}
      />

      {csvErr && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-bear/40 bg-bear/12 px-2.5 py-1 text-[10px] text-bear-bright">
          <span className="inline-flex items-center gap-1.5"><AlertCircle className="h-3 w-3" />{csvErr}</span>
          <button type="button" onClick={() => setCsvErr(null)} className="cursor-pointer"><X className="h-3 w-3" /></button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {subTab === 'settings' ? (
          <BacktestSettingsPanel config={config} onChange={updateConfig} onReset={resetConfig} />
        ) : !report ? (
          <BacktestIdleState
            scriptName={activeScript?.name ?? null}
            scriptEnabledOnChart={Boolean(activeScript?.enabled)}
            barCount={activeBars.length}
            sourceLabel={dataSource === 'csv' && csvDataset ? csvDataset.name : `${symbol} ${timeframe}`}
            initialCapital={config.initialCapital}
            onRun={handleRun}
            onHideChartVisuals={() => activeScript && setScriptEnabled(activeScript.id, false)}
            onImportCsv={() => fileRef.current?.click()}
            onOpenSettings={() => setSubTab('settings')}
          />
        ) : report.error ? (
          <BacktestErrorState
            message={report.error}
            onImportCsv={() => fileRef.current?.click()}
            onOpenScriptEditor={() => setBlotterTab('script')}
          />
        ) : subTab === 'overview' ? (
          <BacktestOverviewView report={report} />
        ) : (
          <BacktestTradesTable trades={report.trades} precision={spec.precision} onJumpToTime={requestJumpToTime} />
        )}
      </div>
    </div>
  );
}
