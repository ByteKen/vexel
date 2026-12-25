import { useEffect, useRef } from 'react';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { getBrokerOffsetSec, subscribeBrokerOffset } from '@/lib/market/chart-time-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useSessionOverlayStore } from '@/stores/session-overlay-state';
import { SessionOverlayPrimitive } from './primitives/session-overlay-primitive';
import type { ISeriesApi } from 'lightweight-charts';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

/** Attaches Tavi's native Session Killzones & Key Levels primitive to the candlestick series. */
export function useChartSessionOverlay(
  candleSeries: ISeriesApi<'Candlestick'> | null,
  symbol: SymbolCode,
  timeframe: Timeframe,
  precision: number,
): void {
  const config = useSessionOverlayStore((s) => s.config);
  const replayCursor = useReplayStore((s) => s.cursorIndex);
  const replayActive = useReplayStore((s) => s.status === 'active');
  const primRef = useRef<SessionOverlayPrimitive | null>(null);
  const keyRef = useRef({ symbol, timeframe });
  keyRef.current = { symbol, timeframe };

  useEffect(() => {
    if (!candleSeries) return;
    const prim = new SessionOverlayPrimitive({
      config: useSessionOverlayStore.getState().config,
      brokerOffsetSec: getBrokerOffsetSec() ?? 0,
      stepSec: timeframeSeconds(keyRef.current.timeframe),
      precision,
      getBars: () => getEffectiveChartBars(
        keyRef.current.symbol,
        keyRef.current.timeframe,
        getMarketDataset(keyRef.current.symbol, keyRef.current.timeframe).bars,
      ),
    });
    candleSeries.attachPrimitive(prim);
    primRef.current = prim;

    const unsubOffset = subscribeBrokerOffset(() => {
      prim.updateState({ brokerOffsetSec: getBrokerOffsetSec() ?? 0 });
    });

    return () => {
      unsubOffset();
      try { candleSeries.detachPrimitive(prim); } catch { /* disposed */ }
      primRef.current = null;
    };
  }, [candleSeries, precision]);

  useEffect(() => {
    return subscribeMarketDataset(symbol, timeframe, () => {
      primRef.current?.requestRedraw();
    });
  }, [symbol, timeframe]);

  useEffect(() => {
    primRef.current?.updateState({
      config,
      brokerOffsetSec: getBrokerOffsetSec() ?? 0,
      stepSec: timeframeSeconds(timeframe),
      precision,
    });
  }, [config, symbol, timeframe, precision, replayActive, replayCursor]);
}
