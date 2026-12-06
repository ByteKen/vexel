import { create } from 'zustand';
import { cloneFibConfig, defaultFibConfigForKind } from '@/lib/drawings/fib-presets';
import type { DrawingKind } from '@/lib/drawings/drawing.types';
import type { FibConfig, FibTemplate } from '@/lib/drawings/fib.types';

const TEMPLATES_KEY = 'vexel.fibTemplates.v1';
const DEFAULTS_KEY = 'vexel.fibDefaults.v1';

function loadTemplates(): FibTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as FibTemplate[]) : [];
  } catch {
    return [];
  }
}

function loadDefaults(): Partial<Record<DrawingKind, FibConfig>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DEFAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<DrawingKind, FibConfig>>) : {};
  } catch {
    return {};
  }
}

function saveJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

interface FibTemplatesState {
  editingDrawingId: string | null;
  templates: FibTemplate[];
  kindDefaults: Partial<Record<DrawingKind, FibConfig>>;
  openSettings: (drawingId: string) => void;
  closeSettings: () => void;
  saveTemplate: (name: string, config: FibConfig) => void;
  deleteTemplate: (id: string) => void;
  setKindDefault: (kind: DrawingKind, config: FibConfig) => void;
  clearKindDefault: (kind: DrawingKind) => void;
  getInitialConfig: (kind: DrawingKind, accent?: string) => FibConfig;
}

export const useFibTemplatesStore = create<FibTemplatesState>((set, get) => ({
  editingDrawingId: null,
  templates: loadTemplates(),
  kindDefaults: loadDefaults(),

  openSettings: (drawingId) => set({ editingDrawingId: drawingId }),
  closeSettings: () => set({ editingDrawingId: null }),

  saveTemplate: (name, config) => {
    const clean = name.trim();
    if (!clean) return;
    const prev = get().templates;
    const existing = prev.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    const next = existing
      ? prev.map((t) => (t.id === existing.id ? { ...t, name: clean, config: cloneFibConfig(config) } : t))
      : [...prev, { id: `tpl-${Date.now()}`, name: clean, config: cloneFibConfig(config) }];
    saveJson(TEMPLATES_KEY, next);
    set({ templates: next });
  },

  deleteTemplate: (id) => {
    const next = get().templates.filter((t) => t.id !== id);
    saveJson(TEMPLATES_KEY, next);
    set({ templates: next });
  },

  setKindDefault: (kind, config) => {
    const next = { ...get().kindDefaults, [kind]: cloneFibConfig(config) };
    saveJson(DEFAULTS_KEY, next);
    set({ kindDefaults: next });
  },

  clearKindDefault: (kind) => {
    const next = { ...get().kindDefaults };
    delete next[kind];
    saveJson(DEFAULTS_KEY, next);
    set({ kindDefaults: next });
  },

  getInitialConfig: (kind, accent = '#ffffff') => {
    const custom = get().kindDefaults[kind];
    return custom ? cloneFibConfig(custom) : defaultFibConfigForKind(kind, accent);
  },
}));
