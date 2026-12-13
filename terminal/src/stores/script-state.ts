import { create } from 'zustand';
import { BLANK_SCRIPT_CODE, SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import type { SavedScript, ScriptEvalError, ScriptInputDef, ScriptInputValue } from '@/lib/script/script.types';

const STORAGE_KEY = 'vexel.scripts.v1';

export interface ScriptPlotMeta {
  id: string; title: string; color: string; linewidth: number; visible: boolean; lastValue: number | null;
}

export interface ScriptDiagnostic {
  ok: boolean; title: string; shortTitle: string; overlay: boolean; isStrategy?: boolean;
  signalCount?: number; durationMs: number; plotCount: number; plotMeta?: ScriptPlotMeta[];
  inputs: ScriptInputDef[]; error: ScriptEvalError | null;
}

function makeId(): string { return `scr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`; }

function buildBuiltinScripts(): SavedScript[] {
  return SCRIPT_TEMPLATES.map((tpl) => ({
    id: `builtin:${tpl.id}`, name: tpl.name, code: tpl.code,
    enabled: false, overlay: tpl.overlay, builtin: true, inputOverrides: {}, updatedAt: 0,
  }));
}

function isLegacyUntouchedStarter(s: SavedScript): boolean {
  if (s.enabled) return false;
  if (s.id === 'starter-ema-cloud' && s.code === SCRIPT_TEMPLATES[0].code) return true;
  if (s.id === 'starter-rsi' && s.code === SCRIPT_TEMPLATES[3].code) return true;
  return false;
}

function readStored(): { scripts: SavedScript[]; activeId: string } {
  const builtins = buildBuiltinScripts();
  if (typeof window === 'undefined') return { scripts: builtins, activeId: builtins[0].id };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { scripts: builtins, activeId: builtins[0].id };
    const parsed = JSON.parse(raw) as { scripts?: SavedScript[]; activeId?: string };
    const saved = Array.isArray(parsed.scripts) ? parsed.scripts : [];
    const savedById = new Map(saved.map((s) => [s.id, s]));
    const mergedBuiltins = builtins.map((b) => {
      const prev = savedById.get(b.id);
      return prev
        ? { ...b, enabled: Boolean(prev.enabled), inputOverrides: prev.inputOverrides ?? {}, updatedAt: prev.updatedAt ?? 0 }
        : b;
    });
    const custom = saved
      .filter((s) => !s.builtin && !s.id.startsWith('builtin:') && !isLegacyUntouchedStarter(s))
      .map((s) => ({ ...s, builtin: false }));
    const list = [...custom, ...mergedBuiltins];
    const activeId = parsed.activeId && list.some((s) => s.id === parsed.activeId) ? parsed.activeId : list[0].id;
    return { scripts: list, activeId };
  } catch {
    return { scripts: builtins, activeId: builtins[0].id };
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
  saveScript: (enableOnChart?: boolean, resolvedTitle?: string) => void;
  toggleScriptEnabled: (id: string) => void;
  setScriptEnabled: (id: string, enabled: boolean) => void;
  createBlankScript: () => void;
  importScript: (name: string, code: string) => void;
  duplicateScript: (id: string) => void;
  renameScript: (id: string, name: string) => void;
  deleteScript: (id: string) => void;
  setInputOverride: (scriptId: string, inputId: string, value: ScriptInputValue) => void;
  setInputOverridesBatch: (scriptId: string, overrides: Record<string, ScriptInputValue>) => void;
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
  saveScript: (enableOnChart, resolvedTitle) => {
    const { scripts, activeId, draftCode, revision } = get();
    const cur = scripts.find((s) => s.id === activeId);
    if (cur?.builtin && draftCode !== cur.code) {
      const customName = resolvedTitle && resolvedTitle !== 'Untitled Script' && resolvedTitle !== cur.name ? resolvedTitle : `${cur.name} (custom)`;
      const copy: SavedScript = {
        id: makeId(), name: customName, code: draftCode, enabled: enableOnChart ?? true,
        overlay: /overlay\s*=\s*true/i.test(draftCode), builtin: false, inputOverrides: { ...cur.inputOverrides }, updatedAt: Date.now(),
      };
      const next = [copy, ...scripts];
      set({ scripts: next, activeId: copy.id, draftCode: copy.code, revision: revision + 1 });
      writeStored(next, copy.id);
      return;
    }
    const next = scripts.map((s) => (s.id === activeId ? { ...s, code: s.builtin ? s.code : draftCode, enabled: enableOnChart !== undefined ? enableOnChart : s.enabled, updatedAt: Date.now() } : s));
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },
  toggleScriptEnabled: (id) => {
    const { scripts, activeId, revision } = get();
    const next = scripts.map((s) => (s.id === id ? { ...s, enabled: !s.enabled, updatedAt: Date.now() } : s));
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },
  setScriptEnabled: (id, enabled) => {
    const { scripts, activeId, revision } = get();
    const cur = scripts.find((s) => s.id === id);
    if (!cur || cur.enabled === enabled) return;
    const next = scripts.map((s) => (s.id === id ? { ...s, enabled, updatedAt: Date.now() } : s));
    set({ scripts: next, revision: revision + 1 });
    writeStored(next, activeId);
  },

  createBlankScript: () => {
    const { scripts, revision } = get();
    const customCount = scripts.filter((s) => !s.builtin).length;
    const item: SavedScript = { id: makeId(), name: `Script ${customCount + 1}`, code: BLANK_SCRIPT_CODE, enabled: false, overlay: true, builtin: false, inputOverrides: {}, updatedAt: Date.now() };
    const next = [item, ...scripts];
    set({ scripts: next, activeId: item.id, draftCode: item.code, revision: revision + 1 });
    writeStored(next, item.id);
  },

  importScript: (name, code) => {
    const { scripts, revision } = get();
    const cleanName = name.replace(/\.(pine|txt|vs)$/i, '').trim() || `Imported ${scripts.filter((s) => !s.builtin).length + 1}`;
    const item: SavedScript = {
      id: makeId(), name: cleanName, code, enabled: true, overlay: /overlay\s*=\s*true/i.test(code),
      builtin: false, inputOverrides: {}, updatedAt: Date.now(),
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
      ...src, id: makeId(), name: `${src.name} (copy)`, enabled: false, builtin: false,
      inputOverrides: { ...src.inputOverrides }, updatedAt: Date.now(),
    };
    const next = [copy, ...scripts];
    set({ scripts: next, activeId: copy.id, draftCode: copy.code, revision: revision + 1 });
    writeStored(next, copy.id);
  },

  renameScript: (id, rawName) => {
    const name = rawName.trim();
    if (!name) return;
    const { scripts, activeId } = get();
    if (scripts.find((s) => s.id === id)?.builtin) return;
    const next = scripts.map((s) => (s.id === id ? { ...s, name, updatedAt: Date.now() } : s));
    set({ scripts: next });
    writeStored(next, activeId);
  },

  deleteScript: (id) => {
    const { scripts, activeId, revision, diagnostics } = get();
    if (scripts.find((s) => s.id === id)?.builtin) return;
    const filtered = scripts.filter((s) => s.id !== id);
    const next = filtered.length > 0 ? filtered : buildBuiltinScripts();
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

  setInputOverridesBatch: (scriptId, overrides) => {
    const { scripts, activeId, revision } = get();
    const next = scripts.map((s) => (s.id === scriptId ? { ...s, inputOverrides: { ...overrides }, updatedAt: Date.now() } : s));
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
