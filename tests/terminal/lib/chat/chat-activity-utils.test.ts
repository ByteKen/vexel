import { describe, expect, it } from 'vitest';
import {
  buildCompletedWorkSummary,
  buildMessageSteps,
  extractStreamingCodePreview,
  formatElapsedCompact,
  formatScriptLangBadge,
  formatStepDuration,
  stripOpenTrailingCodeFence,
} from '@/lib/chat/chat-activity-utils';
import { applyChatStreamEvent, describeChatActivity } from '@/lib/chat/chat-stream-utils';
import { parseMessageBlocks } from '@/lib/chat/chat.types';
import type { ChatMessage } from '@/lib/chat/chat.types';

function makeMsg(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 'm1',
    role: 'assistant',
    content: '',
    tsUtc: '2026-12-20T00:00:00Z',
    ...overrides,
  };
}

describe('chat-activity-utils', () => {
  it('formats elapsed durations and compact step timings', () => {
    expect(formatElapsedCompact(undefined)).toBe('');
    expect(formatElapsedCompact(0, true)).toBe('0s');
    expect(formatElapsedCompact(4200)).toBe('4s');
    expect(formatElapsedCompact(84_000)).toBe('1m 24s');
    expect(formatStepDuration(340)).toBe('340ms');
    expect(formatStepDuration(3800)).toBe('4s');
    expect(formatStepDuration(65_000)).toBe('1m 5s');
  });

  it('builds structured steps from tools and code blocks without raw thought text', () => {
    expect(buildMessageSteps(makeMsg({ hadThinking: true, content: 'Yes, alive.' }), false)).toEqual([]);

    const streamingMsg = makeMsg({
      tools: [
        { callId: 'c1', name: 'get_market_context', summary: 'GOLD 15m', status: 'done', durationMs: 120 },
        { callId: 'c2', name: 'draw_chart_plan', summary: 'Key Levels', status: 'running' },
      ],
      content: 'Drafting:\n```pine\n//@version=5\nindicator("GOLD Zones")',
    });
    expect(buildMessageSteps(streamingMsg, true)).toEqual([
      { id: 'tool-c1', label: 'Loaded GOLD 15m market context', status: 'done', durationMs: 120 },
      { id: 'tool-c2', label: 'Drawing Key Levels on chart', status: 'running', durationMs: undefined },
      { id: 'step-script', label: 'Writing GOLD Zones', status: 'running' },
    ]);

    const doneMsg = makeMsg({
      tools: [{ callId: 'c1', name: 'search_web', summary: 'FOMC', status: 'error' }],
      content: '```pine\n//@version=5\nindicator("Test")\n```',
    });
    expect(buildMessageSteps(doneMsg, false)).toEqual([
      { id: 'tool-c1', label: 'search_web: FOMC', status: 'error', durationMs: undefined },
      { id: 'step-script', label: 'Wrote Test (2 lines)', status: 'done' },
    ]);
  });

  it('detects open and closed Pine Script code fences and strips unfinished trailing fences', () => {
    const raw = 'Here you go:\n```pine\n//@version=5\nstrategy("GOLD ORB", overlay=true)\na = 1\nb = 2\nc = 3\nd = 4\ne = 5\nf = 6';
    const open = extractStreamingCodePreview(raw);
    expect(open?.isOpen).toBe(true);
    expect(open?.title).toBe('GOLD ORB');
    expect(open?.totalLines).toBe(8);
    expect(open?.rawBody).toContain('strategy("GOLD ORB", overlay=true)');
    expect(open?.lines).toHaveLength(7);
    expect(stripOpenTrailingCodeFence(raw)).toBe('Here you go:');

    const closed = 'Done:\n``` pine\n//@version=5\nindicator("Test")\n```';
    expect(extractStreamingCodePreview(closed)?.isOpen).toBe(false);
    expect(extractStreamingCodePreview(closed)?.lang).toBe('pine');
    expect(formatScriptLangBadge('pine')).toBe('Pine Script');
    expect(formatScriptLangBadge('js')).toBe('JS');
    expect(describeChatActivity(makeMsg({ content: 'Draft:\n```pine\n//@version=5\nstrategy("GOLD ORB")' }))).toBe('Writing GOLD ORB…');
    expect(stripOpenTrailingCodeFence(closed)).toBe(closed);
  });

  it('builds quiet summaries, watch tool labels, and avoids raw thinking accumulation', () => {
    const msg = makeMsg({
      hadThinking: true,
      thinkingMs: 14_200,
      tools: [{ callId: 'c1', name: 'get_market_context', summary: 'GOLD 15m', status: 'done', durationMs: 120 }],
    });
    expect(buildCompletedWorkSummary(msg)).toBe('Worked for 14s');
    expect(buildCompletedWorkSummary(makeMsg({ hadThinking: true, thinkingMs: 4200 }))).toBe('Thought for 4s');

    const watchSteps = buildMessageSteps(
      makeMsg({ tools: [{ callId: 'w1', name: 'suggest_watch', summary: 'GOLD 15m', status: 'done', durationMs: 95 }] }),
      false,
    );
    expect(watchSteps).toEqual([
      { id: 'tool-w1', label: 'Prepared GOLD 15m bar-close watch', status: 'done', durationMs: 95 },
    ]);

    const first = applyChatStreamEvent([makeMsg()], { requestId: 'm1', kind: 'thinking', text: 'internal reasoning 1' });
    expect(first.messages[0].hadThinking).toBe(true);
    expect(first.messages[0].thinking).toBeUndefined();

    const second = applyChatStreamEvent(first.messages, { requestId: 'm1', kind: 'thinking', text: 'internal reasoning 2' });
    expect(second.messages).toBe(first.messages);
  });

  it('tracks agent update_plan steps + focus without guessing progress on tool_end', () => {
    const planned = applyChatStreamEvent([makeMsg()], {
      requestId: 'm1',
      kind: 'plan_update',
      focus: 'Checking GOLD 15m volume profile',
      steps: [
        { id: 'plan-1', title: 'Check HTF structure', status: 'done' },
        { id: 'plan-2', title: 'Inspect volume profile', status: 'in_progress' },
        { id: 'plan-3', title: 'Optional news check', status: 'skipped' },
        { id: 'plan-4', title: 'Draft concise summary', status: 'pending' },
      ],
    });
    expect(planned.messages[0].planSteps).toHaveLength(4);
    expect(planned.messages[0].planFocus).toBe('Checking GOLD 15m volume profile');
    expect(describeChatActivity(planned.messages[0])).toBe('Checking GOLD 15m volume profile…');
    expect(buildMessageSteps({ ...planned.messages[0], tools: [{ callId: 'c1', name: 'get_market_context', summary: 'GOLD', status: 'done' }] }, true)).toEqual([
      { id: 'plan-1', label: 'Check HTF structure', status: 'done' },
      { id: 'plan-2', label: 'Inspect volume profile', status: 'running' },
      { id: 'plan-3', label: 'Optional news check', status: 'skipped' },
      { id: 'plan-4', label: 'Draft concise summary', status: 'pending' },
    ]);

    // Tool completion never guesses +1 on the agent's own checklist.
    const startedTool = applyChatStreamEvent(planned.messages, { requestId: 'm1', kind: 'tool_start', callId: 't1', name: 'get_volume_profile' });
    const endedTool = applyChatStreamEvent(startedTool.messages, { requestId: 'm1', kind: 'tool_end', callId: 't1', name: 'get_volume_profile', ok: true });
    expect(endedTool.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'in_progress', 'skipped', 'pending']);

    const done = applyChatStreamEvent(endedTool.messages, { requestId: 'm1', kind: 'done' });
    expect(done.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'done', 'skipped', 'pending']);
    expect(done.messages[0].planFocus).toBeUndefined();
    expect(buildCompletedWorkSummary(done.messages[0])).toMatch(/^Worked/);
  });

  it('keeps incomplete or cancelled plan steps unchecked and opens live code preview immediately on fence start', () => {
    const openingFence = 'Building now:\n```pine v5\n';
    const opened = extractStreamingCodePreview(openingFence);
    expect(opened?.isOpen).toBe(true);
    expect(opened?.lang).toBe('pine');
    expect(opened?.fenceIndex).toBe(0);
    expect(describeChatActivity(makeMsg({ content: openingFence }))).toBe('Writing Pine Script…');

    const blocks = parseMessageBlocks('Intro\n``` pine v5\n//@version=5\nplot(close)\n```');
    expect(blocks[1]?.kind).toBe('code');
    expect(blocks[1]?.isPine).toBe(true);
    expect(blocks[1]?.unclosed).toBe(false);

    const truncated = parseMessageBlocks('Intro\n```pine\n//@version=5\nindicator("GOLD SMC")\nplot(close)');
    expect(truncated).toHaveLength(2);
    expect(truncated[1]).toMatchObject({ kind: 'code', lang: 'pine', isPine: true, unclosed: true });
    expect(truncated[1]?.content).toContain('indicator("GOLD SMC")');

    const startedAt = Date.now() - 12_000;
    const msg = makeMsg({
      startedAtMs: startedAt,
      thinkingMs: 2_000,
      pausedMs: 4_000,
      planSteps: [
        { id: 'plan-1', title: 'Check context', status: 'done' },
        { id: 'plan-2', title: 'Build Pine Script', status: 'in_progress' },
        { id: 'plan-3', title: 'Backtest guidance', status: 'pending' },
      ],
    });
    const incompleteDone = applyChatStreamEvent([msg], { requestId: 'm1', kind: 'done', incomplete: true });
    expect(incompleteDone.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'pending', 'pending']);
    expect(buildMessageSteps(incompleteDone.messages[0], false).map((s) => s.status)).toEqual(['done', 'pending', 'pending']);
    expect(incompleteDone.messages[0].thinkingMs).toBeGreaterThanOrEqual(7_000);
    expect(incompleteDone.messages[0].thinkingMs).toBeLessThan(10_500);
    expect(incompleteDone.messages[0].pausedMs).toBeUndefined();

    const activeFallback = buildMessageSteps(
      makeMsg({ tools: [{ callId: 'q1', name: 'ask_user_questions', summary: 'Answered 4/4', status: 'done', durationMs: 13_000 }] }),
      true,
      'thinking',
    );
    expect(activeFallback.map((s) => ({ label: s.label, status: s.status }))).toEqual([
      { label: 'Collected your answers', status: 'done' },
      { label: 'Thinking through approach', status: 'running' },
    ]);
  });

  it('advances agent plan steps on question_resolved and code fence open/close milestones', () => {
    const start = applyChatStreamEvent([makeMsg()], {
      requestId: 'm1',
      kind: 'plan_update',
      steps: [
        { id: 'plan-1', title: 'Inspect GOLD 15m + HTF context', status: 'done' },
        { id: 'plan-2', title: 'Clarify indicator vs strategy & style', status: 'in_progress' },
        { id: 'plan-3', title: 'Draft Pine Script v5 code', status: 'pending' },
        { id: 'plan-4', title: 'Backtest guidance & chart setup', status: 'pending' },
      ],
    });
    const prompted = applyChatStreamEvent(start.messages, {
      requestId: 'm1',
      kind: 'question_prompt',
      callId: 'q1',
      prompt: { title: 'Prefs', questions: [{ id: 'a', prompt: 'Type?', options: [{ label: 'Indicator' }, { label: 'Strategy' }] }] },
    });
    const answered = applyChatStreamEvent(prompted.messages, {
      requestId: 'm1',
      kind: 'question_resolved',
      callId: 'q1',
      submission: { requestId: 'm1', callId: 'q1', answers: [{ questionId: 'a', selected: ['Indicator'] }] },
    });
    expect(answered.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'done', 'in_progress', 'pending']);

    // Closing the Pine Script fence promotes the final wrap-up step to in_progress.
    const opened = applyChatStreamEvent(answered.messages, { requestId: 'm1', kind: 'delta', text: '```pine\n//@version=5\nplot(close)\n' });
    expect(opened.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'done', 'in_progress', 'pending']);
    const closed = applyChatStreamEvent(opened.messages, { requestId: 'm1', kind: 'delta', text: '```\nHere is how to test it:' });
    expect(closed.messages[0].planSteps?.map((s) => s.status)).toEqual(['done', 'done', 'done', 'in_progress']);
  });
});
