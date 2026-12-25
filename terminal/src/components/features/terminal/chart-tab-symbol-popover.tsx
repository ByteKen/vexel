import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Search } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getSymbolSpec } from '@/constants/symbols';
import { formatShortcut } from '@/lib/platform';
import { cn } from '@/lib/utils';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useWatchlistStore } from '@/stores/watchlist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolCode } from '@/lib/market/market.types';

interface ChartTabSymbolPopoverProps {
  anchorRect: DOMRect;
  mode: 'add' | 'replace';
  currentSymbol?: SymbolCode;
  onSelect: (symbol: SymbolCode) => void;
  onClose: () => void;
}

interface CandidateRow {
  code: SymbolCode;
  name: string;
  pinned: boolean;
}

const POPOVER_W = 264;

export function ChartTabSymbolPopover({
  anchorRect,
  mode,
  currentSymbol,
  onSelect,
  onClose,
}: ChartTabSymbolPopoverProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const watchlist = useWatchlistStore((s) => s.symbols);
  const brokerSymbols = useBrokerSymbolsStore((s) => s.symbols);
  const brokerVersion = useBrokerSymbolsStore((s) => s.version);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  const rows = useMemo<CandidateRow[]>(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const out: CandidateRow[] = [];

    for (const code of watchlist) {
      const spec = getSymbolSpec(code);
      const key = spec.code.toUpperCase();
      if (seen.has(key)) continue;
      if (q && !spec.code.toLowerCase().includes(q) && !spec.name.toLowerCase().includes(q)) continue;
      seen.add(key);
      out.push({ code: spec.code, name: spec.name, pinned: true });
    }

    if (q || out.length < 8) {
      for (const item of brokerSymbols) {
        if (out.length >= 36) break;
        const key = item.name.toUpperCase();
        if (seen.has(key)) continue;
        const desc = item.description || item.name;
        if (q && !item.name.toLowerCase().includes(q) && !desc.toLowerCase().includes(q)) continue;
        seen.add(key);
        out.push({ code: item.name, name: desc, pinned: false });
      }
    }
    return out;
  }, [query, watchlist, brokerSymbols, brokerVersion]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (typeof document === 'undefined') return null;

  const left = Math.max(8, Math.min(anchorRect.left, window.innerWidth - POPOVER_W - 8));
  const top = Math.min(anchorRect.bottom + 4, window.innerHeight - 310);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(Math.max(0, rows.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && rows[activeIndex]) {
      e.preventDefault();
      onSelect(rows[activeIndex].code);
      onClose();
    }
  };

  return createPortal(
    <div
      ref={rootRef}
      style={{ left, top, width: POPOVER_W }}
      className="fixed z-[60] overflow-hidden rounded-[6px] border border-line-focus bg-elevated shadow-[0_16px_38px_rgba(0,0,0,0.88)]"
    >
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
        <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={mode === 'add' ? 'Open symbol in new tab…' : 'Switch tab symbol…'}
          className="w-full bg-transparent text-[11.5px] text-ink placeholder:text-ink-muted focus:outline-none"
        />
      </div>

      <div className="max-h-[248px] overflow-y-auto p-1">
        {rows.length === 0 ? (
          <div className="px-2.5 py-4 text-center text-[11px] text-ink-muted">No matching symbols</div>
        ) : (
          rows.map((row, idx) => {
            const highlighted = idx === activeIndex;
            const isCurrent = currentSymbol?.toUpperCase() === row.code.toUpperCase();
            return (
              <button
                key={row.code}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  onSelect(row.code);
                  onClose();
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left transition-colors cursor-pointer',
                  highlighted ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <SymbolIcon symbol={row.code} description={row.name} size="xs" />
                  <span className="truncate text-[11.5px] font-semibold text-ink">{row.code}</span>
                  {row.name.toUpperCase() !== row.code.toUpperCase() && (
                    <span className="truncate text-[10px] text-ink-muted">{row.name}</span>
                  )}
                </span>
                <span className="shrink-0 font-num text-[9.5px] uppercase text-ink-muted">
                  {isCurrent ? 'Active' : row.pinned ? 'Watch' : ''}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-line p-1">
        <button
          type="button"
          onClick={() => {
            onClose();
            setCommandPaletteOpen(true);
          }}
          className="flex w-full items-center justify-between rounded-[4px] px-2 py-1.5 text-[11px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Plus className="h-3 w-3" />
            <span>Browse all broker symbols…</span>
          </span>
          <span className="font-num text-[9.5px] text-ink-muted">{formatShortcut('Ctrl+K')}</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
