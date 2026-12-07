import { create } from 'zustand';
import { BLANK_SCRIPT_CODE, SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import type { SavedScript, ScriptEvalError, ScriptInputDef, ScriptInputValue } from '@/lib/script/script.types';

const STORAGE_KEY = 'vexel.scripts.v1';

export interface ScriptDiagnostic {
  ok: boolean;
  title: string;
  shortTitle: string;
  overlay: boolean;
  isStrategy?: boolean;
  signalCount?: number;
  durationMs: number;
  plotCount: number;
  inputs: ScriptInputDef[];
  error: ScriptEvalError | null;
}

function makeId(): string {
  return `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function defaultScripts(): SavedScript[] {
  const now = Date.now();
  return [
    { id: 'starter-ema-cloud', name: SCRIPT_TEMPLATES[0].name, code: SCRIPT_TEMPLATES[0].code, enabled: false, overlay: true, inputOverrides: {}, updatedAt: now },
    { id: 'starter-rsi', name: SCRIPT_TEMPLATES[3].name, code: SCRIPT_TEMPLATES[3].code, enabled: false, overlay: false, inputOverrides: {}, updatedAt: now - 1000 },
  ];
}

function readStored(): { scripts: SavedScript[]; activeId: string } {
  const fallback = defaultScripts();
  if (typeof window === 'undefined') return { scripts: fallback, activeId: fallback[0].id };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { scripts: fallback, activeId: fallback[0].id };
    const parsed = JSON.parse(raw) as { scripts?: SavedScript[]; activeId?: string };
    const list = Array.isArray(parsed.scripts) && parsed.scripts.length > 0 ? parsed.scripts : fallback;
    const activeId = parsed.activeId && list.some((s) => s.id === parsed.activeId) ? parsed.activeId : list[0].id;
    return { scripts: list, activeId };
  } catch {
    return { scripts: fallback, activeId: fallback[0].id };
  }
}

function writeStored(scripts: SavedScript[], activeId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, scripts, activeId }));
  } catch {
    // Ignore storage quota errors
  }
}

interface ScriptStore {
  scripts: SavedScript[];
  activeId: string;
  draftCode: string;
  revision: number;
  openInputsSeq: number;
  diagnostics: Record<string, ScriptDiagnostic>;
  selectScript: (id: string) => void;
  requestOpenInputs: (id: string) => void;
  clearOpenInputs: () => void;
  updateDraft: (code: string) => void;
  saveScript: (enableOnChart?: boolean) => void;
  toggleScriptEnabled: (id: string) => void;
  createBlankScript: () => void;
  createFromTemplate: (templateId: string, enableOnChart?: boolean) => void;
  importScript: (name: string, code: string) => void;
  duplicateScript: (id: string) => void;
  renameScript: (id: string, name: string) => void;
  deleteScript: (id: string) => void;
  setInputOverride: (scriptId: string, inputId: string, value: ScriptInputValue) => void;
  resetInputOverrides: (scriptId: string) => void;
  setDiagnostic: (scriptId: string, diag: ScriptDiagnostic) => void;
}

const initial = readStored();
const initialDraft = initial.scripts.find((s) => s.id === initial.activeId)?.code ?? BLANK_SCRIPT_CODE;

export const useScriptStore = create<ScriptStore>((set, get) => ({
  scripts: initial.scripts,
  activeId: initial.activeId,
  draftCode: initialDraft,
  revision: 1,
  openInputsSeq: 0,
  diagnostics: {},

  selectScript: (id) => {
    const target = get().scripts.find((s) => s.id === id);
    if (!target) return;
    set({ activeId: id, draftCode: target.code });
    writeStored(get().scripts, id);
  },

  requestOpenInputs: (id) => {
    const target = get().scripts.find((s) => s.id === id);
    if (!target) return;
    set((s) => ({ activeId: id, draftCode: target.code, openInputsSeq: s.openInputsSeq + 1 }));
    writeStored(get().scripts, id);
  },

  clearOpenInputs: () => set({ openInputsSeq: 0 }),

  updateDraft: (draftCode) => set({ draftCode }),

  saveScript: (enableOnChart) => {
    const { scripts, activeId, draftCode, revision } = get();
    const next = scripts.map((s) =>
      s.id === activeId
        ? { ...s, code: draftCode, enabled: enableOnChart !== undefined ? enableOnChart : s.enabled, updatedAt: Date.now() }
        : s,
    );
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },

  toggleScriptEnabled: (id) => {
    const { scripts, activeId, revision } = get();
    const next = scripts.map((s) => (s.id === id ? { ...s, enabled: !s.enabled, updatedAt: Date.now() } : s));
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },

  createBlankScript: () => {
    const { scripts, revision } = get();
    const item: SavedScript = {
      id: makeId(),
      name: `Script ${scripts.length + 1}`,
      code: BLANK_SCRIPT_CODE,
      enabled: false,
      overlay: true,
      inputOverrides: {},
      updatedAt: Date.now(),
    };
    const next = [item, ...scripts];
    set({ scripts: next, activeId: item.id, draftCode: item.code, revision: revision + 1 });
    writeStored(next, item.id);
  },

  createFromTemplate: (templateId, enableOnChart = false) => {
    const tpl = SCRIPT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const { scripts, revision } = get();
    const item: SavedScript = {
      id: makeId(),
      name: tpl.name,
      code: tpl.code,
      enabled: enableOnChart,
      overlay: tpl.overlay,
      inputOverrides: {},
      updatedAt: Date.now(),
    };
    const next = [item, ...scripts];
    set({ scripts: next, activeId: item.id, draftCode: item.code, revision: revision + 1 });
    writeStored(next, item.id);
  },

  importScript: (name, code) => {
    const { scripts, revision } = get();
    const cleanName = name.replace(/\.(pine|txt|vs)$/i, '').trim() || `Imported ${scripts.length + 1}`;
    const item: SavedScript = {
      id: makeId(),
      name: cleanName,
      code,
      enabled: true,
      overlay: /overlay\s*=\s*true/i.test(code),
      inputOverrides: {},
      updatedAt: Date.now(),
    };
    const next = [item, ...scripts];
    set({ scripts: next, activeId: item.id, draftCode: item.code, revision: revision + 1 });
    writeStored(next, item.id);
  },

  duplicateScript: (id) => {
    const { scripts, revision } = get();
    const src = scripts.find((s) => s.id === id);
    if (!src) return;
    const copy: SavedScript = {
      ...src,
      id: makeId(),
      name: `${src.name} (copy)`,
      enabled: false,
      inputOverrides: { ...src.inputOverrides },
      updatedAt: Date.now(),
    };
    const next = [copy, ...scripts];
    set({ scripts: next, activeId: copy.id, draftCode: copy.code, revision: revision + 1 });
    writeStored(next, copy.id);
  },

  renameScript: (id, rawName) => {
    const name = rawName.trim();
    if (!name) return;
    const { scripts, activeId } = get();
    const next = scripts.map((s) => (s.id === id ? { ...s, name, updatedAt: Date.now() } : s));
    set({ scripts: next });
    writeStored(next, activeId);
  },

  deleteScript: (id) => {
    const { scripts, activeId, revision, diagnostics } = get();
    const filtered = scripts.filter((s) => s.id !== id);
    const next = filtered.length > 0 ? filtered : defaultScripts();
    const nextActive = activeId === id ? next[0].id : activeId;
    const nextDraft = next.find((s) => s.id === nextActive)?.code ?? BLANK_SCRIPT_CODE;
    const nextDiag = { ...diagnostics };
    delete nextDiag[id];
    set({ scripts: next, activeId: nextActive, draftCode: nextDraft, diagnostics: nextDiag, revision: revision + 1 });
    writeStored(next, nextActive);
  },

  setInputOverride: (scriptId, inputId, value) => {
    const { scripts, activeId, revision } = get();
    const next = scripts.map((s) =>
      s.id === scriptId ? { ...s, inputOverrides: { ...s.inputOverrides, [inputId]: value }, updatedAt: Date.now() } : s,
    );
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },

  resetInputOverrides: (scriptId) => {
    const { scripts, activeId, revision } = get();
    const next = scripts.map((s) => (s.id === scriptId ? { ...s, inputOverrides: {}, updatedAt: Date.now() } : s));
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },

  setDiagnostic: (scriptId, diag) => {
    const { scripts, activeId, diagnostics } = get();
    const prev = scripts.find((s) => s.id === scriptId);
    let nextScripts = scripts;
    if (prev && diag.ok && prev.overlay !== diag.overlay) {
      nextScripts = scripts.map((s) => (s.id === scriptId ? { ...s, overlay: diag.overlay } : s));
      writeStored(nextScripts, activeId);
    }
    set({ scripts: nextScripts, diagnostics: { ...diagnostics, [scriptId]: diag } });
  },
}));
