import { asStr } from './script-outputs';
import { asNum } from './script-ta';
import type { Bar } from '@/lib/market/market.types';
import type { ArgGetter, OutputCollector } from './script-outputs';
import type { ScriptRuntimeVal, ShapeLocationKind, ShapeStyleKind } from './script.types';

interface PendingExit {
  id: string;
  fromEntry: string | null;
  limit: number | null;
  stop: number | null;
  profitTicks: number | null;
  lossTicks: number | null;
  comment: string | null;
}

/**
 * Pure, strictly read-only strategy state tracker used solely to preview entry/exit
 * signal markers on the chart. Never connected to any broker or order execution API.
 */
export interface StrategySimState {
  initialCapital: number;
  defaultQty: number;
  pyramiding: number;
  positionSize: number;
  avgPrice: number;
  entriesInDir: number;
  activeEntryId: string | null;
  netProfit: number;
  closedTrades: number;
  pendingExits: PendingExit[];
}

export function createStrategySimState(): StrategySimState {
  return {
    initialCapital: 100_000,
    defaultQty: 1,
    pyramiding: 0,
    positionSize: 0,
    avgPrice: 0,
    entriesInDir: 0,
    activeEntryId: null,
    netProfit: 0,
    closedTrades: 0,
    pendingExits: [],
  };
}

const NESTED_STRATEGY_ENUMS = new Set(['commission', 'oca', 'direction']);
const FLAT_STRATEGY_ENUMS: Record<string, string> = {
  long: 'long', short: 'short', fixed: 'fixed', cash: 'cash', percent_of_equity: 'percent_of_equity',
};

function emitMarker(
  out: OutputCollector,
  key: string,
  title: string,
  style: ShapeStyleKind,
  location: ShapeLocationKind,
  color: string,
  textColor: string,
  barIdx: number,
  barTime: number,
  label: string,
): void {
  let sh = out.shapes.get(key);
  if (!sh) {
    sh = { id: key, title, style, location, size: 'small', text: '', charGlyph: '', points: [] };
    out.shapes.set(key, sh);
  }
  sh.points.push({ barIndex: barIdx, time: barTime, value: null, color, textColor, text: label });
  out.signalCount += 1;
}

function closeSimPosition(
  sim: StrategySimState,
  out: OutputCollector,
  barIdx: number,
  barTime: number,
  fillPrice: number,
  emitExitMarker: boolean,
  label: string,
  kind: 'tp' | 'sl' | 'exit',
): void {
  if (sim.positionSize === 0) return;
  const wasLong = sim.positionSize > 0;
  sim.netProfit += (fillPrice - sim.avgPrice) * sim.positionSize;
  sim.closedTrades += 1;
  sim.positionSize = 0;
  sim.avgPrice = 0;
  sim.entriesInDir = 0;
  sim.activeEntryId = null;
  sim.pendingExits = [];
  if (!emitExitMarker) return;
  const color = kind === 'tp' ? '#34d399' : kind === 'sl' ? '#f23645' : '#a1a1aa';
  const style: ShapeStyleKind = kind === 'tp' ? 'diamond' : 'xcross';
  const loc: ShapeLocationKind = wasLong ? 'abovebar' : 'belowbar';
  emitMarker(out, `sim_exit_${kind}_${loc}`, 'Sim Exit', style, loc, color, color, barIdx, barTime, label);
}

/** Evaluates pending read-only `strategy.exit` SL/TP brackets against the current bar's high/low. */
export function stepStrategyBar(
  sim: StrategySimState, out: OutputCollector, bar: Bar, barIdx: number, mintick: number,
): void {
  if (sim.positionSize === 0 || sim.pendingExits.length === 0) return;
  const isLong = sim.positionSize > 0;
  for (const ex of sim.pendingExits) {
    if (ex.fromEntry && sim.activeEntryId && ex.fromEntry !== sim.activeEntryId) continue;
    const stopPx = ex.stop ?? (ex.lossTicks !== null ? sim.avgPrice + (isLong ? -ex.lossTicks : ex.lossTicks) * mintick : null);
    const limitPx = ex.limit ?? (ex.profitTicks !== null ? sim.avgPrice + (isLong ? ex.profitTicks : -ex.profitTicks) * mintick : null);
    const hitStop = stopPx !== null && (isLong ? bar.low <= stopPx : bar.high >= stopPx);
    const hitLimit = limitPx !== null && (isLong ? bar.high >= limitPx : bar.low <= limitPx);
    if (hitStop && stopPx !== null) {
      closeSimPosition(sim, out, barIdx, bar.time, stopPx, true, ex.comment || ex.id || 'SL', 'sl');
      return;
    }
    if (hitLimit && limitPx !== null) {
      closeSimPosition(sim, out, barIdx, bar.time, limitPx, true, ex.comment || ex.id || 'TP', 'tp');
      return;
    }
  }
}

export function resolveStrategyMember(
  sim: StrategySimState, bar: Bar | undefined, prop: string, nestedParent?: string,
): ScriptRuntimeVal | undefined {
  if (nestedParent && NESTED_STRATEGY_ENUMS.has(nestedParent)) return `${nestedParent}.${prop}`;
  if (prop in FLAT_STRATEGY_ENUMS) return FLAT_STRATEGY_ENUMS[prop];
  const closePx = bar?.close ?? sim.avgPrice;
  const openProfit = sim.positionSize !== 0 ? (closePx - sim.avgPrice) * sim.positionSize : 0;
  switch (prop) {
    case 'position_size': return sim.positionSize;
    case 'position_avg_price': return sim.positionSize !== 0 ? sim.avgPrice : 0;
    case 'initial_capital': return sim.initialCapital;
    case 'netprofit': return sim.netProfit;
    case 'openprofit': return openProfit;
    case 'equity': return sim.initialCapital + sim.netProfit + openProfit;
    case 'closedtrades': return sim.closedTrades;
    case 'opentrades': return sim.positionSize !== 0 ? 1 : 0;
    default: return undefined;
  }
}

export function handleStrategyDecl(sim: StrategySimState, out: OutputCollector, barIdx: number, getArg: ArgGetter): null {
  out.isStrategy = true;
  if (barIdx === 0) {
    out.title = asStr(getArg(0, 'title')) ?? out.title;
    out.shortTitle = asStr(getArg(1, 'shorttitle')) ?? out.title;
    out.overlay = Boolean(getArg(2, 'overlay'));
    const cap = asNum(getArg(9, 'initial_capital'));
    if (cap !== null && cap > 0) sim.initialCapital = cap;
    const qty = asNum(getArg(8, 'default_qty_value'));
    if (qty !== null && qty > 0) sim.defaultQty = qty;
    const pyr = asNum(getArg(5, 'pyramiding'));
    if (pyr !== null && pyr >= 0) sim.pyramiding = Math.floor(pyr);
  }
  return null;
}

function isWhenEnabled(getArg: ArgGetter): boolean {
  const w = getArg(99, 'when');
  if (w === undefined) return true;
  if (w === null || w === false) return false;
  return typeof w === 'number' ? Number.isFinite(w) && w !== 0 : Boolean(w);
}

/** Dispatches read-only `strategy.*()` calls into simulated visual chart markers. */
export function dispatchStrategyCall(
  sim: StrategySimState, out: OutputCollector, fn: string, bar: Bar, barIdx: number, getArg: ArgGetter,
): null {
  out.isStrategy = true;
  if (fn === 'entry' || fn === 'order') {
    if (!isWhenEnabled(getArg)) return null;
    const id = asStr(getArg(0, 'id')) ?? (fn === 'entry' ? 'Entry' : 'Order');
    const dir = asStr(getArg(1, 'direction')) === 'short' ? 'short' : 'long';
    const qty = Math.max(0.0001, asNum(getArg(2, 'qty')) ?? sim.defaultQty);
    const comment = asStr(getArg(7, 'comment')) || id;
    const sign = dir === 'long' ? 1 : -1;
    const sameDir = (sign > 0 && sim.positionSize > 0) || (sign < 0 && sim.positionSize < 0);
    if (fn === 'entry' && sameDir && sim.entriesInDir > sim.pyramiding) return null;
    if (fn === 'entry' && !sameDir && sim.positionSize !== 0) {
      closeSimPosition(sim, out, barIdx, bar.time, bar.close, false, '', 'exit');
    }
    const prevQty = Math.abs(sim.positionSize);
    const nextSize = sim.positionSize + sign * qty;
    sim.avgPrice = sameDir && Math.abs(nextSize) > 0 ? (sim.avgPrice * prevQty + bar.close * qty) / Math.abs(nextSize) : bar.close;
    sim.positionSize = nextSize;
    sim.entriesInDir = sameDir ? sim.entriesInDir + 1 : 1;
    sim.activeEntryId = id;
    const isLong = dir === 'long';
    emitMarker(
      out,
      isLong ? 'sim_entry_long' : 'sim_entry_short',
      isLong ? 'Sim Long' : 'Sim Short',
      isLong ? 'triangleup' : 'triangledown',
      isLong ? 'belowbar' : 'abovebar',
      isLong ? '#089981' : '#f23645',
      isLong ? '#34d399' : '#fb7185',
      barIdx,
      bar.time,
      comment.slice(0, 18),
    );
    return null;
  }
  if (fn === 'close' || fn === 'close_all') {
    if (!isWhenEnabled(getArg)) return null;
    const targetId = fn === 'close' ? asStr(getArg(0, 'id')) : null;
    if (targetId && sim.activeEntryId && targetId !== sim.activeEntryId) return null;
    const comment = asStr(getArg(fn === 'close' ? 1 : 0, 'comment')) || 'Close';
    closeSimPosition(sim, out, barIdx, bar.time, bar.close, true, comment.slice(0, 18), 'exit');
    return null;
  }
  if (fn === 'exit') {
    if (!isWhenEnabled(getArg)) return null;
    const id = asStr(getArg(0, 'id')) ?? 'Exit';
    const next: PendingExit = {
      id,
      fromEntry: asStr(getArg(1, 'from_entry')),
      profitTicks: asNum(getArg(4, 'profit')),
      limit: asNum(getArg(5, 'limit')),
      lossTicks: asNum(getArg(6, 'loss')),
      stop: asNum(getArg(7, 'stop')),
      comment: asStr(getArg(12, 'comment')),
    };
    const idx = sim.pendingExits.findIndex((p) => p.id === id);
    if (idx >= 0) sim.pendingExits[idx] = next;
    else sim.pendingExits.push(next);
    return null;
  }
  if (fn === 'cancel') {
    const id = asStr(getArg(0, 'id'));
    if (id) sim.pendingExits = sim.pendingExits.filter((p) => p.id !== id);
  } else if (fn === 'cancel_all') {
    sim.pendingExits = [];
  }
  return null;
}
