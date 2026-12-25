import { lowerBoundBarTime, sliceBarsByTimeRange } from '@/lib/market/chart-render-perf-utils';
import type { Bar, Timeframe } from '@/lib/market/market.types';

export const DEFAULT_VP_ROWS = 24;
export const DEFAULT_VP_VALUE_AREA_PCT = 0.7;

const vwapMemo = new WeakMap<readonly Bar[], Map<string, VwapPoint[]>>();
const vpMemo = new WeakMap<readonly Bar[], Map<string, VolumeProfileResult | null>>();

function barsTailSig(bars: readonly Bar[]): string {
  const n = bars.length;
  if (n === 0) return '0';
  const last = bars[n - 1];
  return `${n}:${bars[0].time}:${last.time}:${last.high}:${last.low}:${last.close}:${last.volume}`;
}

export interface VwapPoint {
  time: number;
  vwap: number;
  upper: number;
  lower: number;
}

export function computeAnchoredVwap(bars: readonly Bar[], anchorTime: number): VwapPoint[] {
  if (bars.length === 0) return [];
  const key = `${anchorTime}|${barsTailSig(bars)}`;
  let bucket = vwapMemo.get(bars);
  const cached = bucket?.get(key);
  if (cached) return cached;

  const out: VwapPoint[] = [];
  let sumVol = 0;
  let sumPV = 0;
  let sumP2V = 0;
  for (let i = lowerBoundBarTime(bars, anchorTime); i < bars.length; i += 1) {
    const b = bars[i];
    const tp = (b.high + b.low + b.close) / 3;
    const vol = Math.max(1, Number.isFinite(b.volume) ? b.volume : 1);
    sumVol += vol;
    sumPV += tp * vol;
    sumP2V += tp * tp * vol;
    const vwap = sumPV / sumVol;
    const std = Math.sqrt(Math.max(0, sumP2V / sumVol - vwap * vwap));
    out.push({ time: b.time, vwap, upper: vwap + std, lower: vwap - std });
  }

  if (!bucket) { bucket = new Map(); vwapMemo.set(bars, bucket); }
  if (bucket.size > 24) bucket.clear();
  bucket.set(key, out);
  return out;
}

export interface VolumeProfileRow {
  low: number;
  high: number;
  mid: number;
  upVol: number;
  downVol: number;
  total: number;
  inValueArea: boolean;
}

export interface VolumeProfileResult {
  rows: VolumeProfileRow[];
  maxVol: number;
  totalVol: number;
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
  minPrice: number;
  maxPrice: number;
  barCount: number;
  startTime: number;
  endTime: number;
  sourceTf?: Timeframe;
}

/** Chooses TradingView-style lower intrabar timeframe for accurate volume distribution across wicks. */
export function resolveVpIntrabarTimeframe(chartStepSec: number): Timeframe | null {
  if (chartStepSec <= 60) return null;
  if (chartStepSec <= 1_800) return '1m';
  if (chartStepSec <= 14_400) return '5m';
  if (chartStepSec <= 86_400) return '15m';
  return '1H';
}

/**
 * Selects intrabar slices covering `[loT, hiT + chartStepSec)` when available and complete,
 * falling back cleanly to chart-TF bars when historical intrabar depth is unavailable.
 */
export function selectVolumeProfileBars(
  chartBars: readonly Bar[],
  loT: number,
  hiT: number,
  chartStepSec: number,
  intrabarBars?: readonly Bar[],
  intrabarTf?: Timeframe | null,
): { bars: Bar[]; sourceTf?: Timeframe; minPrice: number; maxPrice: number } | null {
  const safeStep = Math.max(1, chartStepSec);
  const hiExclusive = hiT + safeStep;
  const chartSlice = sliceBarsByTimeRange(chartBars, loT, hiT, false);
  if (chartSlice.length === 0) return null;

  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const b of chartSlice) {
    if (b.low < minPrice) minPrice = b.low;
    if (b.high > maxPrice) maxPrice = b.high;
  }

  if (intrabarBars && intrabarBars.length > 0 && intrabarTf) {
    const intraSlice = sliceBarsByTimeRange(intrabarBars, loT, hiExclusive, true);
    const first = intraSlice[0];
    const last = intraSlice[intraSlice.length - 1];
    const coversStart = first && first.time <= chartSlice[0].time + safeStep;
    const coversEnd = last && last.time >= chartSlice[chartSlice.length - 1].time - safeStep;
    if (intraSlice.length >= chartSlice.length && coversStart && coversEnd) {
      for (const b of intraSlice) {
        if (b.low < minPrice) minPrice = b.low;
        if (b.high > maxPrice) maxPrice = b.high;
      }
      return { bars: intraSlice, sourceTf: intrabarTf, minPrice, maxPrice };
    }
  }

  return { bars: chartSlice, minPrice, maxPrice };
}

export function computeVolumeProfile(
  bars: readonly Bar[],
  tStart: number,
  tEnd: number,
  rowCount = DEFAULT_VP_ROWS,
  valueAreaPct = DEFAULT_VP_VALUE_AREA_PCT,
  opts?: { chartStepSec?: number; intrabarBars?: readonly Bar[]; intrabarTf?: Timeframe | null },
): VolumeProfileResult | null {
  const loT = Math.min(tStart, tEnd);
  const hiT = Math.max(tStart, tEnd);
  const intraKey = opts?.intrabarBars ? barsTailSig(opts.intrabarBars) : '0';
  const cacheKey = `${loT}|${hiT}|${rowCount}|${valueAreaPct}|${opts?.chartStepSec ?? 60}|${opts?.intrabarTf ?? ''}|${barsTailSig(bars)}|${intraKey}`;
  let bucket = vpMemo.get(bars);
  if (bucket?.has(cacheKey)) return bucket.get(cacheKey) ?? null;

  const selected = selectVolumeProfileBars(bars, loT, hiT, opts?.chartStepSec ?? 60, opts?.intrabarBars, opts?.intrabarTf);
  if (!selected) {
    if (!bucket) { bucket = new Map(); vpMemo.set(bars, bucket); }
    if (bucket.size > 32) bucket.clear();
    bucket.set(cacheKey, null);
    return null;
  }

  const { bars: slice, sourceTf, minPrice: minP, maxPrice: maxP } = selected;
  const span = maxP - minP;
  if (!Number.isFinite(span) || span <= 1e-12) return null;

  const n = Math.max(8, Math.min(64, rowCount));
  const step = span / n;
  const rows: VolumeProfileRow[] = Array.from({ length: n }, (_, i) => ({
    low: minP + i * step,
    high: minP + (i + 1) * step,
    mid: minP + (i + 0.5) * step,
    upVol: 0,
    downVol: 0,
    total: 0,
    inValueArea: false,
  }));

  let totalVol = 0;
  for (const b of slice) {
    const vol = Math.max(1, Number.isFinite(b.volume) ? b.volume : 1);
    const isUp = b.close >= b.open;
    const bSpan = b.high - b.low;
    const i0 = Math.max(0, Math.min(n - 1, Math.floor((b.low - minP) / step)));
    const i1 = Math.max(0, Math.min(n - 1, Math.floor((b.high - minP) / step)));
    if (bSpan <= 1e-12 || i0 === i1) {
      if (isUp) rows[i0].upVol += vol; else rows[i0].downVol += vol;
      rows[i0].total += vol;
    } else {
      for (let i = i0; i <= i1; i++) {
        const overlap = Math.max(0, Math.min(b.high, rows[i].high) - Math.max(b.low, rows[i].low));
        const share = vol * (overlap / bSpan);
        if (isUp) rows[i].upVol += share; else rows[i].downVol += share;
        rows[i].total += share;
      }
    }
    totalVol += vol;
  }

  let pocIdx = 0;
  let maxVol = -1;
  const midIdx = (n - 1) / 2;
  for (let i = 0; i < n; i++) {
    const t = rows[i].total;
    if (t > maxVol || (Math.abs(t - maxVol) <= 1e-9 && Math.abs(i - midIdx) < Math.abs(pocIdx - midIdx))) {
      maxVol = t;
      pocIdx = i;
    }
  }

  // Standard 2-row dual-step Value Area expansion (matches TradingView FRVP & Market Profile)
  rows[pocIdx].inValueArea = true;
  let vaVol = rows[pocIdx].total;
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  const targetVa = totalVol * Math.max(0.5, Math.min(0.9, valueAreaPct));

  while (vaVol < targetVa && (loIdx > 0 || hiIdx < n - 1)) {
    const upAvail = Math.min(2, n - 1 - hiIdx);
    const dnAvail = Math.min(2, loIdx);
    const upSum = upAvail === 0 ? -1 : rows[hiIdx + 1].total + (upAvail === 2 ? rows[hiIdx + 2].total : 0);
    const dnSum = dnAvail === 0 ? -1 : rows[loIdx - 1].total + (dnAvail === 2 ? rows[loIdx - 2].total : 0);

    if (upSum >= dnSum) {
      for (let k = 0; k < upAvail && vaVol < targetVa; k++) {
        hiIdx++;
        rows[hiIdx].inValueArea = true;
        vaVol += rows[hiIdx].total;
      }
    } else {
      for (let k = 0; k < dnAvail && vaVol < targetVa; k++) {
        loIdx--;
        rows[loIdx].inValueArea = true;
        vaVol += rows[loIdx].total;
      }
    }
  }

  const res: VolumeProfileResult = {
    rows, maxVol, totalVol,
    pocPrice: rows[pocIdx].mid,
    vahPrice: rows[hiIdx].high,
    valPrice: rows[loIdx].low,
    minPrice: minP, maxPrice: maxP,
    barCount: slice.length,
    startTime: slice[0].time,
    endTime: slice[slice.length - 1].time,
    sourceTf,
  };
  if (!bucket) { bucket = new Map(); vpMemo.set(bars, bucket); }
  if (bucket.size > 32) bucket.clear();
  bucket.set(cacheKey, res);
  return res;
}
