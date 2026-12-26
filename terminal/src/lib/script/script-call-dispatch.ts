import { evalColorCall, evalMathCall, evalStrCall, isTimePartFn, NAMESPACE_CONSTANTS, readTimePartMs, registerInput, SOURCE_NAMES } from './script-builtins';
import { dispatchArrayCall, dispatchBoxCall, dispatchLabelCall, dispatchLineCall, isArrayVal } from './script-objects';
import { asStr, isHandle, recordFill, recordHline, recordPlot, recordShape } from './script-outputs';
import { dispatchStrategyCall, handleStrategyDecl, resolveStrategyMember } from './script-strategy-sim';
import { asNum } from './script-ta';
import { dispatchTaCall } from './script-ta-extra';
import { ScriptFailure } from './script.types';
import type { Bar, Timeframe } from '@/lib/market/market.types';
import type { ArgGetter, OutputCollector } from './script-outputs';
import type { StrategySimState } from './script-strategy-sim';
import type { AstExpr, AstFnParam, AstStmt, ScriptCallArg, ScriptInputValue, ScriptRuntimeVal, SrcLoc } from './script.types';

export interface UserFn {
  params: AstFnParam[];
  body: AstStmt[];
}

export interface DispatchContext {
  readonly bars: readonly Bar[];
  readonly barIdx: number;
  readonly symbol: string;
  readonly timeframe: Timeframe;
  readonly mintick: number;
  readonly callPrefix: string;
  readonly out: OutputCollector;
  readonly sim: StrategySimState;
  readonly taStore: Map<string, unknown>;
  readonly overrides: Record<string, ScriptInputValue>;
  readonly userFns: Map<string, UserFn>;
  readonly invokeUserFn: (fn: UserFn, name: string, siteKey: string, getArg: ArgGetter, loc: SrcLoc) => ScriptRuntimeVal;
}

export function isTupleVal(v: ScriptRuntimeVal | undefined): v is { __tuple: readonly ScriptRuntimeVal[] } {
  return typeof v === 'object' && v !== null && '__tuple' in v;
}

export function isTruthyVal(v: ScriptRuntimeVal | undefined): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return true;
}

export function makeArgGetter(rawArgs: readonly ScriptCallArg[], evaluated: readonly ScriptRuntimeVal[]): ArgGetter {
  return (idx, ...names) => {
    for (const n of names) {
      const hit = rawArgs.findIndex((a) => a.name === n);
      if (hit !== -1) return evaluated[hit];
    }
    let pos = 0;
    for (let i = 0; i < rawArgs.length; i += 1) {
      if (rawArgs[i].name === null) {
        if (pos === idx) return evaluated[i];
        pos += 1;
      }
    }
    return undefined;
  };
}

export function sourceNameFromExpr(expr: AstExpr): string {
  return expr.kind === 'ident' && (SOURCE_NAMES as readonly string[]).includes(expr.name) ? expr.name : 'close';
}

export function extractCallee(callee: AstExpr): { ns: string | null; fn: string } {
  if (callee.kind === 'ident') return { ns: null, fn: callee.name };
  if (callee.kind !== 'member') return { ns: null, fn: '' };
  const obj = callee.object;
  const ns = obj.kind === 'ident'
    ? obj.name
    : obj.kind === 'member' && obj.object.kind === 'ident' ? `${obj.object.name}.${obj.prop}` : null;
  return { ns, fn: callee.prop };
}

export function invokeCallNode(
  dc: DispatchContext, callee: AstExpr, args: readonly ScriptCallArg[], evaluated: readonly ScriptRuntimeVal[],
  recv: ScriptRuntimeVal | undefined, ns: string | null, fn: string, siteKey: string, callId: number, loc: SrcLoc,
): ScriptRuntimeVal {
  if (recv !== undefined && (isArrayVal(recv) || (isHandle(recv) && (recv.handleKind === 'box' || recv.handleKind === 'label' || recv.handleKind === 'line')))) {
    const mNs = isArrayVal(recv) ? 'array' : recv.handleKind;
    const mVals = [recv, ...evaluated];
    return dispatchScriptCall(dc, mNs, fn, siteKey, callId, mVals, makeArgGetter([{ name: null, value: callee }, ...args], mVals), loc);
  }
  const getArg = makeArgGetter(args, evaluated);
  const defArg = (ns === 'input' && fn === 'source') || (!ns && fn === 'input')
    ? (args.find((a) => a.name === 'defval') ?? args.find((a) => a.name === null)) : undefined;
  const isSrc = (ns === 'input' && fn === 'source')
    || (!ns && fn === 'input' && defArg?.value.kind === 'ident' && (SOURCE_NAMES as readonly string[]).includes(defArg.value.name));
  if (isSrc) {
    const title = asStr(getArg(1, 'title')) ?? `Source ${dc.out.inputs.size + 1}`;
    return registerInput(dc.out, dc.overrides, `in_${callId}`, 'source', defArg ? sourceNameFromExpr(defArg.value) : 'close', title, { options: [...SOURCE_NAMES] }, dc.bars[dc.barIdx]);
  }
  return dispatchScriptCall(dc, ns, fn, siteKey, callId, evaluated, getArg, loc);
}

export function evalBinaryNum(op: string, l: ScriptRuntimeVal, r: ScriptRuntimeVal): ScriptRuntimeVal {
  if (op === '==') return l === r;
  if (op === '!=') return l !== r;
  if (op === '+' && (typeof l === 'string' || typeof r === 'string')) return `${l ?? ''}${r ?? ''}`;
  const ln = asNum(l), rn = asNum(r);
  if (ln === null || rn === null) return op === '<' || op === '>' || op === '<=' || op === '>=' ? false : null;
  if (op === '+') return ln + rn;
  if (op === '-') return ln - rn;
  if (op === '*') return ln * rn;
  if (op === '/') return rn === 0 ? null : ln / rn;
  if (op === '%') return rn === 0 ? null : ln % rn;
  if (op === '<') return ln < rn;
  if (op === '>') return ln > rn;
  if (op === '<=') return ln <= rn;
  return op === '>=' ? ln >= rn : null;
}

export function resolveMemberAccess(dc: DispatchContext, obj: AstExpr, prop: string, loc: SrcLoc): ScriptRuntimeVal {
  if (obj.kind === 'ident') {
    if (Object.prototype.hasOwnProperty.call(NAMESPACE_CONSTANTS, obj.name)) {
      const nsTable = NAMESPACE_CONSTANTS[obj.name];
      if (Object.prototype.hasOwnProperty.call(nsTable, prop)) return nsTable[prop];
    }
    if (obj.name === 'syminfo') {
      if (prop === 'ticker' || prop === 'tickerid' || prop === 'root') return dc.symbol;
      if (prop === 'pointvalue') return dc.sim.pnlMult;
      return prop === 'mintick' ? dc.mintick : '';
    }
    if (obj.name === 'timeframe') {
      if (prop === 'period') return dc.timeframe;
      if (prop === 'isintraday') return !dc.timeframe.endsWith('D') && !dc.timeframe.endsWith('W') && !dc.timeframe.endsWith('M');
      if (prop === 'isdaily') return dc.timeframe.endsWith('D');
      if (prop === 'isweekly') return dc.timeframe.endsWith('W');
      return prop === 'ismonthly' ? dc.timeframe.endsWith('M') : false;
    }
    if (obj.name === 'barstate') {
      if (prop === 'isfirst') return dc.barIdx === 0;
      if (prop === 'islast') return dc.barIdx === dc.bars.length - 1;
      return prop === 'isconfirmed' ? dc.barIdx < dc.bars.length - 1 : false;
    }
    if (obj.name === 'strategy') {
      const sv = resolveStrategyMember(dc.sim, dc.bars[dc.barIdx], prop);
      if (sv !== undefined) return sv;
    }
    if (obj.name === 'ta' && (prop === 'tr' || prop === 'vwap' || prop === 'obv')) {
      return dispatchTaCall(prop, { bars: dc.bars, barIdx: dc.barIdx, store: dc.taStore }, `${dc.callPrefix}:ta.${prop}`, () => undefined) ?? null;
    }
  }
  if (obj.kind === 'member' && obj.object.kind === 'ident' && obj.object.name === 'strategy') {
    const sv = resolveStrategyMember(dc.sim, dc.bars[dc.barIdx], prop, obj.prop);
    if (sv !== undefined) return sv;
  }
  throw new ScriptFailure(`Unknown property '.${prop}'`, loc.line, loc.col);
}

export function dispatchScriptCall(
  dc: DispatchContext, ns: string | null, fn: string, siteKey: string, callId: number,
  evaluated: readonly ScriptRuntimeVal[], getArg: ArgGetter, loc: SrcLoc,
): ScriptRuntimeVal {
  if (!ns && fn === 'strategy') return handleStrategyDecl(dc.sim, dc.out, dc.barIdx, getArg);
  if (!ns && isTimePartFn(fn)) {
    const barMs = (dc.bars[dc.barIdx]?.time ?? 0) * 1000;
    return readTimePartMs(asNum(getArg(0, 'time')) ?? barMs, fn) ?? null;
  }
  if (ns === 'strategy') return dispatchStrategyCall(dc.sim, dc.out, fn, dc.bars[dc.barIdx], dc.barIdx, getArg);
  if (ns === 'strategy.risk') { dc.out.isStrategy = true; return null; }
  const taCtx = { bars: dc.bars, barIdx: dc.barIdx, store: dc.taStore };
  if (ns === 'ta') {
    const r = dispatchTaCall(fn, taCtx, siteKey, getArg);
    if (r !== undefined) return r;
    throw new ScriptFailure(`Unsupported ta.${fn}()`, loc.line, loc.col);
  }
  if (ns === 'math') {
    const r = evalMathCall(fn, evaluated, dc.mintick);
    if (r !== undefined) return r;
    if (fn === 'sum') {
      const s = dispatchTaCall('sma', taCtx, siteKey, getArg);
      const l = asNum(getArg(1, 'length')) ?? 1;
      return typeof s === 'number' ? s * Math.max(1, Math.floor(l)) : null;
    }
    throw new ScriptFailure(`Unsupported math.${fn}()`, loc.line, loc.col);
  }
  if (ns === 'color') {
    const r = evalColorCall(fn, getArg);
    if (r !== undefined) return r;
    throw new ScriptFailure(`Unsupported color.${fn}()`, loc.line, loc.col);
  }
  if (ns === 'array') return dispatchArrayCall(fn, evaluated, getArg, loc);
  if (ns === 'box') return dispatchBoxCall(dc.out, fn, getArg, loc);
  if (ns === 'label') return dispatchLabelCall(dc.out, fn, getArg, loc);
  if (ns === 'line') return dispatchLineCall(dc.out, fn, getArg, loc);
  if (ns === 'str') {
    const r = evalStrCall(fn, evaluated);
    if (r !== undefined) return r;
    throw new ScriptFailure(`Unsupported str.${fn}()`, loc.line, loc.col);
  }
  if (ns === 'input' || (!ns && fn === 'input')) {
    const defRaw = getArg(0, 'defval');
    const title = asStr(getArg(1, 'title')) ?? `Input ${dc.out.inputs.size + 1}`;
    const min = asNum(getArg(2, 'minval')) ?? undefined;
    const max = asNum(getArg(3, 'maxval')) ?? undefined;
    const step = asNum(getArg(4, 'step')) ?? undefined;
    const optsVal = getArg(2, 'options');
    const options = isTupleVal(optsVal) ? optsVal.__tuple.map((x) => String(x ?? '')) : undefined;
    const kind = ns === 'input'
      ? (fn === 'int' || fn === 'float' || fn === 'bool' || fn === 'string' || fn === 'color' ? fn : fn === 'timeframe' || fn === 'session' || fn === 'symbol' ? 'string' : 'float')
      : typeof defRaw === 'boolean' ? 'bool' : typeof defRaw === 'string' ? (defRaw.startsWith('#') ? 'color' : 'string') : Number.isInteger(defRaw) ? 'int' : 'float';
    const defVal = kind === 'bool' ? Boolean(defRaw) : (kind === 'string' || kind === 'color') ? String(defRaw ?? '') : (asNum(defRaw) ?? 0);
    return registerInput(dc.out, dc.overrides, `in_${callId}`, kind, defVal, title, { min, max, step, options }, dc.bars[dc.barIdx]);
  }
  if (!ns) {
    if (fn === 'indicator' || fn === 'study') {
      if (dc.barIdx === 0) {
        dc.out.title = asStr(getArg(0, 'title')) ?? dc.out.title;
        dc.out.shortTitle = asStr(getArg(1, 'shorttitle', 'shortname')) ?? dc.out.title;
        dc.out.overlay = Boolean(getArg(2, 'overlay'));
      }
      return null;
    }
    if (fn === 'plot') return recordPlot(dc.out, `p_${callId}`, dc.barIdx, dc.bars[dc.barIdx].time, dc.bars.length, getArg);
    if (fn === 'hline') return recordHline(dc.out, `h_${callId}`, getArg);
    if (fn === 'fill') return recordFill(dc.out, `f_${callId}`, dc.barIdx, dc.bars.length, getArg);
    if (fn === 'plotshape' || fn === 'plotchar') return recordShape(dc.out, `s_${callId}`, dc.barIdx, dc.bars, fn === 'plotchar', getArg);
    if (fn === 'bgcolor') { const c = asStr(getArg(0, 'color')); if (c) dc.out.bgColors[dc.barIdx] = c; return null; }
    if (fn === 'barcolor') { const c = asStr(getArg(0, 'color')); if (c) dc.out.barColors[dc.barIdx] = c; return null; }
    if (fn === 'nz') { const x = getArg(0, 'source'); return x === null || x === undefined ? (getArg(1, 'replacement') ?? 0) : x; }
    if (fn === 'na') { const x = getArg(0, 'x'); return x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x)); }
    if (fn === 'fixnan') {
      const x = asNum(getArg(0, 'source'));
      const next = x !== null ? x : ((dc.taStore.get(siteKey) as number | null | undefined) ?? null);
      dc.taStore.set(siteKey, next);
      return next;
    }
    if (fn === 'int') { const x = asNum(evaluated[0]); return x !== null ? Math.trunc(x) : null; }
    if (fn === 'float') return asNum(evaluated[0]);
    if (fn === 'bool') return isTruthyVal(evaluated[0]);
    if (fn === 'string') return evaluated[0] === null ? '' : String(evaluated[0]);
    if (fn === 'alert' || fn === 'alertcondition') return null;

    const mathHit = evalMathCall(fn, evaluated, dc.mintick);
    if (mathHit !== undefined) return mathHit;
    const taHit = dispatchTaCall(fn, taCtx, siteKey, getArg);
    if (taHit !== undefined) return taHit;

    const ufn = dc.userFns.get(fn);
    if (ufn) return dc.invokeUserFn(ufn, fn, siteKey, getArg, loc);
  }
  throw new ScriptFailure(`Unknown function '${ns ? `${ns}.` : ''}${fn}()'`, loc.line, loc.col);
}
