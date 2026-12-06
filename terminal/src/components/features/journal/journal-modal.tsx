import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Camera, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { filterJournalEntries } from '@/lib/history/journal-export-utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useJournalModalStore } from '@/stores/journal-modal-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { JournalArchiveSidebar } from './journal-archive-sidebar';
import { JournalEntryComposer } from './journal-entry-composer';
import { JournalEntryReader } from './journal-entry-reader';
import type { JournalFilterMode } from '@/lib/history/journal-export-utils';

export function JournalModal() {
  const open = useJournalModalStore((s) => s.open);
  const mode = useJournalModalStore((s) => s.mode);
  const selectedId = useJournalModalStore((s) => s.selectedId);
  const draftScreenshot = useJournalModalStore((s) => s.draftScreenshot);
  const openArchive = useJournalModalStore((s) => s.openArchive);
  const openNewEntry = useJournalModalStore((s) => s.openNewEntry);
  const openEntry = useJournalModalStore((s) => s.openEntry);
  const startEdit = useJournalModalStore((s) => s.startEdit);
  const cancelCompose = useJournalModalStore((s) => s.cancelCompose);
  const close = useJournalModalStore((s) => s.close);
  const saveEntry = useJournalModalStore((s) => s.saveEntry);
  const removeEntry = useJournalModalStore((s) => s.removeEntry);

  const entries = useWorkspaceStore((s) => s.journal);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const pinnedCount = useDrawingStore((s) => s.drawings.filter((d) => d.pinnedToAgent).length);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<JournalFilterMode>('all');
  const [zoomSrc, setZoomSrc] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (useJournalModalStore.getState().open) close();
        else openArchive();
        return;
      }
      if (e.key === 'Escape' && useJournalModalStore.getState().open) {
        e.preventDefault();
        if (zoomSrc) setZoomSrc(null);
        else close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, openArchive, zoomSrc]);

  const filtered = useMemo(
    () => filterJournalEntries(entries, { query, filter, activeSymbol: symbol }),
    [entries, query, filter, symbol],
  );
  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [entries, selectedId, filtered],
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => (zoomSrc ? setZoomSrc(null) : close())}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Trade Journal"
            initial={{ opacity: 0, scale: 0.985, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 6 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(680px,86vh)] w-full max-w-[960px] flex-col overflow-hidden rounded-[8px] border border-line-focus bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
          >
            <div className="flex h-[46px] shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-ink" />
                <span className="text-[12.5px] font-semibold tracking-tight text-ink">Trade Journal</span>
                <span className="rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-num text-[9.5px] text-ink-muted">
                  {entries.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNewEntry(true)}
                  className="inline-flex h-[27px] items-center gap-1.5 rounded-[4px] bg-white px-2.5 text-[10.5px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
                >
                  <Camera className="h-3 w-3" /> New + Capture PNG
                </button>
                <kbd className="hidden sm:inline rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-muted">
                  Ctrl+J
                </kbd>
                <button
                  type="button"
                  aria-label="Close journal"
                  onClick={close}
                  className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted transition-colors hover:bg-hover hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
              <JournalArchiveSidebar
                entries={filtered}
                totalCount={entries.length}
                activeSymbol={symbol}
                selectedId={selectedEntry?.id ?? null}
                composing={mode === 'compose'}
                query={query}
                filter={filter}
                onQueryChange={setQuery}
                onFilterChange={setFilter}
                onSelect={openEntry}
              />

              <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface">
                {mode === 'compose' ? (
                  <JournalEntryComposer
                    key={`new-${draftScreenshot ? draftScreenshot.length : 0}`}
                    activeSymbol={symbol}
                    activeTimeframe={timeframe}
                    pinnedCount={pinnedCount}
                    initialScreenshot={draftScreenshot}
                    onSave={saveEntry}
                    onCancel={cancelCompose}
                    onZoomImage={setZoomSrc}
                  />
                ) : mode === 'edit' && selectedEntry ? (
                  <JournalEntryComposer
                    key={`edit-${selectedEntry.id}`}
                    existing={selectedEntry}
                    activeSymbol={symbol}
                    activeTimeframe={timeframe}
                    pinnedCount={pinnedCount}
                    initialScreenshot={null}
                    onSave={saveEntry}
                    onCancel={cancelCompose}
                    onZoomImage={setZoomSrc}
                  />
                ) : selectedEntry ? (
                  <JournalEntryReader
                    entry={selectedEntry}
                    onEdit={() => startEdit(selectedEntry.id)}
                    onDelete={() => removeEntry(selectedEntry.id)}
                    onZoomImage={setZoomSrc}
                  />
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
                    <BookOpen className="h-6 w-6 text-ink-muted/60" />
                    <p className="text-[12px] font-medium text-ink">Start your trading journal</p>
                    <p className="max-w-[300px] text-[10.5px] text-ink-muted">
                      Capture a live chart PNG with your drawings, tag the setup, track outcomes, and export complete journal cards as PNG.
                    </p>
                    <button
                      type="button"
                      onClick={() => openNewEntry(true)}
                      className="mt-1 inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> New Entry + Capture Chart
                    </button>
                  </div>
                )}
              </main>
            </div>
          </motion.div>

          {zoomSrc && (
            <div
              onClick={(e) => { e.stopPropagation(); setZoomSrc(null); }}
              className="fixed inset-0 z-[65] flex items-center justify-center bg-black/90 p-6 cursor-zoom-out"
            >
              <img src={zoomSrc} alt="Expanded chart snapshot" className="max-h-full max-w-full rounded-[6px] border border-line-focus shadow-2xl" />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
