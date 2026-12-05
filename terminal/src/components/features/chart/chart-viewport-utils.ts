import { LineSeries } from 'lightweight-charts';
import { buildFutureWhitespace, DEFAULT_RIGHT_GAP_BARS } from '@/lib/market/chart-time-utils';
import { isPriceRangePlausible } from '@/lib/persistence/chart-state-storage';
import type { IChartApi, ISeriesApi, Time, UTCTimestamp } from 'lightweight-charts';
import type { Bar, ChartPanMode } from '@/lib/market/market.types';
import type { ChartViewportState } from '@/lib/persistence/chart-state-storage';

/** Invisible auxiliary series carrying future `WhitespaceData` timestamps so future axis ticks & news pins project smoothly. */
export function createFutureWhitespaceSeries(chart: IChartApi): ISeriesApi<'Line'> {
  return chart.addSeries(LineSeries, {
    color: 'transparent',
    lineWidth: 1,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
    autoscaleInfoProvider: () => null,
  });
}

export function setFutureWhitespaceTail(
  series: ISeriesApi<'Line'> | null,
  lastBarTimeSec: number,
  stepSec: number,
  count: number,
): number {
  if (!series || lastBarTimeSec <= 0 || stepSec <= 0 || count <= 0) {
    series?.setData([]);
    return 0;
  }
  const points = buildFutureWhitespace(lastBarTimeSec, stepSec, count);
  series.setData(points.map((p) => ({ time: p.time as UTCTimestamp })));
  return points[points.length - 1]?.time ?? 0;
}

export function advanceFutureWhitespaceTail(
  series: ISeriesApi<'Line'> | null,
  newBarTimeSec: number,
  lastFutureTimeSec: number,
  stepSec: number,
  count: number,
): number {
  if (!series || newBarTimeSec <= 0 || stepSec <= 0 || count <= 0) return lastFutureTimeSec;
  const targetLast = newBarTimeSec + count * stepSec;
  if (lastFutureTimeSec <= 0 || targetLast - lastFutureTimeSec > stepSec * 2) {
    return setFutureWhitespaceTail(series, newBarTimeSec, stepSec, count);
  }
  let cursor = lastFutureTimeSec;
  while (cursor < targetLast) {
    cursor += stepSec;
    series.update({ time: cursor as UTCTimestamp });
  }
  return cursor;
}

export function readVisiblePriceRange(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  paneHeight: number,
): { from: number; to: number } | null {
  const native = chart.priceScale('right').getVisibleRange();
  if (native && Number.isFinite(native.from) && Number.isFinite(native.to) && native.to > native.from) {
    return { from: native.from, to: native.to };
  }
  const low = series.coordinateToPrice(Math.max(20, paneHeight));
  const high = series.coordinateToPrice(0);
  if (low === null || high === null) return null;
  const lo = Math.min(Number(low), Number(high));
  const hi = Math.max(Number(low), Number(high));
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? { from: lo, to: hi } : null;
}

export function captureChartViewport(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  paneHeight: number,
  includePriceRange: boolean,
  futureCount = 0,
): ChartViewportState | null {
  const ts = chart.timeScale();
  const barSpacing = ts.options().barSpacing;
  const rightOffset = ts.scrollPosition() + futureCount;
  if (!Number.isFinite(barSpacing) || barSpacing <= 0 || !Number.isFinite(rightOffset)) return null;
  const vr = ts.getVisibleRange();
  const timeRange = vr ? { from: Number(vr.from), to: Number(vr.to) } : null;
  const validTime =
    timeRange && Number.isFinite(timeRange.from) && Number.isFinite(timeRange.to) && timeRange.to > timeRange.from
      ? timeRange
      : null;
  return {
    v: 2,
    barSpacing: Number(Math.min(80, Math.max(1.5, barSpacing)).toFixed(3)),
    rightOffset: Number(rightOffset.toFixed(3)),
    timeRange: validTime,
    priceRange: includePriceRange ? readVisiblePriceRange(chart, series, paneHeight) : null,
    updatedAtMs: Date.now(),
  };
}

/** Computes a padded vertical range directly from visible bars if lightweight-charts has not flushed autoscale yet. */
export function computeVisibleBarsPriceRange(
  bars: Bar[],
  logicalRange: { from: number; to: number } | null | undefined,
  topMargin = 0.14,
  bottomMargin = 0.12,
): { from: number; to: number } | null {
  if (bars.length === 0) return null;
  const lastIdx = bars.length - 1;
  let start = Math.max(0, lastIdx - 119);
  let end = lastIdx;
  if (logicalRange && Number.isFinite(logicalRange.from) && Number.isFinite(logicalRange.to)) {
    const cStart = Math.max(0, Math.floor(logicalRange.from));
    const cEnd = Math.min(lastIdx, Math.ceil(logicalRange.to));
    if (cEnd >= cStart) { start = cStart; end = cEnd; }
  }
  let minLow = Infinity;
  let maxHigh = -Infinity;
  for (let i = start; i <= end; i++) {
    if (bars[i].low < minLow) minLow = bars[i].low;
    if (bars[i].high > maxHigh) maxHigh = bars[i].high;
  }
  if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh)) return null;
  const span = maxHigh > minLow ? maxHigh - minLow : Math.max(Math.abs(maxHigh) * 0.002, 1e-4);
  const total = span / Math.max(0.2, 1 - topMargin - bottomMargin);
  return { from: minLow - total * bottomMargin, to: maxHigh + total * topMargin };
}

export function restoreChartViewport(
  chart: IChartApi,
  series: ISeriesApi<'Candlestick'>,
  paneHeight: number,
  bars: Bar[],
  panMode: ChartPanMode,
  saved: ChartViewportState | null,
  futureCount = 0,
): () => void {
  const ts = chart.timeScale();
  const ps = chart.priceScale('right');

  if (saved) {
    ts.applyOptions({ barSpacing: Math.min(80, Math.max(1.5, saved.barSpacing)) });
    const firstTime = bars[0]?.time ?? 0;
    const lastTime = bars[bars.length - 1]?.time ?? 0;
    const upgradedOffset =
      !saved.v && saved.rightOffset >= 0 && saved.rightOffset <= 18
        ? DEFAULT_RIGHT_GAP_BARS
        : saved.rightOffset;
    const pinnedHistorical =
      upgradedOffset < -5 &&
      saved.timeRange &&
      saved.timeRange.to >= firstTime &&
      saved.timeRange.from <= lastTime;

    if (pinnedHistorical && saved.timeRange) {
      try {
        ts.setVisibleRange({ from: saved.timeRange.from as Time, to: saved.timeRange.to as Time });
      } catch {
        ts.scrollToPosition(upgradedOffset - futureCount, false);
      }
    } else {
      ts.scrollToPosition(upgradedOffset - futureCount, false);
    }
  } else {
    ts.scrollToPosition(DEFAULT_RIGHT_GAP_BARS - futureCount, false);
  }

  if (panMode === 'free' && isPriceRangePlausible(saved?.priceRange, bars)) {
    ps.setAutoScale(false);
    ps.setVisibleRange(saved.priceRange);
    return () => {};
  }

  ps.setAutoScale(true);
  if (panMode !== 'free') return () => {};
  // Fit fresh symbol/timeframe candles first, rejecting any stale cross-symbol scale before locking Free Pan
  let cancelled = false;
  const rafId = requestAnimationFrame(() => {
    if (cancelled) return;
    try {
      const native = readVisiblePriceRange(chart, series, paneHeight);
      const fitted = isPriceRangePlausible(native, bars)
        ? native
        : computeVisibleBarsPriceRange(bars, ts.getVisibleLogicalRange());
      if (fitted) {
        ps.setAutoScale(false);
        ps.setVisibleRange(fitted);
      }
    } catch {
      // Chart already disposed before frame ran
    }
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}
