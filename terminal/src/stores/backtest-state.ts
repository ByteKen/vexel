import { create } from 'zustand';
import { getSymbolSpec } from '@/constants/symbols';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { runStrategyBacktest } from '@/lib/backtest/strategy-backtest-runner';
import {
  getMarketDataset, loadMoreMarketHistory, MAX_CACHED_BARS,
} from '@/lib/market/market-history-cache';
import { useReplayStore } from './replay-state';
import type { BacktestConfig, BacktestReport, CsvOhlcvDataset } from '@/lib/backtest/backtest.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { SavedScript } from '@/lib/script/script.types';

const CONFIG_STORAGE_KEY = 'tavi.backtest.config.v1';

function loadConfig(): BacktestConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_BACKTEST_CONFIG };
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BACKTEST_CONFIG };
    const parsed = JSON.parse(raw) as Partial<BacktestConfig>;
    return {
      initialCapital: typeof parsed.initialCapital === 'number' && parsed.initialCapital > 0 ? parsed.initialCapital : DEFAULT_BACKTEST_CONFIG.initialCapital,
      defaultLots: typeof parsed.defaultLots === 'number' && parsed.defaultLots > 0 ? parsed.defaultLots : DEFAULT_BACKTEST_CONFIG.defaultLots,
      sizingMode: parsed.sizingMode === 'units' ? 'units' : 'lots',
      spreadPips: typeof parsed.spreadPips === 'number' && parsed.spreadPips >= 0 ? parsed.spreadPips : DEFAULT_BACKTEST_CONFIG.spreadPips,
      commissionPerLot: typeof parsed.commissionPerLot === 'number' && parsed.commissionPerLot >= 0 ? parsed.commissionPerLot : DEFAULT_BACKTEST_CONFIG.commissionPerLot,
      slippagePips: typeof parsed.slippagePips === 'number' && parsed.slippagePips >= 0 ? parsed.slippagePips : DEFAULT_BACKTEST_CONFIG.slippagePips,
      fromDate: typeof parsed.fromDate === 'string' ? parsed.fromDate : '',
      toDate: typeof parsed.toDate === 'string' ? parsed.toDate : '',
      maxBars: typeof parsed.maxBars === 'number' && Number.isFinite(parsed.maxBars) && parsed.maxBars >= 50
        ? Math.round(parsed.maxBars)
        : null,
    };
  } catch {
    return { ...DEFAULT_BACKTEST_CONFIG };
  }
}

function saveConfig(cfg: BacktestConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

interface BacktestStore {
  config: BacktestConfig;
  dataSource: 'mt5' | 'csv';
  csvDataset: CsvOhlcvDataset | null;
  selectedScriptId: string | null;
  report: BacktestReport | null;
  loadingHistory: boolean;
  historyProgress: string | null;
  jumpTarget: { time: number; seq: number } | null;

  updateConfig: (patch: Partial<BacktestConfig>) => void;
  resetConfig: () => void;
  setSelectedScriptId: (id: string | null) => void;
  setDataSource: (src: 'mt5' | 'csv') => void;
  setCsvDataset: (ds: CsvOhlcvDataset) => void;
  clearCsvDataset: () => void;
  runBacktest: (params: {
    symbol: SymbolCode;
    timeframe: Timeframe;
    script: SavedScript;
    overrideCode?: string;
    mt5Bars?: readonly Bar[];
  }) => BacktestReport;
  clearReport: () => void;
  loadMoreHistory: (symbol: SymbolCode, timeframe: Timeframe, targetBars: number) => Promise<number>;
  loadHistoryUntilDate: (symbol: SymbolCode, timeframe: Timeframe, targetUnixSec: number) => Promise<number>;
  requestJumpToTime: (unixSec: number) => void;
}

const initialConfig = loadConfig();
useReplayStore.getState().updateConfig(initialConfig);

export const useBacktestStore = create<BacktestStore>((set, get) => ({
  config: initialConfig,
  dataSource: 'mt5',
  csvDataset: null,
  selectedScriptId: null,
  report: null,
  loadingHistory: false,
  historyProgress: null,
  jumpTarget: null,

  updateConfig: (patch) => {
    const next = { ...get().config, ...patch };
    saveConfig(next);
    useReplayStore.getState().updateConfig(next);
    set({ config: next });
  },

  resetConfig: () => {
    const fresh = { ...DEFAULT_BACKTEST_CONFIG };
    saveConfig(fresh);
    useReplayStore.getState().updateConfig(fresh);
    set({ config: fresh });
  },

  setSelectedScriptId: (selectedScriptId) => set({ selectedScriptId }),

  setDataSource: (dataSource) => set({ dataSource }),

  setCsvDataset: (csvDataset) => set({ csvDataset, dataSource: 'csv' }),

  clearCsvDataset: () => set({ csvDataset: null, dataSource: 'mt5' }),

  runBacktest: ({ symbol, timeframe, script, overrideCode, mt5Bars }) => {
    const { config, dataSource, csvDataset } = get();
    const useCsv = dataSource === 'csv' && csvDataset !== null && csvDataset.bars.length > 0;
    const bars = useCsv ? csvDataset.bars : (mt5Bars ?? getMarketDataset(symbol, timeframe).bars);
    const label = useCsv ? `CSV: ${csvDataset.name}` : `MT5 ${symbol} ${timeframe}`;
    const report = runStrategyBacktest({
      scriptId: script.id,
      scriptName: script.name,
      code: overrideCode ?? script.code,
      inputOverrides: script.inputOverrides,
      bars,
      symbol,
      timeframe,
      spec: getSymbolSpec(symbol),
      dataSourceLabel: label,
      config,
    });
    set({ report, selectedScriptId: script.id });
    return report;
  },

  clearReport: () => set({ report: null }),

  loadMoreHistory: async (symbol, timeframe, targetBars) => {
    if (get().loadingHistory) return getMarketDataset(symbol, timeframe).bars.length;
    const cap = Math.min(MAX_CACHED_BARS, Math.max(1500, targetBars));
    set({ loadingHistory: true, historyProgress: `Loading up to ${cap.toLocaleString()} bars…` });
    try {
      for (let page = 0; page < 14; page += 1) {
        const curLen = getMarketDataset(symbol, timeframe).bars.length;
        if (curLen >= cap) break;
        set({ historyProgress: `Loaded ${curLen.toLocaleString()} / ${cap.toLocaleString()} bars…` });
        const added = await loadMoreMarketHistory(symbol, timeframe, 1500);
        if (added <= 0) break;
      }
      return getMarketDataset(symbol, timeframe).bars.length;
    } finally {
      set({ loadingHistory: false, historyProgress: null });
    }
  },

  loadHistoryUntilDate: async (symbol, timeframe, targetUnixSec) => {
    if (get().loadingHistory) return getMarketDataset(symbol, timeframe).bars.length;
    set({ loadingHistory: true, historyProgress: 'Fetching history to From Date…' });
    try {
      for (let page = 0; page < 14; page += 1) {
        const bars = getMarketDataset(symbol, timeframe).bars;
        if (bars.length >= MAX_CACHED_BARS) break;
        const warmupIdx = Math.min(200, Math.max(0, bars.length - 1));
        if (bars.length > 0 && bars[warmupIdx].time <= targetUnixSec) break;
        const earliestLabel = bars.length > 0
          ? new Date(bars[0].time * 1000).toISOString().slice(0, 10)
          : '';
        set({ historyProgress: earliestLabel ? `${bars.length.toLocaleString()} bars (to ${earliestLabel})…` : 'Loading…' });
        const added = await loadMoreMarketHistory(symbol, timeframe, 1500);
        if (added <= 0) break;
      }
      return getMarketDataset(symbol, timeframe).bars.length;
    } finally {
      set({ loadingHistory: false, historyProgress: null });
    }
  },

  requestJumpToTime: (time) =>
    set((s) => ({ jumpTarget: { time, seq: (s.jumpTarget?.seq ?? 0) + 1 } })),
}));
