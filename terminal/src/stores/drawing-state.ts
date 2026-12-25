import { create } from 'zustand';
import { cloneFibConfig } from '@/lib/drawings/fib-presets';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { SymbolCode } from '@/lib/market/market.types';

const MAX_HISTORY = 40;
const earlyDeletedIds = new Set<string>();

interface DrawingStore {
  drawings: DrawingItem[];
  selectedId: string | null;
  editingTextId: string | null;
  undoStack: DrawingItem[][];
  redoStack: DrawingItem[][];
  hydrated: boolean;

  hydrate: (loaded?: DrawingItem[] | null) => void;
  selectDrawing: (id: string | null) => void;
  startEditingText: (id: string | null) => void;
  addDrawing: (item: DrawingItem) => void;
  replaceDrawingsBatch: (removeIds: readonly string[], addItems: DrawingItem[]) => void;
  updateDrawing: (id: string, patch: Partial<DrawingItem>, recordUndo?: boolean) => void;
  updateDrawingsBatch: (ids: readonly string[], patch: Partial<DrawingItem>, recordUndo?: boolean) => void;
  reorderDrawing: (sourceId: string, targetId: string) => void;
  snapshotForUndo: () => void;
  deleteDrawing: (id: string) => void;
  duplicateDrawing: (id: string, stepSec: number, pipSize: number) => void;
  clearSymbol: (symbol: SymbolCode) => void;
  undo: () => void;
  redo: () => void;
}

export const useDrawingStore = create<DrawingStore>((set, get) => ({
  drawings: [],
  selectedId: null,
  editingTextId: null,
  undoStack: [],
  redoStack: [],
  hydrated: false,

  hydrate: (loaded) => {
    if (get().hydrated) return;
    const existing = get().drawings;
    const existingIds = new Set(existing.map((d) => d.id));
    const mergedLoaded = (loaded ?? []).filter(
      (d) => !d.id.startsWith('drw-seed-') && !earlyDeletedIds.has(d.id) && !existingIds.has(d.id),
    );
    earlyDeletedIds.clear();
    set({ drawings: [...mergedLoaded, ...existing], hydrated: true });
  },

  selectDrawing: (selectedId) =>
    set((s) => ({
      selectedId,
      editingTextId: s.editingTextId && s.editingTextId === selectedId ? s.editingTextId : null,
    })),

  startEditingText: (editingTextId) =>
    set((s) => ({
      editingTextId,
      selectedId: editingTextId ?? s.selectedId,
    })),

  snapshotForUndo: () =>
    set((s) => ({
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), s.drawings],
      redoStack: [],
    })),

  addDrawing: (item) => {
    const prev = get().drawings;
    const next = [...prev, item];
    set({
      drawings: next,
      selectedId:
        item.kind === 'measure' || item.kind === 'brush' || item.kind === 'highlighter'
          ? null
          : item.id,
      undoStack: [...get().undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    });
    if (item.kind !== 'measure') {
      void workspaceStorage.saveDrawing(item, next);
    }
  },

  replaceDrawingsBatch: (removeIds, addItems) => {
    const removeSet = new Set(removeIds);
    if (removeSet.size === 0 && addItems.length === 0) return;
    if (!get().hydrated) {
      for (const id of removeSet) earlyDeletedIds.add(id);
    }
    const prev = get().drawings;
    const kept = removeSet.size > 0 ? prev.filter((d) => !removeSet.has(d.id)) : prev;
    const next = addItems.length > 0 ? [...kept, ...addItems] : kept;
    if (next.length === prev.length && removeSet.size === 0 && addItems.length === 0) return;
    set((s) => ({
      drawings: next,
      selectedId: s.selectedId && removeSet.has(s.selectedId) ? null : s.selectedId,
      editingTextId: s.editingTextId && removeSet.has(s.editingTextId) ? null : s.editingTextId,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    }));
    void workspaceStorage.syncDrawingsDiff(prev, next);
  },

  updateDrawing: (id, patch, recordUndo = false) => {
    const prev = get().drawings;
    const next = prev.map((d) => (d.id === id ? { ...d, ...patch } : d));
    const updated = next.find((d) => d.id === id);
    set((s) => ({
      drawings: next,
      selectedId: patch.hidden && s.selectedId === id ? null : s.selectedId,
      undoStack: recordUndo ? [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev] : s.undoStack,
      redoStack: recordUndo ? [] : s.redoStack,
    }));
    if (updated && updated.kind !== 'measure') {
      void workspaceStorage.saveDrawing(updated, next);
    }
  },

  updateDrawingsBatch: (ids, patch, recordUndo = true) => {
    const idSet = new Set(ids);
    if (idSet.size === 0) return;
    const prev = get().drawings;
    let changed = false;
    const next = prev.map((d) => {
      if (!idSet.has(d.id)) return d;
      changed = true;
      return { ...d, ...patch };
    });
    if (!changed) return;
    set((s) => ({
      drawings: next,
      selectedId: patch.hidden && s.selectedId && idSet.has(s.selectedId) ? null : s.selectedId,
      undoStack: recordUndo ? [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev] : s.undoStack,
      redoStack: recordUndo ? [] : s.redoStack,
    }));
    void workspaceStorage.syncDrawingsDiff(prev, next);
  },

  reorderDrawing: (sourceId, targetId) => {
    if (sourceId === targetId) return;
    const prev = get().drawings;
    const fromIdx = prev.findIndex((d) => d.id === sourceId);
    const toIdx = prev.findIndex((d) => d.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...prev];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    set((s) => ({
      drawings: next,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    }));
    void workspaceStorage.syncDrawingsDiff(prev, next);
  },

  deleteDrawing: (id) => {
    if (!get().hydrated) earlyDeletedIds.add(id);
    const prev = get().drawings;
    const next = prev.filter((d) => d.id !== id);
    set((s) => ({
      drawings: next,
      selectedId: s.selectedId === id ? null : s.selectedId,
      editingTextId: s.editingTextId === id ? null : s.editingTextId,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    }));
    void workspaceStorage.deleteDrawing(id, next);
  },

  duplicateDrawing: (id, stepSec, pipSize) => {
    const src = get().drawings.find((d) => d.id === id);
    if (!src) return;
    const dy = pipSize * 12;
    const dx = stepSec * 2;
    const clone: DrawingItem = {
      ...src,
      id: `drw-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      p1: { time: src.p1.time + dx, price: src.p1.price + dy },
      p2: src.p2 ? { time: src.p2.time + dx, price: src.p2.price + dy } : undefined,
      slPrice: src.slPrice !== undefined ? src.slPrice + dy : undefined,
      tpPrice: src.tpPrice !== undefined ? src.tpPrice + dy : undefined,
      path: src.path?.map((pt) => ({ time: pt.time + dx, price: pt.price + dy })),
      patternBars: src.patternBars?.map((b) => ({ ...b })),
      fibConfig: src.fibConfig ? cloneFibConfig(src.fibConfig) : undefined,
      vpConfig: src.vpConfig ? { ...src.vpConfig } : undefined,
      positionConfig: src.positionConfig ? { ...src.positionConfig } : undefined,
      visibleTimeframes: src.visibleTimeframes ? [...src.visibleTimeframes] : undefined,
      locked: false,
      createdAtMs: Date.now(),
    };
    get().addDrawing(clone);
  },

  clearSymbol: (symbol) => {
    const prev = get().drawings;
    const next = prev.filter((d) => d.symbol !== symbol || d.locked);
    if (!get().hydrated) {
      for (const d of prev) {
        if (d.symbol === symbol && !d.locked) earlyDeletedIds.add(d.id);
      }
    }
    set((s) => ({
      drawings: next,
      selectedId: null,
      editingTextId: null,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    }));
    void workspaceStorage.clearSymbolDrawings(symbol, next);
  },

  undo: () => {
    const s = get();
    if (s.undoStack.length === 0) return;
    const prev = s.drawings;
    const previous = s.undoStack[s.undoStack.length - 1];
    set({
      drawings: previous,
      selectedId: null,
      editingTextId: null,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack.slice(-(MAX_HISTORY - 1)), prev],
    });
    void workspaceStorage.syncDrawingsDiff(prev, previous);
  },

  redo: () => {
    const s = get();
    if (s.redoStack.length === 0) return;
    const prev = s.drawings;
    const restored = s.redoStack[s.redoStack.length - 1];
    set({
      drawings: restored,
      selectedId: null,
      editingTextId: null,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: s.redoStack.slice(0, -1),
    });
    void workspaceStorage.syncDrawingsDiff(prev, restored);
  },
}));
