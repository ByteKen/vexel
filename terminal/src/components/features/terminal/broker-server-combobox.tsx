import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { StatusDot } from '@/components/ui/status-dot';
import { buildServerSuggestions } from '@/constants/mt5-brokers';
import type { BrokerServerOption } from '@/constants/mt5-brokers';

interface BrokerServerComboboxProps {
  value: string;
  onChange: (server: string) => void;
  detectedServers: readonly string[];
  onRefresh?: () => void;
  refreshing?: boolean;
  onOpenMt5?: () => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function BrokerServerCombobox({
  value,
  onChange,
  detectedServers,
  onRefresh,
  refreshing = false,
  onOpenMt5,
  inputRef,
}: BrokerServerComboboxProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => setQuery(value), [value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  // Show all detected options when opening an already-selected value; filter actively while typing
  const filterText = open && query === value ? '' : query;
  const detected = useMemo(
    () => buildServerSuggestions(detectedServers, filterText),
    [detectedServers, filterText],
  );
  const isDetectedValue = useMemo(
    () => detectedServers.some((s) => s.toLowerCase() === value.trim().toLowerCase()),
    [detectedServers, value],
  );

  const trimmedQuery = query.trim();
  const hasExactMatch = detected.some((o) => o.server.toLowerCase() === trimmedQuery.toLowerCase());
  const selectServer = (server: string) => { onChange(server); setQuery(server); setOpen(false); };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) { setOpen(true); setActiveIdx(0); return; }
      setActiveIdx((i) => (detected.length === 0 ? 0 : (i + 1) % detected.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setActiveIdx((i) => (detected.length === 0 ? 0 : (i - 1 + detected.length) % detected.length));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const picked = detected[activeIdx];
      if (picked) selectServer(picked.server);
      else if (trimmedQuery) selectServer(trimmedQuery);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-muted">Broker Server</span>
        {detectedServers.length > 0 && (
          <span className="font-num text-[9px] text-ink-muted">{detectedServers.length} auto-detected</span>
        )}
      </div>

      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-ink-muted" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          placeholder="Select MT5 server or type exact server name…"
          value={query}
          onFocus={() => { setOpen(true); setActiveIdx(0); }}
          onChange={(e) => { setQuery(e.target.value); onChange(e.target.value); setOpen(true); setActiveIdx(0); }}
          onKeyDown={handleKeyDown}
          className="h-[34px] w-full rounded-[4px] border border-line bg-elevated pl-7 pr-14 font-num text-[11.5px] text-ink placeholder:font-sans placeholder:text-[11px] placeholder:text-ink-muted outline-none transition-colors focus:border-line-focus"
        />
        <div className="absolute right-1.5 flex items-center gap-1">
          {isDetectedValue && !open && (
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-line bg-surface-deep px-1 py-0.5 font-num text-[8.5px] text-ink-secondary">
              <StatusDot tone="bull" /> MT5
            </span>
          )}
          <button
            type="button" tabIndex={-1} aria-label="Toggle server list" onClick={() => setOpen((o) => !o)}
            className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div role="listbox" className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 overflow-hidden rounded-[6px] border border-line-focus bg-surface-deep shadow-[0_16px_40px_rgba(0,0,0,0.92)]">
          <div className="max-h-[210px] overflow-y-auto py-1">
            {trimmedQuery.length > 0 && !hasExactMatch && (
              <button
                type="button" onMouseDown={(e) => { e.preventDefault(); selectServer(trimmedQuery); }}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[10.5px] text-ink hover:bg-hover cursor-pointer"
              >
                <span className="truncate font-num">Use &ldquo;{trimmedQuery}&rdquo;</span>
                <span className="shrink-0 text-[9px] text-ink-muted">Custom</span>
              </button>
            )}

            {detected.length > 0 ? (
              <ServerGroup
                title="Detected from your MT5" items={detected} value={value} activeIdx={activeIdx}
                onHover={setActiveIdx} onPick={selectServer} onRefresh={onRefresh} refreshLabel="Rescan" refreshing={refreshing}
              />
            ) : (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[10px] text-ink-muted">
                <span>
                  {detectedServers.length === 0
                    ? 'No servers found in your MT5 yet — add your broker in MT5 or type the exact name.'
                    : 'No detected MT5 servers match that filter.'}
                </span>
                {onRefresh && (
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); onRefresh(); }} className="inline-flex shrink-0 items-center gap-1 text-[9px] text-ink-secondary hover:text-ink cursor-pointer">
                    <RefreshCw className={`h-2.5 w-2.5 ${refreshing ? 'animate-spin' : ''}`} /> Rescan
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-line bg-surface-deep px-2.5 py-1.5 text-[9.5px] text-ink-muted">
            <span>New broker? Type exact server name</span>
            {onOpenMt5 && (
              <button type="button" onMouseDown={(e) => { e.preventDefault(); onOpenMt5(); }} className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer">
                <ExternalLink className="h-2.5 w-2.5" /> Open MT5
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ServerGroup({
  title, items, value, activeIdx, onHover, onPick, onRefresh, refreshLabel, refreshing,
}: {
  title: string; items: BrokerServerOption[]; value: string; activeIdx: number;
  onHover: (idx: number) => void; onPick: (server: string) => void;
  onRefresh?: () => void; refreshLabel: string; refreshing: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between px-2.5 pb-0.5 pt-1 text-[8.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
        <span>{title}</span>
        {onRefresh && (
          <button type="button" onMouseDown={(e) => { e.preventDefault(); onRefresh(); }} className="inline-flex items-center gap-1 text-[8.5px] font-normal normal-case tracking-normal text-ink-secondary hover:text-ink cursor-pointer">
            <RefreshCw className={`h-2.5 w-2.5 ${refreshing ? 'animate-spin' : ''}`} /> {refreshLabel}
          </button>
        )}
      </div>
      {items.map((opt, idx) => {
        const selected = opt.server.toLowerCase() === value.trim().toLowerCase();
        return (
          <button
            key={opt.server} type="button" role="option" aria-selected={selected}
            onMouseEnter={() => onHover(idx)} onMouseDown={(e) => { e.preventDefault(); onPick(opt.server); }}
            className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
              idx === activeIdx ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover hover:text-ink'
            }`}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <StatusDot tone="bull" />
              <span className="truncate font-num text-[11px] text-ink">{opt.server}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[9.5px] text-ink-muted">
              <span>{opt.broker}</span>
              {selected && <Check className="h-3 w-3 text-white" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
