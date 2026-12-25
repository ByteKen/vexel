import { advancePlanOnCodeFence, advancePlanOnQuestionResolved } from './chat-plan-progress';
import type { ChatMessage, ChatQuestionRecord, ChatStreamEvent } from './chat.types';

export { describeChatActivity, formatToolPillLabel } from './chat-tool-labels';
export {
  loadSavedCustomModels, loadStoredChatMessages, MAX_CONTEXT_TURNS, MAX_CUSTOM_MODELS_PER_PROVIDER,
  MAX_STORED_MESSAGES, recordVerifiedCustomModel, removeSavedCustomModel, saveSavedCustomModels, saveStoredChatMessages,
} from './chat-storage-utils';
export type { SavedCustomModelsMap } from './chat-storage-utils';

export function extractChatError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return 'AI request failed.';
}

function skipPendingQuestions(questions: ChatQuestionRecord[] | undefined): ChatQuestionRecord[] | undefined {
  if (!questions?.some((q) => q.status === 'pending')) return questions;
  return questions.map((q) => (q.status === 'pending' ? { ...q, status: 'skipped' } : q));
}

/** Marks earlier pending AI chart-plan cards for `symbol` as cleared when a replacement plan arrives. */
export function supersedePendingChartPlansInMessages(
  messages: readonly ChatMessage[],
  symbol: string,
  keepPlanId?: string,
): ChatMessage[] {
  const sym = symbol.trim().toUpperCase();
  let changed = false;
  const next = messages.map((m) => {
    if (!m.chartPlans?.some((p) => p.status === 'pending' && p.plan.id !== keepPlanId && p.plan.symbol.toUpperCase() === sym)) {
      return m;
    }
    changed = true;
    return {
      ...m,
      chartPlans: m.chartPlans.map((p) =>
        p.status === 'pending' && p.plan.id !== keepPlanId && p.plan.symbol.toUpperCase() === sym
          ? { ...p, status: 'cleared' as const }
          : p,
      ),
    };
  });
  return changed ? next : (messages as ChatMessage[]);
}

export function applyChatStreamEvent(
  messages: readonly ChatMessage[],
  ev: ChatStreamEvent,
): { messages: ChatMessage[]; finished: boolean; error: string | null } {
  const now = Date.now();
  if (ev.kind === 'thinking') {
    const target = messages.find((m) => m.id === ev.requestId);
    if (!target || (target.hadThinking && target.startedAtMs !== undefined)) {
      return { messages: messages as ChatMessage[], finished: false, error: null };
    }
    return {
      messages: messages.map((m) =>
        m.id === ev.requestId ? { ...m, startedAtMs: m.startedAtMs ?? now, hadThinking: true } : m,
      ),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'delta' && ev.text) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const thinkingMs =
          m.thinkingMs === undefined && m.startedAtMs && (m.hadThinking || m.thinking || (m.tools?.length ?? 0) > 0)
            ? Math.max(100, now - m.startedAtMs)
            : m.thinkingMs;
        const nextContent = m.content + ev.text;
        const planSteps = m.planSteps?.length
          ? advancePlanOnCodeFence(m.planSteps, m.content, nextContent)
          : m.planSteps;
        return { ...m, thinkingMs, content: nextContent, planSteps };
      }),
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
          startedAtMs: m.startedAtMs ?? now,
          tools: [...prev, { callId: ev.callId!, name: ev.name!, summary: ev.summary ?? '', status: 'running', startedAtMs: now }],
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
        const tools = (m.tools ?? []).map((t) => {
          if (t.callId !== ev.callId) return t;
          const durationMs = ev.durationMs ?? (t.startedAtMs ? Math.max(1, now - t.startedAtMs) : undefined);
          return {
            ...t,
            status: (ev.ok ? 'done' : 'error') as 'done' | 'error',
            summary: ev.summary || t.summary,
            durationMs,
          };
        });
        return { ...m, tools };
      }),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'question_prompt' && ev.callId && ev.prompt) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const prev = m.questions ?? [];
        if (prev.some((q) => q.callId === ev.callId)) return m;
        return {
          ...m,
          startedAtMs: m.startedAtMs ?? now,
          questionPausedAtMs: m.questionPausedAtMs ?? now,
          questions: [...prev, { callId: ev.callId!, prompt: ev.prompt!, status: 'pending' }],
        };
      }),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'question_resolved' && ev.callId && ev.submission) {
    const status = ev.submission.skippedAll ? 'skipped' : 'answered';
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId || !m.questions) return m;
        const addedPause = m.questionPausedAtMs ? Math.max(0, now - m.questionPausedAtMs) : 0;
        const planSteps = advancePlanOnQuestionResolved(m.planSteps);
        return {
          ...m,
          pausedMs: (m.pausedMs ?? 0) + addedPause,
          questionPausedAtMs: undefined,
          planSteps,
          questions: m.questions.map((q) =>
            q.callId === ev.callId ? { ...q, status, submission: ev.submission } : q,
          ),
        };
      }),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'ticket_suggestion' && ev.callId && ev.proposal) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const prev = m.ticketSuggestions ?? [];
        if (prev.some((t) => t.callId === ev.callId || t.proposal.id === ev.proposal!.id)) return m;
        return { ...m, ticketSuggestions: [...prev, { callId: ev.callId!, proposal: ev.proposal!, status: 'pending' }] };
      }),
      finished: false, error: null,
    };
  }
  if (ev.kind === 'chart_plan' && ev.callId && ev.plan) {
    const base =
      ev.plan.replaceExisting !== false
        ? supersedePendingChartPlansInMessages(messages, ev.plan.symbol, ev.plan.id)
        : messages;
    return {
      messages: base.map((m) => {
        if (m.id !== ev.requestId) return m;
        const prev = m.chartPlans ?? [];
        if (prev.some((p) => p.callId === ev.callId || p.plan.id === ev.plan!.id)) return m;
        return { ...m, chartPlans: [...prev, { callId: ev.callId!, plan: ev.plan!, status: 'pending' }] };
      }),
      finished: false, error: null,
    };
  }
  if (ev.kind === 'watch_suggestion' && ev.callId && ev.watch) {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const prev = m.watchSuggestions ?? [];
        if (prev.some((w) => w.callId === ev.callId || w.watch.id === ev.watch!.id)) return m;
        return { ...m, watchSuggestions: [...prev, { callId: ev.callId!, watch: ev.watch!, status: 'pending' }] };
      }),
      finished: false, error: null,
    };
  }

  if (ev.kind === 'plan_update' && ev.steps) {
    const focus = ev.focus?.trim() || undefined;
    return {
      messages: messages.map((m) =>
        m.id === ev.requestId ? { ...m, startedAtMs: m.startedAtMs ?? now, planSteps: ev.steps!, planFocus: focus } : m,
      ),
      finished: false,
      error: null,
    };
  }

  if (ev.kind === 'done' || ev.kind === 'cancelled') {
    return {
      messages: messages.map((m) => {
        if (m.id !== ev.requestId) return m;
        const totalPaused = (m.pausedMs ?? 0) + (m.questionPausedAtMs ? Math.max(0, now - m.questionPausedAtMs) : 0);
        const activeMs = m.startedAtMs ? Math.max(100, now - m.startedAtMs - totalPaused) : undefined;
        const hasMultiStepWork = (m.tools?.length ?? 0) > 0 || (m.planSteps?.length ?? 0) > 0;
        const thinkingMs = hasMultiStepWork ? (activeMs ?? m.thinkingMs) : (m.thinkingMs ?? activeMs);
        const content = ev.kind === 'cancelled' && !m.content.trim() ? '_Generation stopped._' : m.content;
        const planSteps = m.planSteps
          ? m.planSteps.map((s) => {
              if (ev.kind === 'cancelled' || ev.incomplete) {
                return s.status === 'in_progress' ? { ...s, status: 'pending' as const } : s;
              }
              return s.status === 'in_progress' ? { ...s, status: 'done' as const } : s;
            })
          : m.planSteps;
        return {
          ...m, thinkingMs, pausedMs: undefined, questionPausedAtMs: undefined, planFocus: undefined,
          content, planSteps, questions: skipPendingQuestions(m.questions),
        };
      }),
      finished: true,
      error: null,
    };
  }

  if (ev.kind === 'error') {
    const msg = ev.message || 'AI provider returned an error.';
    return { messages: messages.map((m) => (m.id === ev.requestId ? { ...m, error: msg, questions: skipPendingQuestions(m.questions) } : m)), finished: true, error: msg };
  }
  return { messages: [...messages], finished: false, error: null };
}
