import type {
  DrawingItem,
  JournalEntry,
  TradeHistoryRecord,
  WorkspacePersistedSnapshot,
} from '@/lib/drawings/drawing.types';
import type { SymbolCode } from '@/lib/market/market.types';

const LS_KEY = 'vexel.workspace.snapshot.v2';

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
    if (
      cleaned.drawings.length !== (parsed.drawings?.length ?? 0) ||
      cleaned.history.length !== (parsed.history?.length ?? 0) ||
      cleaned.journal.length !== (parsed.journal?.length ?? 0)
    ) {
      window.localStorage.setItem(LS_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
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

export const workspaceStorage = {
  async load(): Promise<WorkspacePersistedSnapshot | null> {
    if (isTauriRuntime()) {
      try {
        const snap = await tauriInvoke<WorkspacePersistedSnapshot>('load_workspace_snapshot');
        return scrubLegacySeeds(snap);
      } catch {
        return readLocal();
      }
    }
    return readLocal();
  },

  async saveDrawing(drawing: DrawingItem, allDrawings: DrawingItem[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    writeLocal({ ...cur, drawings: allDrawings });
    if (isTauriRuntime()) {
      await tauriInvoke('upsert_drawing', {
        record: {
          id: drawing.id,
          symbol: drawing.symbol,
          timeframe: drawing.timeframe,
          kind: drawing.kind,
          pinned: drawing.pinnedToAgent,
          payload_json: JSON.stringify(drawing),
          updated_at_ms: Date.now(),
        },
      }).catch(() => {});
    }
  },

  async deleteDrawing(id: string, allDrawings: DrawingItem[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    writeLocal({ ...cur, drawings: allDrawings });
    if (isTauriRuntime()) {
      await tauriInvoke('delete_drawing', { id }).catch(() => {});
    }
  },

  async clearSymbolDrawings(symbol: SymbolCode, allDrawings: DrawingItem[]): Promise<void> {
    const cur = readLocal() ?? { drawings: [], history: [], journal: [] };
    writeLocal({ ...cur, drawings: allDrawings });
    if (isTauriRuntime()) {
      await tauriInvoke('clear_symbol_drawings', { symbol }).catch(() => {});
    }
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
    // In Tauri mode SQLite holds full PNG screenshots; strip them from localStorage mirror to avoid 5MB quota errors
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
