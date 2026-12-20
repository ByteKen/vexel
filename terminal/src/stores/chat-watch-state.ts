import { create } from 'zustand';
import { loadActiveWatches, saveActiveWatches } from '@/lib/chat/chat-watch-utils';
import { useChatStore } from './chat-state';
import type { ActiveChatWatch, ChatWatchProposal } from '@/lib/chat/chat-watch.types';
import type { Bar } from '@/lib/market/market.types';

interface StartWatchParams {
  threadId: string | null;
  requestId: string;
  callId: string;
  watch: ChatWatchProposal;
  baselineClosedBarTime: number;
}

interface ChatWatchStore {
  activeWatches: ActiveChatWatch[];
  startWatch: (params: StartWatchParams) => void;
  cancelWatch: (id: string) => void;
  advanceCheckedBarTime: (id: string, closedBarTime: number) => void;
  consumeTriggeredWatch: (id: string, bar: Bar) => ActiveChatWatch | null;
}

export const useChatWatchStore = create<ChatWatchStore>((set, get) => ({
  activeWatches: loadActiveWatches(),

  startWatch: ({ threadId, requestId, callId, watch, baselineClosedBarTime }) => {
    const entry: ActiveChatWatch = {
      id: watch.id,
      threadId,
      requestId,
      callId,
      watch,
      startedAtMs: Date.now(),
      lastCheckedClosedBarTime: baselineClosedBarTime,
    };
    set((s) => {
      const next = [entry, ...s.activeWatches.filter((w) => w.id !== watch.id)].slice(0, 8);
      saveActiveWatches(next);
      return { activeWatches: next };
    });
    useChatStore.getState().updateWatchSuggestionStatus(requestId, callId, 'watching');
  },

  cancelWatch: (id) => {
    const target = get().activeWatches.find((w) => w.id === id);
    if (!target) return;
    set((s) => {
      const next = s.activeWatches.filter((w) => w.id !== id);
      saveActiveWatches(next);
      return { activeWatches: next };
    });
    useChatStore.getState().updateWatchSuggestionStatus(target.requestId, target.callId, 'cancelled');
  },

  advanceCheckedBarTime: (id, closedBarTime) => {
    set((s) => {
      let changed = false;
      const next = s.activeWatches.map((w) => {
        if (w.id !== id || closedBarTime <= w.lastCheckedClosedBarTime) return w;
        changed = true;
        return { ...w, lastCheckedClosedBarTime: closedBarTime };
      });
      if (!changed) return s;
      saveActiveWatches(next);
      return { activeWatches: next };
    });
  },

  consumeTriggeredWatch: (id, bar) => {
    const target = get().activeWatches.find((w) => w.id === id) ?? null;
    if (!target) return null;
    set((s) => {
      const next = s.activeWatches.filter((w) => w.id !== id);
      saveActiveWatches(next);
      return { activeWatches: next };
    });
    useChatStore.getState().updateWatchSuggestionStatus(target.requestId, target.callId, 'triggered', {
      triggeredPrice: bar.close,
      triggeredBarTime: bar.time,
    });
    return target;
  },
}));
