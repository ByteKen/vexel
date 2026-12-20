import type { AiProviderId, ChatMessage } from './chat.types';

const HISTORY_STORAGE_KEY = 'vexel.ai.chat.history.v1';
const CUSTOM_MODELS_STORAGE_KEY = 'vexel.ai.custom_models.v1';
export const MAX_STORED_MESSAGES = 40;
export const MAX_CONTEXT_TURNS = 16;
export const MAX_CUSTOM_MODELS_PER_PROVIDER = 16;

export type SavedCustomModelsMap = Partial<Record<AiProviderId, string[]>>;

export function loadSavedCustomModels(): SavedCustomModelsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_MODELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: SavedCustomModelsMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        const clean = v
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, MAX_CUSTOM_MODELS_PER_PROVIDER);
        if (clean.length > 0) out[k as AiProviderId] = clean;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveSavedCustomModels(map: SavedCustomModelsMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_MODELS_STORAGE_KEY, JSON.stringify(map));
  } catch { /* quota */ }
}

export function recordVerifiedCustomModel(
  current: SavedCustomModelsMap,
  provider: AiProviderId,
  rawModel: string,
  builtInModels: readonly string[],
): SavedCustomModelsMap {
  const model = rawModel.trim();
  if (!model || builtInModels.includes(model)) return current;
  const prev = current[provider] ?? [];
  if (prev[0] === model) return current;
  const nextList = [model, ...prev.filter((m) => m !== model)].slice(0, MAX_CUSTOM_MODELS_PER_PROVIDER);
  const next: SavedCustomModelsMap = { ...current, [provider]: nextList };
  saveSavedCustomModels(next);
  return next;
}

export function removeSavedCustomModel(
  current: SavedCustomModelsMap,
  provider: AiProviderId,
  rawModel: string,
): SavedCustomModelsMap {
  const prev = current[provider] ?? [];
  const nextList = prev.filter((m) => m !== rawModel);
  if (nextList.length === prev.length) return current;
  const next: SavedCustomModelsMap = { ...current };
  if (nextList.length > 0) next[provider] = nextList;
  else delete next[provider];
  saveSavedCustomModels(next);
  return next;
}

/** Loads persisted messages and converts any stale pending Q&A cards to skipped. */
export function loadStoredChatMessages(): ChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed.slice(-MAX_STORED_MESSAGES) as ChatMessage[]).map((m) =>
      m.questions?.some((q) => q.status === 'pending')
        ? { ...m, questions: m.questions.map((q) => (q.status === 'pending' ? { ...q, status: 'skipped' } : q)) }
        : m,
    );
  } catch {
    return [];
  }
}

export function saveStoredChatMessages(messages: ChatMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    const slim = messages
      .slice(-MAX_STORED_MESSAGES)
      .map(({ imagePreviewUrl: _omit, thinking: _t, pausedMs: _p, questionPausedAtMs: _q, planFocus: _f, ...rest }) => rest);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(slim));
  } catch { /* quota */ }
}
