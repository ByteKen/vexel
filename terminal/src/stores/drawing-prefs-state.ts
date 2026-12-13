import { create } from 'zustand';
import { DEFAULT_EMOJI } from '@/constants/drawing-emojis';
import { DEFAULT_FAVORITE_TOOLS, TOOL_RAIL_GROUPS } from '@/constants/drawing-tools';
import type { DrawingToolId } from '@/lib/market/market.types';

const PREFS_KEY = 'vexel.drawing.prefs.v1';
const PREFS_VERSION = 2;
const MAX_RECENT_EMOJIS = 12;

interface StoredPrefs {
  stayInDrawingMode: boolean;
  showFavoritesBar: boolean;
  favorites: DrawingToolId[];
  groupLastTool: Record<string, DrawingToolId>;
  barPos: { x: number; y: number } | null;
  selectedEmoji: string;
  recentEmojis: string[];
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
    selectedEmoji: DEFAULT_EMOJI,
    recentEmojis: [],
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
      selectedEmoji: typeof parsed.selectedEmoji === 'string' && parsed.selectedEmoji.trim() ? parsed.selectedEmoji : DEFAULT_EMOJI,
      recentEmojis: Array.isArray(parsed.recentEmojis)
        ? parsed.recentEmojis.filter((e): e is string => typeof e === 'string' && e.trim().length > 0).slice(0, MAX_RECENT_EMOJIS)
        : [],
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

/** Moves `fromId` to the position currently occupied by `toId`, returning the original array if unchanged. */
export function moveFavoriteTool(
  list: readonly DrawingToolId[],
  fromId: DrawingToolId,
  toId: DrawingToolId,
): DrawingToolId[] {
  const fromIdx = list.indexOf(fromId);
  const toIdx = list.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return list as DrawingToolId[];
  const next = [...list];
  next.splice(fromIdx, 1);
  next.splice(toIdx, 0, fromId);
  return next;
}

interface DrawingPrefsStore extends StoredPrefs {
  toggleStayInDrawingMode: () => void;
  toggleFavoritesBar: () => void;
  toggleFavoriteTool: (tool: DrawingToolId) => void;
  reorderFavoriteTool: (fromId: DrawingToolId, toId: DrawingToolId) => void;
  setGroupLastTool: (groupId: string, tool: DrawingToolId) => void;
  setBarPos: (pos: { x: number; y: number } | null) => void;
  setSelectedEmoji: (emoji: string) => void;
}

function persist(s: DrawingPrefsStore): void {
  savePrefs({
    stayInDrawingMode: s.stayInDrawingMode,
    showFavoritesBar: s.showFavoritesBar,
    favorites: s.favorites,
    groupLastTool: s.groupLastTool,
    barPos: s.barPos,
    selectedEmoji: s.selectedEmoji,
    recentEmojis: s.recentEmojis,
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

  reorderFavoriteTool: (fromId, toId) => {
    const current = get().favorites;
    const next = moveFavoriteTool(current, fromId, toId);
    if (next === current) return;
    set({ favorites: next });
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

  setSelectedEmoji: (emoji) => {
    const clean = emoji.trim();
    if (!clean) return;
    set((s) => ({
      selectedEmoji: clean,
      recentEmojis: [clean, ...s.recentEmojis.filter((e) => e !== clean)].slice(0, MAX_RECENT_EMOJIS),
    }));
    persist(get());
  },
}));
