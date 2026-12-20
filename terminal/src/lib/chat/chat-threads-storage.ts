import { loadStoredChatMessages, MAX_STORED_MESSAGES } from './chat-storage-utils';
import type { ChatMessage } from './chat.types';

const THREADS_STORAGE_KEY = 'vexel.ai.chat.threads.v1';
export const MAX_STORED_THREADS = 25;

export interface ChatThread {
  id: string;
  title: string;
  createdAtUtc: string;
  updatedAtUtc: string;
  symbol?: string;
  timeframe?: string;
  messages: ChatMessage[];
}

export interface PersistedThreadsState {
  activeThreadId: string | null;
  threads: ChatThread[];
}

function slimThreadMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.slice(-MAX_STORED_MESSAGES).map((m) => {
    const {
      imagePreviewUrl: _omit,
      thinking: _t,
      pausedMs: _p,
      questionPausedAtMs: _q,
      planFocus: _f,
      ...rest
    } = m;
    if (!rest.questions?.some((q) => q.status === 'pending')) return rest;
    return {
      ...rest,
      questions: rest.questions.map((q) => (q.status === 'pending' ? { ...q, status: 'skipped' } : q)),
    };
  });
}

export function deriveThreadTitle(messages: readonly ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
  if (!firstUser) return 'New chat';
  const clean = firstUser.content.replace(/\s+/g, ' ').trim();
  return clean.length > 56 ? `${clean.slice(0, 55).trimEnd()}…` : clean;
}

export function createThreadId(): string {
  return `thr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadChatThreadsState(): PersistedThreadsState {
  if (typeof window === 'undefined') return { activeThreadId: null, threads: [] };
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedThreadsState>;
      const threads = Array.isArray(parsed.threads)
        ? parsed.threads
            .filter((t): t is ChatThread => Boolean(t && typeof t.id === 'string' && Array.isArray(t.messages) && t.messages.length > 0))
            .slice(0, MAX_STORED_THREADS)
            .map((t) => ({
              ...t,
              title: typeof t.title === 'string' && t.title.trim() ? t.title.trim() : deriveThreadTitle(t.messages),
              messages: slimThreadMessages(t.messages),
            }))
        : [];
      const activeId =
        typeof parsed.activeThreadId === 'string' && threads.some((t) => t.id === parsed.activeThreadId)
          ? parsed.activeThreadId
          : null;
      return { activeThreadId: activeId, threads };
    }
  } catch { /* fall through to legacy migration */ }

  const legacy = loadStoredChatMessages();
  if (legacy.length === 0) return { activeThreadId: null, threads: [] };
  const first = legacy[0];
  const last = legacy[legacy.length - 1];
  const migrated: ChatThread = {
    id: createThreadId(),
    title: deriveThreadTitle(legacy),
    createdAtUtc: first.tsUtc || new Date().toISOString(),
    updatedAtUtc: last.tsUtc || new Date().toISOString(),
    symbol: last.symbol,
    timeframe: last.timeframe,
    messages: slimThreadMessages(legacy),
  };
  const next: PersistedThreadsState = { activeThreadId: migrated.id, threads: [migrated] };
  saveChatThreadsState(next);
  return next;
}

export function saveChatThreadsState(state: PersistedThreadsState): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PersistedThreadsState = {
      activeThreadId: state.activeThreadId,
      threads: state.threads
        .filter((t) => t.messages.length > 0)
        .slice(0, MAX_STORED_THREADS)
        .map((t) => ({ ...t, messages: slimThreadMessages(t.messages) })),
    };
    window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(payload));
  } catch { /* quota */ }
}

/** Inserts or updates a thread at the top of the list and caps total retained sessions. */
export function upsertChatThread(
  threads: readonly ChatThread[],
  threadId: string,
  messages: readonly ChatMessage[],
  symbol?: string,
  timeframe?: string,
  nowIso = new Date().toISOString(),
): ChatThread[] {
  if (messages.length === 0) return [...threads];
  const existing = threads.find((t) => t.id === threadId);
  const updated: ChatThread = {
    id: threadId,
    title: existing?.title && existing.title !== 'New chat' ? existing.title : deriveThreadTitle(messages),
    createdAtUtc: existing?.createdAtUtc ?? nowIso,
    updatedAtUtc: nowIso,
    symbol: symbol ?? existing?.symbol ?? messages[messages.length - 1]?.symbol,
    timeframe: timeframe ?? existing?.timeframe ?? messages[messages.length - 1]?.timeframe,
    messages: [...messages],
  };
  return [updated, ...threads.filter((t) => t.id !== threadId)].slice(0, MAX_STORED_THREADS);
}

export function formatThreadRelativeTime(isoUtc: string, nowMs = Date.now()): string {
  const ts = Date.parse(isoUtc);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
