import { create } from 'zustand';

export type ShareStudioTab = 'chart' | 'performance';
export type SharePrivacyMode = 'r-pct' | 'full';

interface OpenShareOptions {
  tab?: ShareStudioTab;
}

interface ShareStore {
  open: boolean;
  tab: ShareStudioTab;
  privacyMode: SharePrivacyMode;

  openShare: (opts?: OpenShareOptions) => void;
  closeShare: () => void;
  setTab: (tab: ShareStudioTab) => void;
  setPrivacyMode: (mode: SharePrivacyMode) => void;
}

export const useShareStore = create<ShareStore>((set) => ({
  open: false,
  tab: 'chart',
  privacyMode: 'r-pct',

  openShare: (opts) =>
    set((s) => ({
      open: true,
      tab: opts?.tab ?? s.tab,
    })),

  closeShare: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
  setPrivacyMode: (privacyMode) => set({ privacyMode }),
}));
