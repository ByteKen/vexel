import { useEffect, useMemo, useRef } from 'react';
import { AreaSeries, HistogramSeries, LineSeries, LineStyle, LineType } from 'lightweight-charts';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { barTimeMatchesTimeframe, timeframeSeconds } from '@/lib/market/market-series-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { evaluateScript } from '@/lib/script/script-runtime';
import { useScriptStore } from '@/stores/script-state';
import { ScriptCanvasPrimitive } from './primitives/script-canvas-primitive';
import type { IChartApi, IPriceLine, ISeriesApi, SeriesType, UTCTimestamp } from 'lightweight-charts';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { HlineStyleKind, ScriptEvalResult, ScriptPlotOutput } from '@/lib/script/script.types';

interface UseChartScriptsParams {
  chart: IChartApi | null;
  candleSeries: ISeriesApi<'Candlestick'> | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  precision: number;
  showVolume: boolean;
}

interface MountedPlot { id: string; style: ScriptPlotOutput['style']; series: ISeriesApi<SeriesType>; }
interface MountedSubPane { scriptId: string; anchor: ISeriesApi<SeriesType>; primitive: ScriptCanvasPrimitive; plots: MountedPlot[]; hlines: IPriceLine[]; }

function toLineStyle(s: HlineStyleKind): LineStyle {
  return s === 'solid' ? LineStyle.Solid : s === 'dotted' ? LineStyle.Dotted : LineStyle.Dashed;
}

function createPlotSeries(chart: IChartApi, plot: ScriptPlotOutput, paneIndex: number, precision: number): ISeriesApi<SeriesType> {
  const base = {
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
    visible: plot.visible,
    priceFormat: { type: 'price' as const, precision, minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)) },
  };
  if (plot.style === 'histogram' || plot.style === 'columns') {
    return chart.addSeries(HistogramSeries, { ...base, color: plot.color, base: 0 }, paneIndex);
  }
  if (plot.style === 'area') {
    return chart.addSeries(AreaSeries, { ...base, lineColor: plot.color, lineWidth: plot.linewidth as 1 | 2 | 3 | 4, topColor: 'rgba(41,98,255,0.22)', bottomColor: 'rgba(41,98,255,0.0)' }, paneIndex);
  }
  return chart.addSeries(LineSeries, {
    ...base,
    color: plot.color,
    lineWidth: plot.linewidth as 1 | 2 | 3 | 4,
    lineType: plot.style === 'stepline' ? LineType.WithSteps : LineType.Simple,
    lineVisible: plot.style !== 'circles' && plot.style !== 'cross',
    pointMarkersVisible: plot.style === 'circles' || plot.style === 'cross',
    pointMarkersRadius: Math.max(2, plot.linewidth + 1),
  }, paneIndex);
}

function applyPlotData(series: ISeriesApi<SeriesType>, plot: ScriptPlotOutput, bars: readonly Bar[]): void {
  const data: Array<{ time: UTCTimestamp; value?: number; color?: string }> = [];
  for (let i = 0; i < bars.length; i += 1) {
    const srcIdx = i - plot.offset;
    const pt = srcIdx >= 0 && srcIdx < plot.points.length ? plot.points[srcIdx] : undefined;
    const t = bars[i].time as UTCTimestamp;
    if (!pt || pt.value === null || !Number.isFinite(pt.value)) data.push({ time: t });
    else if (pt.color) data.push({ time: t, value: pt.value, color: pt.color });
    else data.push({ time: t, value: pt.value });
  }
  series.setData(data as never);
}

function formatReadout(v: number, prec: number): string {
  return Math.abs(v) >= 1000 ? v.toFixed(Math.min(2, prec)) : v.toFixed(Math.min(4, Math.max(2, prec)));
}

/** Compiles & renders all enabled local indicator scripts onto the live chart (overlay + sub-panes). */
export function useChartScripts({
  chart, candleSeries, symbol, timeframe, precision, showVolume,
}: UseChartScriptsParams): void {
  const scripts = useScriptStore((s) => s.scripts);
  const revision = useScriptStore((s) => s.revision);
  const enabledScripts = useMemo(() => scripts.filter((s) => s.enabled), [scripts]);
  const enabledKey = useMemo(
    () => `${revision}:${enabledScripts.map((s) => `${s.id}@${s.updatedAt}`).join('|')}`,
    [revision, enabledScripts],
  );
  const hadBarColorRef = useRef(false);

  useEffect(() => {
    if (!chart || !candleSeries) return;
    let disposed = false;
    const stepSec = timeframeSeconds(timeframe);
    const mintick = Number((1 / Math.pow(10, precision)).toFixed(precision));

    const overlayPrimitive = new ScriptCanvasPrimitive();
    candleSeries.attachPrimitive(overlayPrimitive);
    let overlayPlots: MountedPlot[] = [];
    let overlayHlines: IPriceLine[] = [];
    let subPanes: MountedSubPane[] = [];
    let structureSig = '';

    const tearDownPlots = () => {
      for (const h of overlayHlines) { try { candleSeries.removePriceLine(h); } catch { /* disposed */ } }
      overlayHlines = [];
      for (const p of overlayPlots) { try { chart.removeSeries(p.series); } catch { /* disposed */ } }
      overlayPlots = [];
      for (let i = subPanes.length - 1; i >= 0; i -= 1) {
        const sp = subPanes[i];
        try { sp.anchor.detachPrimitive(sp.primitive); } catch { /* disposed */ }
        for (const h of sp.hlines) { try { sp.anchor.removePriceLine(h); } catch { /* disposed */ } }
        for (const p of sp.plots) { try { chart.removeSeries(p.series); } catch { /* disposed */ } }
        if (!sp.plots.some((p) => p.series === sp.anchor)) {
          try { chart.removeSeries(sp.anchor); } catch { /* disposed */ }
        }
      }
      subPanes = [];
      structureSig = '';
    };

    const evaluateAndRender = (bars: readonly Bar[]) => {
      if (disposed) return;
      const current = useScriptStore.getState().scripts.filter((s) => s.enabled);
      const setDiagnostic = useScriptStore.getState().setDiagnostic;

      const okResults: Array<{ id: string; name: string; res: ScriptEvalResult }> = [];
      for (const scr of current) {
        const res = evaluateScript(scr.code, bars, { symbol, timeframe, mintick, inputOverrides: scr.inputOverrides });
        setDiagnostic(scr.id, {
          ok: res.ok, title: res.title, shortTitle: res.shortTitle, overlay: res.overlay,
          isStrategy: res.isStrategy, signalCount: res.signalCount,
          durationMs: res.durationMs, plotCount: res.plots.length, inputs: res.inputs, error: res.error,
        });
        if (res.ok) okResults.push({ id: scr.id, name: scr.name, res });
      }

      const overlays = okResults.filter((x) => x.res.overlay);
      const paneScripts = okResults.filter((x) => !x.res.overlay);
      const nextSig = JSON.stringify({
        ov: overlays.map((x) => [x.id, x.res.plots.map((p) => [p.id, p.style, p.linewidth, p.visible]), x.res.hlines.map((h) => [h.id, h.price, h.color, h.linestyle])]),
        pn: paneScripts.map((x) => [x.id, x.res.plots.map((p) => [p.id, p.style, p.linewidth, p.visible]), x.res.hlines.map((h) => [h.id, h.price, h.color, h.linestyle])]),
      });

      if (nextSig !== structureSig) {
        tearDownPlots();
        structureSig = nextSig;
        for (const x of overlays) {
          for (const pl of x.res.plots) overlayPlots.push({ id: `${x.id}:${pl.id}`, style: pl.style, series: createPlotSeries(chart, pl, 0, precision) });
          for (const hl of x.res.hlines) overlayHlines.push(candleSeries.createPriceLine({ price: hl.price, color: hl.color, lineWidth: hl.linewidth as 1 | 2 | 3 | 4, lineStyle: toLineStyle(hl.linestyle), axisLabelVisible: false, title: hl.title }));
        }
        const basePane = showVolume ? 2 : 1;
        paneScripts.forEach((x, idx) => {
          const paneIdx = basePane + idx;
          const plots: MountedPlot[] = x.res.plots.map((pl) => ({ id: pl.id, style: pl.style, series: createPlotSeries(chart, pl, paneIdx, 2) }));
          const anchor = plots[0]?.series ?? chart.addSeries(LineSeries, { visible: false, priceLineVisible: false, lastValueVisible: false }, paneIdx);
          const hlines = x.res.hlines.map((hl) => anchor.createPriceLine({ price: hl.price, color: hl.color, lineWidth: hl.linewidth as 1 | 2 | 3 | 4, lineStyle: toLineStyle(hl.linestyle), axisLabelVisible: true, title: '' }));
          const prim = new ScriptCanvasPrimitive();
          anchor.attachPrimitive(prim);
          try {
            chart.panes()[paneIdx]?.setStretchFactor(0.24);
            chart.priceScale('right', paneIdx).applyOptions({ scaleMargins: { top: 0.16, bottom: 0.1 } });
          } catch { /* ignore */ }
          subPanes.push({ scriptId: x.id, anchor, primitive: prim, plots, hlines });
        });
      }

      const ovMap = new Map(overlayPlots.map((p) => [p.id, p.series]));
      for (const x of overlays) {
        for (const pl of x.res.plots) {
          const s = ovMap.get(`${x.id}:${pl.id}`);
          if (s) applyPlotData(s, pl, bars);
        }
      }
      overlayPrimitive.setPayload({ bars, results: overlays.map((x) => x.res), header: null });

      for (const sp of subPanes) {
        const entry = paneScripts.find((x) => x.id === sp.scriptId);
        if (!entry) continue;
        for (const mp of sp.plots) {
          const pl = entry.res.plots.find((p) => p.id === mp.id);
          if (pl) applyPlotData(mp.series, pl, bars);
        }
        const values = entry.res.plots.filter((p) => p.visible).slice(0, 4).map((p) => {
          const lastPt = p.points[bars.length - 1];
          return { text: lastPt?.value != null ? formatReadout(lastPt.value, 2) : '—', color: lastPt?.color ?? p.color };
        });
        const title = `${entry.res.shortTitle || entry.name}${entry.res.isStrategy ? ' · SIM' : ''}`;
        sp.primitive.setPayload({ bars, results: [entry.res], header: { title, values } });
      }

      // Apply merged `barcolor()` cleanly (last enabled script wins per bar)
      const mergedBarColor = new Array<string | null>(bars.length).fill(null);
      let anyBarColor = false;
      for (const x of okResults) {
        for (let i = 0; i < bars.length; i += 1) {
          if (x.res.barColors[i]) { mergedBarColor[i] = x.res.barColors[i]; anyBarColor = true; }
        }
      }
      if (anyBarColor || hadBarColorRef.current) {
        hadBarColorRef.current = anyBarColor;
        candleSeries.setData(bars.map((b, i) => {
          const bc = mergedBarColor[i];
          return bc
            ? { time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close, color: bc, borderColor: bc, wickColor: bc }
            : { time: b.time as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close };
        }));
      }
    };

    const initialBars = getMarketDataset(symbol, timeframe).bars;
    if (enabledScripts.length > 0 || hadBarColorRef.current) evaluateAndRender(initialBars);

    const unsubDs = subscribeMarketDataset(symbol, timeframe, (ds) => {
      if (useScriptStore.getState().scripts.some((s) => s.enabled) || hadBarColorRef.current) {
        evaluateAndRender(ds.bars);
      }
    });

    let tickTimer: number | null = null;
    const unsubTick = tickBus.subscribe(symbol, (quote) => {
      if (!useScriptStore.getState().scripts.some((s) => s.enabled)) return;
      const dsBars = getMarketDataset(symbol, timeframe).bars;
      const last = dsBars[dsBars.length - 1];
      if (!last || !barTimeMatchesTimeframe(quote.bar.time, stepSec, last.time, quote.timestampMs)) return;
      if (tickTimer !== null) return;
      tickTimer = window.setTimeout(() => {
        tickTimer = null;
        const cur = getMarketDataset(symbol, timeframe).bars;
        if (cur.length === 0) return;
        const latest = tickBus.getLatest(symbol)?.bar;
        const merged = latest && cur[cur.length - 1].time === latest.time ? [...cur.slice(0, -1), latest] : cur;
        evaluateAndRender(merged);
      }, 140);
    });

    return () => {
      disposed = true;
      if (tickTimer !== null) window.clearTimeout(tickTimer);
      unsubDs();
      unsubTick();
      tearDownPlots();
      try { candleSeries.detachPrimitive(overlayPrimitive); } catch { /* disposed */ }
    };
  }, [chart, candleSeries, symbol, timeframe, precision, showVolume, enabledKey]);
}
