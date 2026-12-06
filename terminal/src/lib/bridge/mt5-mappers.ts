import { getSymbolSpec } from '@/constants/symbols';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type { Bar, OrderSide, PendingOrder, Position } from '@/lib/market/market.types';

export interface RawBrokerPosition {
  id: string;
  symbol: string;
  side: OrderSide;
  lots: number;
  entry: number;
  stopLoss?: number;
  takeProfit?: number;
  sl?: number;
  tp?: number;
  profit?: number;
  openedAtUtc?: string;
  riskUsd?: number;
}

export interface RawBrokerOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  orderType: string;
  lots: number;
  price: number;
  sl?: number;
  tp?: number;
  createdAtUtc?: string;
}

export interface RawBrokerDeal {
  id: string;
  symbol: string;
  side: string;
  lots: number;
  entry: number;
  exit: number;
  realizedPnl: number;
  rMultiple: number;
  closedAtUtc: string;
  note?: string | null;
}

export interface LiveTickEvent {
  symbol: string;
  bid: number;
  ask: number;
  spreadPips: number;
  timestampMs: number;
  bar: Bar;
}

export interface LiveAccountEvent {
  login: string;
  server: string;
  balance: number;
  equity: number;
  freeMargin: number;
  currency: string;
  leverage: number;
}

export interface LiveBridgeLogEvent {
  level: 'INFO' | 'FILL' | 'WARN';
  message: string;
  rttMs?: number;
}

export interface SupervisorStatusDto {
  state: string;
  managedPid: number | null;
  terminalPath: string | null;
  lastError: string | null;
  tempIniShredded: boolean;
}

export type EconImpact = 'High' | 'Medium' | 'Low' | 'Holiday' | string;

export interface EconomicCalendarEvent {
  title: string;
  country: string;
  date: string;
  impact: EconImpact;
  actual?: string;
  forecast: string;
  previous: string;
}

export interface EconomicCalendarResponse {
  week: 'this' | 'next' | string;
  source: string;
  fetchedAtMs: number;
  cached: boolean;
  notice: string | null;
  events: EconomicCalendarEvent[];
}

export interface BrokerSymbolInfo {
  name: string;
  description: string;
  path: string;
  digits: number;
  point: number;
  tickSize: number;
  tickValue: number;
  contractSize: number;
  volMin: number;
  volMax: number;
  volStep: number;
  selected: boolean;
}

export interface BrokerSymbolsCatalog {
  server: string;
  total: number;
  aliases: Record<string, string>;
  symbols: BrokerSymbolInfo[];
}

export function mapBrokerPosition(raw: RawBrokerPosition): Position | null {
  if (!raw.symbol) return null;
  const spec = getSymbolSpec(raw.symbol);
  const sl = raw.stopLoss ?? raw.sl ?? 0;
  const tp = raw.takeProfit ?? raw.tp ?? 0;
  const riskUsd =
    raw.riskUsd ??
    (sl > 0 ? (Math.abs(raw.entry - sl) / spec.pipSize) * spec.pipValuePerLot * raw.lots : 0);
  return {
    id: raw.id,
    symbol: spec.code,
    side: raw.side,
    lots: raw.lots,
    entry: raw.entry,
    sl,
    tp,
    openedAtUtc: raw.openedAtUtc ?? new Date().toISOString().slice(11, 19),
    riskUsd,
    profit: typeof raw.profit === 'number' ? raw.profit : undefined,
  };
}

export function mapBrokerOrder(raw: RawBrokerOrder): PendingOrder | null {
  if (!raw.symbol || !raw.id) return null;
  const spec = getSymbolSpec(raw.symbol);
  const orderType = raw.orderType?.toUpperCase() === 'STOP' ? 'STOP' : 'LIMIT';
  return {
    id: String(raw.id),
    symbol: spec.code,
    side: raw.side === 'SHORT' ? 'SHORT' : 'LONG',
    orderType,
    lots: Number(raw.lots) || 0,
    price: Number(raw.price) || 0,
    sl: Number(raw.sl) || 0,
    tp: Number(raw.tp) || 0,
    createdAtUtc: raw.createdAtUtc || new Date().toISOString(),
  };
}

export function mapBrokerDeal(raw: RawBrokerDeal): TradeHistoryRecord | null {
  if (!raw.symbol || !raw.id) return null;
  const spec = getSymbolSpec(raw.symbol);
  return {
    id: String(raw.id),
    symbol: spec.code,
    side: raw.side?.toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG',
    lots: Number(raw.lots) || 0,
    entry: Number(raw.entry) || 0,
    exit: Number(raw.exit) || 0,
    realizedPnl: Number((Number(raw.realizedPnl) || 0).toFixed(2)),
    rMultiple: Number((Number(raw.rMultiple) || 0).toFixed(2)),
    closedAtUtc: raw.closedAtUtc || new Date().toISOString(),
    note: raw.note ?? undefined,
  };
}

export function extractErrorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return 'Unexpected bridge error.';
}
