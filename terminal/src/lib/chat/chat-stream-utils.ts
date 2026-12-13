import type { AiProviderId, ChatMessage, ChatStreamEvent } from './chat.types';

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

export function loadStoredChatMessages(): ChatMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_STORED_MESSAGES) : [];
  } catch {
    return [];
  }
}

export function saveStoredChatMessages(messages: ChatMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    const slim = messages.slice(-MAX_STORED_MESSAGES).map(({ imagePreviewUrl: _omit, ...rest }) => rest);
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(slim));
  } catch { /* quota */ }
}

export function describeChatActivity(msg: ChatMessage | undefined): string {
  if (!msg) return 'Thinking…';
  const running = [...(msg.tools ?? [])].reverse().find((t) => t.status === 'running');
  if (running) {
    switch (running.name) {
      case 'search_web':
        return running.summary ? `Searching "${running.summary}"…` : 'Searching web…';
      case 'fetch_webpage':
        return running.summary ? `Reading ${running.summary}…` : 'Reading webpage…';
      case 'get_market_context':
        return running.summary ? `Loading ${running.summary} context…` : 'Loading market context…';
      case 'get_pinned_drawings':
        return 'Checking pinned drawings…';
      case 'capture_chart_snapshot':
        return 'Capturing chart snapshot…';
      case 'propose_ghost_setup':
        return 'Preparing Ghost Setup…';
      default:
        return `Running ${running.name}…`;
    }
  }
  return msg.content.trim().length > 0 ? 'Analyzing & writing…' : 'Thinking…';
}

export function extractChatError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return 'AI request failed.';
}

export function applyChatStreamEvent(
  messages: readonly ChatMessage[],
  ev: ChatStreamEvent,
): { messages: ChatMessage[]; finished: boolean; error: string | null } {
  if (ev.kind === 'delta' && ev.text) {
    return {
      messages: messages.map((m) => (m.id === ev.requestId ? { ...m, content: m.content + ev.text } : m)),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'tool_start' && ev.callId && ev.name) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const prev = m.tools ?? [];
        return {
          ...m,
          tools: [...prev, { callId: ev.callId!, name: ev.name!, summary: ev.summary ?? '', status: 'running' }],
        };
      }),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'tool_end' && ev.callId) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const tools = (m.tools ?? []).map((t) =>
          t.callId === ev.callId ? { ...t, status: (ev.ok ? 'done' : 'error') as 'done' | 'error' } : t,
        );
        return { ...m, tools };
      }),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'done' || ev.kind === 'cancelled') {
    return {
      messages: messages.map((m) =>
        m.id === ev.requestId && ev.kind === 'cancelled' && !m.content.trim()
          ? { ...m, content: '_Generation stopped._' }
          : m,
      ),
      finished: true,
      error: null,
    };
  }

  if (ev.kind === 'error') {
    const msg = ev.message || 'AI provider returned an error.';
    return {
      messages: messages.map((m) => (m.id === ev.requestId ? { ...m, error: msg } : m)),
      finished: true,
      error: msg,
    };
  }

  return { messages: [...messages], finished: false, error: null };
}
