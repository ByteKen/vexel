import { getSymbolSpec } from '@/constants/symbols';
import { formatPrice } from '@/lib/risk/risk-utils';
import type { Bar } from '@/lib/market/market.types';
import type { ActiveChatWatch, ChatWatchProposal, ChatWatchSuggestionStatus } from './chat-watch.types';
import type { ChatMessage } from './chat.types';

export function patchWatchStatusInMessages(
  messages: readonly ChatMessage[],
  requestId: string,
  callId: string,
  status: ChatWatchSuggestionStatus,
  meta?: { triggeredPrice?: number; triggeredBarTime?: number },
): ChatMessage[] {
  return messages.map((m) =>
    m.id !== requestId || !m.watchSuggestions
      ? m
      : {
          ...m,
          watchSuggestions: m.watchSuggestions.map((w) =>
            w.callId === callId ? { ...w, status, ...(meta ?? {}) } : w,
          ),
        },
  );
}

const WATCH_STORAGE_KEY = 'vexel.chat.watches.v1';
const MAX_ACTIVE_WATCHES = 8;

export function formatWatchConditionText(watch: ChatWatchProposal): string {
  const prec = getSymbolSpec(watch.symbol).precision;
  const fmt = (n: number | undefined) => (typeof n === 'number' && Number.isFinite(n) ? formatPrice(n, prec) : '—');
  switch (watch.condition) {
    case 'closes_above':
      return `closes above ${fmt(watch.price)}`;
    case 'closes_below':
      return `closes below ${fmt(watch.price)}`;
    case 'closes_outside':
      return `closes out of ${fmt(watch.low)}–${fmt(watch.high)}`;
    case 'closes_inside':
      return `closes inside ${fmt(watch.low)}–${fmt(watch.high)}`;
  }
}

export function formatWatchHeadline(watch: ChatWatchProposal): string {
  return `${watch.symbol} ${watch.timeframe}: ${formatWatchConditionText(watch)}`;
}

export function matchesWatchClose(watch: ChatWatchProposal, closePrice: number): boolean {
  if (!Number.isFinite(closePrice)) return false;
  switch (watch.condition) {
    case 'closes_above':
      return typeof watch.price === 'number' && Number.isFinite(watch.price) && closePrice > watch.price;
    case 'closes_below':
      return typeof watch.price === 'number' && Number.isFinite(watch.price) && closePrice < watch.price;
    case 'closes_outside':
      return (
        typeof watch.low === 'number' &&
        typeof watch.high === 'number' &&
        Number.isFinite(watch.low) &&
        Number.isFinite(watch.high) &&
        (closePrice < watch.low || closePrice > watch.high)
      );
    case 'closes_inside':
      return (
        typeof watch.low === 'number' &&
        typeof watch.high === 'number' &&
        Number.isFinite(watch.low) &&
        Number.isFinite(watch.high) &&
        closePrice >= watch.low &&
        closePrice <= watch.high
      );
  }
}

/**
 * Returns the timestamp of the latest confirmed closed candle in `bars`.
 * In live feeds (`CopyRates`), the final element is the currently forming bar,
 * so `bars[bars.length - 2]` is the newest closed bar.
 */
export function resolveBaselineClosedBarTime(bars: readonly Bar[]): number {
  if (bars.length >= 2) return bars[bars.length - 2].time;
  return bars.length === 1 ? bars[0].time : 0;
}

/**
 * Evaluates strictly newly-closed bars (everything strictly prior to the active forming
 * bar and strictly newer than `lastCheckedClosedBarTime`) so intrabar wicks never trigger.
 */
export function evaluateWatchOnBars(
  bars: readonly Bar[],
  watch: ChatWatchProposal,
  lastCheckedClosedBarTime: number,
): { matchedBar: Bar | null; nextCheckedBarTime: number } {
  if (bars.length < 2) {
    return { matchedBar: null, nextCheckedBarTime: lastCheckedClosedBarTime };
  }
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const closedBars = sorted.slice(0, -1);
  let nextCheckedBarTime = lastCheckedClosedBarTime;
  let matchedBar: Bar | null = null;

  for (const bar of closedBars) {
    if (bar.time <= lastCheckedClosedBarTime) continue;
    if (bar.time > nextCheckedBarTime) nextCheckedBarTime = bar.time;
    if (!matchedBar && matchesWatchClose(watch, bar.close)) {
      matchedBar = bar;
    }
  }
  return { matchedBar, nextCheckedBarTime };
}

export function buildWatchTriggerPrompt(watch: ChatWatchProposal, bar: Bar): string {
  const prec = getSymbolSpec(watch.symbol).precision;
  const f = (n: number) => formatPrice(n, prec);
  const condText = formatWatchConditionText(watch);
  return [
    `[Watch Triggered · ${watch.symbol} ${watch.timeframe}]`,
    `Condition met on bar close: ${condText}`,
    `Closed bar: O ${f(bar.open)} · H ${f(bar.high)} · L ${f(bar.low)} · C ${f(bar.close)}`,
    `Plan: ${watch.plan}`,
  ].join('\n');
}

export function loadActiveWatches(): ActiveChatWatch[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((w): w is ActiveChatWatch => Boolean(w && typeof w.id === 'string' && w.watch?.symbol && w.watch?.plan))
      .slice(0, MAX_ACTIVE_WATCHES);
  } catch {
    return [];
  }
}

export function saveActiveWatches(watches: readonly ActiveChatWatch[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify(watches.slice(0, MAX_ACTIVE_WATCHES)));
  } catch {
    /* ignore storage quota errors */
  }
}
