import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { DEFAULT_AI_CONFIG, FALLBACK_PROVIDER_PRESETS } from './chat.types';
import type {
  AiChatConfig,
  AiChatSettingsResponse,
  AiConnectionTestResult,
  AiProviderId,
  AiProviderKeyStatus,
  ChatQuestionSubmission,
  ChatStreamEvent,
} from './chat.types';

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export interface SendChatPayload {
  requestId: string;
  symbol: string;
  timeframe: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachChartPng?: string | null;
  replayActive?: boolean;
  chartContext?: string | null;
  chartTzOffsetMin?: number | null;
  chartTzLabel?: string | null;
  activeSkills?: Array<{ name: string; instructions: string }>;
}

export const chatClient = {
  isNative: isTauriRuntime,

  async getSettings(): Promise<AiChatSettingsResponse> {
    if (!isTauriRuntime()) {
      return {
        config: { ...DEFAULT_AI_CONFIG },
        keyStatuses: FALLBACK_PROVIDER_PRESETS.map((p) => ({
          provider: p.id,
          configured: false,
          keyHint: null,
        })),
        presets: FALLBACK_PROVIDER_PRESETS,
      };
    }
    return call<AiChatSettingsResponse>('get_ai_chat_settings');
  },

  async saveConfig(config: AiChatConfig): Promise<AiChatConfig> {
    if (!isTauriRuntime()) return config;
    return call<AiChatConfig>('save_ai_chat_config', { config });
  },

  async saveApiKey(provider: AiProviderId, apiKey: string): Promise<AiProviderKeyStatus> {
    if (!isTauriRuntime()) {
      throw new Error('OS Keychain storage requires the Vexel desktop app.');
    }
    return call<AiProviderKeyStatus>('save_ai_api_key', { provider, apiKey });
  },

  async deleteApiKey(provider: AiProviderId): Promise<AiProviderKeyStatus> {
    if (!isTauriRuntime()) {
      return { provider, configured: false, keyHint: null };
    }
    return call<AiProviderKeyStatus>('delete_ai_api_key', { provider });
  },

  async testConnection(
    config?: AiChatConfig,
    overrideApiKey?: string,
  ): Promise<AiConnectionTestResult> {
    if (!isTauriRuntime()) {
      throw new Error('AI API requests run through the native Rust desktop engine.');
    }
    return call<AiConnectionTestResult>('test_ai_connection', {
      config: config ?? null,
      overrideApiKey: overrideApiKey?.trim() || null,
    });
  },

  async sendMessage(request: SendChatPayload): Promise<void> {
    if (!isTauriRuntime()) {
      throw new Error('AI Chat requires the Vexel desktop app so API keys stay in the OS Keychain.');
    }
    await call('send_ai_chat_message', { request });
  },

  async cancelStream(requestId: string): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return call<boolean>('cancel_ai_chat_stream', { requestId });
  },

  async submitQuestionAnswer(submission: ChatQuestionSubmission): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return call<boolean>('submit_ai_chat_question_answer', { submission });
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) return;
    if (!isTauriRuntime()) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    await call('open_external_url', { url });
  },

  async subscribeStream(onEvent: (ev: ChatStreamEvent) => void): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    return listen<ChatStreamEvent>('vexel://chat-stream', (e) => onEvent(e.payload));
  },
};
