import { formatPrice } from './risk-utils';
import type { OrderSide, OrderType, SymbolSpec } from '@/lib/market/market.types';

export interface SideValidation {
  valid: boolean;
  reason: string | null;
  triggerPrice: number;
  distanceLabel: string | null;
}

export interface PendingDirectionHint {
  side: OrderSide | null;
  label: string;
  tone: 'bull' | 'bear' | 'muted';
}

export function parseOptionalPrice(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function inferPendingDirectionHint(
  orderType: OrderType,
  entry: number,
  bid: number,
  ask: number,
  spec: SymbolSpec,
): PendingDirectionHint | null {
  if (orderType === 'MARKET' || entry <= 0 || bid <= 0 || ask <= 0) return null;
  const eps = spec.pipSize * 0.05;

  if (orderType === 'LIMIT') {
    if (entry > ask + eps) {
      const pips = (entry - bid) / spec.pipSize;
      return { side: 'SHORT', label: `+${pips.toFixed(1)}p vs Bid · SELL LIMIT`, tone: 'bear' };
    }
    if (entry < bid - eps) {
      const pips = (ask - entry) / spec.pipSize;
      return { side: 'LONG', label: `-${pips.toFixed(1)}p vs Ask · BUY LIMIT`, tone: 'bull' };
    }
    return { side: null, label: 'Inside spread — move past Bid/Ask', tone: 'muted' };
  }

  // STOP order
  if (entry > ask + eps) {
    const pips = (entry - ask) / spec.pipSize;
    return { side: 'LONG', label: `+${pips.toFixed(1)}p vs Ask · BUY STOP`, tone: 'bull' };
  }
  if (entry < bid - eps) {
    const pips = (bid - entry) / spec.pipSize;
    return { side: 'SHORT', label: `-${pips.toFixed(1)}p vs Bid · SELL STOP`, tone: 'bear' };
  }
  return { side: null, label: 'Inside spread — move past Bid/Ask', tone: 'muted' };
}

export function validateOrderSide(params: {
  orderType: OrderType;
  side: OrderSide;
  entry: number;
  sl: number;
  tp: number;
  bid: number;
  ask: number;
  spec: SymbolSpec;
}): SideValidation {
  const { orderType, side, entry, sl, tp, bid, ask, spec } = params;
  const p = spec.precision;
  const eps = spec.pipSize * 0.05;

  if (orderType === 'MARKET') {
    const fill = side === 'LONG' ? ask : bid;
    if (fill <= 0) {
      return { valid: false, reason: 'Waiting for live MT5 quote', triggerPrice: 0, distanceLabel: null };
    }
    return { valid: true, reason: null, triggerPrice: fill, distanceLabel: 'Instant fill' };
  }

  if (entry <= 0) {
    return { valid: false, reason: `Enter a ${orderType} price`, triggerPrice: 0, distanceLabel: null };
  }

  let distanceLabel: string | null = null;
  if (orderType === 'LIMIT') {
    if (side === 'LONG') {
      if (ask > 0 && entry >= ask - eps) {
        return { valid: false, reason: `Needs entry < Ask (${formatPrice(ask, p)})`, triggerPrice: entry, distanceLabel: null };
      }
      if (ask > 0) distanceLabel = `-${((ask - entry) / spec.pipSize).toFixed(1)}p below Ask`;
    } else {
      if (bid > 0 && entry <= bid + eps) {
        return { valid: false, reason: `Needs entry > Bid (${formatPrice(bid, p)})`, triggerPrice: entry, distanceLabel: null };
      }
      if (bid > 0) distanceLabel = `+${((entry - bid) / spec.pipSize).toFixed(1)}p above Bid`;
    }
  } else {
    if (side === 'LONG') {
      if (ask > 0 && entry <= ask + eps) {
        return { valid: false, reason: `Needs entry > Ask (${formatPrice(ask, p)})`, triggerPrice: entry, distanceLabel: null };
      }
      if (ask > 0) distanceLabel = `+${((entry - ask) / spec.pipSize).toFixed(1)}p above Ask`;
    } else {
      if (bid > 0 && entry >= bid - eps) {
        return { valid: false, reason: `Needs entry < Bid (${formatPrice(bid, p)})`, triggerPrice: entry, distanceLabel: null };
      }
      if (bid > 0) distanceLabel = `-${((bid - entry) / spec.pipSize).toFixed(1)}p below Bid`;
    }
  }

  if (sl > 0) {
    if (side === 'LONG' && sl >= entry) {
      return { valid: false, reason: 'SL must be below entry', triggerPrice: entry, distanceLabel };
    }
    if (side === 'SHORT' && sl <= entry) {
      return { valid: false, reason: 'SL must be above entry', triggerPrice: entry, distanceLabel };
    }
  }
  if (tp > 0) {
    if (side === 'LONG' && tp <= entry) {
      return { valid: false, reason: 'TP must be above entry', triggerPrice: entry, distanceLabel };
    }
    if (side === 'SHORT' && tp >= entry) {
      return { valid: false, reason: 'TP must be below entry', triggerPrice: entry, distanceLabel };
    }
  }

  return { valid: true, reason: null, triggerPrice: entry, distanceLabel };
}

export function resolveOrderLevels(params: {
  orderType: OrderType;
  side: OrderSide;
  entryInput: string;
  slInput: string;
  tpInput: string;
  bid: number;
  ask: number;
  stopPips: number;
  targetPips: number;
  spec: SymbolSpec;
}): { entry: number; sl: number; tp: number } {
  const { orderType, side, entryInput, slInput, tpInput, bid, ask, stopPips, targetPips, spec } = params;
  const p = spec.precision;
  const parsedEntry = parseOptionalPrice(entryInput);
  const parsedSl = parseOptionalPrice(slInput);
  const parsedTp = parseOptionalPrice(tpInput);

  if (orderType !== 'MARKET') {
    return {
      entry: Number(parsedEntry.toFixed(p)),
      sl: parsedSl > 0 ? Number(parsedSl.toFixed(p)) : 0,
      tp: parsedTp > 0 ? Number(parsedTp.toFixed(p)) : 0,
    };
  }

  const fill = (side === 'LONG' ? ask : bid) || parsedEntry;
  if (fill <= 0) return { entry: 0, sl: 0, tp: 0 };

  const dir = side === 'LONG' ? 1 : -1;
  const slValidForSide = parsedSl > 0 && (side === 'LONG' ? parsedSl < fill : parsedSl > fill);
  const tpValidForSide = parsedTp > 0 && (side === 'LONG' ? parsedTp > fill : parsedTp < fill);
  const slDist = Math.max(spec.pipSize * 5, stopPips * spec.pipSize);
  const tpDist = Math.max(spec.pipSize * 5, targetPips * spec.pipSize);

  return {
    entry: Number(fill.toFixed(p)),
    sl: parsedSl === 0 ? 0 : slValidForSide ? Number(parsedSl.toFixed(p)) : Number((fill - dir * slDist).toFixed(p)),
    tp: parsedTp === 0 ? 0 : tpValidForSide ? Number(parsedTp.toFixed(p)) : Number((fill + dir * tpDist).toFixed(p)),
  };
}
