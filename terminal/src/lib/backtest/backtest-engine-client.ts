import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { resampleBars, resolveFetchPlan } from '@/lib/market/timeframe-utils';
import {
  DEFAULT_PROP_FIRM_PRESETS,
  runJsFallbackPropMatch,
  runJsFallbackStressTest,
} from './backtest-stress-fallback';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type {
  BarWarehouseStats, PropFirmMatchSummary, PropFirmRule, StressTestRequest,
  StressTestResult, StressTradeInput,
} from './backtest-stress.types';

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export async function getWarehouseStats(symbol: SymbolCode, timeframe: Timeframe): Promise<BarWarehouseStats | null> {
  if (!isTauriRuntime()) return null;
  const plan = resolveFetchPlan(timeframe);
  try {
    const raw = await tauriInvoke<BarWarehouseStats>('backtest_warehouse_stats', {
      symbol,
      timeframe: plan.wireTf,
    });
    return {
      ...raw,
      timeframe,
      barCount: plan.isResampled ? Math.floor(raw.barCount / Math.max(1, plan.ratio)) : raw.barCount,
    };
  } catch {
    return null;
  }
}

export async function loadWarehouseBars(
  symbol: SymbolCode,
  timeframe: Timeframe,
  opts?: { fromTime?: number | null; toTime?: number | null; maxBars?: number | null },
): Promise<Bar[]> {
  if (!isTauriRuntime()) return [];
  const plan = resolveFetchPlan(timeframe);
  const rawMax = opts?.maxBars
    ? Math.min(400_000, opts.maxBars * (plan.isResampled ? Math.max(1, plan.ratio) : 1))
    : 250_000;
  try {
    const rawBars = await tauriInvoke<Bar[]>('backtest_load_warehouse_bars', {
      symbol,
      timeframe: plan.wireTf,
      fromTime: opts?.fromTime ?? null,
      toTime: opts?.toTime ?? null,
      maxBars: rawMax,
    });
    return plan.isResampled ? resampleBars(rawBars, timeframe) : rawBars;
  } catch {
    return [];
  }
}

export async function syncDeepMt5History(
  symbol: SymbolCode,
  timeframe: Timeframe,
  opts: { targetBars?: number; targetFromTime?: number | null },
  onProgress?: (stats: BarWarehouseStats) => void,
): Promise<BarWarehouseStats | null> {
  if (!isTauriRuntime()) return null;
  const plan = resolveFetchPlan(timeframe);
  const wireTarget = Math.min(200_000, Math.max(1_500, (opts.targetBars ?? 50_000) * (plan.isResampled ? Math.max(1, plan.ratio) : 1)));
  let unlisten: (() => void) | null = null;
  try {
    if (onProgress) {
      const { listen } = await import('@tauri-apps/api/event');
      unlisten = await listen<BarWarehouseStats>('tavi://backtest-sync-progress', (ev) => {
        const p = ev.payload;
        if (!p || p.symbol.toUpperCase() !== symbol.toUpperCase()) return;
        onProgress({
          ...p,
          timeframe,
          barCount: plan.isResampled ? Math.floor(p.barCount / Math.max(1, plan.ratio)) : p.barCount,
        });
      });
    }
    const finalStats = await tauriInvoke<BarWarehouseStats>('backtest_sync_mt5_history', {
      symbol,
      timeframe,
      wireTimeframe: plan.wireTf,
      targetBars: wireTarget,
      targetFromTime: opts.targetFromTime ?? null,
    });
    return {
      ...finalStats,
      timeframe,
      barCount: plan.isResampled ? Math.floor(finalStats.barCount / Math.max(1, plan.ratio)) : finalStats.barCount,
    };
  } finally {
    unlisten?.();
  }
}

export async function saveWarehouseBars(symbol: SymbolCode, timeframe: Timeframe, bars: readonly Bar[]): Promise<void> {
  if (!isTauriRuntime() || bars.length === 0) return;
  const plan = resolveFetchPlan(timeframe);
  if (plan.isResampled) return;
  try {
    await tauriInvoke('backtest_save_warehouse_bars', { symbol, timeframe: plan.wireTf, bars });
  } catch {
    // Non-critical cache mirror
  }
}

export async function getPropFirmPresets(): Promise<PropFirmRule[]> {
  if (!isTauriRuntime()) return [...DEFAULT_PROP_FIRM_PRESETS];
  try {
    return await tauriInvoke<PropFirmRule[]>('backtest_prop_firm_presets');
  } catch {
    return [...DEFAULT_PROP_FIRM_PRESETS];
  }
}

export async function runStressTest(request: StressTestRequest): Promise<StressTestResult> {
  if (!isTauriRuntime()) return runJsFallbackStressTest(request);
  try {
    const res = await tauriInvoke<Omit<StressTestResult, 'engine'>>('backtest_run_stress_test', { request });
    return { ...res, engine: 'rust' };
  } catch (err) {
    // Only fall back when command is absent (e.g. older dev binary before reload); surface domain errors cleanly
    const msg = err instanceof Error ? err.message : String(err);
    if (/unknown command|not found/i.test(msg)) return runJsFallbackStressTest(request);
    throw err;
  }
}

export async function matchPropFirms(
  trades: StressTradeInput[],
  initialCapital: number,
  simulations = 1_000,
  seed = 2026_0701,
): Promise<PropFirmMatchSummary> {
  if (!isTauriRuntime()) return runJsFallbackPropMatch(trades, initialCapital, simulations, seed);
  try {
    const res = await tauriInvoke<Omit<PropFirmMatchSummary, 'engine'>>('backtest_match_prop_firms', {
      trades,
      initialCapital,
      simulations,
      seed,
    });
    return { ...res, engine: 'rust' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/unknown command|not found/i.test(msg)) return runJsFallbackPropMatch(trades, initialCapital, simulations, seed);
    throw err;
  }
}
