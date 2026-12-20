import { useEffect, useRef } from 'react';
import { alertClient } from '@/lib/alerts/alert-client';
import { playAlertChime } from '@/lib/alerts/alert-utils';
import { mt5Client } from '@/lib/bridge/mt5-client';
import {
  buildWatchTriggerPrompt,
  evaluateWatchOnBars,
  formatWatchHeadline,
} from '@/lib/chat/chat-watch-utils';
import { getMarketDataset } from '@/lib/market/market-history-cache';
import { tickBus } from '@/lib/market/tick-bus';
import { resampleBars, resolveFetchPlan } from '@/lib/market/timeframe-utils';
import { useChatStore } from '@/stores/chat-state';
import { useChatWatchStore } from '@/stores/chat-watch-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ActiveChatWatch } from '@/lib/chat/chat-watch.types';
import type { Bar } from '@/lib/market/market.types';

const POLL_INTERVAL_MS = 10_000;

interface QueuedWatchDispatch {
  watch: ActiveChatWatch;
  prompt: string;
}

export async function fetchRecentBarsForWatch(symbol: string, timeframe: string): Promise<Bar[]> {
  const plan = resolveFetchPlan(timeframe);
  if (mt5Client.isNative() && useWorkspaceStore.getState().bridge.connected) {
    const count = Math.min(200, Math.max(4, plan.ratio * 4 + 2));
    try {
      const raw = await mt5Client.fetchHistory(symbol, plan.wireTf, count);
      if (raw.length > 0) return plan.isResampled ? resampleBars(raw, timeframe) : raw;
    } catch {
      /* fallback to local cache below */
    }
  }
  return getMarketDataset(symbol, timeframe).bars;
}

function dispatchWatchTurn(item: QueuedWatchDispatch): void {
  const chat = useChatStore.getState();
  if (item.watch.threadId && chat.activeThreadId !== item.watch.threadId) {
    if (chat.threads.some((t) => t.id === item.watch.threadId)) {
      chat.selectThread(item.watch.threadId);
    }
  }
  useWorkspaceStore.getState().setRightDockTab('agent');
  void useChatStore.getState().sendMessage(item.prompt);
}

/**
 * Monitors approved one-shot AI bar-close watches locally (zero LLM cost while waiting)
 * and launches a single follow-up AI turn + desktop alert when a closed candle matches.
 */
export function useChatWatchEngine(): void {
  const activeCount = useChatWatchStore((s) => s.activeWatches.length);
  const streaming = useChatStore((s) => s.streaming);
  const queueRef = useRef<QueuedWatchDispatch[]>([]);
  const checkingRef = useRef(false);

  // Drain any watch triggers that arrived while another AI turn was streaming
  useEffect(() => {
    if (streaming || queueRef.current.length === 0) return;
    const next = queueRef.current.shift();
    if (next) dispatchWatchTurn(next);
  }, [streaming]);

  useEffect(() => {
    if (activeCount === 0) return;
    let disposed = false;
    const lastBarTimes = new Map<string, number>();

    const checkAllWatches = async () => {
      if (disposed || checkingRef.current) return;
      if (useReplayStore.getState().status === 'active') return;
      const watches = useChatWatchStore.getState().activeWatches;
      if (watches.length === 0) return;

      checkingRef.current = true;
      try {
        for (const entry of watches) {
          if (disposed) break;
          const bars = await fetchRecentBarsForWatch(entry.watch.symbol, entry.watch.timeframe);
          if (disposed || bars.length < 2) continue;

          const { matchedBar, nextCheckedBarTime } = evaluateWatchOnBars(
            bars,
            entry.watch,
            entry.lastCheckedClosedBarTime,
          );
          if (matchedBar) {
            const consumed = useChatWatchStore.getState().consumeTriggeredWatch(entry.id, matchedBar);
            if (!consumed) continue;

            const headline = formatWatchHeadline(consumed.watch);
            const prompt = buildWatchTriggerPrompt(consumed.watch, matchedBar);
            playAlertChime();
            void alertClient.testDesktop(
              `Vexel · Watch Triggered`,
              `${headline} — ${consumed.watch.plan}`,
              true,
            ).catch(() => {});
            useWorkspaceStore.getState().appendBridgeLog(
              'INFO',
              `AI Watch triggered (${headline}) — starting follow-up turn`,
            );

            if (useChatStore.getState().streaming) {
              queueRef.current.push({ watch: consumed, prompt });
            } else {
              dispatchWatchTurn({ watch: consumed, prompt });
            }
          } else if (nextCheckedBarTime > entry.lastCheckedClosedBarTime) {
            useChatWatchStore.getState().advanceCheckedBarTime(entry.id, nextCheckedBarTime);
          }
        }
      } finally {
        checkingRef.current = false;
      }
    };

    const timer = window.setInterval(() => void checkAllWatches(), POLL_INTERVAL_MS);
    const unsubTick = tickBus.subscribeAll((quote) => {
      const sym = quote.symbol.toUpperCase();
      const barTime = quote.bar?.time ?? 0;
      if (barTime <= 0) return;
      const prev = lastBarTimes.get(sym);
      lastBarTimes.set(sym, barTime);
      if (prev !== undefined && barTime > prev) {
        const watchingSym = useChatWatchStore
          .getState()
          .activeWatches.some((w) => w.watch.symbol.toUpperCase() === sym);
        if (watchingSym) void checkAllWatches();
      }
    });

    return () => {
      disposed = true;
      window.clearInterval(timer);
      unsubTick();
    };
  }, [activeCount]);
}
