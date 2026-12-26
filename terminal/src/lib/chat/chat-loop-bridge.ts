import type { ChatMessage, ChatToolTrace } from './chat.types';

export type LoopActivityToolName = 'loop_prepare' | 'loop_design' | 'loop_backtest';

export interface LoopActivityStepPatch {
  callId: string;
  name: LoopActivityToolName;
  summary: string;
  status: 'running' | 'done' | 'error';
  durationMs?: number;
  focus?: string;
}

export interface LoopChatFinishOptions {
  content: string;
  elapsedMs: number;
  stopped?: boolean;
  error?: string | null;
}

/** Inserts or updates a live Backtest Loop activity step inside an active assistant ChatMessage. */
export function upsertLoopToolStepInMessages(
  messages: readonly ChatMessage[],
  requestId: string,
  patch: LoopActivityStepPatch,
  now = Date.now(),
): ChatMessage[] {
  let changed = false;
  const next = messages.map((m) => {
    if (m.id !== requestId) return m;
    changed = true;
    const prev = m.tools ?? [];
    const idx = prev.findIndex((t) => t.callId === patch.callId);
    let tools: ChatToolTrace[];
    if (idx >= 0) {
      const existing = prev[idx];
      const durationMs = patch.status === 'running'
        ? existing.durationMs
        : patch.durationMs ?? (existing.startedAtMs ? Math.max(1, now - existing.startedAtMs) : undefined);
      tools = prev.map((t, i) =>
        i === idx
          ? { ...t, name: patch.name, summary: patch.summary, status: patch.status, durationMs }
          : t,
      );
    } else {
      tools = [
        ...prev,
        {
          callId: patch.callId,
          name: patch.name,
          summary: patch.summary,
          status: patch.status,
          startedAtMs: now,
          durationMs: patch.durationMs,
        },
      ];
    }
    return {
      ...m,
      content: patch.name === 'loop_prepare' ? '' : m.content,
      startedAtMs: m.startedAtMs ?? now,
      planSteps: undefined,
      planFocus: patch.focus ?? patch.summary,
      tools,
    };
  });
  return changed ? next : (messages as ChatMessage[]);
}

/** Completes the assistant ChatMessage that hosted a live Backtest Loop run. */
export function finalizeLoopMessageInMessages(
  messages: readonly ChatMessage[],
  requestId: string,
  opts: LoopChatFinishOptions,
  now = Date.now(),
): ChatMessage[] {
  let changed = false;
  const next = messages.map((m) => {
    if (m.id !== requestId) return m;
    changed = true;
    const tools = (m.tools ?? []).map((t) => {
      if (t.status !== 'running') return t;
      const durationMs = t.startedAtMs ? Math.max(1, now - t.startedAtMs) : undefined;
      return {
        ...t,
        status: (opts.error ? 'error' : 'done') as 'done' | 'error',
        summary: opts.stopped ? `${t.summary} (stopped)` : t.summary,
        durationMs,
      };
    });
    const totalPaused = (m.pausedMs ?? 0) + (m.questionPausedAtMs ? Math.max(0, now - m.questionPausedAtMs) : 0);
    const computedMs = m.startedAtMs ? Math.max(100, now - m.startedAtMs - totalPaused) : undefined;
    return {
      ...m,
      tools,
      planSteps: undefined,
      planFocus: undefined,
      pausedMs: undefined,
      questionPausedAtMs: undefined,
      thinkingMs: computedMs ?? Math.max(100, opts.elapsedMs),
      content: opts.content,
      error: opts.error ?? undefined,
    };
  });
  return changed ? next : (messages as ChatMessage[]);
}
