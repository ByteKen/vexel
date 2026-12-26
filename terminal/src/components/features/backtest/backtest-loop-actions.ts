import { getMarketDataset } from '@/hooks/use-market-stream';
import { sliceBarsForBacktestConfig } from '@/lib/backtest/backtest-metrics';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import { useBacktestStore } from '@/stores/backtest-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { LoopAttemptRecord } from '@/lib/backtest/backtest-loop.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';

function resolveRawBacktestBars(symbol: SymbolCode, timeframe: Timeframe): readonly Bar[] {
  const bt = useBacktestStore.getState();
  const liveBars = getMarketDataset(symbol, timeframe).bars;
  if (bt.dataSource === 'csv' && bt.csvDataset) return bt.csvDataset.bars;
  const whMatch = bt.warehouseKey === `${symbol}:${timeframe}`;
  return whMatch && bt.warehouseBars.length > liveBars.length ? bt.warehouseBars : liveBars;
}

/** Returns the exact candle slice the Backtest toolbar is configured to evaluate. */
export function resolveLoopBars(symbol: SymbolCode, timeframe: Timeframe): readonly Bar[] {
  const bt = useBacktestStore.getState();
  return sliceBarsForBacktestConfig(resolveRawBacktestBars(symbol, timeframe), bt.config);
}

function syncBarWindowToLoopRun(symbol: SymbolCode, timeframe: Timeframe): void {
  const loopBars = useBacktestLoopStore.getState().runBarCount;
  const bt = useBacktestStore.getState();
  if (loopBars <= 0 || bt.config.fromDate.trim() || bt.config.toDate.trim()) return;
  const rawLen = resolveRawBacktestBars(symbol, timeframe).length;
  const currentEffective = sliceBarsForBacktestConfig(resolveRawBacktestBars(symbol, timeframe), bt.config).length;
  if (currentEffective !== loopBars) {
    bt.updateConfig({ maxBars: loopBars >= rawLen ? null : loopBars });
  }
}

function persistWinnerScript(w: LoopAttemptRecord, enableOnChart: boolean) {
  const store = useScriptStore.getState();
  const label = w.variantLabel !== 'Default' ? `${w.name} (${w.variantLabel})` : w.name;
  store.importScript(label, w.code);
  const created = useScriptStore.getState().scripts[0];
  if (Object.keys(w.inputOverrides).length > 0) {
    useScriptStore.getState().setInputOverridesBatch(created.id, w.inputOverrides);
  }
  if (!enableOnChart) {
    useScriptStore.getState().setScriptEnabled(created.id, false);
  }
  return useScriptStore.getState().scripts.find((s) => s.id === created.id) ?? created;
}

export function addLoopWinnerToChart(w: LoopAttemptRecord, symbol: SymbolCode, timeframe: Timeframe): void {
  syncBarWindowToLoopRun(symbol, timeframe);
  const saved = persistWinnerScript(w, true);
  useBacktestStore.getState().setSelectedScriptId(saved.id);
  void useBacktestStore.getState().runBacktest({ symbol, timeframe, script: saved });
}

export function openLoopWinnerReport(w: LoopAttemptRecord, symbol: SymbolCode, timeframe: Timeframe): void {
  syncBarWindowToLoopRun(symbol, timeframe);
  const saved = persistWinnerScript(w, true);
  useBacktestStore.getState().setSelectedScriptId(saved.id);
  useWorkspaceStore.getState().setBlotterTab('backtest');
  useBacktestLoopStore.getState().requestBacktestOverviewTab();
  void useBacktestStore.getState().runBacktest({ symbol, timeframe, script: saved });
}

export function inspectLoopWinnerCode(w: LoopAttemptRecord): void {
  const saved = persistWinnerScript(w, false);
  useScriptStore.getState().selectScript(saved.id);
  useWorkspaceStore.getState().setScriptModalOpen(true);
}
