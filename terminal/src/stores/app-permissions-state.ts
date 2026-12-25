import { create } from 'zustand';

export type AppPermissionKind = 'file_export' | 'microphone';
export type AppPermissionGrant = 'ask' | 'allow';

export interface PendingPermissionPrompt {
  kind: AppPermissionKind;
  detail: string | null;
  resolve: (allowed: boolean) => void;
}

const STORAGE_KEY = 'tavi.permissions.v1';

type PermissionMap = Record<AppPermissionKind, AppPermissionGrant>;

const DEFAULT_GRANTS: PermissionMap = {
  file_export: 'ask',
  microphone: 'ask',
};

function loadGrants(): PermissionMap {
  if (typeof window === 'undefined') return { ...DEFAULT_GRANTS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GRANTS };
    const parsed = JSON.parse(raw) as Partial<Record<AppPermissionKind, unknown>>;
    return {
      file_export: parsed.file_export === 'allow' ? 'allow' : 'ask',
      microphone: parsed.microphone === 'allow' ? 'allow' : 'ask',
    };
  } catch {
    return { ...DEFAULT_GRANTS };
  }
}

function saveGrants(grants: PermissionMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(grants));
  } catch {
    // Ignore storage quota errors
  }
}

interface AppPermissionsStore {
  grants: PermissionMap;
  pending: PendingPermissionPrompt | null;
  isAllowed: (kind: AppPermissionKind) => boolean;
  setPermission: (kind: AppPermissionKind, grant: AppPermissionGrant) => void;
  requestPermission: (kind: AppPermissionKind, detail?: string) => Promise<boolean>;
  respond: (allowed: boolean, remember: boolean) => void;
  resetAll: () => void;
}

export const useAppPermissionsStore = create<AppPermissionsStore>((set, get) => ({
  grants: loadGrants(),
  pending: null,

  isAllowed: (kind) => get().grants[kind] === 'allow',

  setPermission: (kind, grant) => {
    const next: PermissionMap = { ...get().grants, [kind]: grant };
    saveGrants(next);
    set({ grants: next });
  },

  requestPermission: (kind, detail) => {
    if (get().grants[kind] === 'allow') return Promise.resolve(true);
    const existing = get().pending;
    if (existing) {
      existing.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      set({
        pending: {
          kind,
          detail: detail?.trim() ? detail.trim() : null,
          resolve,
        },
      });
    });
  },

  respond: (allowed, remember) => {
    const current = get().pending;
    if (!current) return;
    if (allowed && remember) {
      const next: PermissionMap = { ...get().grants, [current.kind]: 'allow' };
      saveGrants(next);
      set({ grants: next, pending: null });
    } else {
      set({ pending: null });
    }
    current.resolve(allowed);
  },

  resetAll: () => {
    const existing = get().pending;
    if (existing) existing.resolve(false);
    const fresh = { ...DEFAULT_GRANTS };
    saveGrants(fresh);
    set({ grants: fresh, pending: null });
  },
}));
