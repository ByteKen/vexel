import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Loader2, X } from 'lucide-react';
import { tickBus } from '@/lib/market/tick-bus';
import { computeBulkCloseCounts } from '@/lib/risk/bulk-close-utils';
import { cn } from '@/lib/utils';
import type { Position, SymbolCode } from '@/lib/market/market.types';
import type { BulkCloseCounts, BulkCloseScope } from '@/lib/risk/bulk-close-utils';

interface CloseAllPositionsControlProps {
  positions: readonly Position[];
  activeSymbol: SymbolCode;
  closingCount: number;
  replayMark: number | null;
  onCloseScope: (scope: BulkCloseScope) => void;
}

const CONFIRM_TTL_MS = 4000;

export function CloseAllPositionsControl({
  positions,
  activeSymbol,
  closingCount,
  replayMark,
  onCloseScope,
}: CloseAllPositionsControlProps) {
  const [confirming, setConfirming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ right: number; bottom: number } | null>(null);
  const [counts, setCounts] = useState<BulkCloseCounts>({ all: 0, symbol: 0, profit: 0, loss: 0 });

  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const count = positions.length;
  const busy = closingCount > 0;

  useEffect(() => {
    if (count === 0 || busy) {
      setConfirming(false);
      setMenuOpen(false);
    }
  }, [count, busy]);

  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_TTL_MS);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setConfirming(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [confirming]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    const onResize = () => setMenuOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    if (menuOpen) { setMenuOpen(false); return; }
    setConfirming(false);
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const getMark = (sym: SymbolCode) => (replayMark !== null ? replayMark : tickBus.getLatest(sym)?.mid);
    setCounts(computeBulkCloseCounts(positions, activeSymbol, getMark));
    setMenuPos({
      right: Math.max(8, window.innerWidth - rect.right),
      bottom: Math.max(8, window.innerHeight - rect.top + 6),
    });
    setMenuOpen(true);
  };

  const runScope = (scope: BulkCloseScope) => {
    setMenuOpen(false);
    setConfirming(false);
    onCloseScope(scope);
  };

  if (count === 0) {
    return (
      <span className="inline-flex items-center gap-2">
        <span>Actions</span>
        <button
          type="button"
          disabled
          title="No open positions to close"
          className="h-[19px] rounded-[3px] border border-line-muted bg-surface-deep px-1.5 font-sans text-[9px] font-medium normal-case tracking-normal text-ink-muted/50 cursor-default"
        >
          Close All
        </button>
      </span>
    );
  }

  if (busy) {
    return (
      <span className="inline-flex h-[20px] items-center gap-1 rounded-[3px] border border-bear/40 bg-bear/12 px-2 font-sans text-[9.5px] font-medium normal-case tracking-normal text-bear-bright">
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        Closing…
      </span>
    );
  }

  return (
    <div ref={wrapRef} className="inline-flex items-center justify-end font-sans normal-case tracking-normal">
      {confirming ? (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => runScope('all')}
            className="h-[20px] rounded-[3px] bg-bear px-2 text-[9.5px] font-semibold text-white transition-colors hover:bg-bear-bright cursor-pointer"
          >
            Confirm Close ({count})?
          </button>
          <button
            type="button"
            aria-label="Cancel close all"
            title="Cancel (Esc)"
            onClick={() => setConfirming(false)}
            className="flex h-[20px] w-[20px] items-center justify-center rounded-[3px] border border-line bg-elevated text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </div>
      ) : (
        <div className="inline-flex items-center overflow-hidden rounded-[3px] border border-bear/45 bg-bear/12">
          <button
            type="button"
            title={`Close all ${count} open position${count === 1 ? '' : 's'}`}
            onClick={() => { setMenuOpen(false); setConfirming(true); }}
            className="h-[20px] px-2 text-[9.5px] font-semibold text-bear-bright transition-colors hover:bg-bear/22 cursor-pointer"
          >
            Close All ({count})
          </button>
          <button
            type="button"
            aria-label="More close options"
            title="Close by symbol, winners, or losers"
            onClick={toggleMenu}
            className={cn(
              'flex h-[20px] w-[18px] items-center justify-center border-l border-bear/35 text-bear-bright transition-colors hover:bg-bear/22 cursor-pointer',
              menuOpen && 'bg-bear/25',
            )}
          >
            <ChevronDown className={cn('h-2.5 w-2.5 transition-transform', menuOpen && 'rotate-180')} />
          </button>
        </div>
      )}

      {menuOpen && menuPos && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Bulk close positions"
          style={{ right: menuPos.right, bottom: menuPos.bottom }}
          className="fixed z-[90] w-[204px] overflow-hidden rounded-[6px] border border-line-focus bg-[#111111] py-1 text-left shadow-[0_18px_44px_rgba(0,0,0,0.95)]"
        >
          <ScopeRow label="Close All Positions" count={counts.all} tone="bear" onClick={() => runScope('all')} />
          <ScopeRow label={`Close ${activeSymbol} Only`} count={counts.symbol} onClick={() => runScope('symbol')} />
          <div className="my-1 h-px bg-line-muted" />
          <ScopeRow label="Close Winning Only" count={counts.profit} tone="bull" onClick={() => runScope('profit')} />
          <ScopeRow label="Close Losing Only" count={counts.loss} tone="bear" onClick={() => runScope('loss')} />
        </div>,
        document.body,
      )}
    </div>
  );
}

function ScopeRow({
  label,
  count,
  tone,
  onClick,
}: {
  label: string;
  count: number;
  tone?: 'bull' | 'bear';
  onClick: () => void;
}) {
  const disabled = count === 0;
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] transition-colors',
        disabled
          ? 'text-ink-muted/40 cursor-default'
          : 'text-ink-secondary hover:bg-[#1f1f1f] hover:text-ink cursor-pointer',
      )}
    >
      <span className="truncate">{label}</span>
      <span
        className={cn(
          'rounded-[3px] px-1.5 py-0.5 font-num text-[9.5px] font-semibold',
          disabled
            ? 'bg-surface-deep text-ink-muted/40'
            : tone === 'bull'
              ? 'bg-bull/15 text-bull-bright'
              : tone === 'bear'
                ? 'bg-bear/15 text-bear-bright'
                : 'bg-elevated text-ink',
        )}
      >
        {count}
      </span>
    </button>
  );
}
