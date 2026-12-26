import type { LoopCriterionRule, LoopDirection, LoopEngineMode } from '@/lib/backtest/backtest-loop.types';
import type { AiChartPlan, GhostSetupProposal } from '@/lib/bridge/agent-client';
import type { ChatWatchProposal, ChatWatchSuggestionRecord } from './chat-watch.types';

export type {
  ActiveChatWatch,
  ChatWatchCondition,
  ChatWatchProposal,
  ChatWatchSuggestionRecord,
  ChatWatchSuggestionStatus,
} from './chat-watch.types';

export type AiProviderId = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'deepseek' | 'groq' | 'ollama' | 'custom';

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

export interface ChatQuestionOption {
  label: string;
  description?: string | null;
  recommended?: boolean;
}

export interface ChatQuestionItem {
  id: string;
  prompt: string;
  multiSelect?: boolean;
  allowOther?: boolean;
  options: ChatQuestionOption[];
}

export interface ChatQuestionPrompt {
  title: string;
  questions: ChatQuestionItem[];
}

export interface ChatQuestionAnswer {
  questionId: string;
  selected: string[];
  otherText?: string;
  skipped?: boolean;
}

export interface ChatQuestionSubmission {
  requestId: string;
  callId: string;
  skippedAll?: boolean;
  answers: ChatQuestionAnswer[];
}

export interface ChatQuestionRecord {
  callId: string;
  prompt: ChatQuestionPrompt;
  status: 'pending' | 'answered' | 'skipped';
  submission?: ChatQuestionSubmission;
}

export interface ChatTicketSuggestion { callId: string; proposal: GhostSetupProposal; status: 'pending' | 'loaded' | 'dismissed'; }
export interface ChatChartPlanRecord { callId: string; plan: AiChartPlan; status: 'pending' | 'kept' | 'cleared'; }
export interface ChatPlanStep { id: string; title: string; status: 'pending' | 'in_progress' | 'done' | 'skipped'; }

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
  hadThinking?: boolean;
  promptPreview?: string;
  startedAtMs?: number;
  thinkingMs?: number;
  pausedMs?: number;
  questionPausedAtMs?: number;
  tools?: ChatToolTrace[];
  planSteps?: ChatPlanStep[];
  planFocus?: string;
  attachedSkills?: string[];
  questions?: ChatQuestionRecord[];
  ticketSuggestions?: ChatTicketSuggestion[];
  chartPlans?: ChatChartPlanRecord[];
  watchSuggestions?: ChatWatchSuggestionRecord[];
  scriptStatuses?: Record<number, 'loaded' | 'dismissed'>;
  error?: string;
}

export interface ChatLoopLaunchPayload {
  symbol: string;
  timeframe: string;
  goal: string;
  direction: LoopDirection;
  mode: LoopEngineMode;
  oosPct: number;
  targetWinners?: number;
  timeBudgetMin?: number;
  maxIdeas: number;
  sweepPerIdea: number;
  criteria: LoopCriterionRule[];
}

export interface ChatStreamEvent {
  requestId: string;
  kind: 'delta' | 'thinking' | 'loop_thought' | 'tool_start' | 'tool_end' | 'plan_update' | 'question_prompt' | 'question_resolved' | 'ticket_suggestion' | 'chart_plan' | 'watch_suggestion' | 'loop_start' | 'done' | 'error' | 'cancelled';
  text?: string; mode?: 'thinking' | 'drafting'; callId?: string; name?: string; summary?: string; durationMs?: number;
  ok?: boolean; incomplete?: boolean; message?: string;
  steps?: ChatPlanStep[]; focus?: string | null;
  prompt?: ChatQuestionPrompt; submission?: ChatQuestionSubmission;
  proposal?: GhostSetupProposal; plan?: AiChartPlan; watch?: ChatWatchProposal;
  loop?: ChatLoopLaunchPayload;
}

export interface ParsedMessageBlock {
  kind: 'text' | 'code';
  lang?: string;
  content: string;
  isPine?: boolean;
  unclosed?: boolean;
}

export const DEFAULT_AI_CONFIG: AiChatConfig = {
  provider: 'openai',
  model: 'gpt-6.2-sol',
  customBaseUrl: '',
  temperature: 0.2,
  maxTokens: 0,
  enableTools: true,
  enableWebSearch: true,
  reasoningEffort: 'auto',
  customInstructions: '',
};

export function enforceManagedAiDefaults(cfg: AiChatConfig): AiChatConfig {
  return {
    ...cfg,
    temperature: DEFAULT_AI_CONFIG.temperature,
    maxTokens: 0,
    enableTools: true,
    enableWebSearch: true,
  };
}

export const FALLBACK_PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'anthropic', label: 'Anthropic', defaultBaseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-5-5', models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2', 'claude-haiku-5-5'], requiresKey: true, supportsVision: true },
  { id: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-6.2-sol', models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.4'], requiresKey: true, supportsVision: true },
  { id: 'gemini', label: 'Google Gemini', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'gemini-4-neon', models: ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'], requiresKey: true, supportsVision: true },
  { id: 'openrouter', label: 'OpenRouter', defaultBaseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'anthropic/claude-sonnet-5.5', models: ['anthropic/claude-sonnet-5.5', 'anthropic/claude-opus-5.5', 'anthropic/claude-fable-5.2', 'openai/gpt-6.2-sol', 'google/gemini-4-neon', 'google/gemini-3.8-flash', 'deepseek/deepseek-v4-flash'], requiresKey: true, supportsVision: true },
  { id: 'deepseek', label: 'DeepSeek', defaultBaseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'], requiresKey: true, supportsVision: true },
  { id: 'groq', label: 'Groq', defaultBaseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'openai/gpt-oss-120b', models: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'], requiresKey: true, supportsVision: true },
  { id: 'ollama', label: 'Ollama (Local)', defaultBaseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'qwen3.8:27b', models: ['qwen3.8:27b', 'qwen3-coder', 'gemma4:12b', 'deepseek-r1:14b', 'llama3.1:8b'], requiresKey: false, supportsVision: true },
  { id: 'custom', label: 'Custom (OpenAI API)', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-6-luna', models: ['gpt-6-luna'], requiresKey: false, supportsVision: true },
];

export const CHAT_QUICK_PROMPTS = [
  { id: 'analyze-chart', label: 'Analyze Chart', prompt: (sym: string, tf: string) => `Analyze ${sym} (${tf}) and share your honest read of what matters most right now.` },
  { id: 'trade-ideas', label: 'Trade Ideas', prompt: (sym: string, tf: string) => `Look at ${sym} (${tf}) and share any actionable trade ideas worth watching, including key invalidation levels.` },
  { id: 'mark-levels', label: 'Mark Key Levels', prompt: (sym: string, tf: string) => `Identify the most important levels or areas on ${sym} (${tf}) and mark them cleanly on my chart.` },
  { id: 'pine-script', label: 'Build Pine Script', prompt: (sym: string, tf: string) => `Help me build a Pine Script v5 indicator or strategy for ${sym} (${tf}).` },
] as const;

export function parseMessageBlocks(content: string): ParsedMessageBlock[] {
  const blocks: ParsedMessageBlock[] = [];
  const fenceRe = /^[ \t]*```[ \t]*([a-zA-Z0-9_-]*)(?:[ \t]+[^\r\n`]+)?[ \t]*$/gm;
  const markers: Array<{ start: number; bodyStart: number; lang: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(content)) !== null) {
    const lineEnd = match.index + match[0].length;
    const bodyStart = content[lineEnd] === '\r' && content[lineEnd + 1] === '\n'
      ? lineEnd + 2
      : content[lineEnd] === '\n' ? lineEnd + 1 : lineEnd;
    markers.push({ start: match.index, bodyStart, lang: (match[1] || '').toLowerCase() });
  }
  let lastIdx = 0;
  for (let i = 0; i < markers.length; i += 2) {
    const open = markers[i];
    const close = markers[i + 1];
    if (open.start > lastIdx) blocks.push({ kind: 'text', content: content.slice(lastIdx, open.start) });
    const rawEnd = close ? close.start : content.length;
    const code = content.slice(open.bodyStart, rawEnd).replace(/\r?\n$/, '');
    const isPine =
      open.lang === 'pine' || open.lang === 'pinescript' || /\/\/@version=\d/.test(code) || /\b(?:indicator|strategy|study)\s*\(/.test(code);
    blocks.push({ kind: 'code', lang: open.lang || (isPine ? 'pine' : 'text'), content: code, isPine, unclosed: !close });
    lastIdx = close ? close.bodyStart : content.length;
  }
  if (lastIdx < content.length) blocks.push({ kind: 'text', content: content.slice(lastIdx) });
  return blocks;
}
