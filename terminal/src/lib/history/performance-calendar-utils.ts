import { pad2, parseTradeDate, toLocalDateKey } from './history-format-utils';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';

export {
  formatCompactSignedMoney,
  formatTradeTimestamp,
  isEaVersionOutdated,
  pad2,
  parseTradeDate,
  toLocalDateKey,
} from './history-format-utils';

export interface DaySummaryRef {
  dateKey: string;
  netPnl: number;
  tradeCount: number;
}

export interface PerformanceSummary {
  netPnl: number; grossProfit: number; grossLoss: number;
  totalTrades: number; wins: number; losses: number; breakeven: number;
  winRatePct: number; profitFactor: number | null;
  avgWin: number; avgLoss: number; expectancy: number;
  tradingDays: number; winDays: number; lossDays: number;
  bestDay: DaySummaryRef | null; worstDay: DaySummaryRef | null;
  maxWinStreak: number; maxLossStreak: number;
}

export interface CalendarDayCell {
  dateKey: string; dayOfMonth: number; inMonth: boolean; isToday: boolean;
  trades: TradeHistoryRecord[]; netPnl: number; tradeCount: number;
  wins: number; losses: number; winRatePct: number; intensity: number;
}

export interface CalendarWeekRow {
  label: string;
  days: CalendarDayCell[];
  netPnl: number;
  tradeCount: number;
  tradingDays: number;
}

export interface MonthCalendarData {
  year: number;
  monthIndex: number;
  weeks: CalendarWeekRow[];
  monthSummary: PerformanceSummary;
  monthTrades: TradeHistoryRecord[];
  undatedCount: number;
}

export interface EquityCurvePoint {
  index: number;
  dateKey: string;
  cumPnl: number;
}

export function summarizeTrades(records: TradeHistoryRecord[]): PerformanceSummary {
  const chronological = [...records].sort((a, b) => {
    const ta = parseTradeDate(a.closedAtUtc)?.getTime() ?? 0;
    const tb = parseTradeDate(b.closedAtUtc)?.getTime() ?? 0;
    return ta - tb;
  });

  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let curWin = 0;
  let curLoss = 0;
  let maxWinStreak = 0;
  let maxLossStreak = 0;
  const dayBuckets = new Map<string, DaySummaryRef>();

  for (const rec of chronological) {
    const pnl = rec.realizedPnl;
    netPnl += pnl;
    if (pnl > 0.004) {
      wins++;
      grossProfit += pnl;
      curWin++;
      curLoss = 0;
      if (curWin > maxWinStreak) maxWinStreak = curWin;
    } else if (pnl < -0.004) {
      losses++;
      grossLoss += Math.abs(pnl);
      curLoss++;
      curWin = 0;
      if (curLoss > maxLossStreak) maxLossStreak = curLoss;
    } else {
      breakeven++;
      curWin = 0;
      curLoss = 0;
    }
    const dt = parseTradeDate(rec.closedAtUtc);
    if (dt) {
      const key = toLocalDateKey(dt);
      const prev = dayBuckets.get(key) ?? { dateKey: key, netPnl: 0, tradeCount: 0 };
      prev.netPnl += pnl;
      prev.tradeCount += 1;
      dayBuckets.set(key, prev);
    }
  }

  let winDays = 0;
  let lossDays = 0;
  let bestDay: DaySummaryRef | null = null;
  let worstDay: DaySummaryRef | null = null;
  for (const d of dayBuckets.values()) {
    if (d.netPnl > 0.004) winDays++;
    else if (d.netPnl < -0.004) lossDays++;
    if (!bestDay || d.netPnl > bestDay.netPnl) bestDay = { ...d, netPnl: Number(d.netPnl.toFixed(2)) };
    if (!worstDay || d.netPnl < worstDay.netPnl) worstDay = { ...d, netPnl: Number(d.netPnl.toFixed(2)) };
  }

  const totalTrades = records.length;
  const decisive = wins + losses;
  return {
    netPnl: Number(netPnl.toFixed(2)),
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    totalTrades,
    wins,
    losses,
    breakeven,
    winRatePct: decisive > 0 ? (wins / decisive) * 100 : 0,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null,
    avgWin: wins > 0 ? grossProfit / wins : 0,
    avgLoss: losses > 0 ? grossLoss / losses : 0,
    expectancy: totalTrades > 0 ? netPnl / totalTrades : 0,
    tradingDays: dayBuckets.size,
    winDays,
    lossDays,
    bestDay,
    worstDay,
    maxWinStreak,
    maxLossStreak,
  };
}

export function buildMonthCalendar(
  year: number,
  monthIndex: number,
  records: TradeHistoryRecord[],
  today: Date = new Date(),
): MonthCalendarData {
  const byDate = new Map<string, TradeHistoryRecord[]>();
  const monthTrades: TradeHistoryRecord[] = [];
  let undatedCount = 0;

  for (const rec of records) {
    const dt = parseTradeDate(rec.closedAtUtc);
    if (!dt) {
      undatedCount++;
      continue;
    }
    const key = toLocalDateKey(dt);
    const list = byDate.get(key) ?? [];
    list.push(rec);
    byDate.set(key, list);
    if (dt.getFullYear() === year && dt.getMonth() === monthIndex) monthTrades.push(rec);
  }

  let maxAbsDay = 0;
  for (const [key, list] of byDate.entries()) {
    if (key.startsWith(`${year}-${pad2(monthIndex + 1)}-`)) {
      const sum = Math.abs(list.reduce((acc, r) => acc + r.realizedPnl, 0));
      if (sum > maxAbsDay) maxAbsDay = sum;
    }
  }

  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalRows = Math.ceil((startOffset + daysInMonth) / 7);
  const todayKey = toLocalDateKey(today);
  const weeks: CalendarWeekRow[] = [];

  for (let row = 0; row < totalRows; row++) {
    const days: CalendarDayCell[] = [];
    let weekPnl = 0;
    let weekTrades = 0;
    let weekDays = 0;

    for (let col = 0; col < 7; col++) {
      const cellDate = new Date(year, monthIndex, 1 - startOffset + row * 7 + col);
      const inMonth = cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex;
      const dateKey = toLocalDateKey(cellDate);
      const trades = byDate.get(dateKey) ?? [];
      const netPnl = Number(trades.reduce((acc, r) => acc + r.realizedPnl, 0).toFixed(2));
      const wins = trades.filter((t) => t.realizedPnl > 0.004).length;
      const losses = trades.filter((t) => t.realizedPnl < -0.004).length;
      const decisive = wins + losses;
      const intensity = inMonth && maxAbsDay > 0 && trades.length > 0 ? Math.min(1, Math.abs(netPnl) / maxAbsDay) : 0;

      days.push({
        dateKey,
        dayOfMonth: cellDate.getDate(),
        inMonth,
        isToday: dateKey === todayKey,
        trades,
        netPnl,
        tradeCount: trades.length,
        wins,
        losses,
        winRatePct: decisive > 0 ? (wins / decisive) * 100 : 0,
        intensity,
      });

      if (inMonth && trades.length > 0) {
        weekPnl += netPnl;
        weekTrades += trades.length;
        weekDays += 1;
      }
    }
    weeks.push({ label: `W${row + 1}`, days, netPnl: Number(weekPnl.toFixed(2)), tradeCount: weekTrades, tradingDays: weekDays });
  }

  return { year, monthIndex, weeks, monthSummary: summarizeTrades(monthTrades), monthTrades, undatedCount };
}

export function buildEquityCurve(records: TradeHistoryRecord[]): EquityCurvePoint[] {
  const dated = records
    .map((r) => ({ rec: r, dt: parseTradeDate(r.closedAtUtc) }))
    .filter((x): x is { rec: TradeHistoryRecord; dt: Date } => x.dt !== null)
    .sort((a, b) => a.dt.getTime() - b.dt.getTime());
  if (dated.length === 0) return [];
  const points: EquityCurvePoint[] = [{ index: 0, dateKey: toLocalDateKey(dated[0].dt), cumPnl: 0 }];
  let running = 0;
  for (let i = 0; i < dated.length; i++) {
    running += dated[i].rec.realizedPnl;
    points.push({ index: i + 1, dateKey: toLocalDateKey(dated[i].dt), cumPnl: Number(running.toFixed(2)) });
  }
  return points;
}
