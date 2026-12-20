import { create } from 'zustand';
import type { SymbolCode } from '@/lib/market/market.types';
import type { ObjectTreeFolder } from './object-tree-utils';

export type ObjectTreeSubTab = 'tree' | 'data';

const STORAGE_KEY = 'vexel.object-tree.v1';

interface PersistedObjectTree {
  subTab?: ObjectTreeSubTab;
  folders?: ObjectTreeFolder[];
}

function readStored(): { subTab: ObjectTreeSubTab; folders: ObjectTreeFolder[] } {
  if (typeof window === 'undefined') return { subTab: 'tree', folders: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { subTab: 'tree', folders: [] };
    const parsed = JSON.parse(raw) as PersistedObjectTree;
    const subTab: ObjectTreeSubTab = parsed.subTab === 'data' ? 'data' : 'tree';
    const folders = Array.isArray(parsed.folders)
      ? parsed.folders.filter((f) => f && typeof f.id === 'string' && typeof f.symbol === 'string' && typeof f.name === 'string')
      : [];
    return { subTab, folders };
  } catch {
    return { subTab: 'tree', folders: [] };
  }
}

function writeStored(subTab: ObjectTreeSubTab, folders: ObjectTreeFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ subTab, folders }));
  } catch {
    // Ignore storage quota errors
  }
}

interface ObjectTreeStore {
  subTab: ObjectTreeSubTab;
  folders: ObjectTreeFolder[];
  multiSelectedIds: string[];

  setSubTab: (tab: ObjectTreeSubTab) => void;
  createFolder: (symbol: SymbolCode, name?: string) => ObjectTreeFolder;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
  toggleFolderCollapsed: (folderId: string) => void;
  setAllFoldersCollapsed: (symbol: SymbolCode, collapsed: boolean) => void;
  updateFolderFlags: (folderId: string, patch: Partial<Pick<ObjectTreeFolder, 'hidden' | 'locked'>>) => void;
  toggleMultiSelect: (drawingId: string) => void;
  setMultiSelectedIds: (ids: string[]) => void;
  clearMultiSelection: () => void;
}

const initial = readStored();

export const useObjectTreeStore = create<ObjectTreeStore>((set, get) => ({
  subTab: initial.subTab,
  folders: initial.folders,
  multiSelectedIds: [],

  setSubTab: (subTab) => {
    set({ subTab });
    writeStored(subTab, get().folders);
  },

  createFolder: (symbol, rawName) => {
    const existingCount = get().folders.filter((f) => f.symbol === symbol).length;
    const name = rawName?.trim() || `Group ${existingCount + 1}`;
    const folder: ObjectTreeFolder = {
      id: `grp-${Date.now().toString(36)}-${Math.floor(Math.random() * 999)}`,
      symbol,
      name,
      collapsed: false,
      hidden: false,
      locked: false,
    };
    const folders = [folder, ...get().folders];
    set({ folders });
    writeStored(get().subTab, folders);
    return folder;
  },

  renameFolder: (folderId, rawName) => {
    const name = rawName.trim();
    if (!name) return;
    const folders = get().folders.map((f) => (f.id === folderId ? { ...f, name } : f));
    set({ folders });
    writeStored(get().subTab, folders);
  },

  deleteFolder: (folderId) => {
    const folders = get().folders.filter((f) => f.id !== folderId);
    set({ folders });
    writeStored(get().subTab, folders);
  },

  toggleFolderCollapsed: (folderId) => {
    const folders = get().folders.map((f) => (f.id === folderId ? { ...f, collapsed: !f.collapsed } : f));
    set({ folders });
    writeStored(get().subTab, folders);
  },

  setAllFoldersCollapsed: (symbol, collapsed) => {
    const folders = get().folders.map((f) => (f.symbol === symbol ? { ...f, collapsed } : f));
    set({ folders });
    writeStored(get().subTab, folders);
  },

  updateFolderFlags: (folderId, patch) => {
    const folders = get().folders.map((f) => (f.id === folderId ? { ...f, ...patch } : f));
    set({ folders });
    writeStored(get().subTab, folders);
  },

  toggleMultiSelect: (drawingId) =>
    set((s) => ({
      multiSelectedIds: s.multiSelectedIds.includes(drawingId)
        ? s.multiSelectedIds.filter((id) => id !== drawingId)
        : [...s.multiSelectedIds, drawingId],
    })),

  setMultiSelectedIds: (multiSelectedIds) => set({ multiSelectedIds }),
  clearMultiSelection: () => set({ multiSelectedIds: [] }),
}));
