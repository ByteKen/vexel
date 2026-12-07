import {
  asNum, pushBuf, taAtr, taChange, taCross, taCum, taEma, taExtremumBars,
  taHighest, taHma, taLinreg, taLowest, taRma, taRsi, taSma, taStdev, taTr,
  taVariance, taVwma, taWma,
} from './script-ta';
import { makeTuple, taDmi, taPivot, taSar, taSupertrend, taVwap } from './script-ta-stateful';
import type { TaSeriesStore } from './script-ta';
import type { ScriptRuntimeVal } from './script.types';

/** Dispatches any `ta.<fn>` call (plus common legacy v4 unprefixed aliases). */
export function dispatchTaCall(
  fn: string,
  ctx: TaSeriesStore,
  key: string,
  getArg: (idx: number, ...names: string[]) => ScriptRuntimeVal | undefined,
): ScriptRuntimeVal | undefined {
  const bar = ctx.bars[ctx.barIdx];
  const hlc3 = bar ? (bar.high + bar.low + bar.close) / 3 : null;
  switch (fn) {
    case 'sma': return taSma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'ema': return taEma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'rma': return taRma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'wma': return taWma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'vwma': return taVwma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'hma': return taHma(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'rsi': return taRsi(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14);
    case 'tr': return taTr(ctx, Boolean(getArg(0, 'handle_na')));
    case 'atr': return taAtr(ctx, key, asNum(getArg(0, 'length')) ?? 14);
    case 'vwap': return taVwap(ctx, key, asNum(getArg(0, 'source')) ?? hlc3);
    case 'macd': {
      const src = asNum(getArg(0, 'source'));
      const fast = taEma(ctx, `${key}:f`, src, asNum(getArg(1, 'fastlen')) ?? 12);
      const slow = taEma(ctx, `${key}:s`, src, asNum(getArg(2, 'slowlen')) ?? 26);
      const line = fast !== null && slow !== null ? fast - slow : null;
      const sig = taEma(ctx, `${key}:sig`, line, asNum(getArg(3, 'siglen')) ?? 9);
      return makeTuple(line, sig, line !== null && sig !== null ? line - sig : null);
    }
    case 'bb': {
      const src = asNum(getArg(0, 'source'));
      const len = asNum(getArg(1, 'length')) ?? 20;
      const mult = asNum(getArg(2, 'mult')) ?? 2;
      const basis = taSma(ctx, `${key}:m`, src, len);
      const dev = taStdev(ctx, `${key}:d`, src, len, true);
      return makeTuple(basis, basis !== null && dev !== null ? basis + mult * dev : null, basis !== null && dev !== null ? basis - mult * dev : null);
    }
    case 'bbw': {
      const src = asNum(getArg(0, 'source'));
      const len = asNum(getArg(1, 'length')) ?? 20;
      const mult = asNum(getArg(2, 'mult')) ?? 2;
      const basis = taSma(ctx, `${key}:m`, src, len);
      const dev = taStdev(ctx, `${key}:d`, src, len, true);
      return basis && dev !== null ? (2 * mult * dev) / basis : null;
    }
    case 'kc': {
      const src = asNum(getArg(0, 'source'));
      const len = asNum(getArg(1, 'length')) ?? 20;
      const mult = asNum(getArg(2, 'mult')) ?? 1.5;
      const mid = taEma(ctx, `${key}:m`, src, len);
      const rng = getArg(3, 'useTrueRange') !== false ? taAtr(ctx, `${key}:r`, len) : taRma(ctx, `${key}:r`, bar ? bar.high - bar.low : null, len);
      return makeTuple(mid, mid !== null && rng !== null ? mid + mult * rng : null, mid !== null && rng !== null ? mid - mult * rng : null);
    }
    case 'stoch': {
      const len = asNum(getArg(3, 'length')) ?? 14;
      const c = asNum(getArg(0, 'source'));
      const hh = taHighest(ctx, `${key}:h`, asNum(getArg(1, 'high')), len);
      const ll = taLowest(ctx, `${key}:l`, asNum(getArg(2, 'low')), len);
      return c === null || hh === null || ll === null ? null : hh === ll ? 50 : ((c - ll) / (hh - ll)) * 100;
    }
    case 'cci': {
      const src = asNum(getArg(0, 'source')) ?? hlc3;
      const len = Math.max(1, Math.floor(asNum(getArg(1, 'length')) ?? 20));
      const buf = pushBuf(ctx.store, `${key}:b`, src);
      if (buf.length < len || src === null) return null;
      let sum = 0;
      for (let i = buf.length - len; i < buf.length; i += 1) { if (buf[i] === null) return null; sum += buf[i] as number; }
      const mean = sum / len;
      let mad = 0;
      for (let i = buf.length - len; i < buf.length; i += 1) mad += Math.abs((buf[i] as number) - mean);
      mad /= len;
      return mad === 0 ? 0 : (src - mean) / (0.015 * mad);
    }
    case 'mfi': {
      const src = asNum(getArg(0, 'source')) ?? hlc3;
      const len = asNum(getArg(1, 'length')) ?? 14;
      const buf = pushBuf(ctx.store, `${key}:s`, src);
      const prev = buf.length >= 2 ? buf[buf.length - 2] : null;
      const mf = src !== null ? src * (bar?.volume ?? 0) : null;
      const pos = taSma(ctx, `${key}:p`, prev !== null && src !== null && mf !== null ? (src > prev ? mf : 0) : null, len);
      const neg = taSma(ctx, `${key}:n`, prev !== null && src !== null && mf !== null ? (src < prev ? mf : 0) : null, len);
      return pos === null || neg === null ? null : neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
    }
    case 'obv': {
      const prev = ctx.barIdx > 0 ? ctx.bars[ctx.barIdx - 1].close : bar.close;
      return taCum(ctx, key, (bar.close > prev ? 1 : bar.close < prev ? -1 : 0) * bar.volume);
    }
    case 'mom':
    case 'change': return taChange(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 1);
    case 'roc': {
      const src = asNum(getArg(0, 'source'));
      const len = Math.max(1, Math.floor(asNum(getArg(1, 'length')) ?? 9));
      const buf = pushBuf(ctx.store, key, src);
      if (src === null || buf.length <= len) return null;
      const prev = buf[buf.length - 1 - len];
      return prev === null || prev === 0 ? null : ((src - prev) / prev) * 100;
    }
    case 'highest': {
      const a0 = getArg(0, 'source'), a1 = getArg(1, 'length');
      return a1 === undefined ? taHighest(ctx, key, bar?.high ?? null, asNum(a0) ?? 14) : taHighest(ctx, key, asNum(a0), asNum(a1) ?? 14);
    }
    case 'lowest': {
      const a0 = getArg(0, 'source'), a1 = getArg(1, 'length');
      return a1 === undefined ? taLowest(ctx, key, bar?.low ?? null, asNum(a0) ?? 14) : taLowest(ctx, key, asNum(a0), asNum(a1) ?? 14);
    }
    case 'highestbars': return taExtremumBars(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14, true);
    case 'lowestbars': return taExtremumBars(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14, false);
    case 'stdev': return taStdev(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 20, getArg(2, 'biased') !== false);
    case 'variance': return taVariance(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 20, getArg(2, 'biased') !== false);
    case 'cum': return taCum(ctx, key, asNum(getArg(0, 'source')));
    case 'linreg': return taLinreg(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'length')) ?? 14, asNum(getArg(2, 'offset')) ?? 0);
    case 'crossover': return taCross(ctx, key, asNum(getArg(0, 'source1')), asNum(getArg(1, 'source2')), 'over');
    case 'crossunder': return taCross(ctx, key, asNum(getArg(0, 'source1')), asNum(getArg(1, 'source2')), 'under');
    case 'cross': return taCross(ctx, key, asNum(getArg(0, 'source1')), asNum(getArg(1, 'source2')), 'either');
    case 'rising':
    case 'falling': {
      const len = Math.max(1, Math.floor(asNum(getArg(1, 'length')) ?? 1));
      const buf = pushBuf(ctx.store, key, asNum(getArg(0, 'source')));
      const cur = buf[buf.length - 1];
      if (buf.length <= len || cur === null) return false;
      for (let i = 1; i <= len; i += 1) {
        const v = buf[buf.length - 1 - i];
        if (v === null || (fn === 'rising' ? cur <= v : cur >= v)) return false;
      }
      return true;
    }
    case 'barssince': {
      const prev = (ctx.store.get(key) as number | null | undefined) ?? null;
      const next = Boolean(getArg(0, 'condition')) ? 0 : prev !== null ? prev + 1 : null;
      ctx.store.set(key, next);
      return next;
    }
    case 'valuewhen': {
      const occ = Math.max(0, Math.floor(asNum(getArg(2, 'occurrence')) ?? 0));
      let hits = ctx.store.get(key) as Array<number | null> | undefined;
      if (!hits) { hits = []; ctx.store.set(key, hits); }
      if (Boolean(getArg(0, 'condition'))) hits.unshift(asNum(getArg(1, 'source')));
      return occ < hits.length ? hits[occ] : null;
    }
    case 'pivothigh': {
      const a2 = getArg(2, 'rightbars');
      return a2 === undefined
        ? taPivot(ctx, key, bar?.high ?? null, asNum(getArg(0)) ?? 5, asNum(getArg(1)) ?? 5, true)
        : taPivot(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'leftbars')) ?? 5, asNum(a2) ?? 5, true);
    }
    case 'pivotlow': {
      const a2 = getArg(2, 'rightbars');
      return a2 === undefined
        ? taPivot(ctx, key, bar?.low ?? null, asNum(getArg(0)) ?? 5, asNum(getArg(1)) ?? 5, false)
        : taPivot(ctx, key, asNum(getArg(0, 'source')), asNum(getArg(1, 'leftbars')) ?? 5, asNum(a2) ?? 5, false);
    }
    case 'supertrend': return taSupertrend(ctx, key, asNum(getArg(0, 'factor')) ?? 3, asNum(getArg(1, 'atrPeriod')) ?? 10);
    case 'dmi': return taDmi(ctx, key, asNum(getArg(0, 'diLength')) ?? 14, asNum(getArg(1, 'adxSmoothing')) ?? 14);
    case 'sar': return taSar(ctx, key, asNum(getArg(0, 'start')) ?? 0.02, asNum(getArg(1, 'inc')) ?? 0.02, asNum(getArg(2, 'max')) ?? 0.2);
    default: return undefined;
  }
}
