import { useEffect, useRef } from 'react';
import { tickBus } from '@/lib/market/tick-bus';
import { computeBlotterSummary } from './blotter-summary-utils';
import type { PaperAccountState } from '@/lib/backtest/backtest.types';
import type { Position } from '@/lib/market/market.types';

interface TradeAccountBentoProps {
  replayActive: boolean;
  replayPaper: PaperAccountState;
  replayCursor: number;
  positions: readonly Position[];
  balance: number;
  liveEquity: number | null;
  connected: boolean;
  realizedDayPnl: number;
  maxDd: number;
}

/** Side bento panel inside the Trade tab showing live Equity, Balance, Day P&L, DD, and Exposure. */
export function TradeAccountBento({
  replayActive,
  replayPaper,
  replayCursor,
  positions,
  balance,
  liveEquity,
  connected,
  realizedDayPnl,
  maxDd,
}: TradeAccountBentoProps) {
  const equityRef = useRef<HTMLDivElement>(null);
  const balanceRef = useRef<HTMLSpanElement>(null);
  const dayAmtRef = useRef<HTMLDivElement>(null);
  const dayPctRef = useRef<HTMLSpanElement>(null);
  const floatRef = useRef<HTMLSpanElement>(null);
  const lotsRef = useRef<HTMLSpanElement>(null);
  const ddLabelRef = useRef<HTMLSpanElement>(null);
  const ddBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      const s = computeBlotterSummary({
        replayActive, replayPaper, positions, balance, liveEquity, connected, realizedDayPnl, maxDd,
      });
      if (equityRef.current) equityRef.current.textContent = s.equityText;
      if (balanceRef.current) balanceRef.current.textContent = s.balanceText;
      if (dayAmtRef.current) {
        dayAmtRef.current.textContent = s.dayPnlAmountText;
        dayAmtRef.current.style.color = s.dayPnlColor;
      }
      if (dayPctRef.current) {
        dayPctRef.current.textContent = s.dayPnlPctText;
        dayPctRef.current.style.color = s.dayPnlColor;
      }
      if (floatRef.current) {
        floatRef.current.textContent = s.floatingText;
        floatRef.current.style.color = s.floatingColor;
      }
      if (lotsRef.current) lotsRef.current.textContent = s.openLotsText;
      if (ddLabelRef.current) ddLabelRef.current.textContent = s.ddLabelText;
      if (ddBarRef.current) ddBarRef.current.style.width = `${s.ddBarWidthPct}%`;
    };

    sync();
    if (replayActive) return;
    return tickBus.subscribeAll(sync);
  }, [replayActive, replayPaper, replayCursor, positions, balance, liveEquity, connected, realizedDayPnl, maxDd]);

  return (
    <div className="flex w-[244px] shrink-0 flex-col gap-1.5 overflow-y-auto select-none">
      <div className="grid shrink-0 grid-cols-2 gap-1.5">
        <div className="flex flex-col justify-between rounded-[6px] border border-line bg-elevated/75 px-2.5 py-1.5">
          <span className="text-[9px] font-semibold uppercase leading-none tracking-[0.07em] text-ink-muted">
            {replayActive ? 'Sim Equity' : 'Equity'}
          </span>
          <div ref={equityRef} className="mt-1 truncate font-num text-[12px] font-semibold leading-none text-ink">
            —
          </div>
          <div className="mt-1 truncate font-num text-[9.5px] leading-none text-ink-muted">
            Bal <span ref={balanceRef} className="text-ink-secondary">—</span>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-[6px] border border-line bg-elevated/75 px-2.5 py-1.5">
          <span className="text-[9px] font-semibold uppercase leading-none tracking-[0.07em] text-ink-muted">
            Day P&amp;L
          </span>
          <div ref={dayAmtRef} className="mt-1 truncate font-num text-[12px] font-semibold leading-none text-ink-muted">
            —
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 font-num text-[9.5px] leading-none">
            <span ref={dayPctRef} className="text-ink-muted">—</span>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between rounded-[6px] border border-line bg-elevated/75 px-2.5 py-1.5">
        <div className="flex items-center justify-between gap-2 font-num text-[9.5px] leading-none">
          <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
            Daily DD
          </span>
          <span ref={ddLabelRef} className="text-ink-secondary">
            0.0% / {maxDd.toFixed(1)}%
          </span>
        </div>

        <div className="my-1.5 h-1.5 w-full overflow-hidden rounded-full border border-line bg-surface-deep">
          <div ref={ddBarRef} className="h-full bg-bear transition-[width]" style={{ width: '0%' }} />
        </div>

        <div className="flex items-center justify-between gap-2 font-num text-[9.5px] leading-none text-ink-muted">
          <span className="truncate">
            Open <span ref={floatRef} className="font-medium text-ink-secondary">—</span>
          </span>
          <span ref={lotsRef} className="shrink-0 text-ink-secondary">
            Flat
          </span>
        </div>
      </div>
    </div>
  );
}
