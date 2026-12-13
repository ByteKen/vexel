import { asStr } from './script-outputs';
import { asNum } from './script-ta';
import type { EquityPoint, SimulatedTrade, TradeExitReason } from '@/lib/backtest/backtest.types';
import type { Bar } from '@/lib/market/market.types';
import type { ArgGetter, OutputCollector } from './script-outputs';
import type {
  ScriptRuntimeVal, ShapeLocationKind, ShapeStyleKind, StrategyBacktestSummary, StrategyCostOptions,
} from './script.types';

interface PendingExit {
  id: string; fromEntry: string | null; limit: number | null; stop: number | null;
  profitTicks: number | null; lossTicks: number | null; comment: string | null;
}

/** Pure, strictly read-only strategy simulator (never connected to live MT5 order execution). */
export interface StrategySimState {
  initialCapital: number; defaultQty: number; pyramiding: number;
  positionSize: number; avgPrice: number; entriesInDir: number; activeEntryId: string | null;
  entryBarIndex: number; entryTime: number; entryComment: string; activeSl: number; activeTp: number;
  netProfit: number; totalCommission: number; peakEquity: number; closedTrades: number;
  pendingExits: PendingExit[]; trades: SimulatedTrade[]; equityCurve: EquityPoint[];
  pnlMult: number; halfSpread: number; slippage: number; commissionPerLot: number;
  fromTime: number | null; toTime: number | null; capitalOverride: boolean; qtyOverride: boolean;
}

export function createStrategySimState(costs?: StrategyCostOptions): StrategySimState {
  const cap = costs?.initialCapital && costs.initialCapital > 0 ? costs.initialCapital : 100_000;
  const qty = costs?.defaultQty && costs.defaultQty > 0 ? costs.defaultQty : 1;
  return {
    initialCapital: cap, defaultQty: qty, pyramiding: 0, positionSize: 0, avgPrice: 0, entriesInDir: 0,
    activeEntryId: null, entryBarIndex: 0, entryTime: 0, entryComment: '', activeSl: 0, activeTp: 0,
    netProfit: 0, totalCommission: 0, peakEquity: cap, closedTrades: 0, pendingExits: [], trades: [], equityCurve: [],
    pnlMult: costs?.pnlPerPriceUnit && costs.pnlPerPriceUnit > 0 ? costs.pnlPerPriceUnit : 1,
    halfSpread: Math.max(0, costs?.halfSpread ?? 0), slippage: Math.max(0, costs?.slippage ?? 0),
    commissionPerLot: Math.max(0, costs?.commissionPerLot ?? 0),
    fromTime: costs?.fromTime ?? null, toTime: costs?.toTime ?? null,
    capitalOverride: Boolean(costs?.initialCapital && costs.initialCapital > 0),
    qtyOverride: Boolean(costs?.defaultQty && costs.defaultQty > 0),
  };
}

const NESTED_STRATEGY_ENUMS = new Set(['commission', 'oca', 'direction']);
const FLAT_STRATEGY_ENUMS: Record<string, string> = {
  long: 'long', short: 'short', fixed: 'fixed', cash: 'cash', percent_of_equity: 'percent_of_equity',
};

function emitMarker(
  out: OutputCollector, key: string, title: string, style: ShapeStyleKind, location: ShapeLocationKind,
  color: string, textColor: string, barIdx: number, barTime: number, label: string,
): void {
  let sh = out.shapes.get(key);
  if (!sh) {
    sh = { id: key, title, style, location, size: 'small', text: '', charGlyph: '', points: [] };
    out.shapes.set(key, sh);
  }
  sh.points.push({ barIndex: barIdx, time: barTime, value: null, color, textColor, text: label });
  out.signalCount += 1;
}

function inDateWindow(sim: StrategySimState, barTime: number): boolean {
  if (sim.fromTime !== null && barTime < sim.fromTime) return false;
  if (sim.toTime !== null && barTime > sim.toTime) return false;
  return true;
}

function closeSimPosition(
  sim: StrategySimState, out: OutputCollector, barIdx: number, barTime: number,
  rawExitPrice: number, emitExitMarker: boolean, label: string, kind: TradeExitReason,
): void {
  if (sim.positionSize === 0) return;
  const wasLong = sim.positionSize > 0;
  const lots = Math.abs(sim.positionSize);
  const exitPrice = kind === 'tp'
    ? rawExitPrice
    : (wasLong ? rawExitPrice - sim.halfSpread - sim.slippage : rawExitPrice + sim.halfSpread + sim.slippage);
  const grossPnl = (exitPrice - sim.avgPrice) * sim.positionSize * sim.pnlMult;
  const commission = sim.commissionPerLot * lots;
  const netPnl = grossPnl - commission;
  const riskUsd = sim.activeSl > 0 ? Math.abs(sim.avgPrice - sim.activeSl) * lots * sim.pnlMult : 0;
  const rMultiple = riskUsd > 0 ? netPnl / riskUsd : 0;

  sim.netProfit += netPnl;
  sim.totalCommission += commission;
  sim.closedTrades += 1;
  sim.trades.push({
    id: `bt-${sim.closedTrades}`, side: wasLong ? 'LONG' : 'SHORT', lots,
    entryBarIndex: sim.entryBarIndex, entryTime: sim.entryTime, entryPrice: sim.avgPrice,
    exitBarIndex: barIdx, exitTime: barTime, exitPrice, sl: sim.activeSl, tp: sim.activeTp,
    grossPnl: Number(grossPnl.toFixed(2)), commission: Number(commission.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)), rMultiple: Number(rMultiple.toFixed(2)),
    cumEquity: Number((sim.initialCapital + sim.netProfit).toFixed(2)), exitReason: kind,
    entryComment: sim.entryComment, exitComment: label || (kind === 'reverse' ? 'Reversed' : 'Close'),
  });
  sim.positionSize = 0; sim.avgPrice = 0; sim.entriesInDir = 0; sim.activeEntryId = null;
  sim.activeSl = 0; sim.activeTp = 0; sim.pendingExits = [];
  if (!emitExitMarker) return;
  const color = kind === 'tp' ? '#34d399' : kind === 'sl' ? '#f23645' : '#a1a1aa';
  const style: ShapeStyleKind = kind === 'tp' ? 'diamond' : 'xcross';
  const loc: ShapeLocationKind = wasLong ? 'abovebar' : 'belowbar';
  emitMarker(out, `sim_exit_${kind}_${loc}`, 'Sim Exit', style, loc, color, color, barIdx, barTime, label);
}

/** Evaluates pending read-only `strategy.exit` SL/TP brackets against the current bar's high/low (conservative SL-first). */
export function stepStrategyBar(
  sim: StrategySimState, out: OutputCollector, bar: Bar, barIdx: number, mintick: number,
): void {
  if (sim.positionSize === 0 || sim.pendingExits.length === 0) return;
  const isLong = sim.positionSize > 0;
  for (const ex of sim.pendingExits) {
    if (ex.fromEntry && sim.activeEntryId && ex.fromEntry !== sim.activeEntryId) continue;
    const stopPx = ex.stop ?? (ex.lossTicks !== null ? sim.avgPrice + (isLong ? -ex.lossTicks : ex.lossTicks) * mintick : null);
    const limitPx = ex.limit ?? (ex.profitTicks !== null ? sim.avgPrice + (isLong ? ex.profitTicks : -ex.profitTicks) * mintick : null);
    if (stopPx !== null && stopPx > 0) sim.activeSl = stopPx;
    if (limitPx !== null && limitPx > 0) sim.activeTp = limitPx;
    const hitStop = stopPx !== null && (isLong ? bar.low - sim.halfSpread <= stopPx : bar.high + sim.halfSpread >= stopPx);
    const hitLimit = limitPx !== null && (isLong ? bar.high - sim.halfSpread >= limitPx : bar.low + sim.halfSpread <= limitPx);
    if (hitStop && stopPx !== null) {
      const gapFill = isLong ? Math.min(bar.open, stopPx) : Math.max(bar.open, stopPx);
      closeSimPosition(sim, out, barIdx, bar.time, gapFill, true, ex.comment || ex.id || 'SL', 'sl');
      return;
    }
    if (hitLimit && limitPx !== null) {
      const gapFill = isLong ? Math.max(bar.open, limitPx) : Math.min(bar.open, limitPx);
      closeSimPosition(sim, out, barIdx, bar.time, gapFill, true, ex.comment || ex.id || 'TP', 'tp');
      return;
    }
  }
}

const openPositionPnl = (sim: StrategySimState, closePx: number): number =>
  sim.positionSize !== 0 ? (closePx - sim.avgPrice) * sim.positionSize * sim.pnlMult : 0;

export function recordStrategyEquityBar(sim: StrategySimState, bar: Bar, barIdx: number): void {
  if (!inDateWindow(sim, bar.time)) return;
  const equity = Number((sim.initialCapital + sim.netProfit + openPositionPnl(sim, bar.close)).toFixed(2));
  if (equity > sim.peakEquity) sim.peakEquity = equity;
  const ddUsd = Number(Math.max(0, sim.peakEquity - equity).toFixed(2));
  const ddPct = sim.peakEquity > 0 ? Number(((ddUsd / sim.peakEquity) * 100).toFixed(2)) : 0;
  sim.equityCurve.push({ barIndex: barIdx, time: bar.time, equity, drawdownUsd: ddUsd, drawdownPct: ddPct });
}

export function finalizeStrategySummary(sim: StrategySimState, bars: readonly Bar[]): StrategyBacktestSummary {
  const lastBar = bars[bars.length - 1];
  const openPnl = lastBar ? openPositionPnl(sim, lastBar.close) : 0;
  const finalEquity = Number((sim.initialCapital + sim.netProfit + openPnl).toFixed(2));
  return {
    initialCapital: sim.initialCapital, finalEquity, netProfit: Number((finalEquity - sim.initialCapital).toFixed(2)),
    totalCommission: Number(sim.totalCommission.toFixed(2)), trades: sim.trades, equityCurve: sim.equityCurve,
    openPosition: sim.positionSize !== 0 ? {
      side: sim.positionSize > 0 ? 'LONG' : 'SHORT', lots: Math.abs(sim.positionSize),
      entryBarIndex: sim.entryBarIndex, entryTime: sim.entryTime, entryPrice: sim.avgPrice, unrealizedPnl: Number(openPnl.toFixed(2)),
    } : null,
  };
}

export function resolveStrategyMember(
  sim: StrategySimState, bar: Bar | undefined, prop: string, nestedParent?: string,
): ScriptRuntimeVal | undefined {
  if (nestedParent && NESTED_STRATEGY_ENUMS.has(nestedParent)) return `${nestedParent}.${prop}`;
  if (Object.prototype.hasOwnProperty.call(FLAT_STRATEGY_ENUMS, prop)) return FLAT_STRATEGY_ENUMS[prop];
  const openProfit = openPositionPnl(sim, bar?.close ?? sim.avgPrice);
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
    if (!sim.capitalOverride && cap !== null && cap > 0) { sim.initialCapital = cap; sim.peakEquity = cap; }
    const qty = asNum(getArg(8, 'default_qty_value'));
    if (!sim.qtyOverride && qty !== null && qty > 0) sim.defaultQty = qty;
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

/** Dispatches read-only `strategy.*()` calls into simulated trades and visual chart markers. */
export function dispatchStrategyCall(
  sim: StrategySimState, out: OutputCollector, fn: string, bar: Bar, barIdx: number, getArg: ArgGetter,
): null {
  out.isStrategy = true;
  if (fn === 'entry' || fn === 'order') {
    if (!isWhenEnabled(getArg) || !inDateWindow(sim, bar.time)) return null;
    const id = asStr(getArg(0, 'id')) ?? (fn === 'entry' ? 'Entry' : 'Order');
    const dir = asStr(getArg(1, 'direction')) === 'short' ? 'short' : 'long';
    const qty = Math.max(0.0001, asNum(getArg(2, 'qty')) ?? sim.defaultQty);
    const comment = asStr(getArg(7, 'comment')) || id;
    const sign = dir === 'long' ? 1 : -1;
    const sameDir = (sign > 0 && sim.positionSize > 0) || (sign < 0 && sim.positionSize < 0);
    if (fn === 'entry' && sameDir && sim.entriesInDir > sim.pyramiding) return null;
    if (fn === 'entry' && !sameDir && sim.positionSize !== 0) {
      closeSimPosition(sim, out, barIdx, bar.time, bar.close, false, 'Reverse', 'reverse');
    }
    const fillPx = dir === 'long' ? bar.close + sim.halfSpread + sim.slippage : bar.close - sim.halfSpread - sim.slippage;
    const prevQty = Math.abs(sim.positionSize);
    const nextSize = sim.positionSize + sign * qty;
    sim.avgPrice = sameDir && Math.abs(nextSize) > 0 ? (sim.avgPrice * prevQty + fillPx * qty) / Math.abs(nextSize) : fillPx;
    sim.positionSize = nextSize;
    sim.entriesInDir = sameDir ? sim.entriesInDir + 1 : 1;
    if (!sameDir) { sim.entryBarIndex = barIdx; sim.entryTime = bar.time; sim.entryComment = comment; }
    sim.activeEntryId = id;
    const isLong = dir === 'long';
    emitMarker(out, isLong ? 'sim_entry_long' : 'sim_entry_short', isLong ? 'Sim Long' : 'Sim Short', isLong ? 'triangleup' : 'triangledown', isLong ? 'belowbar' : 'abovebar', isLong ? '#089981' : '#f23645', isLong ? '#34d399' : '#fb7185', barIdx, bar.time, comment.slice(0, 18));
    return null;
  }
  if (fn === 'close' || fn === 'close_all') {
    if (!isWhenEnabled(getArg)) return null;
    const targetId = fn === 'close' ? asStr(getArg(0, 'id')) : null;
    if (targetId && sim.activeEntryId && targetId !== sim.activeEntryId) return null;
    closeSimPosition(sim, out, barIdx, bar.time, bar.close, true, (asStr(getArg(fn === 'close' ? 1 : 0, 'comment')) || 'Close').slice(0, 18), 'close');
    return null;
  }
  if (fn === 'exit') {
    if (!isWhenEnabled(getArg)) return null;
    const id = asStr(getArg(0, 'id')) ?? 'Exit';
    const next: PendingExit = {
      id, fromEntry: asStr(getArg(1, 'from_entry')), profitTicks: asNum(getArg(4, 'profit')),
      limit: asNum(getArg(5, 'limit')), lossTicks: asNum(getArg(6, 'loss')),
      stop: asNum(getArg(7, 'stop')), comment: asStr(getArg(12, 'comment')),
    };
    const idx = sim.pendingExits.findIndex((p) => p.id === id);
    if (idx >= 0) sim.pendingExits[idx] = next; else sim.pendingExits.push(next);
    return null;
  }
  if (fn === 'cancel') { const id = asStr(getArg(0, 'id')); if (id) sim.pendingExits = sim.pendingExits.filter((p) => p.id !== id); }
  else if (fn === 'cancel_all') sim.pendingExits = [];
  return null;
}
