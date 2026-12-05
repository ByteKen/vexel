import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice, formatSignedPct } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useWatchlistStore } from '@/stores/watchlist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolCode } from '@/lib/market/market.types';

interface SymbolPickerViewProps {
  symbol: SymbolCode;
  onSelect: (symbol: SymbolCode) => void;
}

export function SymbolPickerView({ symbol, onSelect }: SymbolPickerViewProps) {
  const [open, setOpen] = useState(false);
  const priceRef = useRef<HTMLSpanElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const watchlist = useWatchlistStore((s) => s.symbols);
  const addSymbol = useWatchlistStore((s) => s.addSymbol);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const brokerVersion = useBrokerSymbolsStore((s) => s.version);

  const spec = getSymbolSpec(symbol);
  const inWatchlist = watchlist.includes(spec.code);
  const listSpecs = useMemo(() => {
    const codes = inWatchlist ? watchlist : [spec.code, ...watchlist];
    return codes.map((c) => getSymbolSpec(c));
  }, [watchlist, spec.code, inWatchlist, brokerVersion]);

  useEffect(() => {
    if (!tickBus.getLatest(symbol)) {
      if (priceRef.current) priceRef.current.textContent = '—';
      if (pctRef.current) {
        pctRef.current.textContent = '—';
        pctRef.current.style.color = 'var(--ink-muted)';
      }
    }
    return tickBus.subscribe(symbol, (quote) => {
      if (priceRef.current) priceRef.current.textContent = formatPrice(quote.mid, spec.precision);
      if (pctRef.current) {
        pctRef.current.textContent = formatSignedPct(quote.changePct);
        pctRef.current.style.color =
          quote.changePct >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
      }
    });
  }, [symbol, spec.precision]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-[28px] items-center gap-2 rounded-[4px] border border-transparent px-2 transition-colors hover:border-line hover:bg-elevated whitespace-nowrap cursor-pointer"
      >
        <SymbolIcon symbol={spec.code} size="sm" />
        <span className="text-[12px] font-semibold tracking-tight text-ink">{spec.code}</span>
        <span className="hidden xl:inline text-[10px] uppercase tracking-[0.06em] text-ink-muted">
          {spec.name}
        </span>
        <span ref={priceRef} className="font-num text-[11.5px] font-medium text-ink">
          —
        </span>
        <span ref={pctRef} className="font-num text-[10.5px] text-ink-muted">
          —
        </span>
        <ChevronDown className="h-3 w-3 text-ink-muted" />
      </button>

      {open && (
        <div className="absolute left-0 top-[34px] z-50 w-64 overflow-hidden rounded-[6px] border border-line-focus bg-elevated shadow-[0_14px_32px_rgba(0,0,0,0.85)]">
          <div className="max-h-[280px] overflow-y-auto p-1">
            {listSpecs.map((item) => {
              const pinned = watchlist.includes(item.code);
              const q = tickBus.getLatest(item.code);
              return (
                <div
                  key={item.code}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 transition-colors',
                    item.code === symbol
                      ? 'bg-hover text-ink'
                      : 'text-ink-secondary hover:bg-hover/70 hover:text-ink',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => { onSelect(item.code); setOpen(false); }}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <SymbolIcon symbol={item.code} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-semibold text-ink">{item.code}</div>
                      <div className="truncate text-[9.5px] text-ink-muted">{item.name}</div>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-num text-[11px] text-ink-secondary">
                      {q ? formatPrice(q.mid, item.precision) : '—'}
                    </span>
                    {!pinned && (
                      <button
                        type="button"
                        title="Add to watchlist"
                        onClick={() => addSymbol(item.code)}
                        className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-line text-ink-secondary hover:border-white hover:text-white cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => { setOpen(false); setCommandPaletteOpen(true); }}
            className="flex w-full items-center gap-1.5 border-t border-line bg-black/50 px-3 py-2 text-[10.5px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Search className="h-3 w-3" />
            <span>Add / search all symbols…</span>
          </button>
        </div>
      )}
    </div>
  );
}
