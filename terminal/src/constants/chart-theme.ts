import { ColorType, CrosshairMode, LineStyle } from 'lightweight-charts';
import {
  formatCrosshairTime12h,
  formatTickMark12h,
  getBrokerOffsetSec,
} from '@/lib/market/chart-time-utils';
import type { ChartOptions, DeepPartial, TickMarkType, Time } from 'lightweight-charts';

export interface ChartTimeFormatContext {
  brokerOffsetSec: number | null;
  isDailyOrHigher: boolean;
  tzOverride?: number | 'broker' | null;
}

function toEpochSec(time: Time): number | null {
  if (typeof time === 'number' && Number.isFinite(time)) return time;
  if (typeof time === 'object' && time !== null && 'year' in time) {
    return Math.floor(Date.UTC(time.year, time.month - 1, time.day) / 1000);
  }
  return null;
}

export function buildTimeFormatOptions(
  getCtx: () => ChartTimeFormatContext,
): DeepPartial<ChartOptions> {
  return {
    localization: {
      timeFormatter: (time: Time) => {
        const sec = toEpochSec(time);
        if (sec === null) return '';
        const ctx = getCtx();
        return formatCrosshairTime12h(sec, ctx.brokerOffsetSec, ctx.isDailyOrHigher, ctx.tzOverride ?? null);
      },
    },
    timeScale: {
      tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => {
        const sec = toEpochSec(time);
        if (sec === null) return '';
        const ctx = getCtx();
        return formatTickMark12h(sec, Number(tickMarkType), ctx.brokerOffsetSec, ctx.isDailyOrHigher, ctx.tzOverride ?? null);
      },
    },
  };
}

export const CHART_THEME = {
  backgroundTop: '#151517',
  backgroundBottom: '#111113',
  surface: '#181818',
  grid: 'rgba(255, 255, 255, 0.036)',
  axisBorder: '#2b2b30',
  axisText: '#9898a2',
  crosshairLine: 'rgba(255, 255, 255, 0.32)',
  crosshairLabelBg: '#313136',
  crosshairLabelText: '#f4f4f6',

  // Exact TradingView candlesticks
  candleBull: '#089981',
  candleBear: '#f23645',
  volumeBull: 'rgba(8, 153, 129, 0.2)',
  volumeBear: 'rgba(242, 54, 69, 0.2)',

  // Clean monochrome neutral overlays
  ema21: 'rgba(255, 255, 255, 0.48)',
  vwap: 'rgba(200, 200, 200, 0.35)',
  pdhLine: 'rgba(255, 255, 255, 0.68)',
  ghostBorder: 'rgba(255, 255, 255, 0.55)',

  // Default drawing color (crisp TV white)
  drawingDefault: '#ffffff',
  drawingZoneFill: 'rgba(255, 255, 255, 0.08)',
  drawingFvgFill: 'rgba(255, 255, 255, 0.055)',

  // Active position lines
  entryLong: '#089981',
  entryShort: '#f23645',
  takeProfit: '#089981',
  stopLoss: '#f23645',
} as const;

export function toLightweightLineStyle(style: 'solid' | 'dashed' | 'dotted'): LineStyle {
  if (style === 'solid') return LineStyle.Solid;
  if (style === 'dotted') return LineStyle.Dotted;
  return LineStyle.Dashed;
}

export function buildChartOptions(
  width: number,
  height: number,
  getTimeCtx: () => ChartTimeFormatContext = () => ({
    brokerOffsetSec: getBrokerOffsetSec(),
    isDailyOrHigher: false,
  }),
): DeepPartial<ChartOptions> {
  const timeFmt = buildTimeFormatOptions(getTimeCtx);
  return {
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: CHART_THEME.axisText,
      fontFamily: '"JetBrains Mono", monospace',
      fontSize: 12,
      attributionLogo: false,
      panes: {
        enableResize: true,
        separatorColor: '#2b2b30',
        separatorHoverColor: 'rgba(255, 255, 255, 0.16)',
      },
    },
    grid: {
      vertLines: { color: CHART_THEME.grid, style: LineStyle.Dashed },
      horzLines: { color: CHART_THEME.grid, style: LineStyle.Dashed },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: {
        color: CHART_THEME.crosshairLine,
        width: 1,
        style: LineStyle.Dashed,
        labelBackgroundColor: CHART_THEME.crosshairLabelBg,
      },
      horzLine: {
        color: CHART_THEME.crosshairLine,
        width: 1,
        style: LineStyle.Dashed,
        labelBackgroundColor: CHART_THEME.crosshairLabelBg,
      },
    },
    rightPriceScale: {
      borderColor: CHART_THEME.axisBorder,
      scaleMargins: { top: 0.14, bottom: 0.18 },
    },
    localization: timeFmt.localization,
    timeScale: {
      borderColor: CHART_THEME.axisBorder,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 16,
      barSpacing: 8,
      tickMarkFormatter: timeFmt.timeScale?.tickMarkFormatter,
    },
    kineticScroll: {
      touch: true,
      mouse: false,
    },
    width,
    height,
  };
}
