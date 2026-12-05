import { useEffect } from 'react';
import { CHART_THEME } from '@/constants/chart-theme';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { futureBarCount, getBrokerOffsetSec, subscribeBrokerOffset } from '@/lib/market/chart-time-utils';
import {
  barTimeMatchesTimeframe,
  resolveBarCountdownText,
  timeframeSeconds,
} from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { clearSavedPriceRange, saveChartViewport } from '@/lib/persistence/chart-state-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { captureChartViewport } from './chart-viewport-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { VexelDrawingsPrimitive } from './primitives/drawings-primitive';

interface UsePriceAxisUxParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  primitive: VexelDrawingsPrimitive | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  pipSize: number;
  precision: number;
}

const TIME_AXIS_H = 26;

export function usePriceAxisUx({
  containerRef,
  chart,
  series,
  primitive,
  symbol,
  timeframe,
  pipSize,
  precision,
}: UsePriceAxisUxParams): void {
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chart || !series || !primitive) return;

    const priceScale = chart.priceScale('right');
    const stepSec = timeframeSeconds(timeframe);

    let lastBar: Bar | null = null;

    const seedFromCache = () => {
      const ds = getMarketDataset(symbol, timeframe);
      lastBar = ds.bars.length > 0 ? ds.bars[ds.bars.length - 1] : null;
      const latest = tickBus.getLatest(symbol);
      if (
        latest &&
        lastBar &&
        barTimeMatchesTimeframe(latest.bar.time, stepSec, lastBar.time, latest.timestampMs)
      ) {
        lastBar = latest.bar;
      }
    };

    const syncPriceBadge = () => {
      if (!lastBar || lastBar.time <= 0) {
        primitive.updatePriceBadge(null);
        return;
      }

      const countdownText = resolveBarCountdownText({
        lastBarTimeSec: lastBar.time,
        stepSec,
        utcNowMs: Date.now(),
        brokerOffsetSec: getBrokerOffsetSec(),
        connected: useWorkspaceStore.getState().bridge.connected,
        lastTickBrokerMs: tickBus.getLastBrokerTickMs(symbol),
        lastLiveTickLocalMs: tickBus.getLastLiveAt(symbol),
      });

      const bull = lastBar.close >= lastBar.open;
      primitive.updatePriceBadge({
        price: lastBar.close,
        priceText: lastBar.close.toFixed(precision),
        countdownText,
        color: bull ? CHART_THEME.candleBull : CHART_THEME.candleBear,
      });
    };

    seedFromCache();
    syncPriceBadge();

    const unsubTick = tickBus.subscribe(symbol, (quote) => {
      if (
        lastBar &&
        barTimeMatchesTimeframe(quote.bar.time, stepSec, lastBar.time, quote.timestampMs)
      ) {
        lastBar = quote.bar;
      }
      syncPriceBadge();
    });

    const unsubDs = subscribeMarketDataset(symbol, timeframe, (ds) => {
      lastBar = ds.bars.length > 0 ? ds.bars[ds.bars.length - 1] : null;
      syncPriceBadge();
    });

    const unsubOffset = subscribeBrokerOffset(syncPriceBadge);

    const timer = window.setInterval(syncPriceBadge, 250);

    const getMainPaneH = () => chart.panes()[0]?.getHeight() ?? Math.max(40, el.clientHeight - TIME_AXIS_H);
    const isOverPriceAxis = (clientX: number, clientY: number): boolean => {
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const axisW = Math.max(52, priceScale.width());
      return x >= rect.width - axisW && x <= rect.width && y >= 0 && y <= getMainPaneH();
    };

    // Hover + Mouse Wheel directly scales candle vertical height without clicking first
    const onWheelCapture = (e: WheelEvent) => {
      if (!isOverPriceAxis(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();

      let range = priceScale.getVisibleRange();
      if (!range) {
        const paneH = Math.max(40, getMainPaneH());
        const low = series.coordinateToPrice(paneH);
        const high = series.coordinateToPrice(0);
        if (low === null || high === null) return;
        range = { from: Math.min(Number(low), Number(high)), to: Math.max(Number(low), Number(high)) };
      }

      const span = range.to - range.from;
      if (!Number.isFinite(span) || span <= 0) return;

      const deltaPx = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 120 : e.deltaY;
      const factor = Math.min(1.24, Math.max(0.78, Math.exp(deltaPx * 0.0015)));
      const mid = (range.from + range.to) / 2;
      const nextHalf = Math.max(pipSize * 2, (span * factor) / 2);

      priceScale.setAutoScale(false);
      priceScale.setVisibleRange({ from: mid - nextHalf, to: mid + nextHalf });
      useWorkspaceStore.getState().setChartPanMode('free');
      const snap = captureChartViewport(chart, series, getMainPaneH(), true, futureBarCount(timeframe));
      if (snap) saveChartViewport(symbol, timeframe, snap);
    };

    const onDblClick = (e: MouseEvent) => {
      if (!isOverPriceAxis(e.clientX, e.clientY)) return;
      priceScale.setAutoScale(true);
      clearSavedPriceRange(symbol, timeframe);
      useWorkspaceStore.getState().setChartPanMode('fixed');
    };

    el.addEventListener('wheel', onWheelCapture, { passive: false, capture: true });
    el.addEventListener('dblclick', onDblClick);

    return () => {
      unsubTick();
      unsubDs();
      unsubOffset();
      window.clearInterval(timer);
      el.removeEventListener('wheel', onWheelCapture, { capture: true });
      el.removeEventListener('dblclick', onDblClick);
    };
  }, [containerRef, chart, series, primitive, symbol, timeframe, pipSize, precision]);
}
