import { describe, expect, it } from 'vitest';
import { buildMessageSteps } from '@/lib/chat/chat-activity-utils';
import { finalizeLoopMessageInMessages, upsertLoopToolStepInMessages } from '@/lib/chat/chat-loop-bridge';
import {
  clearLiveThought,
  getLiveThoughtSnapshot,
  updateLiveThoughtFromEvent,
} from '@/lib/chat/chat-thought-preview';
import { describeChatActivity } from '@/lib/chat/chat-tool-labels';
import type { ChatMessage } from '@/lib/chat/chat.types';

function makeAssistantMsg(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'req-loop-1',
    role: 'assistant',
    content: '',
    tsUtc: '2026-12-26T00:00:00Z',
    startedAtMs: 1_000,
    ...overrides,
  };
}

describe('chat-loop-bridge', () => {
  it('upserts live loop steps, clears shadowing planSteps, and records durations', () => {
    const base: ChatMessage[] = [
      makeAssistantMsg({
        planSteps: [{ id: 'p1', title: 'Old plan step', status: 'in_progress' }],
        tools: [{ callId: 'c0', name: 'start_backtest_loop', summary: 'GOLD 15m · 20% OOS', status: 'done', durationMs: 12 }],
      }),
    ];

    const designing = upsertLoopToolStepInMessages(base, 'req-loop-1', {
      callId: 'loop-design-1',
      name: 'loop_design',
      summary: 'Designing strategy idea #1',
      status: 'running',
    }, 2_000);

    expect(designing[0].planSteps).toBeUndefined();
    expect(designing[0].tools).toHaveLength(2);
    expect(describeChatActivity(designing[0])).toBe('Designing strategy idea #1…');

    const designed = upsertLoopToolStepInMessages(designing, 'req-loop-1', {
      callId: 'loop-design-1',
      name: 'loop_design',
      summary: 'Idea #1: Squeeze Reclaim [Breakout]',
      status: 'done',
    }, 6_500);

    expect(designed[0].tools?.[1].status).toBe('done');
    expect(designed[0].tools?.[1].durationMs).toBe(4_500);

    const steps = buildMessageSteps(designed[0], true);
    expect(steps.map((s) => s.label)).toEqual([
      'Locked GOLD 15m · 20% OOS loop',
      'Idea #1: Squeeze Reclaim [Breakout]',
    ]);
  });

  it('finalizes running loop steps cleanly on completion or stop', () => {
    const running = upsertLoopToolStepInMessages([makeAssistantMsg()], 'req-loop-1', {
      callId: 'loop-test-1',
      name: 'loop_backtest',
      summary: 'Backtesting Squeeze (3/6)',
      status: 'running',
    }, 5_000);

    const finished = finalizeLoopMessageInMessages(running, 'req-loop-1', {
      content: '### Backtest Loop · Stopped\nTested 3 candidates.',
      elapsedMs: 12_000,
      stopped: true,
    }, 13_000);

    expect(finished[0].content).toContain('Backtest Loop · Stopped');
    expect(finished[0].tools?.[0].status).toBe('done');
    expect(finished[0].tools?.[0].summary).toContain('(stopped)');
    expect(finished[0].tools?.[0].durationMs).toBe(8_000);
    expect(finished[0].thinkingMs).toBe(12_000);
    expect(finished[0].planFocus).toBeUndefined();
  });

  it('routes loop_thought stream events into live thought preview without mutating messages', () => {
    clearLiveThought();
    updateLiveThoughtFromEvent({
      requestId: 'req-loop-1',
      kind: 'loop_thought',
      mode: 'thinking',
      text: 'Evaluating volatility squeeze breakout with ATR stop.',
    });
    const snap = getLiveThoughtSnapshot();
    expect(snap?.requestId).toBe('req-loop-1');
    expect(snap?.mode).toBe('thinking');
    expect(snap?.text).toContain('volatility squeeze');
    clearLiveThought();
  });

  it('clears stray pre-tool markdown content when loop_prepare takes over a message', () => {
    const withPreText: ChatMessage[] = [
      makeAssistantMsg({ content: 'Locking parameters:\n```pine\n// partial' }),
    ];
    const prepared = upsertLoopToolStepInMessages(withPreText, 'req-loop-1', {
      callId: 'loop-prepare',
      name: 'loop_prepare',
      summary: 'Loading GOLD 15m historical bars',
      status: 'running',
    }, 1_500);
    expect(prepared[0].content).toBe('');
    expect(prepared[0].tools?.[0].name).toBe('loop_prepare');
  });
});
