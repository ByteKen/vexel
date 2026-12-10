import { useEffect, useRef } from 'react';
import { getSymbolSpec } from '@/constants/symbols';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import { loadPersistedRiskGuards } from '@/lib/persistence/risk-guards-storage';
import { recordBrokerTickTime } from '@/lib/market/chart-time-utils';
import {
  clearMarketDatasets,
  getMarketDataset,
  INITIAL_HISTORY_BARS,
  loadMoreMarketHistory,
  setMarketDataset,
  subscribeMarketDataset,
} from '@/lib/market/market-history-cache';
import { barTimeMatchesTimeframe, timeframeSeconds, upsertLiveBar } from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { mergeLiveTickIntoResampledBar, resampleBars, resolveFetchPlan } from '@/lib/market/timeframe-utils';
import { ingestBrokerSymbolsCatalog } from '@/stores/broker-symbols-state';
import { useWatchlistStore } from '@/stores/watchlist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export { clearMarketDatasets, getMarketDataset, loadMoreMarketHistory, subscribeMarketDataset };

const EMPTY_BAR = { time: 0, open: 0, high: 0, low: 0, close: 0, volume: 0 };

export function useMarketStream(activeSymbol: SymbolCode, activeTimeframe: Timeframe): void {
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const watchlistSymbols = useWatchlistStore((s) => s.symbols);
  const watchlistKey = watchlistSymbols.join(',');
  const activeTfRef = useRef<Timeframe>(activeTimeframe);
  const syncedTfRef = useRef<Timeframe | null>(null);
  activeTfRef.current = activeTimeframe;

  // Native Tauri MT5 bridge event stream & telemetry sync
  useEffect(() => {
    if (!mt5Client.isNative()) return;
    let disposed = false;
    let unsub = () => {};

    const syncTelemetry = () => {
      void mt5Client.getTelemetry().then((status) => {
        if (status && !disposed) useWorkspaceStore.getState().setBridgeTelemetry(status);
      });
    };

    syncTelemetry();
    const savedGuards = loadPersistedRiskGuards();
    if (savedGuards) {
      useWorkspaceStore.getState().updateRiskGuards(savedGuards);
      void mt5Client.updateRiskGuards(savedGuards).catch(() => {});
    } else {
      void mt5Client.getRiskGuards().then((g) => { if (g && !disposed) useWorkspaceStore.getState().updateRiskGuards(g); });
    }

    void mt5Client
      .subscribeEvents({
        onTick: (ev) => {
          if (ev.timestampMs > 0) recordBrokerTickTime(ev.timestampMs, Date.now(), ev.symbol);
          const code = ev.symbol as SymbolCode;
          const spec = getSymbolSpec(code);
          const tf = activeTfRef.current;
          const plan = resolveFetchPlan(tf);
          const stepSec = timeframeSeconds(plan.nativeTf);
          const mid = Number(((ev.bid + ev.ask) / 2).toFixed(spec.precision));

          const ds = getMarketDataset(code, tf);
          const lastExisting = ds.bars.length > 0 ? ds.bars[ds.bars.length - 1] : null;
          const exactBarMatch =
            syncedTfRef.current === tf &&
            lastExisting !== null &&
            barTimeMatchesTimeframe(ev.bar.time, stepSec, plan.isResampled ? 0 : lastExisting.time, ev.timestampMs);

          let outBar = EMPTY_BAR;
          const openDay =
            ds.openDayPrice ||
            getMarketDataset(code, '15m').openDayPrice ||
            lastExisting?.open ||
            mid;

          let finalBar = outBar;
          if (lastExisting) {
            // Update active TF bar strictly when aligned; aggregate live base ticks for custom intervals
            finalBar = exactBarMatch
              ? (plan.isResampled ? mergeLiveTickIntoResampledBar(lastExisting, ev.bar, ev.bid, tf) : ev.bar)
              : { ...lastExisting, high: Math.max(lastExisting.high, ev.bid), low: Math.min(lastExisting.low, ev.bid), close: ev.bid };
            upsertLiveBar(ds.bars, finalBar);
          }

          tickBus.publish({
            symbol: code, bid: ev.bid, ask: ev.ask, mid, spreadPips: ev.spreadPips, timestampMs: ev.timestampMs,
            bar: finalBar, change: mid - openDay, changePct: openDay > 0 ? ((mid - openDay) / openDay) * 100 : 0, ema21: mid, vwap: mid,
          });
        },
        onAccount: (acct) => useWorkspaceStore.getState().syncLiveAccount(acct.balance, acct.equity),
        onPositions: (rows) => useWorkspaceStore.getState().syncLivePositions(rows),
        onOrders: (rows) => useWorkspaceStore.getState().syncLiveOrders(rows),
        onDeals: (rows) => useWorkspaceStore.getState().syncLiveDeals(rows),
        onSymbols: ingestBrokerSymbolsCatalog,
        onLog: (ev) => useWorkspaceStore.getState().appendBridgeLog(ev.level, ev.message, ev.rttMs),
        onStatus: (isUp) => {
          syncTelemetry();
          if (isUp) { void useWorkspaceStore.getState().requestMt5DealsSync(90); void mt5Client.getSymbols(false).then(ingestBrokerSymbolsCatalog).catch(() => {}); }
        },
      })
      .then((fn) => {
        if (disposed) fn();
        else unsub = fn;
      });

    const poll = window.setInterval(syncTelemetry, 2000);
    return () => {
      disposed = true;
      window.clearInterval(poll);
      unsub();
    };
  }, []);

  // Fetch real MT5 pending orders, deal history & raw symbol catalog once per connect
  useEffect(() => {
    if (!mt5Client.isNative() || !connected) return;
    void useWorkspaceStore.getState().requestMt5DealsSync(90);
    void mt5Client.getSymbols(false).then(ingestBrokerSymbolsCatalog).catch(() => {});
  }, [connected]);

  // Fetch real MT5 CopyRates history whenever connected or symbol/timeframe changes
  useEffect(() => {
    if (!mt5Client.isNative() || !connected) return;
    let cancelled = false;
    const allCodes = Array.from(new Set([activeSymbol, ...watchlistKey.split(',').filter(Boolean)]));

    const plan = resolveFetchPlan(activeTimeframe);
    const reqCount = Math.min(10_000, Math.max(INITIAL_HISTORY_BARS, INITIAL_HISTORY_BARS * plan.ratio));

    syncedTfRef.current = null;
    void mt5Client
      .subscribeStream(allCodes, plan.wireTf)
      .then(() => {
        if (!cancelled) syncedTfRef.current = activeTimeframe;
      })
      .catch(() => {});

    // Queue secondary 15m watchlist sparklines after active chart loads (max 2 concurrent)
    const prefetchWatchlist = () => {
      const queue = allCodes.filter(
        (code) => !(code === activeSymbol && activeTimeframe === '15m') && getMarketDataset(code, '15m').bars.length === 0,
      );
      if (queue.length === 0 || cancelled) return;
      let cursor = 0;
      const runWorker = async () => {
        while (!cancelled && cursor < queue.length) {
          const code = queue[cursor++];
          const spec = getSymbolSpec(code);
          try {
            const bars = await mt5Client.fetchHistory(code, '15m', 48);
            if (!cancelled && bars.length > 0) setMarketDataset(code, '15m', bars, spec.precision, false);
          } catch { /* non-fatal background sparkline miss */ }
        }
      };
      const workers = Math.min(2, queue.length);
      for (let i = 0; i < workers; i += 1) void runWorker();
    };

    void mt5Client
      .fetchHistory(activeSymbol, plan.wireTf, reqCount)
      .then((rawBars) => {
        if (cancelled) return;
        const bars = plan.isResampled ? resampleBars(rawBars, activeTimeframe) : rawBars;
        const spec = getSymbolSpec(activeSymbol);
        const ds = setMarketDataset(activeSymbol, activeTimeframe, bars, spec.precision, true);

        const last = ds.bars[ds.bars.length - 1];
        if (last) {
          const prev = tickBus.getLatest(activeSymbol);
          const bid = prev?.bid ?? last.close;
          const ask = prev?.ask ?? last.close;
          const mid = Number(((bid + ask) / 2).toFixed(spec.precision));
          const openDay = ds.openDayPrice || last.open || mid;
          tickBus.publish({
            symbol: activeSymbol, bid, ask, mid,
            spreadPips: prev?.spreadPips ?? 0, timestampMs: prev?.timestampMs ?? last.time * 1000,
            bar: last, change: mid - openDay, changePct: openDay > 0 ? ((mid - openDay) / openDay) * 100 : 0,
            ema21: ds.ema21[ds.ema21.length - 1]?.value ?? last.close,
            vwap: ds.vwap[ds.vwap.length - 1]?.value ?? last.close,
          }, true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          useWorkspaceStore
            .getState()
            .appendBridgeLog('WARN', `History load failed (${activeSymbol} ${activeTimeframe}): ${extractErrorMessage(err)}`);
        }
      })
      .finally(prefetchWatchlist);

    return () => {
      cancelled = true;
    };
  }, [connected, activeSymbol, activeTimeframe, watchlistKey]);
}
