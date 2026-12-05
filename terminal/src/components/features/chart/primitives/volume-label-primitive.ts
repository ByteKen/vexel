import { HistogramSeries } from 'lightweight-charts';
import type {
  IChartApi,
  IPrimitivePaneRenderer,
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
}

/**
 * Draws the MT5-style `Volumes 380` header directly inside the lower Volume sub-pane
 * so it tracks pane resizing automatically and appears in chart screenshots.
 */
export class VolumeLabelPrimitive implements ISeriesPrimitive<Time> {
  private param: SeriesAttachedParameter<Time> | null = null;
  private readout: VolumeReadout = { volume: null, rising: true };
  private readonly views: readonly IPrimitivePaneView[];

  constructor() {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          if (mediaSize.height < 22 || mediaSize.width < 80) return;
          context.save();
          context.font = '500 10.5px "JetBrains Mono", monospace';
          context.textAlign = 'left';
          context.textBaseline = 'top';
          const prefix = 'Volumes ';
          context.fillStyle = 'rgba(229, 229, 229, 0.78)';
          context.fillText(prefix, 10, 6);
          if (this.readout.volume !== null) {
            const pxW = context.measureText(prefix).width;
            context.fillStyle = this.readout.rising ? '#0fb397' : '#f5505e';
            context.fillText(Math.round(this.readout.volume).toString(), 10 + pxW, 6);
          }
          context.restore();
        });
      },
    };
    this.views = [{ zOrder: () => 'top', renderer: () => renderer }];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.param = param;
  }

  detached(): void {
    this.param = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  setReadout(volume: number | null, rising: boolean): void {
    if (this.readout.volume === volume && this.readout.rising === rising) return;
    this.readout = { volume, rising };
    this.param?.requestUpdate();
  }
}

/** MT5 `Volumes` indicator coloring: green when tick volume rises vs prior bar, red otherwise. */
export function mt5VolumeBarColor(volume: number, prevVolume: number | undefined): string {
  const rising = prevVolume === undefined ? true : volume > prevVolume;
  return rising ? 'rgba(8, 153, 129, 0.78)' : 'rgba(242, 54, 69, 0.72)';
}

export function buildVolumeSeriesPoints(
  bars: ReadonlyArray<{ time: number; volume: number }>,
): Array<{ time: number; value: number; color: string }> {
  return bars.map((b, i) => ({
    time: b.time,
    value: b.volume,
    color: mt5VolumeBarColor(b.volume, i > 0 ? bars[i - 1].volume : undefined),
  }));
}

export function isVolumeRising(volume: number, prevVolume: number | undefined): boolean {
  return prevVolume === undefined ? true : volume > prevVolume;
}

export function attachVolumeSubPane(
  chart: IChartApi,
  axisBorderColor: string,
  bars: ReadonlyArray<{ time: number; volume: number }>,
): { series: ISeriesApi<'Histogram'>; label: VolumeLabelPrimitive; dispose: () => void } {
  const series = chart.addSeries(
    HistogramSeries,
    { priceFormat: { type: 'price', precision: 0, minMove: 1 }, lastValueVisible: false, priceLineVisible: false, base: 0 },
    1,
  );
  const label = new VolumeLabelPrimitive();
  series.attachPrimitive(label);

  const panes = chart.panes();
  if (panes.length >= 2) {
    panes[0].setStretchFactor(0.78);
    panes[1].setStretchFactor(0.22);
  }
  chart.priceScale('right', 1).applyOptions({ scaleMargins: { top: 0.22, bottom: 0 }, borderColor: axisBorderColor });
  chart.priceScale('right', 0).applyOptions({ scaleMargins: { top: 0.14, bottom: 0.08 } });

  if (bars.length > 0) {
    series.setData(buildVolumeSeriesPoints(bars).map((p) => ({ ...p, time: p.time as UTCTimestamp })));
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
