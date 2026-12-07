import { getSymbolSpec } from '@/constants/symbols';
import { mt5Client } from '@/lib/bridge/mt5-client';
import {
  buildMarketDataset,
  EMPTY_DATASET,
  mergeHistoricalBars,
  mergeTailBars,
} from './market-series-utils';
import { tickBus } from './tick-bus';
import { resampleBars, resolveFetchPlan } from './timeframe-utils';
import type { MarketDataset } from './market-series-utils';
import type { Bar, SymbolCode, Timeframe } from './market.types';

export const INITIAL_HISTORY_BARS = 1_500;
export const HISTORY_PAGE_BARS = 1_500;
export const MAX_CACHED_BARS = 20_000;
const EXHAUSTED_RETRY_MS = 12_000;

export interface DatasetUpdateMeta {
  reason: 'replace' | 'prepend' | 'clear';
  addedCount: number;
}

export type DatasetListener = (dataset: MarketDataset, meta: DatasetUpdateMeta) => void;

interface PageState {
  loading: boolean;
  exhaustedUntilMs: number;
}

const datasetCache = new Map<string, MarketDataset>();
const datasetListeners = new Map<string, Set<DatasetListener>>();
const pageStates = new Map<string, PageState>();

export function historyCacheKey(symbol: SymbolCode, tf: Timeframe): string {
  return `${symbol}:${tf}`;
}

function getPageState(key: string): PageState {
  let st = pageStates.get(key);
  if (!st) {
    st = { loading: false, exhaustedUntilMs: 0 };
    pageStates.set(key, st);
  }
  return st;
}

function notifyDataset(symbol: SymbolCode, tf: Timeframe, ds: MarketDataset, meta: DatasetUpdateMeta): void {
  const bucket = datasetListeners.get(historyCacheKey(symbol, tf));
  if (!bucket) return;
  for (const fn of bucket) fn(ds, meta);
}

export function getMarketDataset(symbol: SymbolCode, tf: Timeframe): MarketDataset {
  return datasetCache.get(historyCacheKey(symbol, tf)) ?? EMPTY_DATASET;
}

export function setMarketDataset(
  symbol: SymbolCode,
  tf: Timeframe,
  rawBars: Bar[],
  precision: number,
  preserveOlder = true,
): MarketDataset {
  const key = historyCacheKey(symbol, tf);
  const existing = preserveOlder ? datasetCache.get(key) : undefined;
  const combined = existing && existing.bars.length > 0
    ? mergeTailBars(existing.bars, rawBars, MAX_CACHED_BARS)
    : rawBars;
  const ds = buildMarketDataset(combined, precision);
  datasetCache.set(key, ds);
  notifyDataset(symbol, tf, ds, { reason: 'replace', addedCount: 0 });
  return ds;
}

export function subscribeMarketDataset(
  symbol: SymbolCode,
  tf: Timeframe,
  listener: DatasetListener,
): () => void {
  const key = historyCacheKey(symbol, tf);
  let bucket = datasetListeners.get(key);
  if (!bucket) {
    bucket = new Set();
    datasetListeners.set(key, bucket);
  }
  bucket.add(listener);
  return () => {
    bucket?.delete(listener);
    if (bucket && bucket.size === 0) datasetListeners.delete(key);
  };
}

export function clearMarketDatasets(): void {
  const keys = Array.from(datasetListeners.keys());
  datasetCache.clear();
  pageStates.clear();
  tickBus.clear();
  for (const key of keys) {
    const [sym, tf] = key.split(':') as [SymbolCode, Timeframe];
    notifyDataset(sym, tf, EMPTY_DATASET, { reason: 'clear', addedCount: 0 });
  }
}

export function canLoadMoreHistory(symbol: SymbolCode, tf: Timeframe, nowMs = Date.now()): boolean {
  if (!mt5Client.isNative()) return false;
  const key = historyCacheKey(symbol, tf);
  const ds = datasetCache.get(key);
  if (!ds || ds.bars.length === 0 || ds.bars.length >= MAX_CACHED_BARS) return false;
  const st = pageStates.get(key);
  if (st && (st.loading || nowMs < st.exhaustedUntilMs)) return false;
  return true;
}

/**
 * Lazily fetches the next older chunk of bars strictly prior to the earliest cached bar
 * (TradingView-style scroll-back and reusable cursor primitive for future backtest/replay).
 */
export async function loadMoreMarketHistory(
  symbol: SymbolCode,
  tf: Timeframe,
  pageSize = HISTORY_PAGE_BARS,
): Promise<number> {
  if (!canLoadMoreHistory(symbol, tf)) return 0;
  const key = historyCacheKey(symbol, tf);
  const current = datasetCache.get(key);
  if (!current || current.bars.length === 0) return 0;

  const st = getPageState(key);
  const beforeTime = current.bars[0].time;
  st.loading = true;
  try {
    const plan = resolveFetchPlan(tf);
    const reqCount = Math.min(10_000, Math.max(pageSize, pageSize * plan.ratio));
    const rawOlder = await mt5Client.fetchHistory(symbol, plan.wireTf, reqCount, beforeTime);
    const older = plan.isResampled ? resampleBars(rawOlder, tf) : rawOlder;
    const latest = datasetCache.get(key);
    // Abort silently if cache was cleared while request was in flight
    if (!latest || latest.bars.length === 0) return 0;

    const { bars: merged, addedCount } = mergeHistoricalBars(latest.bars, older, MAX_CACHED_BARS);
    if (addedCount === 0) {
      st.exhaustedUntilMs = Date.now() + EXHAUSTED_RETRY_MS;
      return 0;
    }
    const spec = getSymbolSpec(symbol);
    const nextDs = buildMarketDataset(merged, spec.precision);
    datasetCache.set(key, nextDs);
    if (rawOlder.length < Math.floor(reqCount * 0.25) || nextDs.bars.length >= MAX_CACHED_BARS) {
      st.exhaustedUntilMs = Date.now() + EXHAUSTED_RETRY_MS;
    }
    notifyDataset(symbol, tf, nextDs, { reason: 'prepend', addedCount });
    return addedCount;
  } catch {
    st.exhaustedUntilMs = Date.now() + EXHAUSTED_RETRY_MS;
    return 0;
  } finally {
    st.loading = false;
  }
}
