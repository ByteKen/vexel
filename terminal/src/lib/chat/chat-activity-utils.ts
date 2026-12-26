import type { ChatMessage, ChatToolTrace } from './chat.types';

export interface CodePreviewLine { num: number; text: string; }
export interface StreamingCodePreview {
  fenceIndex: number;
  lang: string;
  title: string;
  rawBody: string;
  lines: CodePreviewLine[];
  totalLines: number;
  isOpen: boolean;
}

export interface ChatActivityStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'error';
  durationMs?: number;
}

const MAX_CODE_PREVIEW_LINES = 7;

export function formatElapsedCompact(ms?: number, includeZero = false): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return includeZero ? '0s' : '';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  return `${Math.floor(totalSec / 60)}m ${totalSec % 60}s`;
}

export function formatStepDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSec = Math.max(1, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  return `${Math.floor(totalSec / 60)}m ${totalSec % 60}s`;
}

function inferCodeTitle(lang: string, body: string): string {
  const decl = /(?:indicator|strategy|study)\s*\(\s*["']([^"']+)["']/.exec(body);
  if (decl?.[1]?.trim()) return decl[1].trim();
  const norm = lang.toLowerCase();
  if (norm === 'pine' || norm === 'pinescript' || /\/\/@version=\d/.test(body)) return 'Pine Script';
  return norm ? norm.toUpperCase() : 'Code';
}

export function formatScriptLangBadge(lang: string): string {
  const norm = lang.trim().toLowerCase();
  if (norm === 'pine' || norm === 'pinescript') return 'Pine Script';
  return norm ? norm.toUpperCase() : 'Code';
}

function scanCodeFences(content: string): Array<{ index: number; end: number; lang: string }> {
  const fenceRegex = /```[ \t]*([a-zA-Z0-9_-]*)(?:[ \t]+[^\r\n`]+)?(?:\r?\n|$)/g;
  const markers: Array<{ index: number; end: number; lang: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(content)) !== null) {
    markers.push({ index: m.index, end: m.index + m[0].length, lang: (m[1] || '').toLowerCase() });
  }
  return markers;
}

/** Detects the last triple-backtick code fence and returns its body plus trailing numbered lines. */
export function extractStreamingCodePreview(content: string): StreamingCodePreview | null {
  const markers = scanCodeFences(content);
  if (markers.length === 0) return null;

  const isOpen = markers.length % 2 === 1;
  const openPos = isOpen ? markers.length - 1 : markers.length - 2;
  const openMarker = markers[openPos];
  const closeIdx = isOpen ? content.length : markers[markers.length - 1].index;
  const rawBody = content.slice(openMarker.end, closeIdx).replace(/\r?\n$/, '');
  const rawLines = rawBody.split(/\r?\n/);
  const totalLines = rawLines.length;
  const startOffset = Math.max(0, totalLines - MAX_CODE_PREVIEW_LINES);
  const lines = rawLines.slice(startOffset).map((text, idx) => ({ num: startOffset + idx + 1, text }));
  const lang = openMarker.lang || (/\/\/@version=\d|\b(?:indicator|strategy)\s*\(/.test(rawBody) ? 'pine' : 'text');

  return { fenceIndex: Math.floor(openPos / 2), lang, title: inferCodeTitle(lang, rawBody), rawBody, lines, totalLines, isOpen };
}

/** Removes an unclosed trailing code fence while streaming so the workbench owns the live code reveal. */
export function stripOpenTrailingCodeFence(content: string): string {
  const markers = scanCodeFences(content);
  if (markers.length % 2 === 0) return content;
  return content.slice(0, markers[markers.length - 1].index).trimEnd();
}

function formatToolStepLabel(tool: ChatToolTrace): string {
  const sum = tool.summary.trim();
  const running = tool.status === 'running';
  if (tool.status === 'error') {
    return sum ? `${tool.name}: ${sum}` : `${tool.name} failed`;
  }
  switch (tool.name) {
    case 'get_market_context':
      return running ? `Loading ${sum ? `${sum} ` : ''}market context` : `Loaded ${sum ? `${sum} ` : ''}market context`;
    case 'get_volume_profile':
      return running ? `Computing ${sum ? `${sum} ` : ''}volume profile` : `Computed ${sum ? `${sum} ` : ''}volume profile`;
    case 'get_session_window_stats':
      return running ? `Checking ${sum ? `${sum} ` : ''}window stats` : `Checked ${sum ? `${sum} ` : ''}window stats`;
    case 'get_trade_history_analytics':
      return running ? `Auditing ${sum ? `${sum} ` : ''}trade history` : `Audited ${sum ? `${sum} ` : ''}trade history`;
    case 'validate_pine_script':
      return running ? `Validating Pine script${sum ? ` (${sum})` : ''}` : `Validated Pine script${sum ? ` (${sum})` : ''}`;
    case 'get_multi_symbol_context':
      return running ? `Checking SMT & correlation${sum ? ` (${sum})` : ''}` : `Checked SMT & correlation${sum ? ` (${sum})` : ''}`;
    case 'get_economic_calendar':
      return running ? `Checking economic calendar${sum ? ` (${sum})` : ''}` : `Checked economic calendar${sum ? ` (${sum})` : ''}`;
    case 'draw_chart_plan':
      return running ? `Drawing ${sum || 'plan'} on chart` : `Drew ${sum || 'plan'} on chart`;
    case 'propose_ghost_setup':
      return running ? `Preparing Ghost Setup${sum ? ` ${sum}` : ''}` : `Prepared Ghost Setup${sum ? ` ${sum}` : ''}`;
    case 'suggest_watch':
      return running ? `Preparing ${sum ? `${sum} ` : ''}bar-close watch` : `Prepared ${sum ? `${sum} ` : ''}bar-close watch`;
    case 'capture_chart_snapshot':
      return running ? `Inspecting ${sum || 'live'} chart` : `Inspected ${sum || 'live'} chart`;
    case 'get_pinned_drawings':
      return running ? 'Checking pinned drawings' : 'Checked pinned drawings';
    case 'ask_user_questions':
      if (running) return 'Waiting for your answers';
      return sum.toLowerCase().includes('skip') ? 'Skipped clarifying questions' : 'Collected your answers';
    case 'start_backtest_loop':
      return running ? `Starting ${sum || 'backtest'} loop` : `Locked ${sum || 'backtest'} loop`;
    case 'loop_prepare':
    case 'loop_design':
    case 'loop_backtest':
      return sum || (running ? 'Running backtest loop' : 'Completed loop step');
    case 'search_web':
      return running ? (sum ? `Searching "${sum}"` : 'Searching the web') : (sum ? `Searched "${sum}"` : 'Searched the web');
    case 'fetch_webpage':
      return running ? `Reading ${sum || 'webpage'}` : `Read ${sum || 'webpage'}`;
    default:
      return running ? `Running ${tool.name}` : `Completed ${tool.name}`;
  }
}

/** Builds clean Antigravity-style checklist steps from goal plans, tool calls, and generated code. */
export function buildMessageSteps(
  message: ChatMessage,
  isStreaming: boolean,
  liveMode: 'thinking' | 'drafting' | null = null,
): ChatActivityStep[] {
  const hasLoopTools = Boolean(message.tools?.some((t) => t.name.startsWith('loop_')));
  if (!hasLoopTools && message.planSteps && message.planSteps.length > 0) {
    return message.planSteps.map((s) => ({
      id: s.id,
      label: s.title,
      status: s.status === 'in_progress' ? (isStreaming ? 'running' : 'pending') : s.status,
    }));
  }

  const steps: ChatActivityStep[] = (message.tools ?? []).map((tool) => ({
    id: `tool-${tool.callId}`,
    label: formatToolStepLabel(tool),
    status: tool.status,
    durationMs: tool.durationMs,
  }));

  const preview = extractStreamingCodePreview(message.content);
  if (preview) {
    if (preview.isOpen && isStreaming) {
      steps.push({ id: 'step-script', label: `Writing ${preview.title}`, status: 'running' });
    } else {
      steps.push({
        id: 'step-script',
        label: `Wrote ${preview.title} (${preview.totalLines} lines)`,
        status: 'done',
      });
    }
  } else if (isStreaming && !hasLoopTools && !steps.some((s) => s.status === 'running') && (steps.length > 0 || liveMode !== null)) {
    const label = liveMode === 'drafting' ? 'Drafting response' : 'Thinking through approach';
    steps.push({ id: 'step-live', label, status: 'running' });
  }
  return steps;
}

/** Formats a quiet summary prefix (e.g. "Worked for 14s") without exposing raw thought dumps. */
export function buildCompletedWorkSummary(message: ChatMessage): string {
  const hasWork = (message.tools?.length ?? 0) > 0 || (message.planSteps?.length ?? 0) > 0;
  const elapsed = formatElapsedCompact(message.thinkingMs);
  const hasThinking = Boolean(message.hadThinking || message.thinking?.trim());
  if (elapsed) return hasWork ? `Worked for ${elapsed}` : `Thought for ${elapsed}`;
  if (hasWork) return 'Worked';
  if (hasThinking) return 'Thought';
  return '';
}
