import { calculatePositionPnl, calculateRMultiple } from '@/lib/risk/risk-utils';
import type { Bar, OrderSide, PendingOrder, Position, SymbolSpec } from '@/lib/market/market.types';
import type {
  BacktestConfig, PaperAccountState, PaperOrderRequest, SimulatedTrade, TradeExitReason,
} from './backtest.types';

const roundPrec = (val: number, precision: number): number => Number(val.toFixed(precision));
const barIsoUtc = (unixSec: number): string => new Date(unixSec * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

function positionRiskUsd(side: OrderSide, lots: number, entry: number, sl: number, spec: SymbolSpec): number {
  if (sl <= 0) return 0;
  const dist = side === 'LONG' ? entry - sl : sl - entry;
  return dist > 0 ? (dist / spec.pipSize) * spec.pipValuePerLot * lots : 0;
}

function makeSimPosition(
  seq: number, symbol: string, side: OrderSide, lots: number, entry: number, sl: number, tp: number, barTime: number, spec: SymbolSpec,
): Position {
  const safeSl = sl > 0 ? roundPrec(sl, spec.precision) : 0;
  const safeTp = tp > 0 ? roundPrec(tp, spec.precision) : 0;
  return {
    id: `sim-${seq}`, symbol, side, lots, entry, sl: safeSl, tp: safeTp,
    riskUsd: positionRiskUsd(side, lots, entry, safeSl, spec),
    openedAtUtc: barIsoUtc(barTime), profit: 0,
  };
}

export function simulatedQuoteFromBar(
  bar: Bar, spec: SymbolSpec, spreadPips: number,
): { bid: number; ask: number; mid: number; spreadPips: number } {
  const safeSpread = Math.max(0, Number.isFinite(spreadPips) ? spreadPips : 0);
  const half = (safeSpread * spec.pipSize) / 2;
  const mid = roundPrec(bar.close, spec.precision);
  return {
    bid: roundPrec(Math.max(spec.pipSize, mid - half), spec.precision),
    ask: roundPrec(mid + half, spec.precision),
    mid,
    spreadPips: safeSpread,
  };
}

export function createPaperAccount(initialCapital: number): PaperAccountState {
  const cap = Number.isFinite(initialCapital) && initialCapital > 0 ? initialCapital : 10_000;
  return {
    initialCapital: cap, balance: cap, equity: cap, realizedPnl: 0, totalCommission: 0,
    peakEquity: cap, nextSeq: 1, positions: [], pendingOrders: [], closedTrades: [], equityCurve: [],
  };
}

function markToMarket(account: PaperAccountState, bar: Bar, barIndex: number, spec: SymbolSpec, spreadPips: number): PaperAccountState {
  const q = simulatedQuoteFromBar(bar, spec, spreadPips);
  let floating = 0;
  const positions = account.positions.map((pos) => {
    const exitRef = pos.side === 'LONG' ? q.bid : q.ask;
    const profit = Number(calculatePositionPnl(pos, exitRef, spec).toFixed(2));
    floating += profit;
    return { ...pos, profit };
  });
  const equity = Number((account.balance + floating).toFixed(2));
  const peakEquity = Math.max(account.peakEquity, equity);
  const ddUsd = Number(Math.max(0, peakEquity - equity).toFixed(2));
  const ddPct = peakEquity > 0 ? Number(((ddUsd / peakEquity) * 100).toFixed(2)) : 0;
  const nextPoint = { barIndex, time: bar.time, equity, drawdownUsd: ddUsd, drawdownPct: ddPct };
  const curve = account.equityCurve.length > 0 && account.equityCurve[account.equityCurve.length - 1].barIndex === barIndex
    ? [...account.equityCurve.slice(0, -1), nextPoint]
    : [...account.equityCurve, nextPoint];
  return { ...account, positions, equity, peakEquity, equityCurve: curve };
}

function settleClose(
  account: PaperAccountState, pos: Position, closeLots: number, exitPrice: number,
  bar: Bar, barIndex: number, reason: TradeExitReason, spec: SymbolSpec, config: BacktestConfig,
): { account: PaperAccountState; trade: SimulatedTrade } {
  const grossPnl = Number(calculatePositionPnl({ side: pos.side, lots: closeLots, entry: pos.entry }, exitPrice, spec).toFixed(2));
  const commission = Number((Math.max(0, config.commissionPerLot) * closeLots).toFixed(2));
  const netPnl = Number((grossPnl - commission).toFixed(2));
  const closedRatio = pos.lots > 0 ? closeLots / pos.lots : 1;
  const rMultiple = Number(calculateRMultiple(netPnl, pos.riskUsd * closedRatio).toFixed(2));
  const nextBalance = Number((account.balance + netPnl).toFixed(2));
  const remaining = Number((pos.lots - closeLots).toFixed(6));

  const nextPositions = remaining <= 1e-6
    ? account.positions.filter((p) => p.id !== pos.id)
    : account.positions.map((p) => (p.id === pos.id ? { ...p, lots: remaining, riskUsd: p.riskUsd * (remaining / pos.lots) } : p));

  const entryTime = Math.floor(Date.parse(pos.openedAtUtc) / 1000) || bar.time;
  const trade: SimulatedTrade = {
    id: `sim-trd-${account.nextSeq}`, side: pos.side, lots: closeLots,
    entryBarIndex: barIndex, entryTime, entryPrice: pos.entry,
    exitBarIndex: barIndex, exitTime: bar.time, exitPrice: roundPrec(exitPrice, spec.precision),
    sl: pos.sl, tp: pos.tp, grossPnl, commission, netPnl, rMultiple, cumEquity: nextBalance,
    exitReason: reason, entryComment: `Paper ${pos.side}`,
    exitComment: reason === 'tp' ? 'TP hit' : reason === 'sl' ? 'SL hit' : 'Manual close',
  };

  return {
    trade,
    account: {
      ...account,
      balance: nextBalance,
      realizedPnl: Number((account.realizedPnl + netPnl).toFixed(2)),
      totalCommission: Number((account.totalCommission + commission).toFixed(2)),
      nextSeq: account.nextSeq + 1,
      positions: nextPositions,
      closedTrades: [trade, ...account.closedTrades],
    },
  };
}

export function placePaperOrder(
  account: PaperAccountState, req: PaperOrderRequest, bar: Bar, barIndex: number, spec: SymbolSpec, config: BacktestConfig,
): { account: PaperAccountState; filled: Position | null; pending: PendingOrder | null; error?: string } {
  if (!Number.isFinite(req.lots) || req.lots <= 0) {
    return { account, filled: null, pending: null, error: 'Lots must be greater than zero.' };
  }
  const q = simulatedQuoteFromBar(bar, spec, config.spreadPips);
  const slip = Math.max(0, config.slippagePips) * spec.pipSize;

  if (req.orderType === 'MARKET') {
    const fill = roundPrec(req.side === 'LONG' ? q.ask + slip : Math.max(spec.pipSize, q.bid - slip), spec.precision);
    const pos = makeSimPosition(account.nextSeq, req.symbol, req.side, req.lots, fill, req.sl, req.tp, bar.time, spec);
    const next = markToMarket(
      { ...account, nextSeq: account.nextSeq + 1, positions: [pos, ...account.positions] },
      bar, barIndex, spec, config.spreadPips,
    );
    return { account: next, filled: pos, pending: null };
  }

  const trigger = roundPrec(req.entry, spec.precision);
  if (!Number.isFinite(trigger) || trigger <= 0) {
    return { account, filled: null, pending: null, error: 'Enter a valid trigger price.' };
  }
  const pending: PendingOrder = {
    id: `sim-ord-${account.nextSeq}`, symbol: req.symbol, side: req.side, orderType: req.orderType,
    lots: req.lots, price: trigger,
    sl: req.sl > 0 ? roundPrec(req.sl, spec.precision) : 0,
    tp: req.tp > 0 ? roundPrec(req.tp, spec.precision) : 0,
    createdAtUtc: barIsoUtc(bar.time),
  };
  return {
    account: { ...account, nextSeq: account.nextSeq + 1, pendingOrders: [pending, ...account.pendingOrders] },
    filled: null, pending,
  };
}

export function modifyPaperPosition(account: PaperAccountState, id: string, sl: number, tp: number, spec: SymbolSpec): PaperAccountState {
  return {
    ...account,
    positions: account.positions.map((p) => {
      if (p.id !== id) return p;
      const nextSl = sl > 0 ? roundPrec(sl, spec.precision) : 0;
      const nextTp = tp > 0 ? roundPrec(tp, spec.precision) : 0;
      return { ...p, sl: nextSl, tp: nextTp, riskUsd: positionRiskUsd(p.side, p.lots, p.entry, nextSl, spec) };
    }),
  };
}

export function closePaperPosition(
  account: PaperAccountState, id: string, bar: Bar, barIndex: number, fraction: number, spec: SymbolSpec, config: BacktestConfig,
): { account: PaperAccountState; closed: SimulatedTrade | null } {
  const pos = account.positions.find((p) => p.id === id);
  if (!pos) return { account, closed: null };
  const q = simulatedQuoteFromBar(bar, spec, config.spreadPips);
  const slip = Math.max(0, config.slippagePips) * spec.pipSize;
  const exitPx = pos.side === 'LONG' ? Math.max(spec.pipSize, q.bid - slip) : q.ask + slip;
  const closeLots = fraction >= 1 ? pos.lots : Math.min(pos.lots, Math.max(0.01, Math.round(pos.lots * fraction * 100) / 100));
  const settled = settleClose(account, pos, closeLots, exitPx, bar, barIndex, 'close', spec, config);
  return { account: markToMarket(settled.account, bar, barIndex, spec, config.spreadPips), closed: settled.trade };
}

export function cancelPaperOrder(account: PaperAccountState, id: string): PaperAccountState {
  return { ...account, pendingOrders: account.pendingOrders.filter((o) => o.id !== id) };
}

function pendingTriggerFill(ord: PendingOrder, bar: Bar, slip: number): number | null {
  if (ord.orderType === 'LIMIT') {
    if (ord.side === 'LONG' && bar.low <= ord.price) return Math.min(bar.open, ord.price);
    if (ord.side === 'SHORT' && bar.high >= ord.price) return Math.max(bar.open, ord.price);
  } else if (ord.orderType === 'STOP') {
    if (ord.side === 'LONG' && bar.high >= ord.price) return Math.max(bar.open, ord.price) + slip;
    if (ord.side === 'SHORT' && bar.low <= ord.price) return Math.min(bar.open, ord.price) - slip;
  }
  return null;
}

/** Advances the paper broker by 1 newly revealed bar: pending triggers first, then SL/TP (conservative SL-first). */
export function stepPaperBrokerBar(
  account: PaperAccountState, bar: Bar, barIndex: number, spec: SymbolSpec, config: BacktestConfig,
): PaperAccountState {
  let cur = account;
  const slip = Math.max(0, config.slippagePips) * spec.pipSize;
  const halfSpread = (Math.max(0, config.spreadPips) * spec.pipSize) / 2;

  const remainingPending: PendingOrder[] = [];
  for (const ord of cur.pendingOrders) {
    const fill = pendingTriggerFill(ord, bar, slip);
    if (fill !== null) {
      const entry = roundPrec(Math.max(spec.pipSize, fill), spec.precision);
      const pos = makeSimPosition(cur.nextSeq, ord.symbol, ord.side, ord.lots, entry, ord.sl, ord.tp, bar.time, spec);
      cur = { ...cur, nextSeq: cur.nextSeq + 1, positions: [pos, ...cur.positions] };
    } else {
      remainingPending.push(ord);
    }
  }
  cur = { ...cur, pendingOrders: remainingPending };

  for (const pos of [...cur.positions]) {
    const isLong = pos.side === 'LONG';
    const hitSl = pos.sl > 0 && (isLong ? bar.low - halfSpread <= pos.sl : bar.high + halfSpread >= pos.sl);
    const hitTp = pos.tp > 0 && (isLong ? bar.high - halfSpread >= pos.tp : bar.low + halfSpread <= pos.tp);
    if (hitSl) {
      const fill = isLong ? Math.min(bar.open, pos.sl) - slip : Math.max(bar.open, pos.sl) + slip;
      cur = settleClose(cur, pos, pos.lots, Math.max(spec.pipSize, fill), bar, barIndex, 'sl', spec, config).account;
    } else if (hitTp) {
      const fill = isLong ? Math.max(bar.open, pos.tp) : Math.min(bar.open, pos.tp);
      cur = settleClose(cur, pos, pos.lots, Math.max(spec.pipSize, fill), bar, barIndex, 'tp', spec, config).account;
    }
  }

  return markToMarket(cur, bar, barIndex, spec, config.spreadPips);
}
