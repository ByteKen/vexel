import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appendPreviewTail,
  clearLiveThought,
  formatLivePreviewText,
  getLiveThoughtSnapshot,
  MAX_THOUGHT_TAIL_CHARS,
  subscribeLiveThought,
  updateLiveThoughtFromEvent,
} from '@/lib/chat/chat-thought-preview';

describe('chat-thought-preview', () => {
  afterEach(() => {
    clearLiveThought();
    vi.useRealTimers();
  });

  it('caps rolling tail at constant max length on clean word boundaries and strips markdown noise', () => {
    let tail = '';
    for (let i = 0; i < 80; i += 1) {
      tail = appendPreviewTail(tail, `step_${i} analyzing GOLD 15m structure and liquidity zones. `);
    }
    expect(tail.length).toBeLessThanOrEqual(MAX_THOUGHT_TAIL_CHARS);
    expect(tail.endsWith('zones. ')).toBe(true);
    expect(tail.startsWith(' ')).toBe(false);

    expect(formatLivePreviewText('### Plan\n**Check** `GOLD` levels\n__now__')).toBe('Plan\nCheck GOLD levels\nnow');
  });

  it('throttles bursts, transitions thinking -> drafting cleanly, and clears on tool/code/done', () => {
    vi.useFakeTimers();
    const notifications = vi.fn();
    const unsub = subscribeLiveThought(notifications);

    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'thinking', text: 'Checking HTF bias' });
    expect(notifications).toHaveBeenCalledTimes(1);
    expect(getLiveThoughtSnapshot()).toMatchObject({ requestId: 'r1', mode: 'thinking', text: 'Checking HTF bias' });

    // Rapid burst coalesces into a single throttled flush.
    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'thinking', text: ' on 1H' });
    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'thinking', text: ' and 4H.' });
    expect(notifications).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(notifications).toHaveBeenCalledTimes(2);
    expect(getLiveThoughtSnapshot()?.text).toBe('Checking HTF bias on 1H and 4H.');

    // Tool call clears stale reasoning immediately.
    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'tool_start', callId: 'c1', name: 'get_market_context' });
    expect(getLiveThoughtSnapshot()).toBeNull();

    // Non-code delta switches to drafting mode, then clears when a code fence opens.
    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'delta', text: 'Writing summary for GOLD 15m.' });
    expect(getLiveThoughtSnapshot()).toMatchObject({ requestId: 'r1', mode: 'drafting' });

    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'delta', text: '\n```pine\n' });
    expect(getLiveThoughtSnapshot()).toBeNull();

    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'thinking', text: 'Final check' });
    expect(getLiveThoughtSnapshot()?.mode).toBe('thinking');
    updateLiveThoughtFromEvent({ requestId: 'r1', kind: 'done' });
    expect(getLiveThoughtSnapshot()).toBeNull();

    unsub();
  });
});
