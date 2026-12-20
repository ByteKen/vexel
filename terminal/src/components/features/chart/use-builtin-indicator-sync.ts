import { useEffect } from 'react';
import { toLightweightLineStyle } from '@/constants/chart-theme';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { publishDataWindowBuiltins } from '@/lib/market/chart-data-window-bus';
import {
  computeConfigurableEma,
  computeConfigurableVwap,
  isVisibleOnTimeframe,
  publishBuiltinReadout,
} from '@/lib/market/indicator-settings-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { buildVolumeSeriesPoints } from './primitives/volume-label-primitive';
import type { RefObject } from 'react';
import type { ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { VolumeLabelPrimitive } from './primitives/volume-label-primitive';

interface UseBuiltinIndicatorSyncParams {
  emaSeries: ISeriesApi<'Line'> | null;
  vwapSeries: ISeriesApi<'Line'> | null;
  volumeSeriesRef: RefObject<ISeriesApi<'Histogram'> | null>;
  volumeLabelRef: RefObject<VolumeLabelPrimitive | null>;
  volumePaneActive: boolean;
  symbol: SymbolCode;
  timeframe: Timeframe;
  precision: number;
  showEma: boolean;
  showVwap: boolean;
}

/** Keeps built-in EMA, VWAP, and Volume series synchronized live with user IndicatorSettings. */
export function useBuiltinIndicatorSync({
  emaSeries, vwapSeries, volumeSeriesRef, volumeLabelRef, volumePaneActive,
  symbol, timeframe, precision, showEma, showVwap,
}: UseBuiltinIndicatorSyncParams): void {
  const emaCfg = useIndicatorSettingsStore((s) => s.ema);
  const vwapCfg = useIndicatorSettingsStore((s) => s.vwap);
  const volCfg = useIndicatorSettingsStore((s) => s.volume);

  useEffect(() => {
    if (!emaSeries || !vwapSeries) return;
    const stepSec = timeframeSeconds(timeframe);
    const emaVisible = showEma && !emaCfg.hidden && isVisibleOnTimeframe(emaCfg.visibility, timeframe);
    const vwapVisible = showVwap && !vwapCfg.hidden && isVisibleOnTimeframe(vwapCfg.visibility, timeframe);

    emaSeries.applyOptions({
      visible: emaVisible,
      color: emaCfg.color,
      lineWidth: emaCfg.lineWidth,
      lineStyle: toLightweightLineStyle(emaCfg.lineStyle),
      lastValueVisible: emaCfg.priceScaleLabel,
    });
    vwapSeries.applyOptions({
      visible: vwapVisible,
      color: vwapCfg.color,
      lineWidth: vwapCfg.lineWidth,
      lineStyle: toLightweightLineStyle(vwapCfg.lineStyle),
      lastValueVisible: vwapCfg.priceScaleLabel,
    });

    const recompute = (bars: readonly Bar[]) => {
      const emaPts = computeConfigurableEma(bars, emaCfg, precision, stepSec);
      const vwapPts = computeConfigurableVwap(bars, vwapCfg, precision);
      emaSeries.setData(emaPts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      vwapSeries.setData(vwapPts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      publishBuiltinReadout({
        ema: emaPts.length > 0 ? emaPts[emaPts.length - 1].value : null,
        vwap: vwapPts.length > 0 ? vwapPts[vwapPts.length - 1].value : null,
      });
      publishDataWindowBuiltins(emaPts, vwapPts);
    };

    const readBars = () => getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    recompute(readBars());
    const unsubDs = subscribeMarketDataset(symbol, timeframe, (ds) => {
      if (useReplayStore.getState().status === 'active') return;
      recompute(ds.bars);
    });
    const unsubReplay = useReplayStore.subscribe((st, prev) => {
      if (st.status !== prev.status || st.cursorIndex !== prev.cursorIndex || st.sourceBars !== prev.sourceBars) {
        recompute(readBars());
      }
    });

    let tickTimer: number | null = null;
    const unsubTick = tickBus.subscribe(symbol, () => {
      if (useReplayStore.getState().status === 'active') return;
      if (tickTimer !== null) return;
      tickTimer = window.setTimeout(() => {
        tickTimer = null;
        if (useReplayStore.getState().status === 'active') return;
        const cur = getMarketDataset(symbol, timeframe).bars;
        if (cur.length === 0) return;
        const latest = tickBus.getLatest(symbol)?.bar;
        const merged = latest && cur[cur.length - 1].time === latest.time ? [...cur.slice(0, -1), latest] : cur;
        recompute(merged);
      }, 120);
    });

    return () => {
      if (tickTimer !== null) window.clearTimeout(tickTimer);
      unsubDs();
      unsubReplay();
      unsubTick();
    };
  }, [emaSeries, vwapSeries, symbol, timeframe, precision, showEma, showVwap, emaCfg, vwapCfg]);

  useEffect(() => {
    const volSeries = volumeSeriesRef.current;
    if (!volumePaneActive || !volSeries) return;
    volSeries.applyOptions({ visible: !volCfg.hidden, lastValueVisible: !volCfg.hidden && volCfg.priceScaleLabel });
    volumeLabelRef.current?.setStyle(volCfg.upColor, volCfg.downColor, volCfg.statusLineValue);
    const bars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    if (bars.length > 0) {
      volSeries.setData(
        buildVolumeSeriesPoints(bars, volCfg.upColor, volCfg.downColor).map((p) => ({ ...p, time: p.time as UTCTimestamp })),
      );
    }
  }, [volumeSeriesRef, volumeLabelRef, volumePaneActive, symbol, timeframe, volCfg]);
}
