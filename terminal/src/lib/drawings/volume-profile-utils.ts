import type { Bar } from '@/lib/market/market.types';

export interface VwapPoint {
  time: number;
  vwap: number;
  upper: number;
  lower: number;
}

export function computeAnchoredVwap(bars: readonly Bar[], anchorTime: number): VwapPoint[] {
  const out: VwapPoint[] = [];
  let sumVol = 0;
  let sumPV = 0;
  let sumP2V = 0;
  for (const b of bars) {
    if (b.time < anchorTime) continue;
    const tp = (b.high + b.low + b.close) / 3;
    const vol = Math.max(1, Number.isFinite(b.volume) ? b.volume : 1);
    sumVol += vol;
    sumPV += tp * vol;
    sumP2V += tp * tp * vol;
    const vwap = sumPV / sumVol;
    const std = Math.sqrt(Math.max(0, sumP2V / sumVol - vwap * vwap));
    out.push({ time: b.time, vwap, upper: vwap + std, lower: vwap - std });
  }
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
}

export function computeVolumeProfile(
  bars: readonly Bar[],
  tStart: number,
  tEnd: number,
  rowCount = 32,
  valueAreaPct = 0.7,
): VolumeProfileResult | null {
  const loT = Math.min(tStart, tEnd);
  const hiT = Math.max(tStart, tEnd);
  const slice = bars.filter((b) => b.time >= loT && b.time <= hiT);
  if (slice.length === 0) return null;

  let minP = Infinity;
  let maxP = -Infinity;
  for (const b of slice) {
    if (b.low < minP) minP = b.low;
    if (b.high > maxP) maxP = b.high;
  }
  const span = maxP - minP;
  if (span <= 1e-12) return null;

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
  let maxVol = 0;
  for (let i = 0; i < n; i++) {
    if (rows[i].total > maxVol) { maxVol = rows[i].total; pocIdx = i; }
  }
  rows[pocIdx].inValueArea = true;
  let vaVol = rows[pocIdx].total;
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  const targetVa = totalVol * valueAreaPct;

  while (vaVol < targetVa && (loIdx > 0 || hiIdx < n - 1)) {
    const upCand = hiIdx < n - 1 ? rows[hiIdx + 1].total : -1;
    const dnCand = loIdx > 0 ? rows[loIdx - 1].total : -1;
    if (upCand >= dnCand) { hiIdx++; rows[hiIdx].inValueArea = true; vaVol += rows[hiIdx].total; }
    else { loIdx--; rows[loIdx].inValueArea = true; vaVol += rows[loIdx].total; }
  }

  return {
    rows, maxVol, totalVol,
    pocPrice: rows[pocIdx].mid,
    vahPrice: rows[hiIdx].high,
    valPrice: rows[loIdx].low,
    minPrice: minP, maxPrice: maxP,
    barCount: slice.length,
    startTime: slice[0].time,
    endTime: slice[slice.length - 1].time,
  };
}
