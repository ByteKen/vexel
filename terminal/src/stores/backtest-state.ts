import { create } from 'zustand';
import { getSymbolSpec } from '@/constants/symbols';
import {
  getWarehouseStats,
  loadWarehouseBars,
  syncDeepMt5History,
} from '@/lib/backtest/backtest-engine-client';
import { runStrategyBacktestAsync } from '@/lib/backtest/backtest-worker-client';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import {
  getMarketDataset, loadMoreMarketHistory, MAX_CACHED_BARS,
} from '@/lib/market/market-history-cache';
import { useBacktestStressStore } from './backtest-stress-state';
import { useReplayStore } from './replay-state';
import type { BarWarehouseStats } from '@/lib/backtest/backtest-stress.types';
import type { BacktestConfig, BacktestReport, CsvOhlcvDataset } from '@/lib/backtest/backtest.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { SavedScript } from '@/lib/script/script.types';

const CONFIG_STORAGE_KEY = 'tavi.backtest.config.v1';
export const MAX_DEEP_WAREHOUSE_BARS = 200_000;

function loadConfig(): BacktestConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_BACKTEST_CONFIG };
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BACKTEST_CONFIG };
    const parsed = JSON.parse(raw) as Partial<BacktestConfig>;
    return {
      initialCapital: typeof parsed.initialCapital === 'number' && parsed.initialCapital > 0 ? parsed.initialCapital : DEFAULT_BACKTEST_CONFIG.initialCapital,
      defaultLots: typeof parsed.defaultLots === 'number' && parsed.defaultLots > 0 ? parsed.defaultLots : DEFAULT_BACKTEST_CONFIG.defaultLots,
      riskPct: typeof parsed.riskPct === 'number' && parsed.riskPct > 0 && parsed.riskPct <= 20 ? parsed.riskPct : DEFAULT_BACKTEST_CONFIG.riskPct,
      sizingMode: parsed.sizingMode === 'units' || parsed.sizingMode === 'risk' ? parsed.sizingMode : 'lots',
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
  try { window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}

const seriesKey = (symbol: SymbolCode, timeframe: Timeframe) => `${symbol}:${timeframe}`;

interface BacktestStore {
  config: BacktestConfig;
  dataSource: 'mt5' | 'csv';
  csvDataset: CsvOhlcvDataset | null;
  selectedScriptId: string | null;
  report: BacktestReport | null;
  running: boolean;
  loadingHistory: boolean;
  historyProgress: string | null;
  historyNotice: string | null;
  warehouseKey: string | null;
  warehouseStats: BarWarehouseStats | null;
  warehouseBars: Bar[];
  jumpTarget: { time: number; seq: number } | null;

  updateConfig: (patch: Partial<BacktestConfig>) => void;
  resetConfig: () => void;
  setSelectedScriptId: (id: string | null) => void;
  setDataSource: (src: 'mt5' | 'csv') => void;
  setCsvDataset: (ds: CsvOhlcvDataset) => void;
  clearCsvDataset: () => void;
  hydrateWarehouse: (symbol: SymbolCode, timeframe: Timeframe) => Promise<void>;
  runBacktest: (params: {
    symbol: SymbolCode;
    timeframe: Timeframe;
    script: SavedScript;
    overrideCode?: string;
    mt5Bars?: readonly Bar[];
  }) => Promise<BacktestReport>;
  clearReport: () => void;
  loadMoreHistory: (symbol: SymbolCode, timeframe: Timeframe, targetBars: number) => Promise<number>;
  loadHistoryUntilDate: (symbol: SymbolCode, timeframe: Timeframe, targetUnixSec: number) => Promise<number>;
  clearHistoryNotice: () => void;
  requestJumpToTime: (unixSec: number) => void;
}

const initialConfig = loadConfig();
useReplayStore.getState().updateConfig(initialConfig);
let backtestRunSeq = 0;

export const useBacktestStore = create<BacktestStore>((set, get) => ({
  config: initialConfig,
  dataSource: 'mt5',
  csvDataset: null,
  selectedScriptId: null,
  report: null,
  running: false,
  loadingHistory: false,
  historyProgress: null,
  historyNotice: null,
  warehouseKey: null,
  warehouseStats: null,
  warehouseBars: [],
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

  clearHistoryNotice: () => set({ historyNotice: null }),

  hydrateWarehouse: async (symbol, timeframe) => {
    const key = seriesKey(symbol, timeframe);
    if (get().warehouseKey !== key) set({ historyNotice: null });
    if (!isTauriRuntime()) {
      if (get().warehouseKey !== key) set({ warehouseKey: key, warehouseStats: null, warehouseBars: [] });
      return;
    }
    const stats = await getWarehouseStats(symbol, timeframe);
    const liveLen = getMarketDataset(symbol, timeframe).bars.length;
    if (!stats || stats.barCount === 0) {
      set({ warehouseKey: key, warehouseStats: stats, warehouseBars: [] });
      return;
    }
    const cur = get();
    const shouldLoad = stats.barCount > liveLen && (cur.warehouseKey !== key || cur.warehouseBars.length < stats.barCount);
    if (shouldLoad) {
      const bars = await loadWarehouseBars(symbol, timeframe, { maxBars: MAX_DEEP_WAREHOUSE_BARS });
      set({ warehouseKey: key, warehouseStats: stats, warehouseBars: bars });
    } else {
      set({ warehouseKey: key, warehouseStats: stats, warehouseBars: cur.warehouseKey === key ? cur.warehouseBars : [] });
    }
  },

  runBacktest: async ({ symbol, timeframe, script, overrideCode, mt5Bars }) => {
    const seq = ++backtestRunSeq;
    const { config, dataSource, csvDataset, warehouseKey, warehouseBars } = get();
    const useCsv = dataSource === 'csv' && csvDataset !== null && csvDataset.bars.length > 0;
    const liveBars = mt5Bars ?? getMarketDataset(symbol, timeframe).bars;
    const useWarehouse = !useCsv && warehouseKey === seriesKey(symbol, timeframe) && warehouseBars.length > liveBars.length;
    const bars = useCsv ? csvDataset.bars : useWarehouse ? warehouseBars : liveBars;
    const label = useCsv ? `CSV: ${csvDataset.name}` : useWarehouse ? `SQLite ${symbol} ${timeframe}` : `MT5 ${symbol} ${timeframe}`;

    set({ running: true, selectedScriptId: script.id });
    const report = await runStrategyBacktestAsync({
      scriptId: script.id, scriptName: script.name, code: overrideCode ?? script.code,
      inputOverrides: script.inputOverrides, bars, symbol, timeframe,
      spec: getSymbolSpec(symbol), dataSourceLabel: label, config,
    });
    if (seq === backtestRunSeq) set({ report, running: false, selectedScriptId: script.id });
    return report;
  },

  clearReport: () => {
    backtestRunSeq += 1;
    useBacktestStressStore.getState().clear();
    set({ report: null, running: false });
  },

  loadMoreHistory: async (symbol, timeframe, targetBars) => {
    if (get().loadingHistory) return getMarketDataset(symbol, timeframe).bars.length;
    const key = seriesKey(symbol, timeframe);
    const useDeepRust = isTauriRuntime() && targetBars > MAX_CACHED_BARS;
    const cap = Math.min(useDeepRust ? MAX_DEEP_WAREHOUSE_BARS : MAX_CACHED_BARS, Math.max(1500, targetBars));
    set({ loadingHistory: true, historyProgress: `Syncing up to ${cap.toLocaleString()} bars…`, historyNotice: null });
    let finalCount = 0;
    try {
      if (useDeepRust) {
        const stats = await syncDeepMt5History(symbol, timeframe, { targetBars: cap }, (prog) => {
          set({ historyProgress: `SQLite ${prog.barCount.toLocaleString()} / ${cap.toLocaleString()}…` });
        });
        const bars = await loadWarehouseBars(symbol, timeframe, { maxBars: MAX_DEEP_WAREHOUSE_BARS });
        set({ warehouseKey: key, warehouseStats: stats, warehouseBars: bars });
        finalCount = bars.length;
      } else {
        for (let page = 0; page < 14; page += 1) {
          const curLen = getMarketDataset(symbol, timeframe).bars.length;
          if (curLen >= cap) break;
          set({ historyProgress: `Loaded ${curLen.toLocaleString()} / ${cap.toLocaleString()} bars…` });
          const added = await loadMoreMarketHistory(symbol, timeframe, 1500);
          if (added <= 0) break;
        }
        const stats = await getWarehouseStats(symbol, timeframe);
        if (stats) set({ warehouseKey: key, warehouseStats: stats });
        finalCount = getMarketDataset(symbol, timeframe).bars.length;
      }
      if (finalCount < cap) {
        set({ historyNotice: `MT5 returned max ${finalCount.toLocaleString()} ${symbol} ${timeframe} bars. Set MT5 Tools → Options → Charts → Max bars to Unlimited, or import CSV for deeper history.` });
      }
      return finalCount;
    } finally {
      set({ loadingHistory: false, historyProgress: null });
    }
  },

  loadHistoryUntilDate: async (symbol, timeframe, targetUnixSec) => {
    if (get().loadingHistory) return getMarketDataset(symbol, timeframe).bars.length;
    const key = seriesKey(symbol, timeframe);
    set({ loadingHistory: true, historyProgress: 'Fetching history to From Date…' });
    try {
      if (isTauriRuntime()) {
        const stats = await syncDeepMt5History(symbol, timeframe, { targetBars: MAX_DEEP_WAREHOUSE_BARS, targetFromTime: targetUnixSec }, (prog) => {
          const d = prog.earliestTime ? new Date(prog.earliestTime * 1000).toISOString().slice(0, 10) : '';
          set({ historyProgress: d ? `SQLite ${prog.barCount.toLocaleString()} (to ${d})…` : 'Syncing…' });
        });
        const bars = await loadWarehouseBars(symbol, timeframe, { maxBars: MAX_DEEP_WAREHOUSE_BARS });
        set({ warehouseKey: key, warehouseStats: stats, warehouseBars: bars });
        return bars.length;
      }
      for (let page = 0; page < 14; page += 1) {
        const bars = getMarketDataset(symbol, timeframe).bars;
        if (bars.length >= MAX_CACHED_BARS) break;
        const warmupIdx = Math.min(200, Math.max(0, bars.length - 1));
        if (bars.length > 0 && bars[warmupIdx].time <= targetUnixSec) break;
        const earliestLabel = bars.length > 0 ? new Date(bars[0].time * 1000).toISOString().slice(0, 10) : '';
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
