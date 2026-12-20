import { getSymbolSpec } from '@/constants/symbols';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { getMarketDataset, MAX_CACHED_BARS, setMarketDataset } from '@/lib/market/market-history-cache';
import { mergeHistoricalBars, timeframeSeconds } from '@/lib/market/market-series-utils';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';

interface FetchGuard {
  loading: boolean;
  lastTailFetchMs: number;
  oldestExhaustedAtMs: number;
  oldestAttemptedSec: number | null;
}

const TAIL_REFRESH_MS = 30_000;
const RETRY_COOLDOWN_MS = 15_000;
const MAX_FETCH_COUNT = 5_000;
const guards = new Map<string, FetchGuard>();

function getGuard(key: string): FetchGuard {
  let g = guards.get(key);
  if (!g) {
    g = { loading: false, lastTailFetchMs: 0, oldestExhaustedAtMs: 0, oldestAttemptedSec: null };
    guards.set(key, g);
  }
  return g;
}

/**
 * Synchronously returns cached lower-timeframe intrabars for accurate Volume Profile calculation
 * and lazily fetches missing history or fresh tail candles from MT5 in the background.
 */
export function ensureVpIntrabarBars(
  symbol: SymbolCode,
  intraTf: Timeframe,
  loT: number,
  hiExclusive: number,
  chartStepSec: number,
  onReady?: () => void,
): readonly Bar[] | undefined {
  const cached = getMarketDataset(symbol, intraTf).bars;
  const first = cached[0];
  const last = cached[cached.length - 1];
  const coversStart = Boolean(first && first.time <= loT + chartStepSec);
  const coversEnd = Boolean(last && last.time >= hiExclusive - chartStepSec * 2);

  if (!mt5Client.isNative() || !useWorkspaceStore.getState().bridge.connected) {
    return cached.length > 0 ? cached : undefined;
  }

  const key = `${symbol}:${intraTf}`;
  const g = getGuard(key);
  const now = Date.now();
  const intraStep = Math.max(60, timeframeSeconds(intraTf));

  const needTail = !coversEnd && now - g.lastTailFetchMs >= TAIL_REFRESH_MS;
  const needOlder =
    !coversStart &&
    cached.length < MAX_CACHED_BARS &&
    (g.oldestAttemptedSec === null || loT < g.oldestAttemptedSec - chartStepSec || now - g.oldestExhaustedAtMs >= RETRY_COOLDOWN_MS);

  if (!g.loading && (cached.length === 0 || needTail || needOlder)) {
    g.loading = true;
    const spec = getSymbolSpec(symbol);
    const run = async () => {
      try {
        if (cached.length === 0 || needTail) {
          const spanBars = Math.ceil(Math.max(chartStepSec * 20, hiExclusive - loT) / intraStep) + 200;
          const count = Math.min(MAX_FETCH_COUNT, Math.max(600, spanBars));
          const fresh = await mt5Client.fetchHistory(symbol, intraTf, count);
          g.lastTailFetchMs = Date.now();
          if (fresh.length > 0) {
            setMarketDataset(symbol, intraTf, fresh, spec.precision, true);
            onReady?.();
          }
        } else if (needOlder && first) {
          const spanBars = Math.ceil(Math.max(chartStepSec * 10, first.time - loT) / intraStep) + 120;
          const count = Math.min(MAX_FETCH_COUNT, Math.max(600, spanBars));
          g.oldestAttemptedSec = loT;
          const older = await mt5Client.fetchHistory(symbol, intraTf, count, first.time);
          const merged = mergeHistoricalBars(older, getMarketDataset(symbol, intraTf).bars, MAX_CACHED_BARS);
          if (merged.addedCount > 0) {
            setMarketDataset(symbol, intraTf, merged.bars, spec.precision, false);
            onReady?.();
          } else {
            g.oldestExhaustedAtMs = Date.now();
          }
        }
      } catch {
        g.oldestExhaustedAtMs = Date.now();
      } finally {
        g.loading = false;
      }
    };
    void run();
  }

  return cached.length > 0 ? cached : undefined;
}
