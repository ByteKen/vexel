import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { tradesToCsv } from '@/lib/backtest/backtest-metrics';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';
import { isStrategyCode } from '@/lib/backtest/strategy-backtest-runner';
import { exportTextFile } from '@/lib/desktop-export';
import { useBacktestStore } from '@/stores/backtest-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { BacktestErrorState, BacktestIdleState } from './backtest-empty-state';
import { BacktestOverviewView } from './backtest-overview-view';
import { BacktestSettingsPanel } from './backtest-settings-panel';
import { BacktestToolbar } from './backtest-toolbar';
import { BacktestTradesTable } from './backtest-trades-table';
import { computeDateCoverage, resolveEffectiveBarCount } from './backtest-view-utils';
import type { BacktestSubTab } from './backtest-toolbar';

export function StrategyTesterView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const setScriptModalOpen = useWorkspaceStore((s) => s.setScriptModalOpen);

  const scripts = useScriptStore((s) => s.scripts);
  const selectScript = useScriptStore((s) => s.selectScript);
  const setScriptEnabled = useScriptStore((s) => s.setScriptEnabled);

  const {
    config, dataSource, csvDataset, selectedScriptId, report, loadingHistory, historyProgress,
  } = useBacktestStore(useShallow((s) => ({
    config: s.config, dataSource: s.dataSource, csvDataset: s.csvDataset,
    selectedScriptId: s.selectedScriptId, report: s.report,
    loadingHistory: s.loadingHistory, historyProgress: s.historyProgress,
  })));
  const {
    updateConfig, resetConfig, setSelectedScriptId, setCsvDataset, clearCsvDataset,
    runBacktest, clearReport, loadMoreHistory, loadHistoryUntilDate, requestJumpToTime,
  } = useBacktestStore.getState();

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
  const loadedBars = activeBars.length;
  const dateCoverage = useMemo(
    () => computeDateCoverage(activeBars, config.fromDate, config.toDate),
    [activeBars, config.fromDate, config.toDate],
  );
  const effectiveBars = dateCoverage.dateRangeActive
    ? dateCoverage.matchedBars
    : resolveEffectiveBarCount(loadedBars, config.maxBars);

  const handleSelectBarWindow = (target: number | null) => {
    if (target === null) { updateConfig({ maxBars: null }); return; }
    const clamped = Math.max(50, Math.round(target));
    if (clamped <= loadedBars) {
      updateConfig({ maxBars: clamped === loadedBars ? null : clamped });
      return;
    }
    if (dataSource === 'csv' || !connected) { updateConfig({ maxBars: null }); return; }
    const capped = Math.min(20_000, clamped);
    if (!dateCoverage.dateRangeActive) updateConfig({ maxBars: capped });
    void loadMoreHistory(symbol, timeframe, capped).then((finalCount) => {
      if (!dateCoverage.dateRangeActive && finalCount < capped) updateConfig({ maxBars: null });
    });
  };

  const handleFetchToFromDate = () => {
    if (dateCoverage.fromTime === null || dataSource === 'csv' || !connected) return;
    void loadHistoryUntilDate(symbol, timeframe, dateCoverage.fromTime);
  };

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
    void exportTextFile(csv, `tavi_backtest_${report.symbol}_${report.timeframe}.csv`, 'text/csv;charset=utf-8');
  };

  const openScriptEditor = (id: string) => { selectScript(id); setScriptModalOpen(true); };
  const isCsv = dataSource === 'csv' && csvDataset !== null;

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-deep">
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" className="hidden" onChange={(e) => void handleCsvUpload(e)} />

      <BacktestToolbar
        scripts={strategyScripts} activeScript={activeScript} subTab={subTab} hasReport={hasReport}
        tradeCount={report?.trades.length ?? 0} loadedBars={loadedBars} effectiveBars={effectiveBars}
        maxBars={config.maxBars} dateCoverage={dateCoverage} dataSource={dataSource}
        csvName={csvDataset?.name ?? null} symbol={symbol} timeframe={timeframe} connected={connected}
        loadingHistory={loadingHistory} historyProgress={historyProgress}
        canExport={Boolean(report && report.trades.length > 0)} onChartVisible={Boolean(activeScript?.enabled)}
        justRanMs={justRanMs} onSelectScript={handleSelectScript} onEditScript={openScriptEditor}
        onSelectSubTab={setSubTab} onSelectBarWindow={handleSelectBarWindow}
        onFetchToFromDate={handleFetchToFromDate} onClearDateRange={() => updateConfig({ fromDate: '', toDate: '' })}
        onImportCsvClick={() => fileRef.current?.click()} onClearCsv={clearCsvDataset}
        onExportCsv={handleExportCsv} onRun={handleRun} onCloseBacktest={handleCloseBacktest}
        onToggleChartOverlay={() => activeScript && setScriptEnabled(activeScript.id, !activeScript.enabled)}
      />

      {csvErr && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-bear/40 bg-bear/12 px-2.5 py-1 text-[10px] text-bear-bright">
          <span className="inline-flex items-center gap-1.5"><AlertCircle className="h-3 w-3" />{csvErr}</span>
          <button type="button" onClick={() => setCsvErr(null)} className="cursor-pointer"><X className="h-3 w-3" /></button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {subTab === 'settings' ? (
          <BacktestSettingsPanel
            config={config}
            loadedBars={loadedBars}
            dateCoverage={dateCoverage}
            connected={connected}
            isCsv={isCsv}
            loadingHistory={loadingHistory}
            onChange={updateConfig}
            onFetchToFromDate={handleFetchToFromDate}
            onReset={resetConfig}
          />
        ) : !report ? (
          <BacktestIdleState
            scriptName={activeScript?.name ?? null}
            scriptBuiltin={Boolean(activeScript?.builtin)}
            scriptEnabledOnChart={Boolean(activeScript?.enabled)}
            barCount={effectiveBars}
            loadedBarCount={loadedBars}
            dateRangeActive={dateCoverage.dateRangeActive}
            sourceLabel={isCsv ? csvDataset.name : `${symbol} · ${timeframe}`}
            isCsvSource={isCsv}
            config={config}
            onRun={handleRun}
            onEditScript={() => { if (activeScript) openScriptEditor(activeScript.id); }}
            onHideChartVisuals={() => activeScript && setScriptEnabled(activeScript.id, false)}
            onImportCsv={() => fileRef.current?.click()}
            onOpenSettings={() => setSubTab('settings')}
          />
        ) : report.error ? (
          <BacktestErrorState
            message={report.error}
            dateRangeActive={dateCoverage.dateRangeActive}
            canFetchToDate={dateCoverage.needsEarlierHistory && connected && !isCsv}
            onClearDateRange={() => updateConfig({ fromDate: '', toDate: '' })}
            onFetchToFromDate={handleFetchToFromDate}
            onImportCsv={() => fileRef.current?.click()}
            onOpenScriptEditor={() => setScriptModalOpen(true)}
          />
        ) : subTab === 'overview' ? (
          <BacktestOverviewView report={report} onJumpToTime={requestJumpToTime} />
        ) : (
          <BacktestTradesTable trades={report.trades} precision={spec.precision} onJumpToTime={requestJumpToTime} />
        )}
      </div>
    </div>
  );
}
