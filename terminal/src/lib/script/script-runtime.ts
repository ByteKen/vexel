import { readBarSource, readTimePartMs, SOURCE_NAMES } from './script-builtins';
import {
  evalBinaryNum, extractCallee, invokeCallNode, isTruthyVal, isTupleVal, resolveMemberAccess,
} from './script-call-dispatch';
import { resolveSecurityCall } from './script-htf';
import { applyZeroBarMeta, createOutputCollector } from './script-outputs';
import { parseScript } from './script-parser';
import {
  createStrategySimState, finalizeStrategySummary, recordStrategyEquityBar, stepStrategyBar,
} from './script-strategy-sim';
import { asNum } from './script-ta';
import { ScriptFailure } from './script.types';
import type { Bar, Timeframe } from '@/lib/market/market.types';
import type { UserFn } from './script-call-dispatch';
import type { ArgGetter } from './script-outputs';
import type {
  AstExpr, AstStmt, ScriptEvalResult, ScriptInputValue, ScriptRuntimeVal, SrcLoc, StrategyCostOptions,
} from './script.types';

const MAX_STEPS_PER_BAR = 25_000, MIN_TOTAL_STEPS = 2_000_000, MAX_TOTAL_STEPS = 250_000_000;
const STEPS_BUDGET_PER_BAR = 2_500, MAX_EVAL_WALL_MS = 15_000, MAX_LOOP_ITERS = 5_000, MAX_CALL_DEPTH = 28;

export interface ScriptRunOptions {
  symbol: string; timeframe: Timeframe; mintick: number;
  inputOverrides?: Record<string, ScriptInputValue>; strategyCosts?: StrategyCostOptions;
}

/**
 * Compiles and executes a clean-room indicator script bar-by-bar against local bars.
 * Strictly read-only: zero eval, zero network, zero order execution, bounded step budget.
 */
export function evaluateScript(source: string, bars: readonly Bar[], opts: ScriptRunOptions): ScriptEvalResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const overrides = opts.inputOverrides ?? {};
  try {
    const ast = parseScript(source);
    const out = createOutputCollector(bars.length);
    const sim = createStrategySimState(opts.strategyCosts);
    const taStore = new Map<string, unknown>(), securityCache = new Map<string, ScriptRuntimeVal[]>();
    const varHistory = new Map<string, ScriptRuntimeVal[]>(), callHistory = new Map<string, ScriptRuntimeVal[]>();
    const persistentInit = new Set<string>(), persistentVal = new Map<string, ScriptRuntimeVal>();
    const userFns = new Map<string, UserFn>(), scopes: Array<Map<string, ScriptRuntimeVal>> = [];

    let steps = 0, barSteps = 0, callDepth = 0, barIdx = 0, callPrefix = 'root';
    const maxTotalSteps = Math.max(MIN_TOTAL_STEPS, Math.min(MAX_TOTAL_STEPS, bars.length * STEPS_BUDGET_PER_BAR));
    const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

    const tickStep = (loc: SrcLoc) => {
      steps += 1; barSteps += 1;
      if (barSteps > MAX_STEPS_PER_BAR || steps > maxTotalSteps) throw new ScriptFailure('Execution limit exceeded (possible infinite loop)', loc.line, loc.col);
      if ((steps & 4095) === 0 && nowMs() - t0 > MAX_EVAL_WALL_MS) throw new ScriptFailure('Script execution timed out (exceeded 15s budget)', loc.line, loc.col);
    };
    const recordVarBar = (name: string, val: ScriptRuntimeVal) => {
      let arr = varHistory.get(name);
      if (!arr) { arr = new Array<ScriptRuntimeVal>(barIdx).fill(null); varHistory.set(name, arr); }
      arr[barIdx] = val;
    };
    const lookupVar = (name: string): ScriptRuntimeVal | undefined => {
      for (let i = scopes.length - 1; i >= 0; i -= 1) if (scopes[i].has(name)) return scopes[i].get(name);
      return undefined;
    };

    const assignVar = (name: string, val: ScriptRuntimeVal, loc: SrcLoc) => {
      for (let i = scopes.length - 1; i >= 0; i -= 1) {
        if (scopes[i].has(name)) {
          scopes[i].set(name, val);
          if (i === 0) { if (persistentInit.has(name)) persistentVal.set(name, val); recordVarBar(name, val); }
          return;
        }
      }
      throw new ScriptFailure(`Cannot reassign undeclared variable '${name}' with ':='`, loc.line, loc.col);
    };

    const readBuiltinVar = (name: string, atBar: number): ScriptRuntimeVal | undefined => {
      const b = bars[atBar];
      if (!b) return null;
      if ((SOURCE_NAMES as readonly string[]).includes(name)) return readBarSource(b, name);
      if (name === 'time') return b.time * 1000;
      const tp = readTimePartMs(b.time * 1000, name);
      if (tp !== undefined) return tp;
      if (name === 'bar_index') return atBar;
      return name === 'last_bar_index' ? Math.max(0, bars.length - 1) : undefined;
    };

    const invokeUserFn = (ufn: UserFn, name: string, siteKey: string, getArg: ArgGetter, loc: SrcLoc): ScriptRuntimeVal => {
      if (callDepth >= MAX_CALL_DEPTH) throw new ScriptFailure(`Max call depth (${MAX_CALL_DEPTH}) exceeded in '${name}'`, loc.line, loc.col);
      const local = new Map<string, ScriptRuntimeVal>();
      ufn.params.forEach((p, idx) => {
        const passed = getArg(idx, p.name);
        local.set(p.name, passed !== undefined ? passed : (p.defaultValue ? evalExpr(p.defaultValue) : null));
      });
      const prevPrefix = callPrefix;
      callPrefix = siteKey; callDepth += 1; scopes.push(local);
      try { return execBlock(ufn.body); } finally { scopes.pop(); callDepth -= 1; callPrefix = prevPrefix; }
    };

    const dc = {
      bars, barIdx: 0, symbol: opts.symbol, timeframe: opts.timeframe, mintick: opts.mintick,
      callPrefix: 'root', out, sim, taStore, overrides, userFns, invokeUserFn,
    };
    const syncDc = () => { dc.barIdx = barIdx; dc.callPrefix = callPrefix; return dc; };

    const evalExpr = (e: AstExpr): ScriptRuntimeVal => {
      tickStep(e.loc);
      switch (e.kind) {
        case 'number': case 'string': case 'color': case 'bool': return e.value;
        case 'na': return null;
        case 'ident': {
          const v = lookupVar(e.name);
          if (v !== undefined) return v;
          const b = readBuiltinVar(e.name, barIdx);
          if (b !== undefined) return b;
          throw new ScriptFailure(`Undefined identifier '${e.name}'`, e.loc.line, e.loc.col);
        }
        case 'member': return resolveMemberAccess(syncDc(), e.object, e.prop, e.loc);
        case 'index': {
          const off = asNum(evalExpr(e.index));
          const back = off !== null && off >= 0 ? Math.floor(off) : -1;
          const targetBar = barIdx - back;
          if (e.target.kind === 'call') {
            const cur = evalExpr(e.target);
            if (back < 0 || targetBar < 0) return null;
            return back === 0 ? cur : (callHistory.get(`${callPrefix}:${e.target.callId}`)?.[targetBar] ?? null);
          }
          if (back < 0 || targetBar < 0) return null;
          if (e.target.kind === 'ident') {
            if (back === 0) return evalExpr(e.target);
            const h = varHistory.get(e.target.name);
            return h ? (h[targetBar] ?? null) : (readBuiltinVar(e.target.name, targetBar) ?? null);
          }
          return back === 0 ? evalExpr(e.target) : null;
        }
        case 'unary': {
          const v = evalExpr(e.expr);
          if (e.op === 'not') return !isTruthyVal(v);
          const n = asNum(v);
          return n === null ? null : (e.op === '-' ? -n : n);
        }
        case 'binary':
          if (e.op === 'and') return isTruthyVal(evalExpr(e.left)) && isTruthyVal(evalExpr(e.right));
          if (e.op === 'or') return isTruthyVal(evalExpr(e.left)) || isTruthyVal(evalExpr(e.right));
          return evalBinaryNum(e.op, evalExpr(e.left), evalExpr(e.right));
        case 'ternary': return isTruthyVal(evalExpr(e.cond)) ? evalExpr(e.thenExpr) : evalExpr(e.elseExpr);
        case 'tuple': return { __tuple: e.items.map(evalExpr) };
        case 'if-expr': return isTruthyVal(evalExpr(e.cond)) ? execBlock(e.thenBody) : (e.elseBody ? execBlock(e.elseBody) : null);
        case 'switch': {
          const subj = e.subject ? evalExpr(e.subject) : null;
          for (const arm of e.arms) {
            if (arm.match === null) return execBlock(arm.body);
            const mv = evalExpr(arm.match);
            if (e.subject ? subj === mv : isTruthyVal(mv)) return execBlock(arm.body);
          }
          return null;
        }
        case 'call': {
          const siteKey = `${callPrefix}:${e.callId}`;
          const { ns, fn } = extractCallee(e.callee);
          let res: ScriptRuntimeVal;
          if (ns === 'request' && fn === 'security' && e.args.length >= 3) {
            res = resolveSecurityCall(siteKey, e.args, bars, barIdx, securityCache, evalExpr, {
              symbol: opts.symbol, timeframe: opts.timeframe, mintick: opts.mintick, overrides, userFns, outerVars: scopes[0] ?? new Map(),
            });
          } else {
            const evaluated = e.args.map((a) => evalExpr(a.value));
            const recv = e.callee.kind === 'member'
              ? (e.callee.object.kind === 'ident' ? lookupVar(e.callee.object.name) : ns === null ? evalExpr(e.callee.object) : undefined)
              : undefined;
            res = invokeCallNode(syncDc(), e.callee, e.args, evaluated, recv, ns, fn, siteKey, e.callId, e.loc);
          }
          let hist = callHistory.get(siteKey);
          if (!hist) { hist = new Array<ScriptRuntimeVal>(barIdx).fill(null); callHistory.set(siteKey, hist); }
          hist[barIdx] = res;
          return res;
        }
      }
    };

    const execBlock = (stmts: readonly AstStmt[]): ScriptRuntimeVal => {
      let last: ScriptRuntimeVal = null;
      for (const s of stmts) {
        tickStep(s.loc);
        if (s.kind === 'fn-decl') { userFns.set(s.name, { params: s.params, body: s.body }); continue; }
        if (s.kind === 'var-decl') {
          let val: ScriptRuntimeVal;
          if (s.persistent && scopes.length === 1) {
            val = persistentInit.has(s.name) ? (persistentVal.get(s.name) ?? null) : evalExpr(s.value);
            if (!persistentInit.has(s.name)) { persistentInit.add(s.name); persistentVal.set(s.name, val); }
          } else val = evalExpr(s.value);
          scopes[scopes.length - 1].set(s.name, val);
          if (scopes.length === 1) recordVarBar(s.name, val);
          last = val;
        } else if (s.kind === 'tuple-decl') {
          const val = evalExpr(s.value);
          const items = isTupleVal(val) ? val.__tuple : [val];
          s.names.forEach((n, i) => {
            if (n !== '_') { const v = items[i] ?? null; scopes[scopes.length - 1].set(n, v); if (scopes.length === 1) recordVarBar(n, v); }
          });
          last = val;
        } else if (s.kind === 'reassign') { last = evalExpr(s.value); assignVar(s.name, last, s.loc); }
        else if (s.kind === 'if') { last = isTruthyVal(evalExpr(s.cond)) ? execBlock(s.thenBody) : (s.elseBody ? execBlock(s.elseBody) : null); }
        else if (s.kind === 'for') {
          const st = Math.trunc(asNum(evalExpr(s.start)) ?? 0), en = Math.trunc(asNum(evalExpr(s.end)) ?? -1);
          const step = s.step ? Math.trunc(asNum(evalExpr(s.step)) ?? 1) : (st <= en ? 1 : -1);
          if (step === 0) throw new ScriptFailure('for-loop step cannot be 0', s.loc.line, s.loc.col);
          let iters = 0;
          const loopScope = new Map<string, ScriptRuntimeVal>();
          scopes.push(loopScope);
          try {
            for (let v = st; step > 0 ? v <= en : v >= en; v += step) {
              if (++iters > MAX_LOOP_ITERS) throw new ScriptFailure(`for-loop exceeded ${MAX_LOOP_ITERS} iterations`, s.loc.line, s.loc.col);
              loopScope.set(s.iter, v);
              last = execBlock(s.body);
            }
          } finally { scopes.pop(); }
        } else last = evalExpr(s.expr);
      }
      return last;
    };

    for (barIdx = 0; barIdx < bars.length; barIdx += 1) {
      barSteps = 0;
      stepStrategyBar(sim, out, bars[barIdx], barIdx, opts.mintick);
      scopes.length = 0; scopes.push(new Map()); execBlock(ast);
      if (out.isStrategy) recordStrategyEquityBar(sim, bars[barIdx], barIdx, opts.mintick);
    }
    if (bars.length === 0) applyZeroBarMeta(ast, out);
    const durationMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    return {
      ok: true, title: out.title, shortTitle: out.shortTitle, overlay: out.overlay,
      isStrategy: out.isStrategy, signalCount: out.signalCount,
      strategySummary: out.isStrategy ? finalizeStrategySummary(sim, bars) : undefined,
      inputs: [...out.inputs.values()], plots: [...out.plots.values()], hlines: [...out.hlines.values()],
      fills: [...out.fills.values()], shapes: [...out.shapes.values()],
      boxes: [...out.boxes.values()].filter((b) => !b.deleted),
      labels: [...out.labels.values()].filter((l) => !l.deleted),
      lines: [...out.lines.values()].filter((l) => !l.deleted),
      bgColors: out.bgColors, barColors: out.barColors, error: null, durationMs,
    };
  } catch (err) {
    const durationMs = Math.max(0, (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
    const sf = err instanceof ScriptFailure ? err : new ScriptFailure(err instanceof Error ? err.message : String(err), 1, 1);
    return {
      ok: false, title: 'Script Error', shortTitle: 'Error', overlay: false, isStrategy: false, signalCount: 0,
      inputs: [], plots: [], hlines: [], fills: [], shapes: [], bgColors: [], barColors: [], error: { message: sf.message, line: sf.line, col: sf.col }, durationMs,
    };
  }
}
