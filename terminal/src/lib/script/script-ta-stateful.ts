import { pushBuf, taAtr, taRma, taTr } from './script-ta';
import type { TaSeriesStore } from './script-ta';
import type { ScriptRuntimeVal } from './script.types';

export function makeTuple(...items: ScriptRuntimeVal[]): ScriptRuntimeVal {
  return { __tuple: items };
}

export function taVwap(ctx: TaSeriesStore, key: string, src: number | null): number | null {
  const bar = ctx.bars[ctx.barIdx];
  if (!bar || src === null) return null;
  const day = Math.floor(bar.time / 86_400);
  const st = (ctx.store.get(key) as { day: number; pv: number; v: number } | undefined) ?? { day: -1, pv: 0, v: 0 };
  if (st.day !== day) { st.day = day; st.pv = 0; st.v = 0; }
  const w = bar.volume > 0 ? bar.volume : 1;
  st.pv += src * w;
  st.v += w;
  ctx.store.set(key, st);
  return st.v > 0 ? st.pv / st.v : src;
}

export function taSupertrend(ctx: TaSeriesStore, key: string, factor: number, atrLen: number): ScriptRuntimeVal {
  const bar = ctx.bars[ctx.barIdx];
  const atr = taAtr(ctx, `${key}:atr`, atrLen);
  if (!bar || atr === null) return makeTuple(null, 1);
  const hl2 = (bar.high + bar.low) / 2;
  let upper = hl2 + factor * atr;
  let lower = hl2 - factor * atr;
  const st = ctx.store.get(key) as { upper: number; lower: number; dir: number; prevClose: number } | undefined;
  if (!st) {
    const dir = bar.close >= hl2 ? -1 : 1;
    ctx.store.set(key, { upper, lower, dir, prevClose: bar.close });
    return makeTuple(dir === -1 ? lower : upper, dir);
  }
  lower = lower > st.lower || st.prevClose < st.lower ? lower : st.lower;
  upper = upper < st.upper || st.prevClose > st.upper ? upper : st.upper;
  let dir = st.dir;
  if (st.dir === -1 && bar.close < lower) dir = 1;
  else if (st.dir === 1 && bar.close > upper) dir = -1;
  ctx.store.set(key, { upper, lower, dir, prevClose: bar.close });
  return makeTuple(dir === -1 ? lower : upper, dir);
}

export function taPivot(ctx: TaSeriesStore, key: string, src: number | null, left: number, right: number, high: boolean): number | null {
  const l = Math.max(1, Math.floor(left));
  const r = Math.max(1, Math.floor(right));
  const buf = pushBuf(ctx.store, key, src);
  if (buf.length < l + r + 1) return null;
  const pIdx = buf.length - 1 - r;
  const pVal = buf[pIdx];
  if (pVal === null) return null;
  for (let i = pIdx - l; i <= pIdx + r; i += 1) {
    if (i === pIdx) continue;
    const v = buf[i];
    if (v === null) return null;
    if (high ? (i < pIdx ? v > pVal : v >= pVal) : (i < pIdx ? v < pVal : v <= pVal)) return null;
  }
  return pVal;
}

export function taDmi(ctx: TaSeriesStore, key: string, diLen: number, adxSmooth: number): ScriptRuntimeVal {
  const cur = ctx.bars[ctx.barIdx];
  const prev = ctx.barIdx > 0 ? ctx.bars[ctx.barIdx - 1] : null;
  const upMove = prev ? cur.high - prev.high : 0;
  const dnMove = prev ? prev.low - cur.low : 0;
  const plusDm = upMove > dnMove && upMove > 0 ? upMove : 0;
  const minusDm = dnMove > upMove && dnMove > 0 ? dnMove : 0;
  const trSm = taRma(ctx, `${key}:tr`, taTr(ctx, true), diLen);
  const pSm = taRma(ctx, `${key}:p`, plusDm, diLen);
  const mSm = taRma(ctx, `${key}:m`, minusDm, diLen);
  const plus = trSm && pSm !== null ? (100 * pSm) / trSm : null;
  const minus = trSm && mSm !== null ? (100 * mSm) / trSm : null;
  const sum = plus !== null && minus !== null ? plus + minus : 0;
  const dx = plus !== null && minus !== null ? (sum === 0 ? 0 : (100 * Math.abs(plus - minus)) / sum) : null;
  return makeTuple(plus, minus, taRma(ctx, `${key}:adx`, dx, adxSmooth));
}

export function taSar(ctx: TaSeriesStore, key: string, start: number, inc: number, maxAf: number): number | null {
  const bar = ctx.bars[ctx.barIdx];
  if (!bar) return null;
  const st = ctx.store.get(key) as { bull: boolean; sar: number; ep: number; af: number } | undefined;
  if (!st) {
    const bull = bar.close >= bar.open;
    const init = { bull, sar: bull ? bar.low : bar.high, ep: bull ? bar.high : bar.low, af: start };
    ctx.store.set(key, init);
    return init.sar;
  }
  let sar = st.sar + st.af * (st.ep - st.sar);
  let { bull, ep, af } = st;
  const prev1 = ctx.barIdx >= 1 ? ctx.bars[ctx.barIdx - 1] : null;
  const prev2 = ctx.barIdx >= 2 ? ctx.bars[ctx.barIdx - 2] : null;
  if (bull) {
    if (prev1) sar = Math.min(sar, prev1.low);
    if (prev2) sar = Math.min(sar, prev2.low);
    if (bar.low < sar) { bull = false; sar = Math.max(ep, bar.high); ep = bar.low; af = start; }
    else if (bar.high > ep) { ep = bar.high; af = Math.min(maxAf, af + inc); }
  } else {
    if (prev1) sar = Math.max(sar, prev1.high);
    if (prev2) sar = Math.max(sar, prev2.high);
    if (bar.high > sar) { bull = true; sar = Math.min(ep, bar.low); ep = bar.high; af = start; }
    else if (bar.low < ep) { ep = bar.low; af = Math.min(maxAf, af + inc); }
  }
  ctx.store.set(key, { bull, sar, ep, af });
  return sar;
}
