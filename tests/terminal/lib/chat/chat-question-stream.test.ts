import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyChatStreamEvent,
  describeChatActivity,
  formatToolPillLabel,
  loadStoredChatMessages,
  saveStoredChatMessages,
} from '@/lib/chat/chat-stream-utils';
import type { ChatMessage, ChatQuestionPrompt } from '@/lib/chat/chat.types';

const SAMPLE_PROMPT: ChatQuestionPrompt = {
  title: 'A few quick questions',
  questions: [
    {
      id: 'dir',
      prompt: 'Which way should it trade?',
      options: [{ label: 'Both', recommended: true }, { label: 'Long only' }],
    },
  ],
};

function makeAssistant(): ChatMessage {
  return {
    id: 'req-1',
    role: 'assistant',
    content: '',
    tsUtc: '2026-12-20T00:00:00Z',
    tools: [],
  };
}

function installMemoryWindow(): void {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    },
    configurable: true,
    writable: true,
  });
}

describe('ask_user_questions stream lifecycle', () => {
  beforeEach(() => {
    installMemoryWindow();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('tracks pending -> answered transitions and describes waiting state', () => {
    expect(formatToolPillLabel('ask_user_questions')).toBe('Clarifying Questions');

    const prompted = applyChatStreamEvent([makeAssistant()], {
      requestId: 'req-1',
      kind: 'question_prompt',
      callId: 'c1',
      prompt: SAMPLE_PROMPT,
    });
    expect(prompted.finished).toBe(false);
    expect(prompted.messages[0].questions?.[0].status).toBe('pending');
    expect(describeChatActivity(prompted.messages[0])).toBe('Waiting for your answers…');

    const resolved = applyChatStreamEvent(prompted.messages, {
      requestId: 'req-1',
      kind: 'question_resolved',
      callId: 'c1',
      submission: {
        requestId: 'req-1',
        callId: 'c1',
        answers: [{ questionId: 'dir', selected: ['Both'] }],
      },
    });
    expect(resolved.messages[0].questions?.[0].status).toBe('answered');
    expect(resolved.messages[0].questions?.[0].submission?.answers[0].selected).toEqual(['Both']);
  });

  it('marks pending questions as skipped on cancel/done and on reload', () => {
    const prompted = applyChatStreamEvent([makeAssistant()], {
      requestId: 'req-1',
      kind: 'question_prompt',
      callId: 'c1',
      prompt: SAMPLE_PROMPT,
    });
    const cancelled = applyChatStreamEvent(prompted.messages, {
      requestId: 'req-1',
      kind: 'cancelled',
    });
    expect(cancelled.finished).toBe(true);
    expect(cancelled.messages[0].questions?.[0].status).toBe('skipped');

    saveStoredChatMessages(prompted.messages);
    const reloaded = loadStoredChatMessages();
    expect(reloaded[0].questions?.[0].status).toBe('skipped');
  });

  it('attaches and deduplicates inline ticket suggestions on assistant messages', () => {
    const proposal = {
      id: 'ghost-1', symbol: 'GOLD' as const, side: 'SHORT' as const, orderType: 'LIMIT' as const,
      entry: 3660.5, sl: 3668.0, tp: 3644.0, lots: 0.25, riskReward: 2.2,
      rationale: 'Premium OB retest', source: 'mcp', createdAtUtc: '2026-12-20T00:00:00Z',
    };
    const first = applyChatStreamEvent([makeAssistant()], {
      requestId: 'req-1', kind: 'ticket_suggestion', callId: 'tc-9', proposal,
    });
    expect(first.messages[0].ticketSuggestions).toHaveLength(1);
    expect(first.messages[0].ticketSuggestions?.[0].status).toBe('pending');

    const dup = applyChatStreamEvent(first.messages, {
      requestId: 'req-1', kind: 'ticket_suggestion', callId: 'tc-9', proposal,
    });
    expect(dup.messages[0].ticketSuggestions).toHaveLength(1);

    const plan = {
      id: 'plan-1', symbol: 'GOLD' as const, timeframe: '15m' as const,
      title: 'GOLD 15m Key Levels', summary: '', bias: 'BEARISH' as const, verdict: 'WAIT' as const,
      levels: [], zones: [], paths: [], createdAtUtc: '2026-12-20T00:00:00Z',
    };
    const withPlan = applyChatStreamEvent(dup.messages, {
      requestId: 'req-1', kind: 'chart_plan', callId: 'tc-10', plan,
    });
    expect(withPlan.messages[0].chartPlans).toHaveLength(1);
    expect(withPlan.messages[0].chartPlans?.[0].status).toBe('pending');
  });
});
