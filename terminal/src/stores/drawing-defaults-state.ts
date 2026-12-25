import { create } from 'zustand';
import { extractStyleDefaultFromDrawing } from '@/lib/drawings/drawing-style-utils';
import type { DrawingItem, DrawingKind } from '@/lib/drawings/drawing.types';
import type { DrawingStyleDefault } from '@/lib/drawings/drawing-style-utils';

const STORAGE_KEY = 'tavi.drawingDefaults.v1';

function loadDefaults(): Partial<Record<DrawingKind, DrawingStyleDefault>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<DrawingKind, DrawingStyleDefault>>) : {};
  } catch {
    return {};
  }
}

function saveDefaults(next: Partial<Record<DrawingKind, DrawingStyleDefault>>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

interface DrawingDefaultsStore {
  defaultsByKind: Partial<Record<DrawingKind, DrawingStyleDefault>>;
  setKindDefault: (drawing: DrawingItem) => void;
  clearKindDefault: (kind: DrawingKind) => void;
  getKindDefault: (kind: DrawingKind) => DrawingStyleDefault | undefined;
}

export const useDrawingDefaultsStore = create<DrawingDefaultsStore>((set, get) => ({
  defaultsByKind: loadDefaults(),
  setKindDefault: (drawing) => {
    const next = { ...get().defaultsByKind, [drawing.kind]: extractStyleDefaultFromDrawing(drawing) };
    saveDefaults(next);
    set({ defaultsByKind: next });
  },
  clearKindDefault: (kind) => {
    const next = { ...get().defaultsByKind };
    delete next[kind];
    saveDefaults(next);
    set({ defaultsByKind: next });
  },
  getKindDefault: (kind) => get().defaultsByKind[kind],
}));
