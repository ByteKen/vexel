import { create } from 'zustand';
import {
  ALL_TIMEFRAME_VISIBILITY,
  createDefaultScriptUiPrefs,
  DEFAULT_EMA_CONFIG,
  DEFAULT_VOLUME_CONFIG,
  DEFAULT_VWAP_CONFIG,
} from '@/lib/market/indicator-settings-utils';
import type {
  EmaIndicatorConfig,
  IndicatorVisibility,
  ScriptPlotStyleOverride,
  ScriptUiPrefs,
  VolumeIndicatorConfig,
  VwapIndicatorConfig,
} from '@/lib/market/indicator-settings-utils';

const STORAGE_KEY = 'tavi.indicator-settings.v1';

export type IndicatorSettingsTarget =
  | { kind: 'ema' }
  | { kind: 'vwap' }
  | { kind: 'volume' }
  | { kind: 'sessions' }
  | { kind: 'script'; scriptId: string };

interface PersistedShape {
  ema?: Partial<EmaIndicatorConfig>;
  vwap?: Partial<VwapIndicatorConfig>;
  volume?: Partial<VolumeIndicatorConfig>;
  scriptPrefs?: Record<string, Partial<ScriptUiPrefs>>;
  favorites?: string[];
}

function mergeVis(raw?: Partial<IndicatorVisibility>): IndicatorVisibility {
  return { ...ALL_TIMEFRAME_VISIBILITY, ...(raw ?? {}) };
}

function sanitizeScriptPrefs(raw?: Partial<ScriptUiPrefs>): ScriptUiPrefs {
  const base = createDefaultScriptUiPrefs();
  return {
    ...base,
    ...(raw ?? {}),
    plotStyles: raw?.plotStyles && typeof raw.plotStyles === 'object' ? { ...raw.plotStyles } : {},
    visibility: mergeVis(raw?.visibility),
  };
}

function readStored(): {
  ema: EmaIndicatorConfig;
  vwap: VwapIndicatorConfig;
  volume: VolumeIndicatorConfig;
  scriptPrefs: Record<string, ScriptUiPrefs>;
  favorites: string[];
} {
  const fallback = {
    ema: { ...DEFAULT_EMA_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } },
    vwap: { ...DEFAULT_VWAP_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } },
    volume: { ...DEFAULT_VOLUME_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } },
    scriptPrefs: {} as Record<string, ScriptUiPrefs>,
    favorites: [] as string[],
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as PersistedShape;
    const scriptPrefs: Record<string, ScriptUiPrefs> = {};
    if (p.scriptPrefs && typeof p.scriptPrefs === 'object') {
      for (const [id, val] of Object.entries(p.scriptPrefs)) scriptPrefs[id] = sanitizeScriptPrefs(val);
    }
    const favorites = Array.isArray(p.favorites)
      ? [...new Set(p.favorites.filter((x): x is string => typeof x === 'string' && x.length > 0))]
      : [];
    return {
      ema: { ...fallback.ema, ...(p.ema ?? {}), visibility: mergeVis(p.ema?.visibility) },
      vwap: { ...fallback.vwap, ...(p.vwap ?? {}), visibility: mergeVis(p.vwap?.visibility) },
      volume: { ...fallback.volume, ...(p.volume ?? {}), visibility: mergeVis(p.volume?.visibility) },
      scriptPrefs,
      favorites,
    };
  } catch {
    return fallback;
  }
}

function persist(
  ema: EmaIndicatorConfig,
  vwap: VwapIndicatorConfig,
  volume: VolumeIndicatorConfig,
  scriptPrefs: Record<string, ScriptUiPrefs>,
  favorites: string[],
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, ema, vwap, volume, scriptPrefs, favorites }));
  } catch {
    // Ignore storage quota errors
  }
}

interface IndicatorSettingsStore {
  ema: EmaIndicatorConfig;
  vwap: VwapIndicatorConfig;
  volume: VolumeIndicatorConfig;
  scriptPrefs: Record<string, ScriptUiPrefs>;
  favorites: string[];
  libraryModalOpen: boolean;
  editingTarget: IndicatorSettingsTarget | null;
  setLibraryModalOpen: (open: boolean) => void;
  toggleFavorite: (id: string) => void;
  openSettings: (target: IndicatorSettingsTarget) => void;
  closeSettings: () => void;
  updateEma: (patch: Partial<EmaIndicatorConfig>) => void;
  resetEma: () => void;
  updateVwap: (patch: Partial<VwapIndicatorConfig>) => void;
  resetVwap: () => void;
  updateVolume: (patch: Partial<VolumeIndicatorConfig>) => void;
  resetVolume: () => void;
  updateScriptPrefs: (scriptId: string, patch: Partial<ScriptUiPrefs>) => void;
  updateScriptPlotStyle: (scriptId: string, plotId: string, patch: Partial<ScriptPlotStyleOverride>) => void;
  resetScriptPrefs: (scriptId: string) => void;
}

const initial = readStored();

export const useIndicatorSettingsStore = create<IndicatorSettingsStore>((set, get) => ({
  ema: initial.ema,
  vwap: initial.vwap,
  volume: initial.volume,
  scriptPrefs: initial.scriptPrefs,
  favorites: initial.favorites,
  libraryModalOpen: false,
  editingTarget: null,

  setLibraryModalOpen: (libraryModalOpen) => set({ libraryModalOpen }),
  toggleFavorite: (id) => {
    const s = get();
    const favorites = s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id];
    set({ favorites });
    persist(s.ema, s.vwap, s.volume, s.scriptPrefs, favorites);
  },
  openSettings: (editingTarget) => set({ editingTarget }),
  closeSettings: () => set({ editingTarget: null }),

  updateEma: (patch) => {
    const s = get();
    const ema: EmaIndicatorConfig = { ...s.ema, ...patch, visibility: patch.visibility ? mergeVis(patch.visibility) : s.ema.visibility };
    set({ ema });
    persist(ema, s.vwap, s.volume, s.scriptPrefs, s.favorites);
  },

  resetEma: () => {
    const s = get();
    const ema: EmaIndicatorConfig = { ...DEFAULT_EMA_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } };
    set({ ema });
    persist(ema, s.vwap, s.volume, s.scriptPrefs, s.favorites);
  },

  updateVwap: (patch) => {
    const s = get();
    const vwap: VwapIndicatorConfig = { ...s.vwap, ...patch, visibility: patch.visibility ? mergeVis(patch.visibility) : s.vwap.visibility };
    set({ vwap });
    persist(s.ema, vwap, s.volume, s.scriptPrefs, s.favorites);
  },

  resetVwap: () => {
    const s = get();
    const vwap: VwapIndicatorConfig = { ...DEFAULT_VWAP_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } };
    set({ vwap });
    persist(s.ema, vwap, s.volume, s.scriptPrefs, s.favorites);
  },

  updateVolume: (patch) => {
    const s = get();
    const volume: VolumeIndicatorConfig = { ...s.volume, ...patch, visibility: patch.visibility ? mergeVis(patch.visibility) : s.volume.visibility };
    set({ volume });
    persist(s.ema, s.vwap, volume, s.scriptPrefs, s.favorites);
  },

  resetVolume: () => {
    const s = get();
    const volume: VolumeIndicatorConfig = { ...DEFAULT_VOLUME_CONFIG, visibility: { ...ALL_TIMEFRAME_VISIBILITY } };
    set({ volume });
    persist(s.ema, s.vwap, volume, s.scriptPrefs, s.favorites);
  },

  updateScriptPrefs: (scriptId, patch) => {
    const s = get();
    const cur = s.scriptPrefs[scriptId] ?? createDefaultScriptUiPrefs();
    const next: ScriptUiPrefs = {
      ...cur,
      ...patch,
      plotStyles: patch.plotStyles ? { ...patch.plotStyles } : cur.plotStyles,
      visibility: patch.visibility ? mergeVis(patch.visibility) : cur.visibility,
    };
    const scriptPrefs = { ...s.scriptPrefs, [scriptId]: next };
    set({ scriptPrefs });
    persist(s.ema, s.vwap, s.volume, scriptPrefs, s.favorites);
  },

  updateScriptPlotStyle: (scriptId, plotId, patch) => {
    const s = get();
    const cur = s.scriptPrefs[scriptId] ?? createDefaultScriptUiPrefs();
    const prevPlot = cur.plotStyles[plotId] ?? {};
    const next: ScriptUiPrefs = {
      ...cur,
      plotStyles: { ...cur.plotStyles, [plotId]: { ...prevPlot, ...patch } },
    };
    const scriptPrefs = { ...s.scriptPrefs, [scriptId]: next };
    set({ scriptPrefs });
    persist(s.ema, s.vwap, s.volume, scriptPrefs, s.favorites);
  },

  resetScriptPrefs: (scriptId) => {
    const s = get();
    const scriptPrefs = { ...s.scriptPrefs };
    delete scriptPrefs[scriptId];
    set({ scriptPrefs });
    persist(s.ema, s.vwap, s.volume, scriptPrefs, s.favorites);
  },
}));
