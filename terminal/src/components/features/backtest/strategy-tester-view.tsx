import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { tradesToCsv } from '@/lib/backtest/backtest-metrics';
import { parseCsvOhlcv } from '@/lib/backtest/csv-ohlcv-parser';
import { isStrategyCode } from '@/lib/backtest/strategy-backtest-runner';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { exportTextFile } from '@/lib/desktop-export';
import { MAX_DEEP_WAREHOUSE_BARS, useBacktestStore } from '@/stores/backtest-state';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import { useBacktestStressStore } from '@/stores/backtest-stress-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { BacktestErrorState, BacktestIdleState } from './backtest-empty-state';
import { BacktestLoadingSkeleton, BacktestStageTransition } from './backtest-loading-skeleton';
import { BacktestLoopPanel } from './backtest-loop-panel';
import { BacktestOverviewView } from './backtest-overview-view';
import { BacktestSettingsPanel } from './backtest-settings-panel';
import { BacktestStressView } from './backtest-stress-view';
import { BacktestToolbar } from './backtest-toolbar';
import { BacktestTradesTable } from './backtest-trades-table';
import { computeDateCoverage, resolveEffectiveBarCount } from './backtest-view-utils';
import type { BacktestSubTab } from './backtest-toolbar';

export function StrategyTesterView() {
  const { symbol, timeframe, connected, setScriptModalOpen } = useWorkspaceStore(useShallow((s) => ({
    symbol: s.symbol, timeframe: s.timeframe, connected: s.bridge.connected, setScriptModalOpen: s.setScriptModalOpen,
  })));
  const { scripts, selectScript, setScriptEnabled } = useScriptStore(useShallow((s) => ({
    scripts: s.scripts, selectScript: s.selectScript, setScriptEnabled: s.setScriptEnabled,
  })));
  const {
    config, dataSource, csvDataset, selectedScriptId, report, running,
    loadingHistory, historyProgress, historyNotice, warehouseKey, warehouseStats, warehouseBars,
  } = useBacktestStore(useShallow((s) => ({
    config: s.config, dataSource: s.dataSource, csvDataset: s.csvDataset,
    selectedScriptId: s.selectedScriptId, report: s.report, running: s.running,
    loadingHistory: s.loadingHistory, historyProgress: s.historyProgress, historyNotice: s.historyNotice,
    warehouseKey: s.warehouseKey, warehouseStats: s.warehouseStats, warehouseBars: s.warehouseBars,
  })));
  const stressPassPct = useBacktestStressStore((s) => s.activeResult?.passRatePct ?? null);
  const { loopRunning, loopAiActive, loopWinnerCount, focusLoopTabSeq, focusOverviewTabSeq } = useBacktestLoopStore(useShallow((s) => ({
    loopRunning: s.phase === 'running',
    loopAiActive: s.config.mode === 'ai_discovery' && (s.phase === 'running' || s.attempts.length > 0),
    loopWinnerCount: s.winners.length,
    focusLoopTabSeq: s.focusBacktestTabSeq,
    focusOverviewTabSeq: s.focusOverviewTabSeq,
  })));
  const {
    updateConfig, resetConfig, setSelectedScriptId, setCsvDataset, clearCsvDataset,
    hydrateWarehouse, runBacktest, clearReport, loadMoreHistory, loadHistoryUntilDate, clearHistoryNotice, requestJumpToTime,
  } = useBacktestStore.getState();

  const [subTab, setSubTab] = useState<BacktestSubTab>('overview');
  const [, setDatasetVersion] = useState(0);
  const [csvErr, setCsvErr] = useState<string | null>(null);
  const [justRanMs, setJustRanMs] = useState<number | null>(null);
  const [skeletonHold, setSkeletonHold] = useState(false);
  const [reportSeq, setReportSeq] = useState(0);
  const [lastRanCodeSig, setLastRanCodeSig] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const flashTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);

  const strategyScripts = useMemo(() => { const s = scripts.filter((x) => isStrategyCode(x.code)); return s.length > 0 ? s : scripts; }, [scripts]);
  const activeScript = useMemo(() => scripts.find((s) => s.id === selectedScriptId) ?? strategyScripts[0] ?? scripts[0] ?? null, [scripts, strategyScripts, selectedScriptId]);

  const spec = getSymbolSpec(symbol);
  const liveBars = getMarketDataset(symbol, timeframe).bars;
  const whMatch = warehouseKey === `${symbol}:${timeframe}`;
  const isCsv = dataSource === 'csv' && csvDataset !== null;
  const activeBars = isCsv ? csvDataset.bars : (whMatch && warehouseBars.length > liveBars.length ? warehouseBars : liveBars);
  const loadedBars = activeBars.length;
  const warehouseCount = whMatch ? (warehouseStats?.barCount ?? warehouseBars.length) : 0;

  const hasReport = report !== null;
  const codeSig = `${activeScript?.id ?? ''}|${activeScript?.code ?? ''}|${JSON.stringify(activeScript?.inputOverrides ?? {})}|${dataSource}|${csvDataset?.name ?? ''}`;
  const isStale = Boolean(hasReport && activeScript && (
    report.scriptId !== activeScript.id || report.symbol !== symbol || report.timeframe !== timeframe
    || JSON.stringify(report.config) !== JSON.stringify(config)
    || (lastRanCodeSig !== null && lastRanCodeSig !== codeSig)
  ));

  useEffect(() => {
    void hydrateWarehouse(symbol, timeframe);
    return subscribeMarketDataset(symbol, timeframe, () => setDatasetVersion((v) => v + 1));
  }, [symbol, timeframe, hydrateWarehouse]);
  useEffect(() => () => { if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current); if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current); }, []);
  useEffect(() => { setLastRanCodeSig(report ? codeSig : null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [report]);
  useEffect(() => { if (focusLoopTabSeq > 0) setSubTab('loop'); }, [focusLoopTabSeq]);
  useEffect(() => { if (focusOverviewTabSeq > 0) setSubTab('overview'); }, [focusOverviewTabSeq]);
  useEffect(() => { if (subTab === 'stress' && report && !report.error) void useBacktestStressStore.getState().evaluateReport(report); }, [subTab, report]);

  const dateCoverage = useMemo(() => computeDateCoverage(activeBars, config.fromDate, config.toDate), [activeBars, config.fromDate, config.toDate]);
  const effectiveBars = dateCoverage.dateRangeActive ? dateCoverage.matchedBars : resolveEffectiveBarCount(loadedBars, config.maxBars);

  const handleSelectBarWindow = (target: number | null) => {
    if (target === null) { updateConfig({ maxBars: null }); return; }
    const clamped = Math.max(50, Math.round(target));
    if (clamped <= loadedBars) { updateConfig({ maxBars: clamped === loadedBars ? null : clamped }); return; }
    if (isCsv || !connected) { updateConfig({ maxBars: null }); return; }
    const ceiling = isTauriRuntime() ? MAX_DEEP_WAREHOUSE_BARS : 20_000;
    const capped = Math.min(ceiling, clamped);
    if (!dateCoverage.dateRangeActive) updateConfig({ maxBars: capped });
    void loadMoreHistory(symbol, timeframe, capped).then((finalCount) => {
      if (!dateCoverage.dateRangeActive && finalCount < capped) updateConfig({ maxBars: null });
    });
  };

  const handleFetchToFromDate = () => {
    if (dateCoverage.fromTime === null || isCsv || !connected) return;
    void loadHistoryUntilDate(symbol, timeframe, dateCoverage.fromTime);
  };

  const handleRun = () => {
    if (!activeScript) return;
    if (!hasReport && !activeScript.enabled) setScriptEnabled(activeScript.id, true);
    setLastRanCodeSig(codeSig);
    if (subTab === 'settings') setSubTab('overview');
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    setSkeletonHold(true);
    holdTimerRef.current = window.setTimeout(() => setSkeletonHold(false), 240);
    void runBacktest({ symbol, timeframe, script: activeScript }).then((res) => {
      setReportSeq((n) => n + 1);
      setJustRanMs(res.durationMs);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => setJustRanMs(null), 1100);
    });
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
    setSkeletonHold(false);
    setJustRanMs(null);
    if (subTab === 'trades' || subTab === 'stress') setSubTab('overview');
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { setCsvErr(null); setCsvDataset(parseCsvOhlcv(await file.text(), file.name)); }
    catch (err) { setCsvErr(err instanceof Error ? err.message : 'Invalid CSV file'); }
  };

  const handleExportCsv = () => {
    if (!report || report.trades.length === 0) return;
    const csv = tradesToCsv(report.trades, report.symbol, spec.precision);
    void exportTextFile(csv, `tavi_backtest_${report.symbol}_${report.timeframe}.csv`, 'text/csv;charset=utf-8');
  };

  const openScriptEditor = (id: string) => { selectScript(id); setScriptModalOpen(true); };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-deep">
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" className="hidden" onChange={(e) => void handleCsvUpload(e)} />

      <BacktestToolbar
        scripts={strategyScripts} activeScript={activeScript} subTab={subTab} hasReport={hasReport}
        tradeCount={report?.trades.length ?? 0} stressPassPct={stressPassPct} loopWinnerCount={loopWinnerCount}
        loadedBars={loadedBars} warehouseBars={warehouseCount} effectiveBars={effectiveBars}
        maxBars={config.maxBars} dateCoverage={dateCoverage} dataSource={dataSource}
        csvName={csvDataset?.name ?? null} symbol={symbol} timeframe={timeframe} connected={connected}
        running={running} loadingHistory={loadingHistory} historyProgress={historyProgress}
        canExport={Boolean(report && report.trades.length > 0)} onChartVisible={Boolean(activeScript?.enabled)}
        loopRunning={loopRunning} loopAiActive={loopAiActive} isStale={isStale} justRanMs={justRanMs}
        onSelectScript={handleSelectScript} onEditScript={openScriptEditor}
        onSelectSubTab={setSubTab} onSelectBarWindow={handleSelectBarWindow}
        onFetchToFromDate={handleFetchToFromDate} onClearDateRange={() => updateConfig({ fromDate: '', toDate: '' })}
        onImportCsvClick={() => fileRef.current?.click()} onClearCsv={clearCsvDataset}
        onExportCsv={handleExportCsv} onRun={handleRun} onCloseBacktest={handleCloseBacktest}
        onToggleChartOverlay={() => activeScript && setScriptEnabled(activeScript.id, !activeScript.enabled)}
      />

      {(csvErr || historyNotice) && (
        <div className={csvErr
          ? 'flex shrink-0 items-center justify-between gap-2 border-b border-bear/40 bg-bear/12 px-2.5 py-1 text-[10px] text-bear-bright'
          : 'flex shrink-0 items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[10px] text-amber-200'}
        >
          <span className="inline-flex items-center gap-1.5"><AlertCircle className="h-3 w-3 shrink-0" />{csvErr ?? historyNotice}</span>
          <button type="button" onClick={() => { setCsvErr(null); clearHistoryNotice(); }} className="cursor-pointer"><X className="h-3 w-3" /></button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden">
        {subTab === 'loop' ? (
          <BacktestLoopPanel />
        ) : subTab === 'settings' ? (
          <BacktestSettingsPanel
            config={config} loadedBars={loadedBars} dateCoverage={dateCoverage}
            connected={connected} isCsv={isCsv} loadingHistory={loadingHistory}
            onChange={updateConfig} onFetchToFromDate={handleFetchToFromDate} onReset={resetConfig}
          />
        ) : (
          <BacktestStageTransition
            stageKey={running || skeletonHold ? 'bt-skeleton' : !report ? 'bt-idle' : report.error ? 'bt-error' : `bt-res-${subTab}-${reportSeq}`}
            fadeLift={Boolean(!running && !skeletonHold && report && !report.error)}
          >
            {running || skeletonHold ? (
              <BacktestLoadingSkeleton
                scriptName={activeScript?.name ?? null} symbol={symbol} timeframe={timeframe} barCount={effectiveBars}
              />
            ) : !report ? (
              <BacktestIdleState
                scriptName={activeScript?.name ?? null} scriptBuiltin={Boolean(activeScript?.builtin)}
                scriptEnabledOnChart={Boolean(activeScript?.enabled)} barCount={effectiveBars}
                loadedBarCount={loadedBars} dateRangeActive={dateCoverage.dateRangeActive}
                sourceLabel={isCsv ? csvDataset.name : `${symbol} · ${timeframe}`} isCsvSource={isCsv}
                config={config} onRun={handleRun}
                onEditScript={() => { if (activeScript) openScriptEditor(activeScript.id); }}
                onHideChartVisuals={() => activeScript && setScriptEnabled(activeScript.id, false)}
                onImportCsv={() => fileRef.current?.click()} onOpenSettings={() => setSubTab('settings')}
              />
            ) : report.error ? (
              <BacktestErrorState
                message={report.error} dateRangeActive={dateCoverage.dateRangeActive}
                canFetchToDate={dateCoverage.needsEarlierHistory && connected && !isCsv}
                onClearDateRange={() => updateConfig({ fromDate: '', toDate: '' })}
                onFetchToFromDate={handleFetchToFromDate} onImportCsv={() => fileRef.current?.click()}
                onOpenScriptEditor={() => setScriptModalOpen(true)}
              />
            ) : subTab === 'overview' ? (
              <BacktestOverviewView report={report} onJumpToTime={requestJumpToTime} />
            ) : subTab === 'stress' ? (
              <BacktestStressView report={report} />
            ) : (
              <BacktestTradesTable trades={report.trades} precision={spec.precision} onJumpToTime={requestJumpToTime} />
            )}
          </BacktestStageTransition>
        )}
      </div>
    </div>
  );
}
