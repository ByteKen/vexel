import type { ChatStreamEvent } from './chat.types';

export type LiveThoughtMode = 'thinking' | 'drafting';

export interface LiveThoughtSnapshot {
  requestId: string;
  mode: LiveThoughtMode;
  text: string;
  seq: number;
}

export const MAX_THOUGHT_TAIL_CHARS = 320;
const THROTTLE_MS = 85;

let current: LiveThoughtSnapshot | null = null;
let published: LiveThoughtSnapshot | null = null;
let seqCounter = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/** Appends a streaming chunk into a constant-size rolling tail trimmed cleanly at a word boundary. */
export function appendPreviewTail(prev: string, chunk: string, maxChars = MAX_THOUGHT_TAIL_CHARS): string {
  if (!chunk) return prev;
  const norm = chunk.replace(/\r\n/g, '\n');
  let combined = (prev + norm).replace(/\n{2,}/g, '\n').replace(/[ \t]{2,}/g, ' ');
  if (combined.length <= maxChars) return combined;
  let tail = combined.slice(-maxChars);
  const firstBreak = tail.search(/\s/);
  if (firstBreak > 0 && firstBreak <= 28) {
    tail = tail.slice(firstBreak + 1);
  }
  return tail.trimStart();
}

/** Strips lightweight markdown syntax so rolling reasoning/draft snippets read cleanly as prose. */
export function formatLivePreviewText(raw: string): string {
  return raw
    .replace(/(^|\n)[ \t]*#{1,6}[ \t]+/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`([^`\n]+)`/g, '$1')
    .trim();
}

function notifyNow(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  published = current ? { ...current } : null;
  for (const fn of listeners) fn();
}

function scheduleNotify(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(notifyNow, THROTTLE_MS);
}

export function pushLiveThoughtChunk(requestId: string, mode: LiveThoughtMode, chunk: string, reset = false): void {
  if (!requestId || !chunk) return;
  const shouldReset = reset || !current || current.requestId !== requestId || current.mode !== mode;
  const prevText = shouldReset ? '' : current!.text;
  const nextText = appendPreviewTail(prevText, chunk);
  if (!nextText.trim()) return;
  if (shouldReset) seqCounter += 1;
  current = { requestId, mode, text: nextText, seq: seqCounter };
  if (shouldReset) notifyNow();
  else scheduleNotify();
}

export function clearLiveThought(requestId?: string): void {
  if (requestId && current && current.requestId !== requestId) return;
  const hadData = current !== null || published !== null;
  current = null;
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (hadData) {
    published = null;
    for (const fn of listeners) fn();
  }
}

/** Routes stream events into the ephemeral rolling preview without cloning React message arrays. */
export function updateLiveThoughtFromEvent(ev: ChatStreamEvent): void {
  if (ev.kind === 'thinking' && ev.text) {
    pushLiveThoughtChunk(ev.requestId, 'thinking', ev.text);
    return;
  }
  if (ev.kind === 'loop_thought' && ev.text) {
    pushLiveThoughtChunk(ev.requestId, ev.mode === 'drafting' ? 'drafting' : 'thinking', ev.text);
    return;
  }
  if (ev.kind === 'delta' && ev.text) {
    if (ev.text.includes('```')) {
      clearLiveThought(ev.requestId);
      return;
    }
    pushLiveThoughtChunk(ev.requestId, 'drafting', ev.text);
    return;
  }
  if (
    ev.kind === 'tool_start' ||
    ev.kind === 'question_prompt' ||
    ev.kind === 'done' ||
    ev.kind === 'cancelled' ||
    ev.kind === 'error'
  ) {
    clearLiveThought(ev.requestId);
  }
}

export function getLiveThoughtSnapshot(): LiveThoughtSnapshot | null {
  return published;
}

export function subscribeLiveThought(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
