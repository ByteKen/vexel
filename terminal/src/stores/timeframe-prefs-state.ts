import { create } from 'zustand';
import {
  DEFAULT_FAVORITE_TIMEFRAMES,
  isPresetTimeframe,
  parseTimeframeSpec,
  sortTimeframes,
} from '@/lib/market/timeframe-utils';
import type { TimeframeUnit } from '@/lib/market/timeframe-utils';
import type { Timeframe } from '@/lib/market/market.types';

const STORAGE_KEY = 'vexel.timeframes.v1';

interface StoredTimeframePrefs {
  favorites?: string[];
  customIntervals?: string[];
}

function readStored(): { favorites: Timeframe[]; customIntervals: Timeframe[] } {
  const fallback = { favorites: [...DEFAULT_FAVORITE_TIMEFRAMES], customIntervals: [] as Timeframe[] };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as StoredTimeframePrefs;
    const customSet = new Set<Timeframe>();
    for (const c of parsed.customIntervals ?? []) {
      const spec = typeof c === 'string' ? parseTimeframeSpec(c) : null;
      if (spec && !isPresetTimeframe(spec.id)) customSet.add(spec.id);
    }
    const favSet = new Set<Timeframe>();
    for (const f of parsed.favorites ?? []) {
      const spec = typeof f === 'string' ? parseTimeframeSpec(f) : null;
      if (spec) favSet.add(spec.id);
    }
    const favorites = favSet.size > 0 ? sortTimeframes([...favSet]) : [...DEFAULT_FAVORITE_TIMEFRAMES];
    return { favorites, customIntervals: sortTimeframes([...customSet]) };
  } catch {
    return fallback;
  }
}

function writeStored(favorites: readonly Timeframe[], customIntervals: readonly Timeframe[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, favorites, customIntervals }));
  } catch {
    // Ignore storage quota errors
  }
}

interface TimeframePrefsStore {
  favorites: Timeframe[];
  customIntervals: Timeframe[];
  toggleFavorite: (tf: Timeframe) => void;
  addCustomInterval: (count: number, unit: TimeframeUnit) => { ok: true; id: Timeframe } | { ok: false; error: string };
  removeCustomInterval: (tf: Timeframe) => void;
}

const initial = readStored();

export const useTimeframePrefsStore = create<TimeframePrefsStore>((set, get) => ({
  favorites: initial.favorites,
  customIntervals: initial.customIntervals,

  toggleFavorite: (tf) => {
    const { favorites, customIntervals } = get();
    const exists = favorites.includes(tf);
    if (exists && favorites.length <= 1) return;
    const next = exists ? favorites.filter((x) => x !== tf) : sortTimeframes([...favorites, tf]);
    set({ favorites: next });
    writeStored(next, customIntervals);
  },

  addCustomInterval: (count, unit) => {
    if (!Number.isInteger(count) || count < 1) {
      return { ok: false, error: 'Enter a whole number >= 1' };
    }
    const spec = parseTimeframeSpec(`${count}${unit}`);
    if (!spec) {
      return { ok: false, error: `Interval too large for unit '${unit}'` };
    }
    const { favorites, customIntervals } = get();
    const nextCustom = isPresetTimeframe(spec.id) || customIntervals.includes(spec.id)
      ? customIntervals
      : sortTimeframes([...customIntervals, spec.id]);
    const nextFav = favorites.includes(spec.id) ? favorites : sortTimeframes([...favorites, spec.id]);
    set({ favorites: nextFav, customIntervals: nextCustom });
    writeStored(nextFav, nextCustom);
    return { ok: true, id: spec.id };
  },

  removeCustomInterval: (tf) => {
    const { favorites, customIntervals } = get();
    const nextCustom = customIntervals.filter((x) => x !== tf);
    const filteredFav = favorites.filter((x) => x !== tf);
    const nextFav = filteredFav.length > 0 ? filteredFav : ['15m'];
    set({ favorites: nextFav, customIntervals: nextCustom });
    writeStored(nextFav, nextCustom);
  },
}));
