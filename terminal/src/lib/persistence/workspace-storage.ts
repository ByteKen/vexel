import type {
  DrawingItem,
  JournalEntry,
  TradeHistoryRecord,
  WorkspacePersistedSnapshot,
} from '@/lib/drawings/drawing.types';
import type { SymbolCode } from '@/lib/market/market.types';

const LS_KEY = 'vexel.workspace.snapshot.v2';

// Strict FIFO queue + per-drawing sequence map prevents stale drag upserts from resurrecting deleted drawings.
let drawingQueue: Promise<void> = Promise.resolve();
const drawingSeq = new Map<string, number>();

function bumpDrawingSeq(id: string): number {
  const next = (drawingSeq.get(id) ?? 0) + 1;
  drawingSeq.set(id, next);
  return next;
}

function enqueueDrawingOp(task: () => Promise<void>): Promise<void> {
  drawingQueue = drawingQueue.then(task, task).catch(() => {});
  return drawingQueue;
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function scrubLegacySeeds(snap: WorkspacePersistedSnapshot): WorkspacePersistedSnapshot {
  return {
    drawings: (snap.drawings ?? []).filter((d) => !d.id.startsWith('drw-seed-')),
    history: (snap.history ?? []).filter((h) => !h.id.startsWith('trd-seed-')),
    journal: (snap.journal ?? []).filter((j) => !j.id.startsWith('jrn-seed-')),
  };
}

function readLocal(): WorkspacePersistedSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspacePersistedSnapshot;
    const cleaned = scrubLegacySeeds(parsed);
    const strippedJournal = isTauriRuntime()
      ? cleaned.journal.map((item) => (item.screenshotDataUrl ? { ...item, screenshotDataUrl: undefined } : item))
      : cleaned.journal;
    const changed =
      cleaned.drawings.length !== (parsed.drawings?.length ?? 0) ||
      cleaned.history.length !== (parsed.history?.length ?? 0) ||
      cleaned.journal.length !== (parsed.journal?.length ?? 0) ||
      (isTauriRuntime() && cleaned.journal.some((item) => Boolean(item.screenshotDataUrl)));
    const finalSnap = { ...cleaned, journal: strippedJournal };
    if (changed) writeLocal(finalSnap);
    return finalSnap;
  } catch {
    return null;
  }
}

function writeLocal(snapshot: WorkspacePersistedSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage quota exceeded or restricted mode
  }
}

function toDrawingRecord(drawing: DrawingItem) {
  return {
    id: drawing.id,
    symbol: drawing.symbol,
    timeframe: drawing.timeframe,
    kind: drawing.kind,
    pinned: drawing.pinnedToAgent,
    payload_json: JSON.stringify(drawing),
    updated_at_ms: Date.now(),
  };
}

function writeLocalDrawings(allDrawings: DrawingItem[]): void {
  const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
  writeLocal({ ...cur, drawings: allDrawings.filter((d) => d.kind !== 'measure') });
}

export const workspaceStorage = {
  async load(): Promise<WorkspacePersistedSnapshot | null> {
    if (isTauriRuntime()) {
      try {
        const snap = await tauriInvoke<WorkspacePersistedSnapshot>('load_workspace_snapshot');
        const cleaned = scrubLegacySeeds(snap);
        writeLocalDrawings(cleaned.drawings);
        return cleaned;
      } catch {
        return readLocal();
      }
    }
    return readLocal();
  },

  async saveDrawing(drawing: DrawingItem, allDrawings: DrawingItem[]): Promise<void> {
    writeLocalDrawings(allDrawings);
    const seq = bumpDrawingSeq(drawing.id);
    if (!isTauriRuntime()) return;
    await enqueueDrawingOp(async () => {
      if (drawingSeq.get(drawing.id) !== seq) return;
      await tauriInvoke('upsert_drawing', { record: toDrawingRecord(drawing) }).catch(() => {});
    });
  },

  async deleteDrawing(id: string, allDrawings: DrawingItem[]): Promise<void> {
    writeLocalDrawings(allDrawings);
    bumpDrawingSeq(id);
    if (!isTauriRuntime()) return;
    await enqueueDrawingOp(async () => {
      await tauriInvoke('delete_drawing', { id }).catch(() => {});
    });
  },

  async clearSymbolDrawings(symbol: SymbolCode, allDrawings: DrawingItem[]): Promise<void> {
    writeLocalDrawings(allDrawings);
    const keptForSymbol = allDrawings.filter((d) => d.symbol === symbol && d.kind !== 'measure');
    for (const d of keptForSymbol) bumpDrawingSeq(d.id);
    if (!isTauriRuntime()) return;
    await enqueueDrawingOp(async () => {
      await tauriInvoke('clear_symbol_drawings', { symbol }).catch(() => {});
      for (const kept of keptForSymbol) {
        await tauriInvoke('upsert_drawing', { record: toDrawingRecord(kept) }).catch(() => {});
      }
    });
  },

  async syncDrawingsDiff(prevDrawings: readonly DrawingItem[], nextDrawings: DrawingItem[]): Promise<void> {
    writeLocalDrawings(nextDrawings);
    const prevById = new Map(prevDrawings.filter((d) => d.kind !== 'measure').map((d) => [d.id, d]));
    const nextPersist = nextDrawings.filter((d) => d.kind !== 'measure');
    const nextById = new Map(nextPersist.map((d) => [d.id, d]));

    const removedIds: string[] = [];
    for (const id of prevById.keys()) {
      if (!nextById.has(id)) {
        bumpDrawingSeq(id);
        removedIds.push(id);
      }
    }
    const upserts: Array<{ drawing: DrawingItem; seq: number }> = [];
    for (const d of nextPersist) {
      const prev = prevById.get(d.id);
      if (!prev || prev !== d) {
        upserts.push({ drawing: d, seq: bumpDrawingSeq(d.id) });
      }
    }
    if (!isTauriRuntime() || (removedIds.length === 0 && upserts.length === 0)) return;
    await enqueueDrawingOp(async () => {
      for (const id of removedIds) {
        await tauriInvoke('delete_drawing', { id }).catch(() => {});
      }
      for (const { drawing, seq } of upserts) {
        if (drawingSeq.get(drawing.id) !== seq) continue;
        await tauriInvoke('upsert_drawing', { record: toDrawingRecord(drawing) }).catch(() => {});
      }
    });
  },

  async appendTradeHistory(entry: TradeHistoryRecord, allHistory: TradeHistoryRecord[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    writeLocal({ ...cur, history: allHistory });
    if (isTauriRuntime()) {
      await tauriInvoke('insert_trade_history', { entry }).catch(() => {});
    }
  },

  async saveJournalEntry(entry: JournalEntry, allJournal: JournalEntry[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    const localJournal = isTauriRuntime()
      ? allJournal.map((item) => (item.screenshotDataUrl ? { ...item, screenshotDataUrl: undefined } : item))
      : allJournal;
    writeLocal({ ...cur, journal: localJournal });
    if (isTauriRuntime()) {
      await tauriInvoke('upsert_journal_entry', { entry }).catch(() => {});
    }
  },

  async deleteJournalEntry(id: string, allJournal: JournalEntry[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    writeLocal({ ...cur, journal: allJournal });
    if (isTauriRuntime()) {
      await tauriInvoke('delete_journal_entry', { id }).catch(() => {});
    }
  },
};
