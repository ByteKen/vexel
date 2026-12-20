import { describe, expect, it } from 'vitest';
import { collectPendingDockItems } from '@/components/features/agent/chat-action-dock';
import { applyChatStreamEvent } from '@/lib/chat/chat-stream-utils';
import {
  buildWatchTriggerPrompt,
  evaluateWatchOnBars,
  formatWatchHeadline,
  matchesWatchClose,
  resolveBaselineClosedBarTime,
} from '@/lib/chat/chat-watch-utils';
import type { ChatMessage, ChatWatchProposal } from '@/lib/chat/chat.types';
import type { Bar } from '@/lib/market/market.types';

const RANGE_WATCH: ChatWatchProposal = {
  id: 'w-range',
  symbol: 'GOLD',
  timeframe: '30m',
  condition: 'closes_outside',
  low: 3638,
  high: 3652,
  plan: 'Check for price acceptance above or below the range.',
};

const LEVEL_WATCH: ChatWatchProposal = {
  id: 'w-above',
  symbol: 'GOLD',
  timeframe: '15m',
  condition: 'closes_above',
  price: 3655,
  plan: 'Evaluate pullback continuation.',
};

function mkBar(time: number, close: number): Bar {
  return { time, open: close - 1, high: close + 2, low: close - 2, close, volume: 100 };
}

describe('chat-watch-utils', () => {
  it('evaluates all four bar-close conditions accurately', () => {
    expect(matchesWatchClose(RANGE_WATCH, 3645)).toBe(false);
    expect(matchesWatchClose(RANGE_WATCH, 3652)).toBe(false);
    expect(matchesWatchClose(RANGE_WATCH, 3652.05)).toBe(true);
    expect(matchesWatchClose(RANGE_WATCH, 3637.95)).toBe(true);

    expect(matchesWatchClose(LEVEL_WATCH, 3655)).toBe(false);
    expect(matchesWatchClose(LEVEL_WATCH, 3655.1)).toBe(true);

    const inside: ChatWatchProposal = { ...RANGE_WATCH, condition: 'closes_inside' };
    expect(matchesWatchClose(inside, 3638)).toBe(true);
    expect(matchesWatchClose(inside, 3645)).toBe(true);
    expect(matchesWatchClose(inside, 3653)).toBe(false);

    const below: ChatWatchProposal = { ...LEVEL_WATCH, condition: 'closes_below', price: 3640 };
    expect(matchesWatchClose(below, 3639.9)).toBe(true);
    expect(matchesWatchClose(below, 3640)).toBe(false);
  });

  it('ignores intrabar forming candles and historical bars before baseline, firing once on new close', () => {
    const initialBars = [mkBar(1000, 3660), mkBar(2000, 3645), mkBar(3000, 3665)];
    const baseline = resolveBaselineClosedBarTime(initialBars);
    expect(baseline).toBe(2000);

    // Bar 3000 is still open (forming) even though its live close is 3665 (> 3652) -> must NOT fire
    const intrabar = evaluateWatchOnBars(initialBars, RANGE_WATCH, baseline);
    expect(intrabar.matchedBar).toBeNull();
    expect(intrabar.nextCheckedBarTime).toBe(2000);

    // Next candle (4000) opens, sealing bar 3000 at close 3654.20 -> MUST fire on bar 3000
    const afterClose = [mkBar(1000, 3660), mkBar(2000, 3645), mkBar(3000, 3654.2), mkBar(4000, 3653.5)];
    const sealed = evaluateWatchOnBars(afterClose, RANGE_WATCH, baseline);
    expect(sealed.matchedBar?.time).toBe(3000);
    expect(sealed.matchedBar?.close).toBe(3654.2);
    expect(sealed.nextCheckedBarTime).toBe(3000);

    // Re-evaluating with updated baseline must not re-fire
    const recheck = evaluateWatchOnBars(afterClose, RANGE_WATCH, sealed.nextCheckedBarTime);
    expect(recheck.matchedBar).toBeNull();
  });

  it('formats headlines, trigger prompts, stream events, and pending dock items', () => {
    expect(formatWatchHeadline(RANGE_WATCH)).toBe('GOLD 30m: closes out of 3,638.00–3,652.00');
    const prompt = buildWatchTriggerPrompt(RANGE_WATCH, mkBar(3000, 3654.2));
    expect(prompt).toContain('[Watch Triggered · GOLD 30m]');
    expect(prompt).toContain('C 3,654.20');
    expect(prompt).toContain(RANGE_WATCH.plan);

    const seed: ChatMessage[] = [{ id: 'req-1', role: 'assistant', content: 'Waiting for breakout.', tsUtc: '' }];
    const next = applyChatStreamEvent(seed, {
      requestId: 'req-1',
      kind: 'watch_suggestion',
      callId: 'c1',
      watch: RANGE_WATCH,
    });
    expect(next.messages[0].watchSuggestions).toHaveLength(1);
    expect(next.messages[0].watchSuggestions?.[0].status).toBe('pending');

    // Hidden while streaming, visible once finished
    expect(collectPendingDockItems(next.messages, 'GOLD', '30m', 'req-1')).toHaveLength(0);
    const items = collectPendingDockItems(next.messages, 'GOLD', '30m', null);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('watch');

    // Latest assistant message Pine Script floats in the dock until loaded/dismissed
    const scriptMsgs: ChatMessage[] = [
      { id: 'old-1', role: 'assistant', content: '```pine\n//@version=5\nindicator("Old")\nplot(close)\n```', tsUtc: '' },
      { id: 'new-1', role: 'assistant', content: 'Built:\n```pine\n//@version=5\nindicator("SMC GOLD")\nplot(close)\n```', tsUtc: '' },
    ];
    expect(collectPendingDockItems(scriptMsgs, 'GOLD', '15m', 'new-1')).toHaveLength(0);
    const scriptItems = collectPendingDockItems(scriptMsgs, 'GOLD', '15m', null);
    expect(scriptItems).toHaveLength(1);
    expect(scriptItems[0]).toMatchObject({ kind: 'script', requestId: 'new-1', blockIndex: 1 });

    const resolvedMsgs: ChatMessage[] = [
      scriptMsgs[0],
      { ...scriptMsgs[1], scriptStatuses: { 1: 'loaded' } },
    ];
    expect(collectPendingDockItems(resolvedMsgs, 'GOLD', '15m', null)).toHaveLength(0);
  });
});
