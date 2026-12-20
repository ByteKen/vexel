import { useEffect, useRef, useState } from 'react';
import { CandlestickSeries, LineSeries, LineStyle, createChart } from 'lightweight-charts';
import { buildChartOptions, buildTimeFormatOptions, CHART_THEME } from '@/constants/chart-theme';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { futureBarCount, getBrokerOffsetSec, subscribeBrokerOffset } from '@/lib/market/chart-time-utils';
import { publishDataWindowCrosshair } from '@/lib/market/chart-data-window-bus';
import { isVisibleOnTimeframe } from '@/lib/market/indicator-settings-utils';
import { barTimeMatchesTimeframe, timeframeSeconds } from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { loadChartViewport } from '@/lib/persistence/chart-state-storage';
import { resolveTimezoneOffsetMin, useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { advanceFutureWhitespaceTail, createFutureWhitespaceSeries, restoreChartViewport, setFutureWhitespaceTail } from './chart-viewport-utils';
import { VexelDrawingsPrimitive } from './primitives/drawings-primitive';
import { attachVolumeSubPane, buildVolumeSeriesPoints, isVolumeRising, mt5VolumeBarColor, VolumeLabelPrimitive } from './primitives/volume-label-primitive';
import { useBuiltinIndicatorSync } from './use-builtin-indicator-sync';
import { useReplayChartSync } from './use-replay-chart-sync';
import type { IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import type { DatasetUpdateMeta } from '@/lib/market/market-history-cache';
import type { MarketDataset } from '@/lib/market/market-series-utils';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { HoveredBarSnapshot } from './chart-ohlc-header';

interface UseChartEngineParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  symbol: SymbolCode; timeframe: Timeframe; precision: number;
  showEma: boolean; showVwap: boolean; showVolume: boolean;
  onHover: React.MutableRefObject<(snap: HoveredBarSnapshot | null) => void>;
}

export interface ChartEngineHandles {
  chart: IChartApi | null; candleSeries: ISeriesApi<'Candlestick'> | null;
  primitive: VexelDrawingsPrimitive | null; hasBars: boolean;
}

export function useChartEngine({
  containerRef, symbol, timeframe, precision, showEma, showVwap, showVolume, onHover,
}: UseChartEngineParams): ChartEngineHandles {
  const [handles, setHandles] = useState<Omit<ChartEngineHandles, 'hasBars'>>({
    chart: null, candleSeries: null, primitive: null,
  });
  const [hasBars, setHasBars] = useState(false);
  const activeChartRef = useRef<IChartApi | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const volumeLabelRef = useRef<VolumeLabelPrimitive | null>(null);
  const emaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const futureSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const volumeByTimeRef = useRef<Map<number, { vol: number; prev?: number }>>(new Map());
  const latestVolRef = useRef<{ vol: number | null; prev?: number }>({ vol: null });
  const lastBarTimeRef = useRef<number>(0); const lastFutureTimeRef = useRef<number>(0); const hoveringRef = useRef(false);
  const activeKeyRef = useRef<{ symbol: SymbolCode; timeframe: Timeframe }>({ symbol, timeframe });
  activeKeyRef.current = { symbol, timeframe };

  const getTimeCtx = () => ({
    brokerOffsetSec: getBrokerOffsetSec(),
    isDailyOrHigher: timeframeSeconds(activeKeyRef.current.timeframe) >= 86_400,
    tzOverride: resolveTimezoneOffsetMin(useChartAppearanceStore.getState().appearance.timezone),
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const activeKey = activeKeyRef.current;
    const initPrec = getSymbolSpec(activeKey.symbol).precision;
    const chart = createChart(el, buildChartOptions(el.clientWidth, el.clientHeight, getTimeCtx));
    activeChartRef.current = chart;
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: CHART_THEME.candleBull, downColor: CHART_THEME.candleBear,
      borderUpColor: CHART_THEME.candleBull, borderDownColor: CHART_THEME.candleBear,
      wickUpColor: CHART_THEME.candleBull, wickDownColor: CHART_THEME.candleBear,
      lastValueVisible: false, priceLineVisible: true,
      priceFormat: { type: 'price', precision: initPrec, minMove: Number((1 / Math.pow(10, initPrec)).toFixed(initPrec)) },
    });

    const getBars = () => getEffectiveChartBars(activeKeyRef.current.symbol, activeKeyRef.current.timeframe, getMarketDataset(activeKeyRef.current.symbol, activeKeyRef.current.timeframe).bars);
    const primitive = new VexelDrawingsPrimitive({
      drawings: [], draft: null, visible: true, selectedId: null, hoveredId: null,
      snapHint: null, ghostOrders: [], spec: getSymbolSpec(activeKey.symbol),
      stepSec: timeframeSeconds(activeKey.timeframe), getBars,
    });
    candles.attachPrimitive(primitive);

    const ema = chart.addSeries(LineSeries, {
      color: CHART_THEME.ema21, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const vwap = chart.addSeries(LineSeries, {
      color: CHART_THEME.vwap, lineWidth: 1, lineStyle: LineStyle.Dotted, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    });
    const futureSeries = createFutureWhitespaceSeries(chart);

    const restoreLatestVol = () => {
      hoveringRef.current = false;
      const lv = latestVolRef.current;
      volumeLabelRef.current?.setReadout(lv.vol, lv.vol !== null ? isVolumeRising(lv.vol, lv.prev) : true);
    };

    chart.subscribeCrosshairMove((param) => {
      const onMainPane = param.point !== undefined && (param.paneIndex === undefined || param.paneIndex === 0);
      primitive.updateCrosshairY(onMainPane ? param.point!.y : null);
      if (!param.time || !param.seriesData) { restoreLatestVol(); onHover.current(null); publishDataWindowCrosshair(null); return; }
      const vEntry = volumeByTimeRef.current.get(Number(param.time));
      if (vEntry) { hoveringRef.current = true; volumeLabelRef.current?.setReadout(vEntry.vol, isVolumeRising(vEntry.vol, vEntry.prev)); }
      else restoreLatestVol();
      const data = param.seriesData.get(candles) as { open: number; high: number; low: number; close: number } | undefined;
      const snap = data ? { open: data.open, high: data.high, low: data.low, close: data.close, volume: vEntry?.vol ?? 0 } : null;
      onHover.current(snap);
      publishDataWindowCrosshair(snap ? { time: Number(param.time), ...snap } : null);
    });

    const unsubOffset = subscribeBrokerOffset(() => chart.applyOptions(buildTimeFormatOptions(getTimeCtx)));
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) chart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
    });
    observer.observe(el);
    emaSeriesRef.current = ema; vwapSeriesRef.current = vwap; futureSeriesRef.current = futureSeries;
    setHandles({ chart, candleSeries: candles, primitive });
    return () => {
      activeChartRef.current = null;
      unsubOffset(); observer.disconnect(); candles.detachPrimitive(primitive); chart.remove();
      volumeSeriesRef.current = null; volumeLabelRef.current = null;
      emaSeriesRef.current = null; vwapSeriesRef.current = null; futureSeriesRef.current = null;
      lastBarTimeRef.current = 0; lastFutureTimeRef.current = 0;
      setHandles({ chart: null, candleSeries: null, primitive: null });
    };
  }, [containerRef, onHover]);

  // Update decimal precision in-place so switching symbols never destroys/disposes the GPU chart
  useEffect(() => {
    if (!handles.chart || handles.chart !== activeChartRef.current) return;
    handles.candleSeries?.applyOptions({
      priceFormat: { type: 'price', precision, minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)) },
    });
  }, [handles.chart, handles.candleSeries, precision]);

  const volumePaneActive = useIndicatorSettingsStore(
    (s) => showVolume && isVisibleOnTimeframe(s.volume.visibility, timeframe),
  );

  useEffect(() => {
    const { chart } = handles;
    if (!chart) return;
    if (!volumePaneActive) {
      chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.14, bottom: 0.12 } });
      return;
    }
    const ds = getMarketDataset(activeKeyRef.current.symbol, activeKeyRef.current.timeframe);
    const v = useIndicatorSettingsStore.getState().volume;
    const sub = attachVolumeSubPane(chart, CHART_THEME.axisBorder, ds.bars, {
      upColor: v.upColor, downColor: v.downColor, visible: !v.hidden,
      lastValueVisible: !v.hidden && v.priceScaleLabel, showValue: v.statusLineValue,
    });
    volumeSeriesRef.current = sub.series;
    volumeLabelRef.current = sub.label;
    return () => { sub.dispose(); volumeSeriesRef.current = null; volumeLabelRef.current = null; };
  }, [handles, volumePaneActive]);

  useEffect(() => {
    const { chart, candleSeries, primitive } = handles;
    if (!chart || chart !== activeChartRef.current || !candleSeries || !primitive || !emaSeriesRef.current || !vwapSeriesRef.current) return;

    const stepSec = timeframeSeconds(timeframe);
    const fCount = futureBarCount(timeframe);
    chart.applyOptions(buildTimeFormatOptions(getTimeCtx));
    chart.priceScale('right').setAutoScale(true);
    let viewportRestored = false;
    let cancelRestore: (() => void) | null = null;

    const applyDataset = (ds: MarketDataset, meta?: DatasetUpdateMeta) => {
      const isPrepend = meta?.reason === 'prepend' && meta.addedCount > 0 && viewportRestored;
      const prevLogical = isPrepend ? chart.timeScale().getVisibleLogicalRange() : null;
      const ps = chart.priceScale('right');
      const prevPrice = isPrepend && ps.options().autoScale === false ? ps.getVisibleRange() : null;
      const prevLastTime = lastBarTimeRef.current;

      const map = new Map<number, { vol: number; prev?: number }>();
      ds.bars.forEach((b, i) => map.set(b.time, { vol: b.volume, prev: i > 0 ? ds.bars[i - 1].volume : undefined }));
      volumeByTimeRef.current = map;
      const last = ds.bars[ds.bars.length - 1];
      const prevVol = ds.bars[ds.bars.length - 2]?.volume;
      latestVolRef.current = { vol: last ? last.volume : null, prev: prevVol };
      lastBarTimeRef.current = last?.time ?? 0;

      candleSeries.setData(ds.bars.map((b) => ({ time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close })));
      if (!isPrepend || (last?.time ?? 0) !== prevLastTime) {
        lastFutureTimeRef.current = setFutureWhitespaceTail(futureSeriesRef.current, last?.time ?? 0, stepSec, fCount);
      }
      const vc = useIndicatorSettingsStore.getState().volume;
      volumeSeriesRef.current?.setData(buildVolumeSeriesPoints(ds.bars, vc.upColor, vc.downColor).map((p) => ({ ...p, time: p.time as UTCTimestamp })));
      volumeLabelRef.current?.setReadout(last ? last.volume : null, last ? isVolumeRising(last.volume, prevVol) : true);
      primitive.updateState({ spec: getSymbolSpec(symbol), stepSec, getBars: () => getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars) });
      setHasBars(ds.bars.length > 0);
      if (ds.bars.length > 0) {
        if (isPrepend && prevLogical) {
          chart.timeScale().setVisibleLogicalRange({ from: prevLogical.from + meta.addedCount, to: prevLogical.to + meta.addedCount });
          if (prevPrice) { ps.setAutoScale(false); ps.setVisibleRange(prevPrice); }
        } else if (!viewportRestored) {
          viewportRestored = true;
          cancelRestore?.();
          const paneH = chart.panes()[0]?.getHeight() ?? Math.max(40, (containerRef.current?.clientHeight ?? 400) - 26);
          cancelRestore = restoreChartViewport(chart, candleSeries, paneH, ds.bars, useWorkspaceStore.getState().chartPanMode, loadChartViewport(symbol, timeframe), fCount);
        }
        requestAnimationFrame(() => primitive.requestRedraw());
      }
    };

    const initialBars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    applyDataset({ ...getMarketDataset(symbol, timeframe), bars: initialBars });
    const unsubDs = subscribeMarketDataset(symbol, timeframe, (ds, meta) => {
      if (useReplayStore.getState().status === 'active') return;
      applyDataset(ds, meta);
    });

    const unsubTick = tickBus.subscribe(symbol, (quote) => {
      if (useReplayStore.getState().status === 'active') return;
      const b = quote.bar;
      if (b.time <= 0 || lastBarTimeRef.current <= 0 || !barTimeMatchesTimeframe(b.time, stepSec, lastBarTimeRef.current, quote.timestampMs)) return;
      const isNewBar = b.time > lastBarTimeRef.current;
      const prevVol = isNewBar ? volumeByTimeRef.current.get(lastBarTimeRef.current)?.vol : volumeByTimeRef.current.get(b.time)?.prev;
      lastBarTimeRef.current = b.time; volumeByTimeRef.current.set(b.time, { vol: b.volume, prev: prevVol }); latestVolRef.current = { vol: b.volume, prev: prevVol };
      candleSeries.update({ time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close });
      if (isNewBar) lastFutureTimeRef.current = advanceFutureWhitespaceTail(futureSeriesRef.current, b.time, lastFutureTimeRef.current, stepSec, fCount);
      const vc = useIndicatorSettingsStore.getState().volume;
      volumeSeriesRef.current?.update({ time: b.time as UTCTimestamp, value: b.volume, color: mt5VolumeBarColor(b.volume, prevVol, vc.upColor, vc.downColor) });
      if (!hoveringRef.current) volumeLabelRef.current?.setReadout(b.volume, isVolumeRising(b.volume, prevVol));
      primitive.requestRedraw(); setHasBars((prev) => (prev ? prev : true));
    });

    return () => { cancelRestore?.(); unsubDs(); unsubTick(); };
  }, [handles, symbol, timeframe]);

  useReplayChartSync({
    chart: handles.chart, candleSeries: handles.candleSeries, primitive: handles.primitive,
    volumeSeriesRef, volumeLabelRef, futureSeriesRef, volumeByTimeRef, latestVolRef,
    lastBarTimeRef, lastFutureTimeRef, hoveringRef, symbol, timeframe, setHasBars,
  });

  useBuiltinIndicatorSync({
    emaSeries: emaSeriesRef.current, vwapSeries: vwapSeriesRef.current,
    volumeSeriesRef, volumeLabelRef, volumePaneActive, symbol, timeframe, precision, showEma, showVwap,
  });

  return { ...handles, hasBars };
}
