import { create } from 'zustand';
import { extractErrorMessage, isTauriRuntime } from '@/lib/bridge/mt5-client';
import { loadAutoBootMt5 } from '@/lib/persistence/mt5-accounts-storage';
import {
  checkLatestGithubRelease,
  compareSemver,
  VEXEL_FALLBACK_VERSION,
  VEXEL_GITHUB_REPO,
} from '@/lib/updates/update-check-utils';
import {
  checkNativeAppUpdate,
  clearSkippedUpdateVersion,
  getAppRuntimeVersions,
  installNativeAppUpdate,
  loadSkippedUpdateVersion,
  saveSkippedUpdateVersion,
} from '@/lib/updates/updater-client';
import type { UpdateCheckOutcome } from '@/lib/updates/update-check-utils';
import type { NativeUpdateCheckDto, UpdateInstallPhase } from '@/lib/updates/updater-client';

export interface AvailableUpdateInfo {
  current: string;
  latest: string;
  url: string;
  notes: string;
  publishedAt: string | null;
  checkedAt: string;
  canInstallInApp: boolean;
  updaterNote: string | null;
}

export type SharedUpdateOutcome =
  | Exclude<UpdateCheckOutcome, { status: 'update-available' }>
  | ({ status: 'update-available' } & AvailableUpdateInfo);

interface UpdateStoreState {
  appVersion: string;
  tauriVersion: string | null;
  checking: boolean;
  outcome: SharedUpdateOutcome | null;
  skippedVersion: string | null;
  splashActive: boolean;
  modalOpen: boolean;
  pendingAutoPrompt: boolean;
  autoPromptedVersion: string | null;
  installPhase: UpdateInstallPhase;
  downloadedBytes: number;
  totalBytes: number | null;
  installError: string | null;
  initRuntimeVersions: () => Promise<string>;
  setSplashActive: (active: boolean) => void;
  checkForUpdates: (source?: 'boot' | 'manual') => Promise<SharedUpdateOutcome>;
  openModal: () => void;
  closeModal: () => void;
  flushAutoPrompt: () => void;
  skipUpdateVersion: (version: string) => void;
  clearSkipped: () => void;
  installUpdate: () => Promise<void>;
}

const nowClock = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const isBusyPhase = (phase: UpdateInstallPhase) =>
  phase === 'downloading' || phase === 'verifying' || phase === 'installing' || phase === 'restarting';

export function resolveNativeAvailableUpdate(
  native: NativeUpdateCheckDto,
  fallbackCurrent: string,
  checkedAt: string,
  enriched?: { notes?: string; publishedAt?: string | null; url?: string },
): AvailableUpdateInfo & { status: 'update-available' } {
  const latest = native.latestVersion ?? fallbackCurrent;
  const url = enriched?.url || native.releaseUrl || `https://github.com/${VEXEL_GITHUB_REPO}/releases/tag/v${latest}`;
  return {
    status: 'update-available',
    current: native.currentVersion || fallbackCurrent,
    latest, url,
    notes: (enriched?.notes ?? native.notes ?? '').trim(),
    publishedAt: enriched?.publishedAt ?? native.publishedAt,
    checkedAt,
    canInstallInApp: Boolean(native.canInstallInApp),
    updaterNote: native.reason ?? null,
  };
}

export function shouldAutoPromptUpdate(
  outcome: SharedUpdateOutcome | null,
  skippedVersion: string | null,
  autoPromptedVersion: string | null,
): boolean {
  if (!outcome || outcome.status !== 'update-available') return false;
  if (skippedVersion && compareSemver(outcome.latest, skippedVersion) <= 0) return false;
  if (autoPromptedVersion === outcome.latest) return false;
  return true;
}

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  appVersion: VEXEL_FALLBACK_VERSION,
  tauriVersion: null,
  checking: false,
  outcome: null,
  skippedVersion: loadSkippedUpdateVersion(),
  splashActive: isTauriRuntime() && loadAutoBootMt5(),
  modalOpen: false,
  pendingAutoPrompt: false,
  autoPromptedVersion: null,
  installPhase: 'idle',
  downloadedBytes: 0,
  totalBytes: null,
  installError: null,

  initRuntimeVersions: async () => {
    const { appVersion, tauriVersion } = await getAppRuntimeVersions();
    set({ appVersion, tauriVersion });
    return appVersion;
  },

  setSplashActive: (active) => {
    const prev = get().splashActive;
    if (prev === active) return;
    const { outcome, skippedVersion, autoPromptedVersion } = get();
    const queuePrompt = !active && shouldAutoPromptUpdate(outcome, skippedVersion, autoPromptedVersion);
    set({ splashActive: active, pendingAutoPrompt: queuePrompt ? true : get().pendingAutoPrompt });
  },

  checkForUpdates: async (source = 'manual') => {
    if (get().checking) {
      return get().outcome ?? { status: 'no-releases', current: get().appVersion, checkedAt: nowClock() };
    }
    set({ checking: true });
    let current = get().appVersion;
    if (isTauriRuntime() && current === VEXEL_FALLBACK_VERSION && get().tauriVersion === null) {
      current = await get().initRuntimeVersions();
    }

    const checkedAt = nowClock();
    let resolved: SharedUpdateOutcome | null = null;
    let fallbackNote: string | null = null;

    if (isTauriRuntime()) {
      try {
        const native = await checkNativeAppUpdate();
        if (native?.status === 'update_available' && native.latestVersion) {
          let notes = (native.notes ?? '').trim();
          let publishedAt = native.publishedAt;
          let url = native.releaseUrl ?? `https://github.com/${VEXEL_GITHUB_REPO}/releases/tag/v${native.latestVersion}`;
          // Enrich changelog from GitHub Releases API if latest.json carried empty notes
          if (!notes) {
            const gh = await checkLatestGithubRelease(current).catch(() => null);
            if (gh?.status === 'update-available' && compareSemver(gh.latest, native.latestVersion) === 0) {
              notes = gh.notes;
              publishedAt = publishedAt ?? gh.publishedAt;
              url = gh.url || url;
            }
          }
          resolved = resolveNativeAvailableUpdate(native, current, checkedAt, { notes, publishedAt, url });
        } else if (native?.status === 'up_to_date') {
          resolved = {
            status: 'up-to-date',
            current: native.currentVersion || current,
            latest: native.latestVersion ?? current,
            checkedAt,
          };
        } else if (native?.status === 'unconfigured') {
          fallbackNote = native.reason ?? '1-click signed updater is not active in this build yet — download runs the in-place installer.';
        }
      } catch {
        fallbackNote = 'No signed latest.json manifest found on this release — download runs the in-place installer.';
      }
    }

    if (!resolved) {
      const gh = await checkLatestGithubRelease(current);
      resolved =
        gh.status === 'update-available'
          ? { ...gh, canInstallInApp: false, updaterNote: fallbackNote }
          : gh;
    }

    const { splashActive, skippedVersion, autoPromptedVersion } = get();
    const queueAuto =
      source === 'boot' &&
      !splashActive &&
      shouldAutoPromptUpdate(resolved, skippedVersion, autoPromptedVersion);

    set({
      checking: false,
      outcome: resolved,
      pendingAutoPrompt: queueAuto ? true : get().pendingAutoPrompt,
    });
    return resolved;
  },

  openModal: () => {
    const out = get().outcome;
    if (!out || out.status !== 'update-available') return;
    set({ modalOpen: true, pendingAutoPrompt: false, installError: null });
  },

  closeModal: () => {
    if (isBusyPhase(get().installPhase)) return;
    set({ modalOpen: false, pendingAutoPrompt: false });
  },

  flushAutoPrompt: () => {
    const { pendingAutoPrompt, splashActive, outcome, skippedVersion, autoPromptedVersion } = get();
    if (!pendingAutoPrompt || splashActive) return;
    if (!shouldAutoPromptUpdate(outcome, skippedVersion, autoPromptedVersion) || outcome?.status !== 'update-available') {
      set({ pendingAutoPrompt: false });
      return;
    }
    set({ modalOpen: true, pendingAutoPrompt: false, autoPromptedVersion: outcome.latest });
  },

  skipUpdateVersion: (version) => {
    if (isBusyPhase(get().installPhase)) return;
    const clean = version.trim().replace(/^v/i, '');
    saveSkippedUpdateVersion(clean);
    set({ skippedVersion: clean, modalOpen: false, pendingAutoPrompt: false });
  },

  clearSkipped: () => {
    clearSkippedUpdateVersion();
    set({ skippedVersion: null });
  },

  installUpdate: async () => {
    const { outcome, installPhase } = get();
    if (isBusyPhase(installPhase) || outcome?.status !== 'update-available' || !outcome.canInstallInApp) return;
    set({ installPhase: 'downloading', downloadedBytes: 0, totalBytes: null, installError: null });
    try {
      await installNativeAppUpdate((evt) => {
        set((prev) => ({
          installPhase: evt.phase,
          downloadedBytes: evt.phase === 'verifying' && evt.downloadedBytes === 0 ? prev.downloadedBytes : evt.downloadedBytes,
          totalBytes: evt.totalBytes ?? prev.totalBytes,
        }));
      });
    } catch (err) {
      set({ installPhase: 'error', installError: extractErrorMessage(err) });
    }
  },
}));
