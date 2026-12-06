import { create } from 'zustand';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { JournalEntry, JournalOutcome } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export type JournalModalMode = 'view' | 'compose' | 'edit';

export interface JournalDraftInput {
  symbol: SymbolCode;
  timeframe: Timeframe;
  title: string;
  tag: string;
  grade: JournalEntry['grade'];
  bias: JournalEntry['bias'];
  outcome: JournalOutcome;
  note: string;
  pinnedDrawings: number;
  screenshotDataUrl?: string;
}

interface JournalModalState {
  open: boolean;
  mode: JournalModalMode;
  selectedId: string | null;
  draftScreenshot: string | null;
  openArchive: (preferredId?: string) => void;
  openNewEntry: (autoCapture?: boolean) => void;
  openEntry: (id: string) => void;
  startEdit: (id: string) => void;
  cancelCompose: () => void;
  close: () => void;
  saveEntry: (draft: JournalDraftInput, editingId?: string | null) => JournalEntry;
  removeEntry: (id: string) => void;
}

export const useJournalModalStore = create<JournalModalState>((set, get) => ({
  open: false,
  mode: 'view',
  selectedId: null,
  draftScreenshot: null,

  openArchive: (preferredId) => {
    const entries = useWorkspaceStore.getState().journal;
    if (preferredId && entries.some((e) => e.id === preferredId)) {
      set({ open: true, mode: 'view', selectedId: preferredId, draftScreenshot: null });
      return;
    }
    if (entries.length === 0) {
      get().openNewEntry(true);
      return;
    }
    set({ open: true, mode: 'view', selectedId: entries[0].id, draftScreenshot: null });
  },

  openNewEntry: (autoCapture = true) => {
    const shot = autoCapture ? captureActiveChartPng()?.dataUrl ?? null : null;
    set({ open: true, mode: 'compose', draftScreenshot: shot });
  },

  openEntry: (id) => {
    set({ open: true, mode: 'view', selectedId: id, draftScreenshot: null });
  },

  startEdit: (id) => {
    set({ open: true, mode: 'edit', selectedId: id, draftScreenshot: null });
  },

  cancelCompose: () => {
    const entries = useWorkspaceStore.getState().journal;
    const prev = get().selectedId;
    if (prev && entries.some((e) => e.id === prev)) {
      set({ mode: 'view', draftScreenshot: null });
    } else if (entries.length > 0) {
      set({ mode: 'view', selectedId: entries[0].id, draftScreenshot: null });
    } else {
      set({ open: false, draftScreenshot: null });
    }
  },

  close: () => set({ open: false, draftScreenshot: null }),

  saveEntry: (draft, editingId) => {
    const nowIso = new Date().toISOString();
    const current = useWorkspaceStore.getState().journal;
    const existing = editingId ? current.find((e) => e.id === editingId) : undefined;
    const entry: JournalEntry = {
      id: existing ? existing.id : `jrn-${Date.now()}`,
      symbol: draft.symbol,
      timeframe: draft.timeframe,
      title: draft.title.trim() || undefined,
      tag: draft.tag.trim() || 'Setup',
      grade: draft.grade,
      bias: draft.bias,
      outcome: draft.outcome,
      note: draft.note.trim(),
      pinnedDrawings: draft.pinnedDrawings,
      screenshotDataUrl: draft.screenshotDataUrl || undefined,
      createdAtUtc: existing ? existing.createdAtUtc : nowIso,
      updatedAtUtc: existing ? nowIso : undefined,
    };
    const next = existing
      ? current.map((e) => (e.id === existing.id ? entry : e))
      : [entry, ...current];
    useWorkspaceStore.setState({ journal: next });
    void workspaceStorage.saveJournalEntry(entry, next);
    set({ mode: 'view', selectedId: entry.id, draftScreenshot: null });
    return entry;
  },

  removeEntry: (id) => {
    const current = useWorkspaceStore.getState().journal;
    const next = current.filter((e) => e.id !== id);
    useWorkspaceStore.setState({ journal: next });
    void workspaceStorage.deleteJournalEntry(id, next);
    if (get().selectedId === id) {
      if (next.length > 0) {
        set({ selectedId: next[0].id, mode: 'view' });
      } else {
        set({ selectedId: null, mode: 'compose', draftScreenshot: null });
      }
    }
  },
}));
