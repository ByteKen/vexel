import { useEffect } from 'react';
import { LineStyle } from 'lightweight-charts';
import { buildTimeFormatOptions, toLightweightLineStyle } from '@/constants/chart-theme';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { resolveTimezoneOffsetMin, useChartAppearanceStore } from '@/stores/chart-appearance-state';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { Timeframe } from '@/lib/market/market.types';

export function useChartAppearanceSync(
  chart: IChartApi | null,
  candleSeries: ISeriesApi<'Candlestick'> | null,
  timeframe: Timeframe,
): void {
  const appearance = useChartAppearanceStore((s) => s.appearance);

  useEffect(() => {
    if (!chart || !candleSeries) return;

    const showVert = appearance.gridMode === 'both' || appearance.gridMode === 'vertical';
    const showHorz = appearance.gridMode === 'both' || appearance.gridMode === 'horizontal';
    const crossStyle = toLightweightLineStyle(appearance.crosshairStyle);

    candleSeries.applyOptions({
      upColor: appearance.showBody ? appearance.bullBody : 'transparent',
      downColor: appearance.showBody ? appearance.bearBody : 'transparent',
      borderVisible: appearance.showBorders,
      borderUpColor: appearance.bullBorder,
      borderDownColor: appearance.bearBorder,
      wickVisible: appearance.showWicks,
      wickUpColor: appearance.bullWick,
      wickDownColor: appearance.bearWick,
      priceLineVisible: appearance.showPriceLine,
    });

    const tzOverride = resolveTimezoneOffsetMin(appearance.timezone);
    const timeFmt = buildTimeFormatOptions(() => ({
      brokerOffsetSec: getBrokerOffsetSec(),
      isDailyOrHigher: timeframeSeconds(timeframe) >= 86_400,
      tzOverride,
    }));

    chart.applyOptions({
      layout: {
        textColor: appearance.scaleTextColor,
        fontSize: appearance.scaleFontSize,
      },
      grid: {
        vertLines: { visible: showVert, color: appearance.gridColor, style: LineStyle.Dashed },
        horzLines: { visible: showHorz, color: appearance.gridColor, style: LineStyle.Dashed },
      },
      crosshair: {
        vertLine: { color: appearance.crosshairColor, style: crossStyle },
        horzLine: { color: appearance.crosshairColor, style: crossStyle },
      },
      localization: timeFmt.localization,
      timeScale: timeFmt.timeScale,
    });
  }, [chart, candleSeries, timeframe, appearance]);
}
