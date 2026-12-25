import { create } from 'zustand';
import { DEFAULT_SESSION_OVERLAY_CONFIG } from '@/lib/market/session-overlay-utils';
import type { SessionOverlayConfig } from '@/lib/market/session-overlay-utils';

const STORAGE_KEY = 'tavi.session-overlay.v1';

function loadStored(): SessionOverlayConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_SESSION_OVERLAY_CONFIG };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SESSION_OVERLAY_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SessionOverlayConfig>;
    return { ...DEFAULT_SESSION_OVERLAY_CONFIG, ...parsed };
  } catch {
    return { ...DEFAULT_SESSION_OVERLAY_CONFIG };
  }
}

function saveStored(config: SessionOverlayConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

interface SessionOverlayStore {
  config: SessionOverlayConfig;
  toggleEnabled: () => void;
  updateConfig: (patch: Partial<SessionOverlayConfig>) => void;
  resetConfig: () => void;
}

export const useSessionOverlayStore = create<SessionOverlayStore>((set, get) => ({
  config: loadStored(),
  toggleEnabled: () => {
    const next = { ...get().config, enabled: !get().config.enabled };
    set({ config: next });
    saveStored(next);
  },
  updateConfig: (patch) => {
    const next = { ...get().config, ...patch };
    set({ config: next });
    saveStored(next);
  },
  resetConfig: () => {
    const next = { ...DEFAULT_SESSION_OVERLAY_CONFIG, enabled: get().config.enabled };
    set({ config: next });
    saveStored(next);
  },
}));
