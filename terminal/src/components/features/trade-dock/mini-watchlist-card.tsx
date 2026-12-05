import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { tickBus } from '@/lib/market/tick-bus';
import { formatPrice, formatSignedPct } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useWatchlistStore } from '@/stores/watchlist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolSpec } from '@/lib/market/market.types';

interface MiniWatchlistCardProps {
  expanded?: boolean;
}

export function MiniWatchlistCard({ expanded = false }: MiniWatchlistCardProps) {
  const activeSymbol = useWorkspaceStore((s) => s.symbol);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const watchlist = useWatchlistStore((s) => s.symbols);
  const removeSymbol = useWatchlistStore((s) => s.removeSymbol);
  const replaceWithMarketWatch = useWatchlistStore((s) => s.replaceWithMarketWatch);
  const brokerVersion = useBrokerSymbolsStore((s) => s.version);
  const brokerSymbols = useBrokerSymbolsStore((s) => s.symbols);

  const specs = useMemo(() => watchlist.map((code) => getSymbolSpec(code)), [watchlist, brokerVersion]);
  const canRemove = watchlist.length > 1;
  const mwNames = useMemo(() => brokerSymbols.filter((s) => s.selected).map((s) => s.name), [brokerSymbols]);

  const handleRemove = (code: string) => {
    if (!canRemove) return;
    const nextFallback = watchlist.find((s) => s !== code);
    removeSymbol(code);
    if (code === activeSymbol && nextFallback) {
      setSymbol(nextFallback);
    }
  };

  return (
    <section className="flex flex-1 flex-col overflow-y-auto px-2 py-2.5">
      <div className="mb-1.5 flex items-center justify-between px-1.5">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
          Watchlist · MT5 Raw
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-num text-[9.5px] text-ink-muted">{specs.length}</span>
          {mwNames.length > 0 && (
            <button
              type="button"
              title="Mirror MT5 Market Watch symbols"
              aria-label="Mirror MT5 Market Watch symbols"
              onClick={() => replaceWithMarketWatch(mwNames)}
              className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:bg-hover hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-2.5 w-2.5" />
            </button>
          )}
          <button
            type="button"
            title="Add symbol to watchlist (Ctrl+K)"
            aria-label="Add symbol to watchlist"
            onClick={() => setCommandPaletteOpen(true)}
            className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:bg-hover hover:text-white cursor-pointer"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-0.5">
        {specs.map((spec) => (
          <WatchlistRow
            key={spec.code}
            spec={spec}
            active={spec.code === activeSymbol}
            expanded={expanded}
            canRemove={canRemove}
            onSelect={() => setSymbol(spec.code)}
            onRemove={() => handleRemove(spec.code)}
          />
        ))}
      </div>
    </section>
  );
}

function WatchlistRow({
  spec,
  active,
  expanded,
  canRemove,
  onSelect,
  onRemove,
}: {
  spec: SymbolSpec;
  active: boolean;
  expanded: boolean;
  canRemove: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const bidRef = useRef<HTMLSpanElement>(null);
  const pctRef = useRef<HTMLSpanElement>(null);
  const spreadRef = useRef<HTMLSpanElement>(null);
  const [spark, setSpark] = useState<number[]>(() => getMarketDataset(spec.code, '15m').sparkline);

  useEffect(() => {
    const applyHistoryFallback = (ds: ReturnType<typeof getMarketDataset>) => {
      setSpark(ds.sparkline);
      if (tickBus.getLatest(spec.code) || ds.bars.length === 0) return;
      const last = ds.bars[ds.bars.length - 1];
      const base = ds.openDayPrice || ds.bars[0].open || last.open;
      const pct = base > 0 ? ((last.close - base) / base) * 100 : 0;
      if (bidRef.current) bidRef.current.textContent = formatPrice(last.close, spec.precision);
      if (pctRef.current) {
        pctRef.current.textContent = formatSignedPct(pct);
        pctRef.current.style.color =
          pct >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
      }
    };
    applyHistoryFallback(getMarketDataset(spec.code, '15m'));
    return subscribeMarketDataset(spec.code, '15m', applyHistoryFallback);
  }, [spec.code, spec.precision]);

  const points = useMemo(() => {
    if (spark.length < 2) return '';
    const min = Math.min(...spark);
    const max = Math.max(...spark);
    const range = Math.max(max - min, 1e-6);
    return spark
      .map((v, i) => {
        const x = (i / (spark.length - 1)) * 40;
        const y = 14 - ((v - min) / range) * 12;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [spark]);

  useEffect(() => {
    if (!tickBus.getLatest(spec.code) && getMarketDataset(spec.code, '15m').bars.length === 0) {
      if (bidRef.current) bidRef.current.textContent = '—';
      if (pctRef.current) {
        pctRef.current.textContent = '—';
        pctRef.current.style.color = 'var(--ink-muted)';
      }
      if (spreadRef.current) spreadRef.current.textContent = 'sp —';
    }
    return tickBus.subscribe(spec.code, (quote) => {
      if (bidRef.current) bidRef.current.textContent = formatPrice(quote.bid, spec.precision);
      if (pctRef.current) {
        pctRef.current.textContent = formatSignedPct(quote.changePct);
        pctRef.current.style.color =
          quote.changePct >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
      }
      if (spreadRef.current) spreadRef.current.textContent = `sp ${quote.spreadPips.toFixed(1)}`;
    });
  }, [spec.code, spec.precision]);

  const positive = spark.length >= 2 ? spark[spark.length - 1] >= spark[0] : true;

  return (
    <div
      className={cn(
        'group relative flex w-full items-center justify-between gap-1.5 rounded-[4px] border px-2 py-1.5 transition-colors',
        active
          ? 'border-line-focus bg-elevated'
          : 'border-transparent hover:border-line hover:bg-hover/65',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center justify-between gap-1.5 text-left cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <SymbolIcon symbol={spec.code} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="truncate text-[11px] font-semibold text-ink">{spec.code}</span>
              {active && <span className="h-1 w-1 shrink-0 rounded-full bg-white" />}
            </div>
            {expanded && (
              <div className="truncate text-[9.5px] text-ink-muted">{spec.name}</div>
            )}
          </div>
        </div>

        <svg viewBox="0 0 40 16" className="h-4 w-[40px] shrink-0 overflow-visible">
          {points ? (
            <polyline
              fill="none"
              stroke={positive ? '#089981' : '#f23645'}
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={points}
            />
          ) : (
            <line x1="0" y1="8" x2="40" y2="8" stroke="#303030" strokeWidth="1" strokeDasharray="2 2" />
          )}
        </svg>

        <div className="flex min-w-[62px] flex-col items-end">
          <span ref={bidRef} className="font-num text-[11px] font-medium text-ink">
            —
          </span>
          <div className="flex items-center gap-1.5">
            {expanded && (
              <span ref={spreadRef} className="font-num text-[9px] text-ink-muted">
                sp —
              </span>
            )}
            <span ref={pctRef} className="font-num text-[9.5px] text-ink-muted">
              —
            </span>
          </div>
        </div>
      </button>

      {canRemove && (
        <button
          type="button"
          title={`Remove ${spec.code} from watchlist`}
          aria-label={`Remove ${spec.code}`}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="hidden h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-ink-muted hover:bg-black/60 hover:text-bear-bright group-hover:flex cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
