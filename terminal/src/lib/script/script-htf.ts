import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { readBarSource, readTimePartMs, SOURCE_NAMES } from './script-builtins';
import {
  dispatchScriptCall, evalBinaryNum, isTruthyVal, makeArgGetter, resolveMemberAccess,
} from './script-call-dispatch';
import { asStr, createOutputCollector } from './script-outputs';
import { createStrategySimState } from './script-strategy-sim';
import { asNum } from './script-ta';
import type { Bar, Timeframe } from '@/lib/market/market.types';
import type { UserFn } from './script-call-dispatch';
import type { AstExpr, ScriptCallArg, ScriptInputValue, ScriptRuntimeVal } from './script.types';

export interface ResampledHtfSeries {
  htfBars: Bar[];
  htfIdxAtBar: number[];
  closedHtfIdxAtBar: number[];
  sameOrLowerTf: boolean;
}

export interface SecurityEvalEnv {
  symbol: string;
  timeframe: Timeframe;
  mintick: number;
  overrides: Record<string, ScriptInputValue>;
  userFns: Map<string, UserFn>;
  outerVars: ReadonlyMap<string, ScriptRuntimeVal>;
}

export function parsePineTimeframeSec(raw: string, chartStepSec: number): number {
  const s = raw.trim();
  if (!s) return chartStepSec;
  if (/^\d+$/.test(s)) return Math.max(60, Number(s) * 60);
  const m = /^(\d*)([mhdwMHDW])$/.exec(s);
  if (!m) return chartStepSec;
  const qty = Math.max(1, m[1] ? Number(m[1]) : 1);
  const unit = m[2];
  if (unit === 'm') return qty * 60;
  if (unit === 'h' || unit === 'H') return qty * 3600;
  if (unit === 'd' || unit === 'D') return qty * 86_400;
  if (unit === 'w' || unit === 'W') return qty * 7 * 86_400;
  if (unit === 'M') return qty * 30 * 86_400;
  return chartStepSec;
}

export function resampleBarsForHtf(bars: readonly Bar[], htfSec: number, chartStepSec: number): ResampledHtfSeries {
  if (bars.length === 0 || htfSec <= chartStepSec) {
    const idx = bars.map((_, i) => i);
    return { htfBars: [...bars], htfIdxAtBar: idx, closedHtfIdxAtBar: idx, sameOrLowerTf: true };
  }
  const htfBars: Bar[] = [];
  const htfIdxAtBar: number[] = new Array(bars.length);
  for (let i = 0; i < bars.length; i += 1) {
    const b = bars[i];
    const bucket = Math.floor(b.time / htfSec) * htfSec;
    const prev = htfBars[htfBars.length - 1];
    if (!prev || prev.time !== bucket) {
      htfBars.push({ time: bucket, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume });
    } else {
      if (b.high > prev.high) prev.high = b.high;
      if (b.low < prev.low) prev.low = b.low;
      prev.close = b.close;
      prev.volume += b.volume;
    }
    htfIdxAtBar[i] = htfBars.length - 1;
  }
  const closedHtfIdxAtBar: number[] = new Array(bars.length);
  for (let i = 0; i < bars.length; i += 1) {
    const curIdx = htfIdxAtBar[i];
    const nextIdx = i + 1 < bars.length ? htfIdxAtBar[i + 1] : curIdx;
    closedHtfIdxAtBar[i] = nextIdx > curIdx ? curIdx : curIdx - 1;
  }
  return { htfBars, htfIdxAtBar, closedHtfIdxAtBar, sameOrLowerTf: false };
}

/**
 * Evaluates a `request.security(..., tf, expr, lookahead)` call once across locally resampled HTF bars
 * and returns a per-LTF-bar value array mapped with strict non-repainting alignment.
 */
export function evaluateSecuritySeries(
  bars: readonly Bar[],
  tfStr: string,
  expr: AstExpr,
  lookaheadOn: boolean,
  env: SecurityEvalEnv,
): ScriptRuntimeVal[] {
  const chartStep = timeframeSeconds(env.timeframe);
  const htfSec = parsePineTimeframeSec(tfStr, chartStep);
  const { htfBars, htfIdxAtBar, closedHtfIdxAtBar, sameOrLowerTf } = resampleBarsForHtf(bars, htfSec, chartStep);

  const out = createOutputCollector(htfBars.length);
  const sim = createStrategySimState();
  const taStore = new Map<string, unknown>();
  const callHistory = new Map<string, ScriptRuntimeVal[]>();
  let barIdx = 0;

  const readBuiltin = (name: string, atBar: number): ScriptRuntimeVal | undefined => {
    const b = htfBars[atBar];
    if (!b) return null;
    if ((SOURCE_NAMES as readonly string[]).includes(name)) return readBarSource(b, name);
    if (name === 'time') return b.time * 1000;
    const tp = readTimePartMs(b.time * 1000, name);
    if (tp !== undefined) return tp;
    if (name === 'bar_index') return atBar;
    return name === 'last_bar_index' ? Math.max(0, htfBars.length - 1) : undefined;
  };

  const makeDc = () => ({
    bars: htfBars,
    barIdx,
    symbol: env.symbol,
    timeframe: env.timeframe,
    mintick: env.mintick,
    callPrefix: 'sec',
    out,
    sim,
    taStore,
    overrides: env.overrides,
    userFns: env.userFns,
    invokeUserFn: () => null,
  });

  const evalNode = (e: AstExpr): ScriptRuntimeVal => {
    switch (e.kind) {
      case 'number': case 'string': case 'color': case 'bool': return e.value;
      case 'na': return null;
      case 'ident': {
        const b = readBuiltin(e.name, barIdx);
        if (b !== undefined) return b;
        return env.outerVars.get(e.name) ?? null;
      }
      case 'member': return resolveMemberAccess(makeDc(), e.object, e.prop, e.loc);
      case 'index': {
        const off = asNum(evalNode(e.index));
        const back = off !== null && off >= 0 ? Math.floor(off) : -1;
        const target = barIdx - back;
        if (e.target.kind === 'call') {
          const cur = evalNode(e.target);
          if (back < 0 || target < 0) return null;
          return back === 0 ? cur : (callHistory.get(`sec:${e.target.callId}`)?.[target] ?? null);
        }
        if (back < 0 || target < 0) return null;
        if (e.target.kind === 'ident') {
          if (back === 0) return evalNode(e.target);
          return readBuiltin(e.target.name, target) ?? env.outerVars.get(e.target.name) ?? null;
        }
        return back === 0 ? evalNode(e.target) : null;
      }
      case 'unary': {
        const v = evalNode(e.expr);
        if (e.op === 'not') return !isTruthyVal(v);
        const n = asNum(v);
        return n === null ? null : (e.op === '-' ? -n : n);
      }
      case 'binary':
        if (e.op === 'and') return isTruthyVal(evalNode(e.left)) && isTruthyVal(evalNode(e.right));
        if (e.op === 'or') return isTruthyVal(evalNode(e.left)) || isTruthyVal(evalNode(e.right));
        return evalBinaryNum(e.op, evalNode(e.left), evalNode(e.right));
      case 'ternary': return isTruthyVal(evalNode(e.cond)) ? evalNode(e.thenExpr) : evalNode(e.elseExpr);
      case 'tuple': return { __tuple: e.items.map(evalNode) };
      case 'call': {
        const siteKey = `sec:${e.callId}`;
        const ns = e.callee.kind === 'member' && e.callee.object.kind === 'ident' ? e.callee.object.name : null;
        const fn = e.callee.kind === 'member' ? e.callee.prop : e.callee.kind === 'ident' ? e.callee.name : '';
        const evaluated = e.args.map((a) => evalNode(a.value));
        const res = dispatchScriptCall(makeDc(), ns, fn, siteKey, e.callId, evaluated, makeArgGetter(e.args, evaluated), e.loc);
        let hist = callHistory.get(siteKey);
        if (!hist) { hist = new Array<ScriptRuntimeVal>(barIdx).fill(null); callHistory.set(siteKey, hist); }
        hist[barIdx] = res;
        return res;
      }
      default: return null;
    }
  };

  const htfVals: ScriptRuntimeVal[] = new Array(htfBars.length);
  for (barIdx = 0; barIdx < htfBars.length; barIdx += 1) {
    htfVals[barIdx] = evalNode(expr);
  }

  return bars.map((_, i) => {
    const idx = sameOrLowerTf || lookaheadOn ? htfIdxAtBar[i] : closedHtfIdxAtBar[i];
    return idx >= 0 && idx < htfVals.length ? htfVals[idx] : null;
  });
}

/** Resolves and caches a `request.security(symbol, tf, expr, ...)` call for the current bar. */
export function resolveSecurityCall(
  siteKey: string,
  args: readonly ScriptCallArg[],
  bars: readonly Bar[],
  barIdx: number,
  cache: Map<string, ScriptRuntimeVal[]>,
  evalArg: (expr: AstExpr) => ScriptRuntimeVal,
  env: SecurityEvalEnv,
): ScriptRuntimeVal {
  const tfVal = asStr(evalArg(args[1].value)) ?? '';
  const laArg = args.find((a) => a.name === 'lookahead') ?? args[4];
  const rawLa = laArg ? evalArg(laArg.value) : null;
  const laOn = rawLa === 'lookahead_on' || rawLa === 1 || rawLa === true;
  const cacheKey = `${siteKey}|${tfVal}|${laOn ? 1 : 0}`;
  let series = cache.get(cacheKey);
  if (!series) {
    series = evaluateSecuritySeries(bars, tfVal, args[2].value, laOn, env);
    cache.set(cacheKey, series);
  }
  return series[barIdx] ?? null;
}
