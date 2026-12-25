import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Crosshair } from 'lucide-react';
import { formatMoney, formatPrice, formatRMultiple, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import {
  countTradesByFilter,
  filterAndSortTrades,
  fmtTradeDuration,
  fmtTradeUtc,
  getExitReasonBadgeClass,
} from './backtest-view-utils';
import type { TradeFilter, TradeSortKey } from './backtest-view-utils';
import type { SimulatedTrade } from '@/lib/backtest/backtest.types';

interface BacktestTradesTableProps {
  trades: readonly SimulatedTrade[];
  precision: number;
  onJumpToTime: (unixSec: number) => void;
}

export function BacktestTradesTable({ trades, precision, onJumpToTime }: BacktestTradesTableProps) {
  const [filter, setFilter] = useState<TradeFilter>('all');
  const [sortKey, setSortKey] = useState<TradeSortKey>('num');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const counts = useMemo(() => countTradesByFilter(trades), [trades]);
  const { rows, subsetNet, subsetWinRate, maxAbsPnl } = useMemo(
    () => filterAndSortTrades(trades, filter, sortKey, sortDir),
    [trades, filter, sortKey, sortDir],
  );

  const toggleSort = (key: TradeSortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'num' ? 'asc' : 'desc');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-surface-deep/45 p-1.5">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[6px] border border-line bg-surface">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line-muted px-2.5 py-1.5">
          <div className="flex items-center gap-1">
            {([
              { id: 'all', label: 'All', count: counts.all },
              { id: 'wins', label: 'Wins', count: counts.wins },
              { id: 'losses', label: 'Losses', count: counts.losses },
              { id: 'long', label: 'Long', count: counts.long },
              { id: 'short', label: 'Short', count: counts.short },
            ] as const).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'border-line-focus bg-elevated text-ink'
                      : 'border-transparent text-ink-muted hover:bg-hover/60 hover:text-ink-secondary',
                  )}
                >
                  <span>{f.label}</span>
                  <span className="font-num text-[9px] text-ink-muted">{f.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 font-num text-[10px]">
            {rows.length > 0 && (
              <>
                <span className="text-ink-muted">
                  Net{' '}
                  <span className={cn('font-semibold', subsetNet >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
                    {formatSignedMoney(subsetNet)}
                  </span>
                </span>
                <span className="text-ink-muted">
                  WR <span className="text-ink-secondary">{subsetWinRate.toFixed(1)}%</span>
                </span>
              </>
            )}
            <span className="hidden md:inline font-sans text-[9.5px] text-ink-muted">
              Click row to jump chart
            </span>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left font-num text-[10.5px]">
            <thead className="sticky top-0 z-10 bg-surface font-sans text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
              <tr className="border-b border-line-muted">
                <th className="px-2.5 py-1.5">
                  <SortButton label="#" active={sortKey === 'num'} dir={sortDir} onClick={() => toggleSort('num')} />
                </th>
                <th className="px-2 py-1.5">Side</th>
                <th className="px-2 py-1.5">Entry (UTC)</th>
                <th className="px-2 py-1.5 text-right">Entry Px</th>
                <th className="px-2 py-1.5">Exit (UTC)</th>
                <th className="px-2 py-1.5 text-right">Exit Px</th>
                <th className="px-2 py-1.5 text-right">Dur</th>
                <th className="px-2 py-1.5 text-right">Lots</th>
                <th className="px-2 py-1.5 text-right">
                  <SortButton label="Net P&L" active={sortKey === 'netPnl'} dir={sortDir} align="right" onClick={() => toggleSort('netPnl')} />
                </th>
                <th className="px-2 py-1.5 text-right">
                  <SortButton label="R" active={sortKey === 'rMultiple'} dir={sortDir} align="right" onClick={() => toggleSort('rMultiple')} />
                </th>
                <th className="px-2 py-1.5 text-right">Equity</th>
                <th className="px-2.5 py-1.5">Exit</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-3 py-8 text-center font-sans text-[11px] text-ink-muted">
                    No simulated trades matched this filter.
                  </td>
                </tr>
              ) : (
                rows.map(({ num, t }) => {
                  const selected = selectedId === t.id;
                  const barW = Math.min(100, Math.round((Math.abs(t.netPnl) / maxAbsPnl) * 100));
                  return (
                    <tr
                      key={t.id}
                      onClick={() => { setSelectedId(t.id); onJumpToTime(t.entryTime); }}
                      title="Click to jump chart to trade entry candle"
                      className={cn(
                        'group border-b border-line-muted/50 transition-colors cursor-pointer',
                        selected ? 'bg-white/[0.06]' : 'hover:bg-hover/45',
                      )}
                    >
                      <td className="px-2.5 py-1.5 text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Crosshair className={cn('h-2.5 w-2.5 transition-opacity', selected ? 'text-ink opacity-100' : 'opacity-35 group-hover:opacity-85')} />
                          {num}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <span className={cn('rounded-[3px] px-1.5 py-0.5 text-[9px] font-semibold', t.side === 'LONG' ? 'bg-bull/15 text-bull-bright' : 'bg-bear/15 text-bear-bright')}>
                          {t.side}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-ink-secondary whitespace-nowrap">{fmtTradeUtc(t.entryTime)}</td>
                      <td className="px-2 py-1.5 text-right text-ink">{formatPrice(t.entryPrice, precision)}</td>
                      <td className="px-2 py-1.5 text-ink-secondary whitespace-nowrap">{fmtTradeUtc(t.exitTime)}</td>
                      <td className="px-2 py-1.5 text-right text-ink">{formatPrice(t.exitPrice, precision)}</td>
                      <td className="px-2 py-1.5 text-right text-ink-muted">{fmtTradeDuration(t.entryTime, t.exitTime)}</td>
                      <td className="px-2 py-1.5 text-right text-ink-secondary">{t.lots.toFixed(2)}</td>
                      <td className="px-2 py-1.5 text-right">
                        <div className="inline-flex flex-col items-end">
                          <span className={cn('font-semibold leading-tight', t.netPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
                            {formatSignedMoney(t.netPnl)}
                          </span>
                          <span className="mt-0.5 h-[2px] w-12 overflow-hidden rounded-full bg-surface-deep">
                            <span
                              className={cn('block h-full', t.netPnl >= 0 ? 'bg-bull/80' : 'bg-bear/80')}
                              style={{ width: `${barW}%`, marginLeft: 'auto' }}
                            />
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right text-ink-secondary">
                        {t.rMultiple !== 0 ? formatRMultiple(t.rMultiple) : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-right text-ink">{formatMoney(t.cumEquity)}</td>
                      <td className="px-2.5 py-1.5">
                        <span
                          title={t.exitComment}
                          className={cn('inline-block rounded-[3px] border px-1.5 py-px font-sans text-[9px] font-medium uppercase', getExitReasonBadgeClass(t.exitReason))}
                        >
                          {t.exitReason}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function SortButton({
  label,
  active,
  dir,
  align = 'left',
  onClick,
}: {
  label: string;
  active: boolean;
  dir: 'asc' | 'desc';
  align?: 'left' | 'right';
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 uppercase transition-colors hover:text-ink cursor-pointer',
        align === 'right' && 'ml-auto flex-row-reverse',
        active ? 'text-ink' : 'text-ink-muted',
      )}
    >
      <span>{label}</span>
      {active && (dir === 'asc' ? <ArrowUp className="h-2.5 w-2.5" /> : <ArrowDown className="h-2.5 w-2.5" />)}
    </button>
  );
}
