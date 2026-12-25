import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { formatTradeTimestamp } from '@/lib/history/performance-calendar-utils';
import { tickBus } from '@/lib/market/tick-bus';
import {
  calculatePositionPnl,
  calculateRMultiple,
  formatPrice,
  formatRMultiple,
  formatSignedMoney,
} from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { CloseAllPositionsControl } from './close-all-positions-control';
import type { BridgeLogEntry, PendingOrder, Position, SymbolCode } from '@/lib/market/market.types';
import type { BulkCloseScope } from '@/lib/risk/bulk-close-utils';

interface PositionsTableProps {
  positions: Position[];
  activeSymbol: SymbolCode;
  closingIds?: string[];
  replayMark?: number | null;
  onBe: (id: string) => void;
  onHalf: (id: string) => void;
  onClose: (id: string) => void;
  onCloseScope: (scope: BulkCloseScope) => void;
}

export function PositionsTableView({ positions, activeSymbol, closingIds = [], replayMark = null, onBe, onHalf, onClose, onCloseScope }: PositionsTableProps) {
  return (
    <table className="w-full border-collapse text-left font-num text-[11px]">
      <thead className="sticky top-0 bg-surface font-sans text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
        <tr className="border-b border-line-muted">
          <th className="px-3 py-1.5">Symbol</th>
          <th className="px-2 py-1.5">Side</th>
          <th className="px-2 py-1.5 text-right">Lots</th>
          <th className="px-2 py-1.5 text-right">Entry</th>
          <th className="px-2 py-1.5 text-right">Mark</th>
          <th className="px-2 py-1.5 text-right">SL</th>
          <th className="px-2 py-1.5 text-right">TP</th>
          <th className="px-2 py-1.5 text-right">R-Mult</th>
          <th className="px-2 py-1.5 text-right">Unrealized</th>
          <th className="px-3 py-1.5 text-right">
            <CloseAllPositionsControl positions={positions} activeSymbol={activeSymbol} closingCount={closingIds.length} replayMark={replayMark} onCloseScope={onCloseScope} />
          </th>
        </tr>
      </thead>
      <tbody>
        {positions.length === 0 ? (
          <tr>
            <td colSpan={10} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
              No open positions. Connect MetaTrader 5 and use One-Click HUD or Shift+B / Shift+S to trade.
            </td>
          </tr>
        ) : (
          positions.map((pos) => (
            <PositionRow
              key={pos.id}
              pos={pos}
              closing={closingIds.includes(pos.id)}
              replayMark={replayMark}
              onBe={() => onBe(pos.id)}
              onHalf={() => onHalf(pos.id)}
              onClose={() => onClose(pos.id)}
            />
          ))
        )}
      </tbody>
    </table>
  );
}

export function PendingOrdersTableView({
  orders, eaOutdated, bundledEaVersion, onCancel, onUpdateEa,
}: {
  orders: PendingOrder[]; eaOutdated?: boolean; bundledEaVersion?: string; onCancel: (id: string) => void; onUpdateEa?: () => void;
}) {
  return (
    <table className="w-full border-collapse text-left font-num text-[11px]">
      <thead className="sticky top-0 bg-surface font-sans text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
        <tr className="border-b border-line-muted">
          <th className="px-3 py-1.5">Symbol</th>
          <th className="px-2 py-1.5">Type</th>
          <th className="px-2 py-1.5 text-right">Lots</th>
          <th className="px-2 py-1.5 text-right">Trigger</th>
          <th className="px-2 py-1.5 text-right">SL</th>
          <th className="px-2 py-1.5 text-right">TP</th>
          <th className="px-2 py-1.5">Placed</th>
          <th className="px-3 py-1.5 text-right">Action</th>
        </tr>
      </thead>
      <tbody>
        {orders.length === 0 ? (
          <tr>
            <td colSpan={8} className="px-3 py-6 text-center font-sans text-[11px] text-ink-muted">
              {eaOutdated ? (
                <span>
                  No pending orders synced — update TaviBridge EA to v{bundledEaVersion ?? '1.49'} to stream live MT5 Limit &amp; Stop orders.{' '}
                  {onUpdateEa && (
                    <button type="button" onClick={onUpdateEa} className="underline text-ink hover:text-white cursor-pointer">
                      Update EA
                    </button>
                  )}
                </span>
              ) : (
                'No pending Limit or Stop orders. Place a LIMIT/STOP ticket or add one in MT5 to see it here live.'
              )}
            </td>
          </tr>
        ) : (
          orders.map((ord) => {
            const p = getSymbolSpec(ord.symbol).precision;
            return (
              <tr key={ord.id} className="border-b border-line-muted/70 hover:bg-hover/40">
                <td className="px-3 py-1.5 font-sans font-semibold text-ink">
                  <span className="inline-flex items-center gap-1.5">
                    <SymbolIcon symbol={ord.symbol} size="xs" />
                    {ord.symbol}
                  </span>
                </td>
                <td className={cn('px-2 py-1.5 text-[10px] font-semibold', ord.side === 'LONG' ? 'text-bull-bright' : 'text-bear-bright')}>
                  {ord.side} {ord.orderType}
                </td>
                <td className="px-2 py-1.5 text-right text-ink">{ord.lots.toFixed(2)}</td>
                <td className="px-2 py-1.5 text-right text-ink">{formatPrice(ord.price, p)}</td>
                <td className="px-2 py-1.5 text-right text-bear-bright">{ord.sl > 0 ? formatPrice(ord.sl, p) : '—'}</td>
                <td className="px-2 py-1.5 text-right text-bull-bright">{ord.tp > 0 ? formatPrice(ord.tp, p) : '—'}</td>
                <td className="px-2 py-1.5 text-[10px] text-ink-muted">{formatTradeTimestamp(ord.createdAtUtc)}</td>
                <td className="px-3 py-1.5 text-right">
                  <button
                    type="button"
                    onClick={() => onCancel(ord.id)}
                    className="h-[24px] rounded-[3px] border border-line bg-elevated px-2 text-[10px] text-ink-secondary hover:border-bear/60 hover:text-bear-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer"
                  >
                    Cancel
                  </button>
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

export function BridgeLogListView({ logs }: { logs: BridgeLogEntry[] }) {
  if (logs.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-[11px] text-ink-muted">
        No MT5 bridge events yet.
      </div>
    );
  }
  return (
    <div className="flex flex-col divide-y divide-line-muted/60 px-3 py-1 font-num text-[10.5px]">
      {logs.map((entry) => (
        <div key={entry.id} className="flex items-center justify-between gap-3 py-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-ink-muted">{entry.tsUtc}</span>
            <span
              className={cn(
                'rounded-[2px] px-1 text-[9px] font-semibold',
                entry.level === 'FILL'
                  ? 'bg-bull/15 text-bull-bright'
                  : entry.level === 'WARN'
                    ? 'bg-warn/15 text-warn'
                    : 'bg-accent/15 text-accent-bright',
              )}
            >
              {entry.level}
            </span>
            <span className="truncate text-ink-secondary">{entry.message}</span>
          </div>
          {entry.rttMs !== undefined && (
            <span className="shrink-0 text-[10px] text-bull-bright">{entry.rttMs.toFixed(2)}ms</span>
          )}
        </div>
      ))}
    </div>
  );
}

function PositionRow({
  pos, closing, replayMark, onBe, onHalf, onClose,
}: {
  pos: Position; closing: boolean; replayMark: number | null; onBe: () => void; onHalf: () => void; onClose: () => void;
}) {
  const spec = getSymbolSpec(pos.symbol);
  const markRef = useRef<HTMLTableCellElement>(null);
  const rRef = useRef<HTMLTableCellElement>(null);
  const pnlRef = useRef<HTMLTableCellElement>(null);

  useEffect(() => {
    const paint = (mark?: number) => {
      const hasMark = typeof mark === 'number' && mark > 0;
      const pnl = hasMark ? calculatePositionPnl(pos, mark, spec) : (pos.profit ?? 0);
      const rMult = calculateRMultiple(pnl, pos.riskUsd);
      const color = pnl >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
      if (markRef.current) markRef.current.textContent = formatPrice(hasMark ? mark : pos.entry, spec.precision);
      if (rRef.current) { rRef.current.textContent = pos.riskUsd > 0 ? formatRMultiple(rMult) : '—'; rRef.current.style.color = pos.riskUsd > 0 ? color : 'var(--text-muted)'; }
      if (pnlRef.current) { pnlRef.current.textContent = formatSignedMoney(pnl); pnlRef.current.style.color = color; }
    };
    if (replayMark !== null) { paint(replayMark); return; }
    paint(tickBus.getLatest(pos.symbol)?.mid);
    return tickBus.subscribe(pos.symbol, (quote) => paint(quote.mid));
  }, [pos, spec, replayMark]);

  return (
    <tr className="border-b border-line-muted/70 transition-colors hover:bg-hover/40">
      <td className="px-3 py-1.5 font-sans font-semibold text-ink">
        <span className="inline-flex items-center gap-1.5">
          <SymbolIcon symbol={pos.symbol} size="xs" />
          {pos.symbol}
        </span>
      </td>
      <td className="px-2 py-1.5">
        <span
          className={cn(
            'rounded-[3px] px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.05em]',
            pos.side === 'LONG' ? 'bg-bull/18 text-bull-bright' : 'bg-bear/18 text-bear-bright',
          )}
        >
          {pos.side}
        </span>
      </td>
      <td className="px-2 py-1.5 text-right text-ink">{pos.lots.toFixed(2)}</td>
      <td className="px-2 py-1.5 text-right text-ink-secondary">{formatPrice(pos.entry, spec.precision)}</td>
      <td ref={markRef} className="px-2 py-1.5 text-right text-ink">{formatPrice(pos.entry, spec.precision)}</td>
      <td className="px-2 py-1.5 text-right text-bear-bright">{pos.sl > 0 ? formatPrice(pos.sl, spec.precision) : '—'}</td>
      <td className="px-2 py-1.5 text-right text-bull-bright">{pos.tp > 0 ? formatPrice(pos.tp, spec.precision) : '—'}</td>
      <td ref={rRef} className="px-2 py-1.5 text-right font-medium text-ink-muted">—</td>
      <td ref={pnlRef} className="px-2 py-1.5 text-right font-semibold text-bull-bright">+$0.00</td>
      <td className="px-3 py-1.5 text-right">
        <div className="inline-flex items-center gap-1.5">
          <button type="button" disabled={closing} aria-label={`Move ${pos.symbol} stop loss to breakeven`} title="Move SL to breakeven" onClick={onBe} className="h-[24px] min-w-[26px] rounded-[3px] border border-line bg-elevated px-1.5 text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus disabled:opacity-40 cursor-pointer">BE</button>
          <button type="button" disabled={closing} aria-label={`Close half of ${pos.symbol} position`} title="Close half position" onClick={onHalf} className="h-[24px] min-w-[30px] rounded-[3px] border border-line bg-elevated px-1.5 text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus disabled:opacity-40 cursor-pointer">50%</button>
          <button type="button" disabled={closing} aria-label={closing ? `Closing ${pos.symbol} position` : `Close ${pos.symbol} position`} title={closing ? 'Closing position…' : 'Close position'} onClick={onClose} className="flex h-[24px] w-[24px] items-center justify-center rounded-[3px] border border-line bg-elevated text-ink-secondary hover:border-bear/60 hover:text-bear-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus disabled:opacity-40 cursor-pointer"><X className="h-3 w-3" /></button>
        </div>
      </td>
    </tr>
  );
}
