import { describe, expect, it } from 'vitest';
import { buildContextMessages } from '@/lib/chat/chat-send-utils';
import type { ChatMessage } from '@/lib/chat/chat.types';

function msg(role: 'user' | 'assistant', content: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: `m-${Math.random().toString(36).slice(2, 7)}`,
    role,
    content,
    tsUtc: '2026-12-20T00:00:00Z',
    ...extra,
  };
}

describe('buildContextMessages', () => {
  it('drops unanswered user prompts whose paired assistant reply errored, was empty, or was cancelled', () => {
    const prior: ChatMessage[] = [
      msg('user', 'Help me build a Pine Script v5 indicator for GOLD (5m).'),
      msg('assistant', '', { error: 'Rate limit exceeded' }),
      msg('user', 'Another cancelled request'),
      msg('assistant', '_Generation stopped._'),
      msg('user', 'Partial stream then error'),
      msg('assistant', 'Starting analysis...', { error: 'Stream closed unexpectedly' }),
    ];

    const out = buildContextMessages(prior, { role: 'user', content: 'test' });
    expect(out).toEqual([{ role: 'user', content: 'test' }]);
  });

  it('preserves completed alternating turns while excising failed middle turns', () => {
    const prior: ChatMessage[] = [
      msg('user', 'What is GOLD bias?'),
      msg('assistant', 'GOLD 15m structure is bullish above 3650.'),
      msg('user', 'Build a Pine Script for GOLD 5m'),
      msg('assistant', '', { error: 'Provider 502' }),
    ];

    const out = buildContextMessages(prior, { role: 'user', content: 'test' });
    expect(out).toEqual([
      { role: 'user', content: 'What is GOLD bias?' },
      { role: 'assistant', content: 'GOLD 15m structure is bullish above 3650.' },
      { role: 'user', content: 'test' },
    ]);
  });

  it('ensures history slices always start on a user message', () => {
    const prior: ChatMessage[] = [
      msg('user', 'Turn 1'),
      msg('assistant', 'Reply 1'),
      msg('user', 'Turn 2'),
      msg('assistant', 'Reply 2'),
    ];

    const out = buildContextMessages(prior, { role: 'user', content: 'Turn 3' }, 4);
    expect(out[0]?.role).toBe('user');
    expect(out).toEqual([
      { role: 'user', content: 'Turn 2' },
      { role: 'assistant', content: 'Reply 2' },
      { role: 'user', content: 'Turn 3' },
    ]);
  });
});
