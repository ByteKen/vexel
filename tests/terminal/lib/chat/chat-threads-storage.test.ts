import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveStoredChatMessages } from '@/lib/chat/chat-storage-utils';
import {
  deriveThreadTitle,
  formatThreadRelativeTime,
  loadChatThreadsState,
  MAX_STORED_THREADS,
  saveChatThreadsState,
  upsertChatThread,
} from '@/lib/chat/chat-threads-storage';
import type { ChatMessage } from '@/lib/chat/chat.types';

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

function makeUser(content: string, symbol = 'GOLD', timeframe = '15m'): ChatMessage {
  return { id: `u-${content.slice(0, 6)}`, role: 'user', content, tsUtc: '2026-12-20T05:00:00Z', symbol, timeframe };
}

describe('chat-threads-storage', () => {
  beforeEach(() => installMemoryWindow());
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });

  it('migrates legacy single-thread history cleanly into multi-chat threads', () => {
    saveStoredChatMessages([
      makeUser('Analyze GOLD 15m levels and liquidity'),
      { id: 'a1', role: 'assistant', content: 'Here is the breakdown.', tsUtc: '2026-12-20T05:01:00Z', symbol: 'GOLD', timeframe: '15m' },
    ]);
    const loaded = loadChatThreadsState();
    expect(loaded.threads).toHaveLength(1);
    expect(loaded.activeThreadId).toBe(loaded.threads[0].id);
    expect(loaded.threads[0].title).toBe('Analyze GOLD 15m levels and liquidity');
    expect(loaded.threads[0].messages).toHaveLength(2);
  });

  it('orders updated threads newest-first, caps max stored threads, and strips transient fields', () => {
    let threads = upsertChatThread([], 't1', [makeUser('First thread')], 'GOLD', '15m', '2026-12-20T01:00:00Z');
    threads = upsertChatThread(threads, 't2', [makeUser('Second thread')], 'EURUSD', '1H', '2026-12-20T02:00:00Z');
    expect(threads.map((t) => t.id)).toEqual(['t2', 't1']);

    // Updating t1 bubbles it back to the top.
    threads = upsertChatThread(
      threads,
      't1',
      [makeUser('First thread'), { id: 'a2', role: 'assistant', content: 'Done', tsUtc: '2026-12-20T03:00:00Z', planFocus: 'Transient focus', pausedMs: 1200 }],
      'GOLD',
      '15m',
      '2026-12-20T03:00:00Z',
    );
    expect(threads[0].id).toBe('t1');

    saveChatThreadsState({ activeThreadId: 't1', threads });
    const reloaded = loadChatThreadsState();
    expect(reloaded.activeThreadId).toBe('t1');
    expect(reloaded.threads[0].messages[1].planFocus).toBeUndefined();
    expect(reloaded.threads[0].messages[1].pausedMs).toBeUndefined();

    // Respects MAX_STORED_THREADS cap.
    let many = threads;
    for (let i = 0; i < MAX_STORED_THREADS + 5; i += 1) {
      many = upsertChatThread(many, `bulk-${i}`, [makeUser(`Prompt ${i}`)]);
    }
    expect(many).toHaveLength(MAX_STORED_THREADS);
    expect(deriveThreadTitle([makeUser('   hello   world  ')])).toBe('hello world');
    expect(formatThreadRelativeTime('2026-12-20T05:00:00Z', Date.parse('2026-12-20T05:00:30Z'))).toBe('Just now');
    expect(formatThreadRelativeTime('2026-12-20T05:00:00Z', Date.parse('2026-12-20T05:12:00Z'))).toBe('12m ago');
  });
});
