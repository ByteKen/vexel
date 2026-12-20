import { buildActiveChartContextSummary } from './chart-context-builder';
import { MAX_CONTEXT_TURNS, recordVerifiedCustomModel } from './chat-storage-utils';
import type { SendChatPayload } from './chat-client';
import type { AgentSkill } from './chat-skills.types';
import type { SavedCustomModelsMap } from './chat-storage-utils';
import type { AiChatConfig, AttachedChatImage, ChatMessage, ChatStreamEvent, ProviderPreset } from './chat.types';

interface BuildTurnInput {
  prompt: string;
  symbol: string;
  timeframe: string;
  config: AiChatConfig;
  priorMessages: readonly ChatMessage[];
  pendingImage: AttachedChatImage | null;
  attachedSkills: readonly AgentSkill[];
  replayActive: boolean;
  tzOffsetMin: number;
  tzLabel: string;
}

export interface BuiltOutgoingTurn {
  requestId: string;
  userMsg: ChatMessage;
  assistantMsg: ChatMessage;
  payload: SendChatPayload;
}

const CANCELLED_PLACEHOLDER = '_Generation stopped._';

function isUsableAssistantReply(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant' || msg.error) return false;
  const trimmed = msg.content.trim();
  return trimmed.length > 0 && trimmed !== CANCELLED_PLACEHOLDER;
}

/**
 * Builds clean alternating user/assistant context for the LLM: drops failed, empty,
 * or cancelled prior turns along with their unanswered user prompt so aborted requests
 * never bleed into the next message.
 */
export function buildContextMessages(
  priorMessages: readonly ChatMessage[],
  nextUserMsg: Pick<ChatMessage, 'role' | 'content'>,
  maxTurns = MAX_CONTEXT_TURNS,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let pendingUser: string | null = null;

  for (const m of priorMessages) {
    if (m.role === 'user') {
      pendingUser = m.content.trim().length > 0 ? m.content : null;
      continue;
    }
    if (isUsableAssistantReply(m)) {
      if (pendingUser !== null) {
        history.push({ role: 'user', content: pendingUser });
        pendingUser = null;
      }
      history.push({ role: 'assistant', content: m.content });
    } else {
      pendingUser = null;
    }
  }

  if (nextUserMsg.content.trim().length > 0) {
    history.push({ role: 'user', content: nextUserMsg.content });
  }

  const trimmed = history.slice(-maxTurns);
  while (trimmed.length > 0 && trimmed[0].role === 'assistant') {
    trimmed.shift();
  }
  return trimmed;
}

/** Constructs paired user/assistant message placeholders and the wire payload for a chat turn. */
export function buildOutgoingChatTurn(input: BuildTurnInput): BuiltOutgoingTurn {
  const reqId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const nowUtc = new Date().toISOString();
  const pngDataUrl = input.pendingImage?.dataUrl ?? null;

  const userMsg: ChatMessage = {
    id: `usr-${reqId}`,
    role: 'user',
    content: input.prompt,
    tsUtc: nowUtc,
    symbol: input.symbol,
    timeframe: input.timeframe,
    hasChartPng: Boolean(pngDataUrl),
    imageName: input.pendingImage?.name,
    imagePreviewUrl: pngDataUrl ?? undefined,
    attachedSkills: input.attachedSkills.length > 0 ? input.attachedSkills.map((sk) => sk.slug) : undefined,
  };
  const assistantMsg: ChatMessage = {
    id: reqId,
    role: 'assistant',
    content: '',
    tsUtc: nowUtc,
    provider: input.config.provider,
    model: input.config.model,
    symbol: input.symbol,
    timeframe: input.timeframe,
    promptPreview: input.prompt.slice(0, 90),
    startedAtMs: Date.now(),
    tools: [],
  };
  const messages = buildContextMessages(input.priorMessages, userMsg, MAX_CONTEXT_TURNS);

  return {
    requestId: reqId,
    userMsg,
    assistantMsg,
    payload: {
      requestId: reqId,
      symbol: input.symbol,
      timeframe: input.timeframe,
      messages,
      attachChartPng: pngDataUrl,
      replayActive: input.replayActive,
      chartContext: buildActiveChartContextSummary(),
      chartTzOffsetMin: input.tzOffsetMin,
      chartTzLabel: input.tzLabel,
      activeSkills: input.attachedSkills.map((sk) => ({ name: sk.name, instructions: sk.instructions })),
    },
  };
}

/** Records a custom model as verified once a completed turn produces real output or tool calls. */
export function maybeRecordVerifiedModelOnDone(
  ev: ChatStreamEvent,
  nextMessages: readonly ChatMessage[],
  hasError: boolean,
  savedCustomModels: SavedCustomModelsMap,
  config: AiChatConfig,
  presets: readonly ProviderPreset[],
): SavedCustomModelsMap {
  if (ev.kind !== 'done' || hasError) return savedCustomModels;
  const doneMsg = nextMessages.find((m) => m.id === ev.requestId);
  const hasOutput = Boolean(doneMsg && !doneMsg.error && (doneMsg.content.trim().length > 0 || (doneMsg.tools?.length ?? 0) > 0));
  if (!hasOutput) return savedCustomModels;
  const prov = doneMsg?.provider ?? config.provider;
  const mod = doneMsg?.model ?? config.model;
  const builtIns = presets.find((p) => p.id === prov)?.models ?? [];
  return recordVerifiedCustomModel(savedCustomModels, prov, mod, builtIns);
}
