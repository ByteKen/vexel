import { useMemo, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { formatMoney, formatPrice, formatRMultiple, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { SimulatedTrade } from '@/lib/backtest/backtest.types';

type TradeFilter = 'all' | 'wins' | 'losses' | 'long' | 'short';

interface BacktestTradesTableProps {
  trades: readonly SimulatedTrade[];
  precision: number;
  onJumpToTime: (unixSec: number) => void;
}

function fmtUtc(sec: number): string {
  return sec > 0 ? new Date(sec * 1000).toISOString().slice(2, 16).replace('T', ' ') : '—';
}

export function BacktestTradesTable({ trades, precision, onJumpToTime }: BacktestTradesTableProps) {
  const [filter, setFilter] = useState<TradeFilter>('all');

  const rows = useMemo(() => {
    const indexed = trades.map((t, i) => ({ num: i + 1, t }));
    if (filter === 'wins') return indexed.filter((x) => x.t.netPnl > 0.004);
    if (filter === 'losses') return indexed.filter((x) => x.t.netPnl < -0.004);
    if (filter === 'long') return indexed.filter((x) => x.t.side === 'LONG');
    if (filter === 'short') return indexed.filter((x) => x.t.side === 'SHORT');
    return indexed;
  }, [trades, filter]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-muted bg-surface px-2.5 py-1">
        <div className="flex items-center gap-1">
          {(['all', 'wins', 'losses', 'long', 'short'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-[3px] border px-1.5 py-0.5 text-[9.5px] font-medium capitalize cursor-pointer',
                filter === f ? 'border-white bg-white text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink',
              )}
            >
              {f}
            </button>
          ))}
        </div>
        <span className="font-num text-[9.5px] text-ink-muted">
          {rows.length} of {trades.length} trades · Click row to jump on chart
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left font-num text-[10.5px]">
          <thead className="sticky top-0 bg-surface font-sans text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
            <tr className="border-b border-line-muted">
              <th className="px-2.5 py-1">#</th>
              <th className="px-2 py-1">Side</th>
              <th className="px-2 py-1">Entry (UTC)</th>
              <th className="px-2 py-1 text-right">Entry Px</th>
              <th className="px-2 py-1">Exit (UTC)</th>
              <th className="px-2 py-1 text-right">Exit Px</th>
              <th className="px-2 py-1 text-right">Lots</th>
              <th className="px-2 py-1 text-right">Net P&amp;L</th>
              <th className="px-2 py-1 text-right">R</th>
              <th className="px-2 py-1 text-right">Equity</th>
              <th className="px-2.5 py-1">Reason</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
                  No simulated trades matched this filter.
                </td>
              </tr>
            ) : (
              rows.map(({ num, t }) => (
                <tr
                  key={t.id}
                  onClick={() => onJumpToTime(t.entryTime)}
                  title="Click to jump chart to trade entry candle"
                  className="border-b border-line-muted/60 transition-colors hover:bg-hover/55 cursor-pointer"
                >
                  <td className="px-2.5 py-1 text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <Crosshair className="h-2.5 w-2.5 opacity-55" />
                      {num}
                    </span>
                  </td>
                  <td className="px-2 py-1">
                    <span className={cn('rounded-[2px] px-1 py-0.5 text-[9px] font-semibold', t.side === 'LONG' ? 'bg-bull/18 text-bull-bright' : 'bg-bear/18 text-bear-bright')}>
                      {t.side}
                    </span>
                  </td>
                  <td className="px-2 py-1 text-ink-secondary whitespace-nowrap">{fmtUtc(t.entryTime)}</td>
                  <td className="px-2 py-1 text-right text-ink">{formatPrice(t.entryPrice, precision)}</td>
                  <td className="px-2 py-1 text-ink-secondary whitespace-nowrap">{fmtUtc(t.exitTime)}</td>
                  <td className="px-2 py-1 text-right text-ink">{formatPrice(t.exitPrice, precision)}</td>
                  <td className="px-2 py-1 text-right text-ink-secondary">{t.lots.toFixed(2)}</td>
                  <td className={cn('px-2 py-1 text-right font-semibold', t.netPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
                    {formatSignedMoney(t.netPnl)}
                  </td>
                  <td className="px-2 py-1 text-right text-ink-secondary">
                    {t.rMultiple !== 0 ? formatRMultiple(t.rMultiple) : '—'}
                  </td>
                  <td className="px-2 py-1 text-right text-ink">{formatMoney(t.cumEquity)}</td>
                  <td className="px-2.5 py-1 font-sans text-[10px] text-ink-muted truncate max-w-[140px]">
                    {t.exitComment}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
