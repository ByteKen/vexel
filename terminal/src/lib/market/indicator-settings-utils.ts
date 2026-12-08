import { parseTimeframeSpec } from './timeframe-utils';
import type { LinePoint } from './market-series-utils';
import type { Bar, Timeframe } from './market.types';

export type IndicatorSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4';
export type IndicatorLineStyle = 'solid' | 'dashed' | 'dotted';
export type VwapAnchor = 'session' | 'weekly';

export interface IndicatorVisibility {
  minutes: boolean;
  hours: boolean;
  days: boolean;
  weeks: boolean;
  months: boolean;
}

export interface EmaIndicatorConfig {
  length: number;
  source: IndicatorSource;
  offset: number;
  hidden: boolean;
  color: string;
  lineWidth: 1 | 2 | 3 | 4;
  lineStyle: IndicatorLineStyle;
  priceScaleLabel: boolean;
  statusLineValue: boolean;
  statusLineInputs: boolean;
  visibility: IndicatorVisibility;
}

export interface VwapIndicatorConfig {
  anchor: VwapAnchor;
  source: IndicatorSource;
  hidden: boolean;
  color: string;
  lineWidth: 1 | 2 | 3 | 4;
  lineStyle: IndicatorLineStyle;
  priceScaleLabel: boolean;
  statusLineValue: boolean;
  statusLineInputs: boolean;
  visibility: IndicatorVisibility;
}

export interface VolumeIndicatorConfig {
  hidden: boolean;
  upColor: string;
  downColor: string;
  priceScaleLabel: boolean;
  statusLineValue: boolean;
  visibility: IndicatorVisibility;
}

export interface ScriptPlotStyleOverride {
  visible?: boolean;
  color?: string;
  lineWidth?: 1 | 2 | 3 | 4;
  lineStyle?: IndicatorLineStyle;
}

export interface ScriptUiPrefs {
  hidden: boolean;
  plotStyles: Record<string, ScriptPlotStyleOverride>;
  priceScaleLabel: boolean;
  statusLineValue: boolean;
  statusLineInputs: boolean;
  visibility: IndicatorVisibility;
}

export const INDICATOR_SOURCES: readonly IndicatorSource[] = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'];

export const ALL_TIMEFRAME_VISIBILITY: IndicatorVisibility = {
  minutes: true, hours: true, days: true, weeks: true, months: true,
};

export const DEFAULT_EMA_CONFIG: EmaIndicatorConfig = {
  length: 21, source: 'close', offset: 0, hidden: false,
  color: '#a1a1aa', lineWidth: 1, lineStyle: 'solid',
  priceScaleLabel: false, statusLineValue: true, statusLineInputs: true,
  visibility: { ...ALL_TIMEFRAME_VISIBILITY },
};

export const DEFAULT_VWAP_CONFIG: VwapIndicatorConfig = {
  anchor: 'session', source: 'hlc3', hidden: false,
  color: '#d4d4d8', lineWidth: 1, lineStyle: 'dotted',
  priceScaleLabel: false, statusLineValue: true, statusLineInputs: true,
  visibility: { ...ALL_TIMEFRAME_VISIBILITY },
};

export const DEFAULT_VOLUME_CONFIG: VolumeIndicatorConfig = {
  hidden: false, upColor: '#089981', downColor: '#f23645',
  priceScaleLabel: false, statusLineValue: true,
  visibility: { ...ALL_TIMEFRAME_VISIBILITY },
};

export function createDefaultScriptUiPrefs(): ScriptUiPrefs {
  return {
    hidden: false, plotStyles: {},
    priceScaleLabel: false, statusLineValue: true, statusLineInputs: true,
    visibility: { ...ALL_TIMEFRAME_VISIBILITY },
  };
}

export function isVisibleOnTimeframe(vis: IndicatorVisibility | undefined, tf: Timeframe): boolean {
  if (!vis) return true;
  const spec = parseTimeframeSpec(tf);
  if (!spec) return true;
  switch (spec.unit) {
    case 'm': return vis.minutes;
    case 'H': return vis.hours;
    case 'D': return vis.days;
    case 'W': return vis.weeks;
    case 'M': return vis.months;
  }
}

export function readIndicatorSource(bar: Bar, source: IndicatorSource): number {
  switch (source) {
    case 'open': return bar.open;
    case 'high': return bar.high;
    case 'low': return bar.low;
    case 'hl2': return (bar.high + bar.low) / 2;
    case 'hlc3': return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4': return (bar.open + bar.high + bar.low + bar.close) / 4;
    default: return bar.close;
  }
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = Number.parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Computes a configurable EMA series supporting any length (1..500), OHLC source, and bar offset. */
export function computeConfigurableEma(
  bars: readonly Bar[],
  cfg: Pick<EmaIndicatorConfig, 'length' | 'source' | 'offset'>,
  precision: number,
  stepSec = 0,
): LinePoint[] {
  if (bars.length === 0) return [];
  const len = Math.max(1, Math.min(500, Math.round(cfg.length || 21)));
  const k = 2 / (len + 1);
  const raw: number[] = new Array(bars.length);
  let emaVal = readIndicatorSource(bars[0], cfg.source);
  for (let i = 0; i < bars.length; i += 1) {
    const px = readIndicatorSource(bars[i], cfg.source);
    emaVal = i === 0 ? px : px * k + emaVal * (1 - k);
    raw[i] = Number(emaVal.toFixed(precision));
  }
  const offset = Math.max(-200, Math.min(200, Math.round(cfg.offset || 0)));
  if (offset === 0) return bars.map((b, i) => ({ time: b.time, value: raw[i] }));

  const out: LinePoint[] = [];
  for (let i = 0; i < bars.length; i += 1) {
    const targetIdx = i + offset;
    if (targetIdx >= 0 && targetIdx < bars.length) {
      out.push({ time: bars[targetIdx].time, value: raw[i] });
    } else if (targetIdx >= bars.length && stepSec > 0) {
      const extra = targetIdx - (bars.length - 1);
      out.push({ time: bars[bars.length - 1].time + extra * stepSec, value: raw[i] });
    }
  }
  return out;
}

/** Computes configurable VWAP with daily (session) or Sunday-anchored weekly resets. */
export function computeConfigurableVwap(
  bars: readonly Bar[],
  cfg: Pick<VwapIndicatorConfig, 'anchor' | 'source'>,
  precision: number,
): LinePoint[] {
  if (bars.length === 0) return [];
  const out: LinePoint[] = [];
  const sunOff = 3 * 86_400;
  let curBucket = -1;
  let cumPv = 0;
  let cumVol = 0;
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const bucket = cfg.anchor === 'weekly'
      ? Math.floor((b.time + sunOff) / 604_800)
      : Math.floor(b.time / 86_400);
    if (bucket !== curBucket) {
      curBucket = bucket;
      cumPv = 0;
      cumVol = 0;
    }
    const px = readIndicatorSource(b, cfg.source);
    const vol = Math.max(b.volume, 1);
    cumPv += px * vol;
    cumVol += vol;
    out.push({ time: b.time, value: Number((cumPv / cumVol).toFixed(precision)) });
  }
  return out;
}

export interface BuiltinReadout {
  ema: number | null;
  vwap: number | null;
}

const readoutListeners = new Set<(r: BuiltinReadout) => void>();
let latestBuiltinReadout: BuiltinReadout = { ema: null, vwap: null };

export function publishBuiltinReadout(next: BuiltinReadout): void {
  latestBuiltinReadout = next;
  for (const fn of readoutListeners) fn(next);
}

export function getLatestBuiltinReadout(): BuiltinReadout {
  return latestBuiltinReadout;
}

export function subscribeBuiltinReadout(fn: (r: BuiltinReadout) => void): () => void {
  readoutListeners.add(fn);
  fn(latestBuiltinReadout);
  return () => { readoutListeners.delete(fn); };
}

export interface VolumeReadoutState {
  volume: number | null;
  rising: boolean;
}

const volListeners = new Set<(r: VolumeReadoutState) => void>();
let latestVolReadout: VolumeReadoutState = { volume: null, rising: true };

export function publishVolumeReadout(volume: number | null, rising: boolean): void {
  if (latestVolReadout.volume === volume && latestVolReadout.rising === rising) return;
  latestVolReadout = { volume, rising };
  for (const fn of volListeners) fn(latestVolReadout);
}

export function subscribeVolumeReadout(fn: (r: VolumeReadoutState) => void): () => void {
  volListeners.add(fn);
  fn(latestVolReadout);
  return () => { volListeners.delete(fn); };
}
