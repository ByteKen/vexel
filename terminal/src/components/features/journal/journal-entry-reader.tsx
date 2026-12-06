import { useEffect, useState } from 'react';
import { Camera, Check, Copy, Download, FileImage, Maximize2, Pencil, Trash2 } from 'lucide-react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import {
  buildJournalFilename,
  copyPngDataUrlToClipboard,
  downloadPngDataUrl,
  renderJournalCardPng,
} from '@/lib/history/journal-export-utils';
import { formatTradeTimestamp } from '@/lib/history/performance-calendar-utils';
import { JournalBiasBadge, JournalOutcomeBadge } from './journal-badges';
import type { JournalEntry } from '@/lib/drawings/drawing.types';

interface JournalEntryReaderProps {
  entry: JournalEntry;
  onEdit: () => void;
  onDelete: () => void;
  onZoomImage: (dataUrl: string) => void;
}

export function JournalEntryReader({ entry, onEdit, onDelete, onZoomImage }: JournalEntryReaderProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setToast(null);
  }, [entry.id]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2000);
  };

  const handleSaveCardPng = async () => {
    setExporting(true);
    try {
      const cardUrl = await renderJournalCardPng(entry);
      await downloadPngDataUrl(cardUrl, buildJournalFilename(entry, 'card'));
      showToast('Saved journal card PNG');
    } catch {
      showToast('Failed to export PNG');
    } finally {
      setExporting(false);
    }
  };

  const handleSaveChartPng = async () => {
    if (!entry.screenshotDataUrl) return;
    await downloadPngDataUrl(entry.screenshotDataUrl, buildJournalFilename(entry, 'chart'));
    showToast('Saved chart PNG');
  };

  const handleCopyPng = async () => {
    setExporting(true);
    try {
      const target = entry.screenshotDataUrl ?? (await renderJournalCardPng(entry));
      const ok = await copyPngDataUrlToClipboard(target);
      showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy blocked');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <SymbolIcon symbol={entry.symbol} size="sm" />
              <span className="text-[13px] font-semibold text-ink">{entry.symbol}</span>
              <span className="rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9.5px] text-ink-secondary">
                {entry.timeframe}
              </span>
              <span className="rounded-[2px] border border-line-focus bg-elevated px-1.5 py-0.2 font-num text-[9px] font-semibold text-ink">
                {entry.grade}
              </span>
              <JournalBiasBadge bias={entry.bias} />
              <JournalOutcomeBadge outcome={entry.outcome} />
            </div>
            <h3 className="mt-2 text-[16px] font-semibold tracking-tight text-ink">
              {entry.title?.trim() || `${entry.symbol} · ${entry.tag}`}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-num text-[10px] text-ink-muted">
              <span className="rounded-[2px] bg-hover px-1.5 py-0.2 font-sans text-ink-secondary">{entry.tag}</span>
              <span>{formatTradeTimestamp(entry.createdAtUtc)}</span>
              {entry.updatedAtUtc && <span>· edited {formatTradeTimestamp(entry.updatedAtUtc)}</span>}
              <span>· ◆ {entry.pinnedDrawings} pinned</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex h-[27px] items-center gap-1 rounded-[4px] border border-line bg-surface-deep px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <Pencil className="h-3 w-3" /> Edit
            </button>
            {confirmDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex h-[27px] items-center gap-1 rounded-[4px] border border-bear/60 bg-bear/20 px-2.5 text-[10.5px] font-semibold text-bear-bright cursor-pointer"
              >
                Confirm Delete
              </button>
            ) : (
              <button
                type="button"
                aria-label="Delete journal entry"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex h-[27px] w-[27px] items-center justify-center rounded-[4px] border border-line bg-surface-deep text-ink-muted transition-colors hover:border-bear/50 hover:text-bear-bright cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {entry.screenshotDataUrl ? (
          <button
            type="button"
            onClick={() => onZoomImage(entry.screenshotDataUrl!)}
            className="group relative block w-full overflow-hidden rounded-[6px] border border-line bg-black cursor-zoom-in"
          >
            <img
              src={entry.screenshotDataUrl}
              alt={`${entry.symbol} ${entry.timeframe} chart screenshot`}
              className="max-h-[340px] w-full object-contain"
            />
            <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-[3px] border border-line bg-black/85 px-2 py-0.5 font-num text-[9.5px] text-ink opacity-0 transition-opacity group-hover:opacity-100">
              <Maximize2 className="h-3 w-3" /> Click to expand
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-between rounded-[6px] border border-dashed border-line bg-surface-deep/60 px-3.5 py-3 text-[10.5px] text-ink-muted">
            <span className="inline-flex items-center gap-2">
              <Camera className="h-3.5 w-3.5" /> No chart screenshot attached to this note.
            </span>
            <button type="button" onClick={onEdit} className="font-num text-[10px] text-ink-secondary hover:text-ink cursor-pointer">
              Attach PNG →
            </button>
          </div>
        )}

        <div className="rounded-[6px] border border-line bg-surface-deep p-3.5">
          <div className="mb-1.5 font-num text-[9px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
            Trade Notes
          </div>
          <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-ink-secondary">
            {entry.note}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-deep px-4 py-2.5">
        <span className="font-num text-[10px] text-bull-bright">
          {toast && (
            <span className="inline-flex items-center gap-1">
              <Check className="h-3 w-3" /> {toast}
            </span>
          )}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleCopyPng()}
            className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-surface px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink disabled:opacity-50 cursor-pointer"
          >
            <Copy className="h-3 w-3" /> Copy PNG
          </button>
          {entry.screenshotDataUrl && (
            <button
              type="button"
              onClick={() => void handleSaveChartPng()}
              className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-surface px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <FileImage className="h-3 w-3" /> Chart PNG
            </button>
          )}
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleSaveCardPng()}
            className="inline-flex h-[28px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[10.5px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3 w-3" /> Save Journal PNG
          </button>
        </div>
      </div>
    </div>
  );
}
