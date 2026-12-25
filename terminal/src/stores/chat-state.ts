import { create } from 'zustand';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { chatClient } from '@/lib/chat/chat-client';
import { buildOutgoingChatTurn, maybeRecordVerifiedModelOnDone } from '@/lib/chat/chat-send-utils';
import {
  applyChatStreamEvent, extractChatError, loadSavedCustomModels,
  MAX_STORED_MESSAGES, recordVerifiedCustomModel, removeSavedCustomModel,
  supersedePendingChartPlansInMessages,
} from '@/lib/chat/chat-stream-utils';
import { clearLiveThought, updateLiveThoughtFromEvent } from '@/lib/chat/chat-thought-preview';
import {
  createThreadId, loadChatThreadsState, saveChatThreadsState, upsertChatThread,
} from '@/lib/chat/chat-threads-storage';
import { patchWatchStatusInMessages } from '@/lib/chat/chat-watch-utils';
import { DEFAULT_AI_CONFIG, enforceManagedAiDefaults, FALLBACK_PROVIDER_PRESETS } from '@/lib/chat/chat.types';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { resolveActiveChartTimezone } from './chart-appearance-state';
import { useChatSkillsStore } from './chat-skills-state';
import { useReplayStore } from './replay-state';
import { useWorkspaceStore } from './workspace-state';
import type { SavedCustomModelsMap } from '@/lib/chat/chat-stream-utils';
import type { ChatThread } from '@/lib/chat/chat-threads-storage';
import type {
  AiChatConfig, AiConnectionTestResult, AiProviderId, AiProviderKeyStatus, AttachedChatImage,
  ChatMessage, ChatQuestionSubmission, ChatStreamEvent, ChatWatchSuggestionStatus, ProviderPreset,
} from '@/lib/chat/chat.types';

let unsubStream: (() => void) | null = null;
let hydrating = false;

interface ChatStore {
  hydrated: boolean;
  config: AiChatConfig;
  presets: ProviderPreset[];
  savedCustomModels: SavedCustomModelsMap;
  keyStatuses: AiProviderKeyStatus[];
  threads: ChatThread[];
  activeThreadId: string | null;
  messages: ChatMessage[];
  streaming: boolean;
  activeRequestId: string | null;
  attachedImage: AttachedChatImage | null;
  error: string | null;

  hydrate: () => Promise<void>;
  captureChartAttachment: () => boolean;
  setAttachedImage: (img: AttachedChatImage | null) => void;
  updateConfig: (patch: Partial<AiChatConfig>) => Promise<void>;
  rememberVerifiedModel: (provider: AiProviderId, model: string) => void;
  removeCustomModel: (provider: AiProviderId, model: string) => void;
  saveApiKey: (provider: AiProviderId, key: string) => Promise<AiProviderKeyStatus>;
  deleteApiKey: (provider: AiProviderId) => Promise<AiProviderKeyStatus>;
  testConnection: (overrideConfig?: AiChatConfig, overrideKey?: string) => Promise<AiConnectionTestResult>;
  sendMessage: (prompt: string) => Promise<void>;
  submitQuestionAnswer: (submission: ChatQuestionSubmission) => Promise<void>;
  updateTicketSuggestionStatus: (requestId: string, callId: string, status: 'loaded' | 'dismissed') => void;
  updateChartPlanStatus: (requestId: string, callId: string, status: 'kept' | 'cleared') => void;
  supersedePendingChartPlans: (symbol: string, keepPlanId?: string) => void;
  updateScriptStatus: (requestId: string, blockIndex: number, status: 'loaded' | 'dismissed') => void;
  updateWatchSuggestionStatus: (requestId: string, callId: string, status: ChatWatchSuggestionStatus, meta?: { triggeredPrice?: number; triggeredBarTime?: number }) => void;
  stopStream: () => Promise<void>;
  startNewChat: () => void;
  selectThread: (threadId: string) => void;
  deleteThread: (threadId: string) => void;
  clearHistory: () => void;
  clearError: () => void;
}

const initialThreads = loadChatThreadsState();
const initialMessages = initialThreads.activeThreadId
  ? (initialThreads.threads.find((t) => t.id === initialThreads.activeThreadId)?.messages ?? [])
  : [];

export const useChatStore = create<ChatStore>((set, get) => {
  const persistActive = (threads: ChatThread[], activeThreadId: string | null, messages: ChatMessage[], sym?: string, tf?: string): ChatThread[] => {
    const nextThreads = activeThreadId && messages.length > 0 ? upsertChatThread(threads, activeThreadId, messages, sym, tf) : threads;
    saveChatThreadsState({ activeThreadId, threads: nextThreads });
    return nextThreads;
  };

  const handleStreamEvent = (ev: ChatStreamEvent) => {
    const state = get();
    if (!state.activeRequestId || ev.requestId !== state.activeRequestId) return;
    updateLiveThoughtFromEvent(ev);
    const next = applyChatStreamEvent(state.messages, ev);
    if (next.messages === state.messages && !next.finished && !next.error) return;
    const nextThreads = next.finished ? persistActive(state.threads, state.activeThreadId, next.messages) : state.threads;
    const nextCustom = maybeRecordVerifiedModelOnDone(ev, next.messages, Boolean(next.error), state.savedCustomModels, state.config, state.presets);
    set({
      messages: next.messages, threads: nextThreads, savedCustomModels: nextCustom,
      streaming: next.finished ? false : state.streaming,
      activeRequestId: next.finished ? null : state.activeRequestId,
      error: next.error ?? state.error,
    });
  };

  return {
    hydrated: false, config: { ...DEFAULT_AI_CONFIG }, presets: FALLBACK_PROVIDER_PRESETS,
    savedCustomModels: loadSavedCustomModels(),
    keyStatuses: FALLBACK_PROVIDER_PRESETS.map((p) => ({ provider: p.id, configured: false, keyHint: null })),
    threads: initialThreads.threads, activeThreadId: initialThreads.activeThreadId, messages: initialMessages,
    streaming: false, activeRequestId: null, attachedImage: null, error: null,

    hydrate: async () => {
      if (get().hydrated || hydrating) return;
      hydrating = true;
      try {
        const res = await chatClient.getSettings();
        set({ hydrated: true, config: enforceManagedAiDefaults(res.config), presets: res.presets.length > 0 ? res.presets : FALLBACK_PROVIDER_PRESETS, keyStatuses: res.keyStatuses });
        if (!unsubStream) unsubStream = await chatClient.subscribeStream(handleStreamEvent);
      } catch {
        set({ hydrated: true });
      } finally {
        hydrating = false;
      }
    },

    captureChartAttachment: () => {
      const snap = captureActiveChartPng();
      if (!snap) return false;
      set({ attachedImage: { dataUrl: snap.dataUrl, name: `${snap.symbol} ${snap.timeframe} chart`, width: snap.width, height: snap.height, source: 'chart' } });
      return true;
    },
    setAttachedImage: (attachedImage) => set({ attachedImage }),
    updateConfig: async (patch) => {
      const prev = get().config;
      const merged: AiChatConfig = enforceManagedAiDefaults({ ...prev, ...patch });
      set({ config: merged, error: null });
      try { set({ config: enforceManagedAiDefaults(await chatClient.saveConfig(merged)) }); }
      catch (err) { set({ config: prev, error: extractChatError(err) }); }
    },
    saveApiKey: async (provider, key) => {
      const status = await chatClient.saveApiKey(provider, key);
      set((s) => ({ keyStatuses: s.keyStatuses.map((k) => (k.provider === provider ? status : k)), error: null }));
      return status;
    },
    deleteApiKey: async (provider) => {
      const status = await chatClient.deleteApiKey(provider);
      set((s) => ({ keyStatuses: s.keyStatuses.map((k) => (k.provider === provider ? status : k)) }));
      return status;
    },
    rememberVerifiedModel: (provider, model) => {
      const state = get();
      const builtIns = state.presets.find((p) => p.id === provider)?.models ?? [];
      const next = recordVerifiedCustomModel(state.savedCustomModels, provider, model, builtIns);
      if (next !== state.savedCustomModels) set({ savedCustomModels: next });
    },
    removeCustomModel: (provider, model) => {
      const state = get();
      const next = removeSavedCustomModel(state.savedCustomModels, provider, model);
      if (next !== state.savedCustomModels) set({ savedCustomModels: next });
    },
    testConnection: async (overrideConfig, overrideKey) => {
      const target = overrideConfig ?? get().config;
      const res = await chatClient.testConnection(target, overrideKey);
      if (res.ok) get().rememberVerifiedModel(target.provider, target.model);
      return res;
    },

    sendMessage: async (rawPrompt) => {
      const pendingImage = get().attachedImage;
      const prompt = rawPrompt.trim() || (pendingImage ? 'Analyze this image.' : '');
      if (!prompt || get().streaming) return;
      if (!get().hydrated) await get().hydrate();

      const ws = useWorkspaceStore.getState();
      const tz = resolveActiveChartTimezone(getBrokerOffsetSec());
      const threadId = get().activeThreadId ?? createThreadId();
      const turn = buildOutgoingChatTurn({
        prompt, symbol: ws.symbol, timeframe: ws.timeframe, config: get().config,
        priorMessages: get().messages, pendingImage,
        attachedSkills: useChatSkillsStore.getState().getAttachedSkills(),
        replayActive: useReplayStore.getState().status === 'active',
        tzOffsetMin: tz.offsetMin, tzLabel: tz.label,
      });

      set((s) => {
        const next = [...s.messages, turn.userMsg, turn.assistantMsg].slice(-MAX_STORED_MESSAGES);
        const nextThreads = persistActive(s.threads, threadId, next, ws.symbol, ws.timeframe);
        clearLiveThought();
        return {
          activeThreadId: threadId, threads: nextThreads, messages: next,
          streaming: true, activeRequestId: turn.requestId, error: null, attachedImage: null,
        };
      });

      try {
        await chatClient.sendMessage(turn.payload);
      } catch (err) {
        const msg = extractChatError(err);
        set((s) => {
          const next = s.messages.map((m) => (m.id === turn.requestId ? { ...m, error: msg } : m));
          const nextThreads = persistActive(s.threads, threadId, next, ws.symbol, ws.timeframe);
          return { messages: next, threads: nextThreads, streaming: false, activeRequestId: null, error: msg };
        });
      }
    },

    submitQuestionAnswer: async (submission) => {
      const status: 'answered' | 'skipped' = submission.skippedAll ? 'skipped' : 'answered';
      set((s) => {
        const next = s.messages.map((m) => (m.id !== submission.requestId || !m.questions ? m : { ...m, questions: m.questions.map((q) => (q.callId === submission.callId ? { ...q, status, submission } : q)) }));
        return { messages: next, threads: persistActive(s.threads, s.activeThreadId, next) };
      });
      try { await chatClient.submitQuestionAnswer(submission); } catch { /* turn ended or timed out */ }
    },
    updateTicketSuggestionStatus: (requestId, callId, status) => set((s) => { const next = s.messages.map((m) => (m.id !== requestId || !m.ticketSuggestions ? m : { ...m, ticketSuggestions: m.ticketSuggestions.map((t) => (t.callId === callId ? { ...t, status } : t)) })); return { messages: next, threads: persistActive(s.threads, s.activeThreadId, next) }; }),
    updateChartPlanStatus: (requestId, callId, status) => set((s) => { const next = s.messages.map((m) => (m.id !== requestId || !m.chartPlans ? m : { ...m, chartPlans: m.chartPlans.map((p) => (p.callId === callId ? { ...p, status } : p)) })); return { messages: next, threads: persistActive(s.threads, s.activeThreadId, next) }; }),
    supersedePendingChartPlans: (symbol, keepPlanId) => set((s) => { const next = supersedePendingChartPlansInMessages(s.messages, symbol, keepPlanId); return next === s.messages ? s : { messages: next, threads: persistActive(s.threads, s.activeThreadId, next) }; }),
    updateScriptStatus: (requestId, blockIndex, status) => set((s) => { const next = s.messages.map((m) => (m.id !== requestId ? m : { ...m, scriptStatuses: { ...(m.scriptStatuses ?? {}), [blockIndex]: status } })); return { messages: next, threads: persistActive(s.threads, s.activeThreadId, next) }; }),
    updateWatchSuggestionStatus: (requestId, callId, status, meta) => set((s) => {
      const next = patchWatchStatusInMessages(s.messages, requestId, callId, status, meta);
      const nextThreads = s.threads.map((t) => ({ ...t, messages: patchWatchStatusInMessages(t.messages, requestId, callId, status, meta) }));
      saveChatThreadsState({ activeThreadId: s.activeThreadId, threads: nextThreads });
      return { messages: next, threads: nextThreads };
    }),
    stopStream: async () => { const reqId = get().activeRequestId; if (reqId) await chatClient.cancelStream(reqId); },
    startNewChat: () => {
      if (get().streaming) return;
      clearLiveThought(); useChatSkillsStore.getState().clearAttached();
      set((s) => {
        const nextThreads = s.activeThreadId && s.messages.length > 0 ? upsertChatThread(s.threads, s.activeThreadId, s.messages) : s.threads;
        saveChatThreadsState({ activeThreadId: null, threads: nextThreads });
        return { activeThreadId: null, threads: nextThreads, messages: [], error: null, attachedImage: null };
      });
    },
    selectThread: (threadId) => {
      if (get().streaming) return;
      const target = get().threads.find((t) => t.id === threadId);
      if (!target) return;
      clearLiveThought(); saveChatThreadsState({ activeThreadId: threadId, threads: get().threads });
      set({ activeThreadId: threadId, messages: target.messages, error: null });
    },
    deleteThread: (threadId) => {
      if (get().streaming && get().activeThreadId === threadId) return;
      set((s) => {
        const nextThreads = s.threads.filter((t) => t.id !== threadId);
        const nextActive = s.activeThreadId === threadId ? null : s.activeThreadId;
        saveChatThreadsState({ activeThreadId: nextActive, threads: nextThreads });
        return { threads: nextThreads, activeThreadId: nextActive, messages: s.activeThreadId === threadId ? [] : s.messages };
      });
    },
    clearHistory: () => get().startNewChat(), clearError: () => set({ error: null }),
  };
});
