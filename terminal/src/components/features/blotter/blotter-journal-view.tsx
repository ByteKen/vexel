import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatTradeTimestamp } from '@/lib/history/performance-calendar-utils';
import type { JournalEntry } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

interface JournalListProps {
  entries: JournalEntry[];
  symbol: SymbolCode;
  timeframe: Timeframe;
  pinnedCount: number;
  onAdd: (entry: Omit<JournalEntry, 'id' | 'createdAtUtc'>) => void;
  onDelete: (id: string) => void;
}

export function TradeJournalView({
  entries,
  symbol,
  timeframe,
  pinnedCount,
  onAdd,
  onDelete,
}: JournalListProps) {
  const [tag, setTag] = useState('OB Retest');
  const [grade, setGrade] = useState<JournalEntry['grade']>('A');
  const [bias, setBias] = useState<JournalEntry['bias']>('BULLISH');
  const [note, setNote] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    onAdd({
      symbol,
      timeframe,
      tag: tag.trim() || 'Setup',
      grade,
      bias,
      note: note.trim(),
      pinnedDrawings: pinnedCount,
    });
    setNote('');
  };

  return (
    <div className="flex flex-col gap-1.5 px-3 py-2">
      <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          placeholder="Setup tag"
          className="h-[24px] w-24 rounded-[3px] border border-line bg-elevated px-2 text-[10.5px] text-ink outline-none focus:border-line-focus"
        />
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value as JournalEntry['grade'])}
          className="h-[24px] rounded-[3px] border border-line bg-elevated px-1.5 font-num text-[10px] text-ink outline-none"
        >
          <option value="A+">A+</option>
          <option value="A">A</option>
          <option value="B">B</option>
          <option value="C">C</option>
        </select>
        <select
          value={bias}
          onChange={(e) => setBias(e.target.value as JournalEntry['bias'])}
          className="h-[24px] rounded-[3px] border border-line bg-elevated px-1.5 text-[10px] text-ink outline-none"
        >
          <option value="BULLISH">Bullish</option>
          <option value="BEARISH">Bearish</option>
          <option value="NEUTRAL">Neutral</option>
        </select>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={`Log ${symbol} ${timeframe} observation (${pinnedCount} pinned drawings)…`}
          className="h-[24px] min-w-[200px] flex-1 rounded-[3px] border border-line bg-elevated px-2 text-[10.5px] text-ink placeholder:text-ink-muted outline-none focus:border-line-focus"
        />
        <button
          type="submit"
          className="inline-flex h-[24px] items-center gap-1 rounded-[3px] bg-white px-2.5 text-[10px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
        >
          <Plus className="h-3 w-3" /> Log Note
        </button>
      </form>

      {entries.length === 0 ? (
        <div className="py-4 text-center text-[11px] text-ink-muted">
          No journal entries yet. Record tagged setup notes above — saved locally in SQLite and linked by date in the Performance Calendar.
        </div>
      ) : (
        <div className="divide-y divide-line-muted/70">
          {entries.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 py-1.5 text-[10.5px]">
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-num text-[10px] text-ink-muted">{formatTradeTimestamp(item.createdAtUtc)}</span>
                <span className="font-semibold text-ink">{item.symbol}</span>
                <span className="font-num text-[9.5px] text-ink-muted">{item.timeframe}</span>
                <span className="rounded-[2px] border border-line bg-elevated px-1.5 py-0.2 font-num text-[9px] text-ink">{item.grade}</span>
                <span className="rounded-[2px] bg-hover px-1.5 py-0.2 text-[9.5px] text-ink-secondary">{item.tag}</span>
                <span className="truncate text-ink-secondary">{item.note}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-num text-[9.5px] text-ink-muted">◆ {item.pinnedDrawings}</span>
                <button
                  type="button"
                  aria-label="Delete note"
                  onClick={() => onDelete(item.id)}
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
