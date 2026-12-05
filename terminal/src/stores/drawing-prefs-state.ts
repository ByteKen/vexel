import { create } from 'zustand';
import { DEFAULT_FAVORITE_TOOLS, TOOL_RAIL_GROUPS } from '@/constants/drawing-tools';
import type { DrawingToolId } from '@/lib/market/market.types';

const PREFS_KEY = 'vexel.drawing.prefs.v1';
const PREFS_VERSION = 2;

interface StoredPrefs {
  stayInDrawingMode: boolean;
  showFavoritesBar: boolean;
  favorites: DrawingToolId[];
  groupLastTool: Record<string, DrawingToolId>;
  barPos: { x: number; y: number } | null;
}

function defaultGroupTools(): Record<string, DrawingToolId> {
  return Object.fromEntries(TOOL_RAIL_GROUPS.map((g) => [g.id, g.defaultTool]));
}

function readPrefs(): StoredPrefs {
  const fallback: StoredPrefs = {
    stayInDrawingMode: false,
    showFavoritesBar: true,
    favorites: [...DEFAULT_FAVORITE_TOOLS],
    groupLastTool: defaultGroupTools(),
    barPos: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredPrefs> & { v?: number };
    return {
      // v2 flips default from continuous drawing to auto-return crosshair (pen tools always stay armed).
      stayInDrawingMode:
        parsed.v === PREFS_VERSION && typeof parsed.stayInDrawingMode === 'boolean'
          ? parsed.stayInDrawingMode
          : false,
      showFavoritesBar: typeof parsed.showFavoritesBar === 'boolean' ? parsed.showFavoritesBar : true,
      favorites: Array.isArray(parsed.favorites) && parsed.favorites.length > 0 ? parsed.favorites : fallback.favorites,
      groupLastTool: { ...fallback.groupLastTool, ...(parsed.groupLastTool ?? {}) },
      barPos: parsed.barPos && typeof parsed.barPos.x === 'number' && typeof parsed.barPos.y === 'number' ? parsed.barPos : null,
    };
  } catch {
    return fallback;
  }
}

function savePrefs(state: StoredPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ v: PREFS_VERSION, ...state }));
  } catch {
    // Ignore storage quota / restricted mode
  }
}

interface DrawingPrefsStore extends StoredPrefs {
  toggleStayInDrawingMode: () => void;
  toggleFavoritesBar: () => void;
  toggleFavoriteTool: (tool: DrawingToolId) => void;
  setGroupLastTool: (groupId: string, tool: DrawingToolId) => void;
  setBarPos: (pos: { x: number; y: number } | null) => void;
}

function persist(s: DrawingPrefsStore): void {
  savePrefs({
    stayInDrawingMode: s.stayInDrawingMode,
    showFavoritesBar: s.showFavoritesBar,
    favorites: s.favorites,
    groupLastTool: s.groupLastTool,
    barPos: s.barPos,
  });
}

export const useDrawingPrefsStore = create<DrawingPrefsStore>((set, get) => ({
  ...readPrefs(),

  toggleStayInDrawingMode: () => {
    set((s) => ({ stayInDrawingMode: !s.stayInDrawingMode }));
    persist(get());
  },

  toggleFavoritesBar: () => {
    set((s) => ({ showFavoritesBar: !s.showFavoritesBar }));
    persist(get());
  },

  toggleFavoriteTool: (tool) => {
    set((s) => ({
      favorites: s.favorites.includes(tool)
        ? s.favorites.filter((t) => t !== tool)
        : [...s.favorites, tool],
    }));
    persist(get());
  },

  setGroupLastTool: (groupId, tool) => {
    set((s) => ({ groupLastTool: { ...s.groupLastTool, [groupId]: tool } }));
    persist(get());
  },

  setBarPos: (barPos) => {
    set({ barPos });
    persist(get());
  },
}));
