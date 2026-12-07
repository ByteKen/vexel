import type { Bar } from '@/lib/market/market.types';
import type { ScriptRuntimeVal } from './script.types';

export interface TaSeriesStore {
  readonly bars: readonly Bar[];
  readonly barIdx: number;
  readonly store: Map<string, unknown>;
}

export function asNum(v: ScriptRuntimeVal | undefined): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return null;
}

export function pushBuf(store: Map<string, unknown>, key: string, v: number | null): Array<number | null> {
  let arr = store.get(key) as Array<number | null> | undefined;
  if (!arr) { arr = []; store.set(key, arr); }
  arr.push(v);
  return arr;
}

function getBuf(store: Map<string, unknown>, key: string): Array<number | null> {
  return (store.get(key) as Array<number | null> | undefined) ?? [];
}

export function taSma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let sum = 0;
  for (let i = buf.length - len; i < buf.length; i += 1) {
    const v = buf[i];
    if (v === null) return null;
    sum += v;
  }
  return sum / len;
}

export function taEma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const state = (ctx.store.get(key) as { prev: number | null; seed: number[] } | undefined) ?? { prev: null, seed: [] };
  ctx.store.set(key, state);
  if (src === null) return state.prev;
  if (state.prev === null) {
    state.seed.push(src);
    if (state.seed.length < len) return null;
    state.prev = state.seed.reduce((a, b) => a + b, 0) / len;
    return state.prev;
  }
  const alpha = 2 / (len + 1);
  state.prev = alpha * src + (1 - alpha) * state.prev;
  return state.prev;
}

/** Wilder's smoothed moving average (alpha = 1 / length). */
export function taRma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const state = (ctx.store.get(key) as { prev: number | null; seed: number[] } | undefined) ?? { prev: null, seed: [] };
  ctx.store.set(key, state);
  if (src === null) return state.prev;
  if (state.prev === null) {
    state.seed.push(src);
    if (state.seed.length < len) return null;
    state.prev = state.seed.reduce((a, b) => a + b, 0) / len;
    return state.prev;
  }
  const alpha = 1 / len;
  state.prev = alpha * src + (1 - alpha) * state.prev;
  return state.prev;
}

export function taWma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let num = 0;
  let den = 0;
  for (let i = 0; i < len; i += 1) {
    const v = buf[buf.length - len + i];
    if (v === null) return null;
    const w = i + 1;
    num += v * w;
    den += w;
  }
  return num / den;
}

export function taVwma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const vol = ctx.bars[ctx.barIdx]?.volume ?? 0;
  const pv = taSma(ctx, `${key}:pv`, src !== null ? src * vol : null, lenRaw);
  const vs = taSma(ctx, `${key}:vs`, vol, lenRaw);
  if (pv === null || vs === null || vs === 0) return null;
  return pv / vs;
}

export function taHma(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const half = Math.max(1, Math.floor(len / 2));
  const sqrtL = Math.max(1, Math.round(Math.sqrt(len)));
  const w1 = taWma(ctx, `${key}:w1`, src, half);
  const w2 = taWma(ctx, `${key}:w2`, src, len);
  return taWma(ctx, `${key}:w3`, w1 !== null && w2 !== null ? 2 * w1 - w2 : null, sqrtL);
}

export function taTr(ctx: TaSeriesStore, handleNa = false): number | null {
  const cur = ctx.bars[ctx.barIdx];
  if (!cur) return null;
  if (ctx.barIdx === 0) return handleNa ? cur.high - cur.low : null;
  const prevClose = ctx.bars[ctx.barIdx - 1].close;
  return Math.max(cur.high - cur.low, Math.abs(cur.high - prevClose), Math.abs(cur.low - prevClose));
}

export function taAtr(ctx: TaSeriesStore, key: string, lenRaw: number): number | null {
  return taRma(ctx, key, taTr(ctx, true), lenRaw);
}

export function taRsi(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const buf = pushBuf(ctx.store, `${key}:src`, src);
  const prev = buf.length >= 2 ? buf[buf.length - 2] : null;
  const delta = src !== null && prev !== null ? src - prev : null;
  const up = taRma(ctx, `${key}:up`, delta !== null ? Math.max(delta, 0) : null, lenRaw);
  const dn = taRma(ctx, `${key}:dn`, delta !== null ? Math.max(-delta, 0) : null, lenRaw);
  if (up === null || dn === null) return null;
  if (dn === 0) return 100;
  if (up === 0) return 0;
  return 100 - 100 / (1 + up / dn);
}

export function taStdev(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number, biased = true): number | null {
  const v = taVariance(ctx, key, src, lenRaw, biased);
  return v !== null ? Math.sqrt(Math.max(0, v)) : null;
}

export function taVariance(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number, biased = true): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let sum = 0;
  for (let i = buf.length - len; i < buf.length; i += 1) {
    const x = buf[i];
    if (x === null) return null;
    sum += x;
  }
  const mean = sum / len;
  let sq = 0;
  for (let i = buf.length - len; i < buf.length; i += 1) {
    const d = (buf[i] as number) - mean;
    sq += d * d;
  }
  const den = biased ? len : Math.max(1, len - 1);
  return sq / den;
}

export function taHighest(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let best = -Infinity;
  for (let i = buf.length - len; i < buf.length; i += 1) {
    const v = buf[i];
    if (v === null) return null;
    if (v > best) best = v;
  }
  return best;
}

export function taLowest(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let best = Infinity;
  for (let i = buf.length - len; i < buf.length; i += 1) {
    const v = buf[i];
    if (v === null) return null;
    if (v < best) best = v;
  }
  return best;
}

export function taChange(ctx: TaSeriesStore, key: string, src: number | null, lenRaw = 1): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (src === null || buf.length <= len) return null;
  const prev = buf[buf.length - 1 - len];
  return prev === null ? null : src - prev;
}

export function taCross(
  ctx: TaSeriesStore,
  key: string,
  a: number | null,
  b: number | null,
  mode: 'over' | 'under' | 'either',
): boolean {
  const ba = pushBuf(ctx.store, `${key}:a`, a);
  const bb = pushBuf(ctx.store, `${key}:b`, b);
  if (ba.length < 2 || bb.length < 2) return false;
  const pa = ba[ba.length - 2];
  const pb = bb[bb.length - 2];
  if (a === null || b === null || pa === null || pb === null) return false;
  const over = a > b && pa <= pb;
  const under = a < b && pa >= pb;
  return mode === 'over' ? over : mode === 'under' ? under : over || under;
}

export function taExtremumBars(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number, high: boolean): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let bestIdx = 0;
  let bestVal = high ? -Infinity : Infinity;
  for (let off = 0; off < len; off += 1) {
    const v = buf[buf.length - 1 - off];
    if (v === null) return null;
    if (high ? v > bestVal : v < bestVal) { bestVal = v; bestIdx = off; }
  }
  return -bestIdx;
}

export function taCum(ctx: TaSeriesStore, key: string, src: number | null): number | null {
  const prev = (ctx.store.get(key) as number | undefined) ?? 0;
  if (src === null) return prev;
  const next = prev + src;
  ctx.store.set(key, next);
  return next;
}

export function taLinreg(ctx: TaSeriesStore, key: string, src: number | null, lenRaw: number, offset = 0): number | null {
  const len = Math.max(1, Math.floor(lenRaw));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < len) return null;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
  for (let i = 0; i < len; i += 1) {
    const y = buf[buf.length - len + i];
    if (y === null) return null;
    sumX += i; sumY += y; sumXY += i * y; sumX2 += i * i;
  }
  const den = len * sumX2 - sumX * sumX;
  const slope = den === 0 ? 0 : (len * sumXY - sumX * sumY) / den;
  const intercept = (sumY - slope * sumX) / len;
  return intercept + slope * (len - 1 - offset);
}

export { getBuf };
