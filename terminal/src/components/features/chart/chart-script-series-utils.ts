import { AreaSeries, HistogramSeries, LineSeries, LineStyle, LineType } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from 'lightweight-charts';
import type { ScriptPlotStyleOverride } from '@/lib/market/indicator-settings-utils';
import type { Bar } from '@/lib/market/market.types';
import type { HlineStyleKind, ScriptPlotOutput } from '@/lib/script/script.types';

export function toChartLineStyle(s: HlineStyleKind): LineStyle {
  return s === 'solid' ? LineStyle.Solid : s === 'dotted' ? LineStyle.Dotted : LineStyle.Dashed;
}

export function createScriptPlotSeries(
  chart: IChartApi,
  plot: ScriptPlotOutput,
  paneIndex: number,
  precision: number,
  ov?: ScriptPlotStyleOverride,
  lastValueVisible = false,
  hidden = false,
): ISeriesApi<SeriesType> {
  const col = ov?.color ?? plot.color;
  const lw = (ov?.lineWidth ?? plot.linewidth) as 1 | 2 | 3 | 4;
  const vis = !hidden && (ov?.visible ?? plot.visible);
  const base = {
    priceLineVisible: false,
    lastValueVisible: !hidden && lastValueVisible,
    crosshairMarkerVisible: false,
    visible: vis,
    priceFormat: {
      type: 'price' as const,
      precision,
      minMove: Number((1 / Math.pow(10, precision)).toFixed(precision)),
    },
  };
  if (plot.style === 'histogram' || plot.style === 'columns') {
    return chart.addSeries(HistogramSeries, { ...base, color: col, base: 0 }, paneIndex);
  }
  if (plot.style === 'area') {
    return chart.addSeries(
      AreaSeries,
      { ...base, lineColor: col, lineWidth: lw, topColor: 'rgba(41,98,255,0.22)', bottomColor: 'rgba(41,98,255,0.0)' },
      paneIndex,
    );
  }
  return chart.addSeries(LineSeries, {
    ...base,
    color: col,
    lineWidth: lw,
    lineStyle: ov?.lineStyle ? toChartLineStyle(ov.lineStyle) : LineStyle.Solid,
    lineType: plot.style === 'stepline' ? LineType.WithSteps : LineType.Simple,
    lineVisible: plot.style !== 'circles' && plot.style !== 'cross',
    pointMarkersVisible: plot.style === 'circles' || plot.style === 'cross',
    pointMarkersRadius: Math.max(2, lw + 1),
  }, paneIndex);
}

/** Updates a mounted script plot series incrementally on live same-bar ticks or via full `setData`. */
export function applyScriptPlotData(
  series: ISeriesApi<SeriesType>,
  plot: ScriptPlotOutput,
  bars: readonly Bar[],
  colorOverride?: string,
  tailOnly = false,
): void {
  if (tailOnly && plot.offset === 0 && bars.length > 0) {
    const i = bars.length - 1;
    const pt = plot.points[i];
    if (pt && pt.value !== null && Number.isFinite(pt.value)) {
      const t = bars[i].time as UTCTimestamp;
      const col = colorOverride ?? pt.color ?? undefined;
      series.update((col ? { time: t, value: pt.value, color: col } : { time: t, value: pt.value }) as never);
      return;
    }
  }
  const data: Array<{ time: UTCTimestamp; value?: number; color?: string }> = [];
  for (let i = 0; i < bars.length; i += 1) {
    const srcIdx = i - plot.offset;
    const pt = srcIdx >= 0 && srcIdx < plot.points.length ? plot.points[srcIdx] : undefined;
    const t = bars[i].time as UTCTimestamp;
    if (!pt || pt.value === null || !Number.isFinite(pt.value)) data.push({ time: t });
    else if (colorOverride) data.push({ time: t, value: pt.value, color: colorOverride });
    else if (pt.color) data.push({ time: t, value: pt.value, color: pt.color });
    else data.push({ time: t, value: pt.value });
  }
  series.setData(data as never);
}
