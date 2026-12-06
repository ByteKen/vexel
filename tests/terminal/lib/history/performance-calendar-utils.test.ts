import { describe, expect, it } from 'vitest';
import { computeTodayRealizedPnl, mergeMt5Deals } from '@/stores/workspace-actions-utils';
import {
  buildEquityCurve,
  buildMonthCalendar,
  formatCompactSignedMoney,
  isEaVersionOutdated,
  parseTradeDate,
  summarizeTrades,
} from '@/lib/history/performance-calendar-utils';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';

const makeTrade = (id: string, closedAtUtc: string, realizedPnl: number, symbol = 'XAUUSD'): TradeHistoryRecord => ({
  id,
  symbol,
  side: 'LONG',
  lots: 0.1,
  entry: 3600,
  exit: 3610,
  realizedPnl,
  rMultiple: realizedPnl >= 0 ? 1.5 : -1,
  closedAtUtc,
  note: realizedPnl >= 0 ? 'TP hit' : 'SL hit',
});

describe('performance-calendar-utils', () => {
  it('parses ISO, MT5 dot dates, and returns null for legacy clock-only values', () => {
    expect(parseTradeDate('2026-12-04T09:45:00Z')).not.toBeNull();
    expect(parseTradeDate('2026.12.04 09:45:00')).not.toBeNull();
    expect(parseTradeDate('09:45:12')).toBeNull();
    expect(parseTradeDate('')).toBeNull();
  });

  it('summarizes win rate, profit factor, streaks, and best/worst days', () => {
    const records = [
      makeTrade('1', '2026-12-01T10:00:00', 120),
      makeTrade('2', '2026-12-01T14:00:00', 80),
      makeTrade('3', '2026-12-02T11:00:00', -100),
      makeTrade('4', '2026-12-03T09:00:00', 0),
    ];
    const s = summarizeTrades(records);
    expect(s.netPnl).toBe(100);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(1);
    expect(s.breakeven).toBe(1);
    expect(s.winRatePct).toBeCloseTo(66.666, 2);
    expect(s.profitFactor).toBeCloseTo(2.0, 4);
    expect(s.maxWinStreak).toBe(2);
    expect(s.maxLossStreak).toBe(1);
    expect(s.bestDay?.dateKey).toBe('2026-12-01');
    expect(s.bestDay?.netPnl).toBe(200);
    expect(s.worstDay?.dateKey).toBe('2026-12-02');
    expect(s.worstDay?.netPnl).toBe(-100);
  });

  it('builds a Monday-start month calendar grid with weekly totals and undated count', () => {
    const records = [
      makeTrade('a', '2026-12-04T12:00:00', 250),
      makeTrade('b', '2026-12-04T15:00:00', -50),
      makeTrade('c', '2026-12-10T12:00:00', -100),
      makeTrade('legacy', '14:22:00', 40),
    ];
    const cal = buildMonthCalendar(2026, 11, records, new Date(2026, 11, 4));
    expect(cal.undatedCount).toBe(1);
    expect(cal.monthSummary.netPnl).toBe(100);
    expect(cal.weeks.every((w) => w.days.length === 7)).toBe(true);
    const dec4 = cal.weeks.flatMap((w) => w.days).find((d) => d.dateKey === '2026-12-04');
    expect(dec4?.isToday).toBe(true);
    expect(dec4?.netPnl).toBe(200);
    expect(dec4?.intensity).toBe(1);
    expect(cal.weeks[0].netPnl).toBe(200);
    expect(cal.weeks[1].netPnl).toBe(-100);
  });

  it('builds chronological cumulative equity curve points', () => {
    const curve = buildEquityCurve([
      makeTrade('2', '2026-12-02T10:00:00', -40),
      makeTrade('1', '2026-12-01T10:00:00', 100),
    ]);
    expect(curve.map((p) => p.cumPnl)).toEqual([0, 100, 60]);
  });

  it('formats compact money and checks EA semantic version', () => {
    expect(formatCompactSignedMoney(1250)).toBe('+$1.25k');
    expect(formatCompactSignedMoney(-48.5)).toBe('-$48.50');
    expect(isEaVersionOutdated('1.30', 1, 40)).toBe(true);
    expect(isEaVersionOutdated('1.40', 1, 40)).toBe(false);
    expect(isEaVersionOutdated(null, 1, 40)).toBe(false);
  });

  it('deduplicates optimistic manual closes against real MT5 broker deals in any order', () => {
    const broker = makeTrade('mt5-deal-99', '2026-12-04T09:45:10Z', 148.2);
    const optimistic = makeTrade('trd-179637', '2026-12-04T09:45:02Z', 150.0);
    const merged = mergeMt5Deals([], [broker, optimistic]);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('mt5-deal-99');
    expect(computeTodayRealizedPnl([makeTrade('x', '2026-12-04T11:00:00', 75)], new Date(2026, 11, 4))).toBe(75);
  });
});
