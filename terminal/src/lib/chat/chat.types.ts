export type AiProviderId =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'deepseek'
  | 'groq'
  | 'ollama'
  | 'custom';

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
  supportsVision: boolean;
}

export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

export interface AiChatConfig {
  provider: AiProviderId;
  model: string;
  customBaseUrl: string;
  temperature: number;
  maxTokens: number;
  enableTools: boolean;
  enableWebSearch: boolean;
  reasoningEffort: ReasoningEffort;
  customInstructions: string;
}

export interface AiProviderKeyStatus {
  provider: AiProviderId;
  configured: boolean;
  keyHint: string | null;
}

export interface AiChatSettingsResponse {
  config: AiChatConfig;
  keyStatuses: AiProviderKeyStatus[];
  presets: ProviderPreset[];
}

export interface AiConnectionTestResult {
  ok: boolean;
  rttMs: number;
  reply: string;
  model: string;
}

export interface ChatToolTrace {
  callId: string;
  name: string;
  summary: string;
  status: 'running' | 'done' | 'error';
  startedAtMs?: number;
  durationMs?: number;
}

export interface AttachedChatImage {
  dataUrl: string;
  name: string;
  width?: number;
  height?: number;
  source?: 'chart' | 'file';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tsUtc: string;
  provider?: AiProviderId;
  model?: string;
  symbol?: string;
  timeframe?: string;
  hasChartPng?: boolean;
  imageName?: string;
  imagePreviewUrl?: string;
  thinking?: string;
  startedAtMs?: number;
  thinkingMs?: number;
  tools?: ChatToolTrace[];
  error?: string;
}

export interface ChatStreamEvent {
  requestId: string;
  kind: 'delta' | 'thinking' | 'tool_start' | 'tool_end' | 'done' | 'error' | 'cancelled';
  text?: string;
  callId?: string;
  name?: string;
  summary?: string;
  durationMs?: number;
  ok?: boolean;
  message?: string;
}

export interface ParsedMessageBlock {
  kind: 'text' | 'code';
  lang?: string;
  content: string;
  isPine?: boolean;
}

export const DEFAULT_AI_CONFIG: AiChatConfig = {
  provider: 'openai',
  model: 'gpt-6.2-sol',
  customBaseUrl: '',
  temperature: 0.3,
  maxTokens: 0,
  enableTools: true,
  enableWebSearch: true,
  reasoningEffort: 'auto',
  customInstructions: '',
};

export const FALLBACK_PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-6.2-sol', models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.4'], requiresKey: true, supportsVision: true },
  { id: 'anthropic', label: 'Anthropic', defaultBaseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-5-5', models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'], requiresKey: true, supportsVision: true },
  { id: 'gemini', label: 'Google Gemini', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'gemini-4-neon', models: ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'], requiresKey: true, supportsVision: true },
  { id: 'openrouter', label: 'OpenRouter', defaultBaseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'anthropic/claude-sonnet-5.5', models: ['anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.5', 'anthropic/claude-fable-5.2', 'openai/gpt-6.2-sol', 'google/gemini-4-neon', 'google/gemini-3.8-flash', 'deepseek/deepseek-v4-flash'], requiresKey: true, supportsVision: true },
  { id: 'deepseek', label: 'DeepSeek', defaultBaseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], requiresKey: true, supportsVision: true },
  { id: 'groq', label: 'Groq', defaultBaseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'openai/gpt-oss-120b', models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'], requiresKey: true, supportsVision: true },
  { id: 'ollama', label: 'Ollama (Local)', defaultBaseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'qwen3.8:27b', models: ['qwen3.8:27b', 'qwen3-coder', 'gemma4:12b', 'deepseek-r1:14b', 'llama3.1:8b'], requiresKey: false, supportsVision: true },
  { id: 'custom', label: 'Custom (OpenAI API)', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-6-luna', models: ['gpt-6-luna'], requiresKey: false, supportsVision: true },
];

export const CHAT_QUICK_PROMPTS = [
  {
    id: 'build-setup',
    label: 'Draw Setup Plan',
    prompt: (sym: string, tf: string) =>
      `Build a visual setup plan for ${sym} (${tf}): check HTF structure, key liquidity/POIs, weigh Bull vs Bear, and draw the levels, scenario path, and trade box on the chart.`,
  },
  {
    id: 'session-window',
    label: '10:30–12:00 Setup',
    prompt: (sym: string, tf: string) =>
      `Build me a setup for 10:30 - 12:00 on ${sym} (${tf}). Check historical stats for that window, weigh Bull vs Bear, and animate the session window, key levels, and plan onto my chart.`,
  },
  {
    id: 'market-read',
    label: 'Market Read',
    prompt: (sym: string, tf: string) =>
      `Give me your honest analyst read on ${sym} (${tf}): current market status, higher-timeframe context, key levels/liquidity, upcoming macro catalysts, and what you'd watch next.`,
  },
  {
    id: 'pine-strategy',
    label: 'Pine Strategy',
    prompt: (sym: string, tf: string) =>
      `Draft a clean Pine Script v5 strategy() suited for ${sym} (${tf}) with EMA trend filter, ATR stop-loss/take-profit brackets, and plot() lines so I can test it in Vexel's Strategy Tester.`,
  },
] as const;

export function parseMessageBlocks(content: string): ParsedMessageBlock[] {
  const blocks: ParsedMessageBlock[] = [];
  const fenceRe = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(content)) !== null) {
    if (match.index > lastIdx) {
      blocks.push({ kind: 'text', content: content.slice(lastIdx, match.index) });
    }
    const lang = (match[1] || '').toLowerCase();
    const code = match[2].replace(/\r?\n$/, '');
    const isPine =
      lang === 'pine' ||
      lang === 'pinescript' ||
      /\/\/@version=\d/.test(code) ||
      /\b(?:indicator|strategy|study)\s*\(/.test(code);
    blocks.push({ kind: 'code', lang: lang || (isPine ? 'pine' : 'text'), content: code, isPine });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < content.length) {
    blocks.push({ kind: 'text', content: content.slice(lastIdx) });
  }
  return blocks;
}
