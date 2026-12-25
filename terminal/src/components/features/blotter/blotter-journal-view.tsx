import { useState } from 'react';
import { BookOpen, Camera, Image as ImageIcon, Trash2 } from 'lucide-react';
import { JournalBiasBadge, JournalOutcomeBadge } from '@/components/features/journal/journal-badges';
import { formatTradeTimestamp } from '@/lib/history/performance-calendar-utils';
import { cn } from '@/lib/utils';
import { useJournalModalStore } from '@/stores/journal-modal-state';
import type { JournalEntry } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

interface JournalListProps {
  entries: JournalEntry[];
  symbol: SymbolCode;
  timeframe: Timeframe;
  pinnedCount: number;
  onDelete: (id: string) => void;
}

export function TradeJournalView({ entries, symbol, timeframe, pinnedCount, onDelete }: JournalListProps) {
  const openArchive = useJournalModalStore((s) => s.openArchive);
  const openNewEntry = useJournalModalStore((s) => s.openNewEntry);
  const openEntry = useJournalModalStore((s) => s.openEntry);
  const [symbolOnly, setSymbolOnly] = useState(false);

  const visible = symbolOnly ? entries.filter((e) => e.symbol === symbol) : entries;
  const shotCount = entries.filter((e) => Boolean(e.screenshotDataUrl)).length;

  return (
    <div className="flex flex-col gap-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-line-muted/70">
        <div className="flex items-center gap-2 text-[10px] text-ink-muted">
          <span className="font-num text-ink-secondary">
            {symbol} {timeframe}
          </span>
          <span>·</span>
          <span className="font-num">{shotCount} PNG{shotCount === 1 ? '' : 's'}</span>
          <span>·</span>
          <span className="font-num">◆ {pinnedCount} pinned</span>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setSymbolOnly((v) => !v)}
              className={cn(
                'ml-1 rounded-[3px] border px-1.5 py-0.5 font-num text-[9px] transition-colors cursor-pointer',
                symbolOnly
                  ? 'border-white/50 bg-white/12 text-ink'
                  : 'border-line bg-surface-deep text-ink-muted hover:text-ink-secondary',
              )}
            >
              {symbolOnly ? `${symbol} only` : 'All symbols'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => openArchive()}
              className="inline-flex h-[24px] items-center gap-1 rounded-[3px] border border-line bg-surface-deep px-2 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <BookOpen className="h-3 w-3" /> Open Journal
            </button>
          )}
          <button
            type="button"
            onClick={() => openNewEntry(true)}
            className="inline-flex h-[24px] items-center gap-1 rounded-[3px] bg-white px-2.5 text-[10px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
          >
            <Camera className="h-3 w-3" /> New Entry + PNG
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 py-5 text-center">
          <p className="text-[11px] text-ink-muted">
            {entries.length === 0
              ? 'No journal entries yet. Capture your chart as PNG and log structured setup notes in the Journal modal (Ctrl+J).'
              : `No journal entries for ${symbol} yet.`}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-line-muted/70">
          {visible.map((item) => (
            <div
              key={item.id}
              onClick={() => openEntry(item.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEntry(item.id); } }}
              className="flex items-center justify-between gap-3 rounded-[3px] px-1 py-1.5 text-[10.5px] transition-colors hover:bg-hover/45 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                {item.screenshotDataUrl ? (
                  <img
                    src={item.screenshotDataUrl}
                    alt=""
                    className="h-[24px] w-[38px] shrink-0 rounded-[2px] border border-line bg-surface-deep object-cover"
                  />
                ) : (
                  <span className="flex h-[24px] w-[38px] shrink-0 items-center justify-center rounded-[2px] border border-line-muted bg-surface-deep text-ink-muted/40">
                    <ImageIcon className="h-3 w-3" />
                  </span>
                )}
                <span className="shrink-0 font-num text-[9.5px] text-ink-muted">
                  {formatTradeTimestamp(item.createdAtUtc)}
                </span>
                <span className="shrink-0 font-semibold text-ink">{item.symbol}</span>
                <span className="shrink-0 font-num text-[9.5px] text-ink-muted">{item.timeframe}</span>
                <span className="shrink-0 rounded-[2px] border border-line bg-elevated px-1.5 py-0.2 font-num text-[9px] text-ink">
                  {item.grade}
                </span>
                <JournalBiasBadge bias={item.bias} className="hidden sm:inline-flex shrink-0" />
                <JournalOutcomeBadge outcome={item.outcome} className="shrink-0" />
                <span className="shrink-0 rounded-[2px] bg-hover px-1.5 py-0.2 text-[9.5px] text-ink-secondary">
                  {item.tag}
                </span>
                <span className="truncate text-ink-secondary">
                  {item.title?.trim() ? `${item.title.trim()} — ${item.note}` : item.note}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden md:inline font-num text-[9.5px] text-ink-muted">◆ {item.pinnedDrawings}</span>
                <button
                  type="button"
                  aria-label="Delete note"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(item.id);
                  }}
                  className="text-ink-muted hover:text-bear-bright cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
