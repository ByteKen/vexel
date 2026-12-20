import type { AiProviderId } from './chat.types';

export type AiBrandKind =
  | 'claude'
  | 'chatgpt'
  | 'gemini'
  | 'deepseek'
  | 'llama'
  | 'grok'
  | 'mistral'
  | 'qwen'
  | 'openrouter'
  | 'groq'
  | 'ollama'
  | 'generic';

const LOBE_SVG_BASE = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons';
const failedAiIconUrls = new Set<string>();

/** Detects the AI product/model brand (e.g. Claude, Gemini, ChatGPT, DeepSeek) rather than parent company. */
export function resolveAiBrand(model?: string, provider?: AiProviderId): AiBrandKind {
  const m = (model ?? '').trim().toLowerCase();
  if (m.includes('claude') || m.includes('fable')) return 'claude';
  if (m.includes('gemini') || m.includes('gemma')) return 'gemini';
  if (m.includes('deepseek')) return 'deepseek';
  if (m.includes('llama')) return 'llama';
  if (m.includes('grok')) return 'grok';
  if (m.includes('mistral') || m.includes('mixtral') || m.includes('codestral')) return 'mistral';
  if (m.includes('qwen')) return 'qwen';
  if (/(?:^|\/)(?:gpt|o1|o3|o4|chatgpt)/.test(m)) return 'chatgpt';

  switch (provider) {
    case 'anthropic': return 'claude';
    case 'gemini': return 'gemini';
    case 'openai': return 'chatgpt';
    case 'deepseek': return 'deepseek';
    case 'openrouter': return 'openrouter';
    case 'groq': return 'groq';
    case 'ollama': return 'ollama';
    default: return 'generic';
  }
}

export interface AiBrandIconSpec {
  urls: string[];
  monochrome: boolean;
  accent: string;
}

/** Returns ordered official jsDelivr CDN SVG URLs for each AI brand (CSP-allowed, zero-key). */
export function getAiBrandIconSpec(brand: AiBrandKind): AiBrandIconSpec {
  switch (brand) {
    case 'claude':
      return { urls: [`${LOBE_SVG_BASE}/claude-color.svg`, `${LOBE_SVG_BASE}/claude.svg`], monochrome: false, accent: '#D97757' };
    case 'gemini':
      return { urls: [`${LOBE_SVG_BASE}/gemini-color.svg`, `${LOBE_SVG_BASE}/gemini.svg`], monochrome: false, accent: '#4E8CFF' };
    case 'chatgpt':
      return { urls: [`${LOBE_SVG_BASE}/openai.svg`], monochrome: true, accent: '#10A37F' };
    case 'deepseek':
      return { urls: [`${LOBE_SVG_BASE}/deepseek-color.svg`, `${LOBE_SVG_BASE}/deepseek.svg`], monochrome: false, accent: '#4D6BFE' };
    case 'llama':
      return { urls: [`${LOBE_SVG_BASE}/meta-color.svg`, `${LOBE_SVG_BASE}/meta.svg`], monochrome: false, accent: '#3B82F6' };
    case 'grok':
      return { urls: [`${LOBE_SVG_BASE}/grok.svg`], monochrome: true, accent: '#E4E4E7' };
    case 'mistral':
      return { urls: [`${LOBE_SVG_BASE}/mistral-color.svg`, `${LOBE_SVG_BASE}/mistral.svg`], monochrome: false, accent: '#FA520F' };
    case 'qwen':
      return { urls: [`${LOBE_SVG_BASE}/qwen-color.svg`, `${LOBE_SVG_BASE}/qwen.svg`], monochrome: false, accent: '#818CF8' };
    case 'openrouter':
      return { urls: [`${LOBE_SVG_BASE}/openrouter.svg`], monochrome: true, accent: '#E4E4E7' };
    case 'groq':
      return { urls: [`${LOBE_SVG_BASE}/groq.svg`], monochrome: true, accent: '#F55036' };
    case 'ollama':
      return { urls: [`${LOBE_SVG_BASE}/ollama.svg`], monochrome: true, accent: '#E4E4E7' };
    default:
      return { urls: [], monochrome: true, accent: '#A1A1AA' };
  }
}

export function isAiIconUrlFailed(url: string): boolean {
  return failedAiIconUrls.has(url);
}

export function markAiIconUrlFailed(url: string): void {
  failedAiIconUrls.add(url);
}

const PROVIDER_ORDER: Record<AiProviderId, number> = {
  anthropic: 0,
  openai: 1,
  gemini: 2,
  openrouter: 3,
  deepseek: 4,
  groq: 5,
  ollama: 6,
  custom: 7,
};

const MODEL_BRAND_ORDER: Partial<Record<AiBrandKind, number>> = {
  claude: 0,
  chatgpt: 1,
  gemini: 2,
};

/** Returns canonical provider rank: Claude (Anthropic) -> OpenAI -> Gemini -> others. */
export function getProviderSortRank(provider: AiProviderId): number {
  return PROVIDER_ORDER[provider] ?? 99;
}

/** Sorts models in Claude -> OpenAI -> Gemini -> others order while preserving order within each family. */
export function sortModelsByBrandOrder(models: readonly string[], provider: AiProviderId): string[] {
  return models
    .map((m, idx) => ({ m, idx, rank: MODEL_BRAND_ORDER[resolveAiBrand(m, provider)] ?? 3 }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map((x) => x.m);
}

/** Formats a raw provider/model ID into a clean chat display name (e.g. "claude-fable-5.2", "gpt-6.2-sol", "gemini-4-neon"). */
export function formatAiModelDisplayName(model?: string, provider?: AiProviderId): string {
  const raw = (model ?? '').trim();
  if (!raw) {
    switch (provider) {
      case 'anthropic': return 'claude';
      case 'gemini': return 'gemini';
      case 'openai': return 'gpt';
      case 'deepseek': return 'deepseek';
      case 'groq': return 'groq';
      case 'ollama': return 'ollama';
      default: return 'assistant';
    }
  }
  const withoutNs = raw.includes('/') ? raw.slice(raw.lastIndexOf('/') + 1) : raw;
  const cleaned = withoutNs
    .replace(/-20\d{6}$/, '')
    .replace(/-\d{4}$/, '')
    .replace(/-versatile$/, '')
    .replace(/^(claude-[a-z]+)-(\d+)-(\d+)$/i, '$1-$2.$3');
  return cleaned || withoutNs;
}
