import { HistogramSeries } from 'lightweight-charts';
import { hexWithAlpha, publishVolumeReadout } from '@/lib/market/indicator-settings-utils';
import type {
  IChartApi,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from 'lightweight-charts';

interface VolumeReadout {
  volume: number | null;
  rising: boolean;
  upColor: string;
  downColor: string;
  showValue: boolean;
}

/**
 * Tracks the live/hovered Volume readout for the lower Volume sub-pane and forwards it
 * to the interactive HTML sub-pane legend overlay without triggering React re-renders.
 */
export class VolumeLabelPrimitive implements ISeriesPrimitive<Time> {
  private readout: VolumeReadout = { volume: null, rising: true, upColor: '#0fb397', downColor: '#f5505e', showValue: true };
  private readonly views: readonly IPrimitivePaneView[] = [];

  attached(_param: SeriesAttachedParameter<Time>): void { /* no-op */ }
  detached(): void { /* no-op */ }
  paneViews(): readonly IPrimitivePaneView[] { return this.views; }

  setReadout(volume: number | null, rising: boolean): void {
    if (this.readout.volume === volume && this.readout.rising === rising) return;
    this.readout = { ...this.readout, volume, rising };
    publishVolumeReadout(volume, rising);
  }

  setStyle(upColor: string, downColor: string, showValue: boolean): void {
    this.readout = { ...this.readout, upColor, downColor, showValue };
  }
}

/** MT5 `Volumes` indicator coloring: green when tick volume rises vs prior bar, red otherwise. */
export function mt5VolumeBarColor(
  volume: number,
  prevVolume: number | undefined,
  upColor = '#089981',
  downColor = '#f23645',
): string {
  const rising = prevVolume === undefined ? true : volume > prevVolume;
  return rising ? hexWithAlpha(upColor, 0.78) : hexWithAlpha(downColor, 0.72);
}

export function buildVolumeSeriesPoints(
  bars: ReadonlyArray<{ time: number; volume: number }>,
  upColor = '#089981',
  downColor = '#f23645',
): Array<{ time: number; value: number; color: string }> {
  return bars.map((b, i) => ({
    time: b.time,
    value: b.volume,
    color: mt5VolumeBarColor(b.volume, i > 0 ? bars[i - 1].volume : undefined, upColor, downColor),
  }));
}

export function isVolumeRising(volume: number, prevVolume: number | undefined): boolean {
  return prevVolume === undefined ? true : volume > prevVolume;
}

export function attachVolumeSubPane(
  chart: IChartApi,
  axisBorderColor: string,
  bars: ReadonlyArray<{ time: number; volume: number }>,
  opts?: { upColor?: string; downColor?: string; lastValueVisible?: boolean; showValue?: boolean; visible?: boolean },
): { series: ISeriesApi<'Histogram'>; label: VolumeLabelPrimitive; dispose: () => void } {
  const up = opts?.upColor ?? '#089981';
  const down = opts?.downColor ?? '#f23645';
  const series = chart.addSeries(
    HistogramSeries,
    {
      priceFormat: { type: 'price', precision: 0, minMove: 1 },
      lastValueVisible: Boolean(opts?.lastValueVisible),
      priceLineVisible: false,
      visible: opts?.visible ?? true,
      base: 0,
    },
    1,
  );
  const label = new VolumeLabelPrimitive();
  label.setStyle(up, down, opts?.showValue ?? true);
  series.attachPrimitive(label);

  const panes = chart.panes();
  if (panes.length >= 2) {
    panes[0].setStretchFactor(0.78);
    panes[1].setStretchFactor(0.22);
  }
  chart.priceScale('right', 1).applyOptions({ scaleMargins: { top: 0.22, bottom: 0 }, borderColor: axisBorderColor });
  chart.priceScale('right', 0).applyOptions({ scaleMargins: { top: 0.14, bottom: 0.08 } });

  if (bars.length > 0) {
    series.setData(buildVolumeSeriesPoints(bars, up, down).map((p) => ({ ...p, time: p.time as UTCTimestamp })));
    const last = bars[bars.length - 1];
    label.setReadout(last.volume, isVolumeRising(last.volume, bars[bars.length - 2]?.volume));
  }

  return {
    series,
    label,
    dispose: () => {
      try {
        series.detachPrimitive(label);
        chart.removeSeries(series);
        if (chart.panes().length > 1) chart.removePane(1);
      } catch {
        // Chart already disposed
      }
    },
  };
}
