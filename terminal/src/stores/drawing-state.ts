import { create } from 'zustand';
import { cloneFibConfig } from '@/lib/drawings/fib-presets';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { SymbolCode } from '@/lib/market/market.types';

const MAX_HISTORY = 40;

interface DrawingStore {
  drawings: DrawingItem[];
  selectedId: string | null;
  undoStack: DrawingItem[][];
  redoStack: DrawingItem[][];
  hydrated: boolean;

  hydrate: (loaded?: DrawingItem[] | null) => void;
  selectDrawing: (id: string | null) => void;
  addDrawing: (item: DrawingItem) => void;
  updateDrawing: (id: string, patch: Partial<DrawingItem>, recordUndo?: boolean) => void;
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
  undoStack: [],
  redoStack: [],
  hydrated: false,

  hydrate: (loaded) => {
    if (get().hydrated) return;
    const next = (loaded ?? []).filter((d) => !d.id.startsWith('drw-seed-'));
    set({ drawings: next, hydrated: true });
  },

  selectDrawing: (selectedId) => set({ selectedId }),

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

  updateDrawing: (id, patch, recordUndo = false) => {
    const prev = get().drawings;
    const next = prev.map((d) => (d.id === id ? { ...d, ...patch } : d));
    const updated = next.find((d) => d.id === id);
    set((s) => ({
      drawings: next,
      undoStack: recordUndo ? [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev] : s.undoStack,
      redoStack: recordUndo ? [] : s.redoStack,
    }));
    if (updated && updated.kind !== 'measure') {
      void workspaceStorage.saveDrawing(updated, next);
    }
  },

  deleteDrawing: (id) => {
    const prev = get().drawings;
    const next = prev.filter((d) => d.id !== id);
    set((s) => ({
      drawings: next,
      selectedId: s.selectedId === id ? null : s.selectedId,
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
      visibleTimeframes: src.visibleTimeframes ? [...src.visibleTimeframes] : undefined,
      locked: false,
      createdAtMs: Date.now(),
    };
    get().addDrawing(clone);
  },

  clearSymbol: (symbol) => {
    const prev = get().drawings;
    const next = prev.filter((d) => d.symbol !== symbol || d.locked);
    set((s) => ({
      drawings: next,
      selectedId: null,
      undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), prev],
      redoStack: [],
    }));
    void workspaceStorage.clearSymbolDrawings(symbol, next);
  },

  undo: () =>
    set((s) => {
      if (s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1];
      return {
        drawings: previous,
        selectedId: null,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack.slice(-(MAX_HISTORY - 1)), s.drawings],
      };
    }),

  redo: () =>
    set((s) => {
      if (s.redoStack.length === 0) return s;
      const restored = s.redoStack[s.redoStack.length - 1];
      return {
        drawings: restored,
        selectedId: null,
        undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), s.drawings],
        redoStack: s.redoStack.slice(0, -1),
      };
    }),
}));
