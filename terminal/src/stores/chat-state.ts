import { create } from 'zustand';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { buildActiveChartContextSummary } from '@/lib/chat/chart-context-builder';
import { chatClient } from '@/lib/chat/chat-client';
import {
  applyChatStreamEvent, extractChatError, loadSavedCustomModels, loadStoredChatMessages,
  MAX_CONTEXT_TURNS, MAX_STORED_MESSAGES, recordVerifiedCustomModel, removeSavedCustomModel,
  saveStoredChatMessages,
} from '@/lib/chat/chat-stream-utils';
import { DEFAULT_AI_CONFIG, FALLBACK_PROVIDER_PRESETS } from '@/lib/chat/chat.types';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { resolveActiveChartTimezone } from './chart-appearance-state';
import { useReplayStore } from './replay-state';
import { useWorkspaceStore } from './workspace-state';
import type { SavedCustomModelsMap } from '@/lib/chat/chat-stream-utils';
import type {
  AiChatConfig, AiConnectionTestResult, AiProviderId, AiProviderKeyStatus,
  AttachedChatImage, ChatMessage, ChatStreamEvent, ProviderPreset,
} from '@/lib/chat/chat.types';

let unsubStream: (() => void) | null = null;
let hydrating = false;

interface ChatStore {
  hydrated: boolean;
  config: AiChatConfig;
  presets: ProviderPreset[];
  savedCustomModels: SavedCustomModelsMap;
  keyStatuses: AiProviderKeyStatus[];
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
  stopStream: () => Promise<void>;
  clearHistory: () => void;
  clearError: () => void;
}

export const useChatStore = create<ChatStore>((set, get) => {
  const handleStreamEvent = (ev: ChatStreamEvent) => {
    const state = get();
    if (!state.activeRequestId || ev.requestId !== state.activeRequestId) return;
    const next = applyChatStreamEvent(state.messages, ev);
    if (next.finished) saveStoredChatMessages(next.messages);
    let nextCustom = state.savedCustomModels;
    if (ev.kind === 'done' && !next.error) {
      const doneMsg = next.messages.find((m) => m.id === ev.requestId);
      const hasOutput = Boolean(doneMsg && !doneMsg.error && (doneMsg.content.trim().length > 0 || (doneMsg.tools?.length ?? 0) > 0));
      if (hasOutput) {
        const prov = doneMsg?.provider ?? state.config.provider;
        const mod = doneMsg?.model ?? state.config.model;
        const builtIns = state.presets.find((p) => p.id === prov)?.models ?? [];
        nextCustom = recordVerifiedCustomModel(state.savedCustomModels, prov, mod, builtIns);
      }
    }
    set({
      messages: next.messages,
      savedCustomModels: nextCustom,
      streaming: next.finished ? false : state.streaming,
      activeRequestId: next.finished ? null : state.activeRequestId,
      error: next.error ?? state.error,
    });
  };

  return {
    hydrated: false,
    config: { ...DEFAULT_AI_CONFIG },
    presets: FALLBACK_PROVIDER_PRESETS,
    savedCustomModels: loadSavedCustomModels(),
    keyStatuses: FALLBACK_PROVIDER_PRESETS.map((p) => ({ provider: p.id, configured: false, keyHint: null })),
    messages: loadStoredChatMessages(),
    streaming: false,
    activeRequestId: null,
    attachedImage: null,
    error: null,

    hydrate: async () => {
      if (get().hydrated || hydrating) return;
      hydrating = true;
      try {
        const res = await chatClient.getSettings();
        set({
          hydrated: true,
          config: res.config,
          presets: res.presets.length > 0 ? res.presets : FALLBACK_PROVIDER_PRESETS,
          keyStatuses: res.keyStatuses,
        });
        if (!unsubStream) {
          unsubStream = await chatClient.subscribeStream(handleStreamEvent);
        }
      } catch {
        set({ hydrated: true });
      } finally {
        hydrating = false;
      }
    },

    captureChartAttachment: () => {
      const snap = captureActiveChartPng();
      if (!snap) return false;
      set({
        attachedImage: {
          dataUrl: snap.dataUrl,
          name: `${snap.symbol} ${snap.timeframe} chart`,
          width: snap.width,
          height: snap.height,
          source: 'chart',
        },
      });
      return true;
    },

    setAttachedImage: (attachedImage) => set({ attachedImage }),

    updateConfig: async (patch) => {
      const prev = get().config;
      const merged: AiChatConfig = { ...prev, ...patch };
      set({ config: merged, error: null });
      try {
        const saved = await chatClient.saveConfig(merged);
        set({ config: saved });
      } catch (err) {
        set({ config: prev, error: extractChatError(err) });
      }
    },

    saveApiKey: async (provider, key) => {
      const status = await chatClient.saveApiKey(provider, key);
      set((s) => ({
        keyStatuses: s.keyStatuses.map((k) => (k.provider === provider ? status : k)),
        error: null,
      }));
      return status;
    },

    deleteApiKey: async (provider) => {
      const status = await chatClient.deleteApiKey(provider);
      set((s) => ({
        keyStatuses: s.keyStatuses.map((k) => (k.provider === provider ? status : k)),
      }));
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
      const replayActive = useReplayStore.getState().status === 'active';
      const reqId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowUtc = new Date().toISOString();
      const pngDataUrl = pendingImage?.dataUrl ?? null;

      const userMsg: ChatMessage = {
        id: `usr-${reqId}`, role: 'user', content: prompt, tsUtc: nowUtc,
        symbol: ws.symbol, timeframe: ws.timeframe,
        hasChartPng: Boolean(pngDataUrl),
        imageName: pendingImage?.name,
        imagePreviewUrl: pngDataUrl ?? undefined,
      };
      const curCfg = get().config;
      const assistantMsg: ChatMessage = {
        id: reqId, role: 'assistant', content: '', tsUtc: nowUtc,
        provider: curCfg.provider, model: curCfg.model,
        symbol: ws.symbol, timeframe: ws.timeframe, startedAtMs: Date.now(), tools: [],
      };

      const historyPayload = [...get().messages, userMsg]
        .filter((m) => m.content.trim().length > 0 && !m.error)
        .slice(-MAX_CONTEXT_TURNS)
        .map((m) => ({ role: m.role, content: m.content }));

      set((s) => {
        const next = [...s.messages, userMsg, assistantMsg].slice(-MAX_STORED_MESSAGES);
        saveStoredChatMessages(next);
        return {
          messages: next, streaming: true, activeRequestId: reqId, error: null, attachedImage: null,
        };
      });

      try {
        const tz = resolveActiveChartTimezone(getBrokerOffsetSec());
        await chatClient.sendMessage({
          requestId: reqId, symbol: ws.symbol, timeframe: ws.timeframe,
          messages: historyPayload, attachChartPng: pngDataUrl, replayActive,
          chartContext: buildActiveChartContextSummary(),
          chartTzOffsetMin: tz.offsetMin, chartTzLabel: tz.label,
        });
      } catch (err) {
        const msg = extractChatError(err);
        set((s) => {
          const next = s.messages.map((m) => (m.id === reqId ? { ...m, error: msg } : m));
          saveStoredChatMessages(next);
          return { messages: next, streaming: false, activeRequestId: null, error: msg };
        });
      }
    },

    stopStream: async () => {
      const reqId = get().activeRequestId;
      if (reqId) await chatClient.cancelStream(reqId);
    },

    clearHistory: () => {
      saveStoredChatMessages([]);
      set({ messages: [], error: null });
    },

    clearError: () => set({ error: null }),
  };
});
