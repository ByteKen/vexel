export const INITIAL_VISIBLE_MESSAGES = 8;
export const LAZY_LOAD_BATCH_SIZE = 10;
export const LOAD_OLDER_THRESHOLD_PX = 96;
export const PINNED_BOTTOM_THRESHOLD_PX = 44;

export interface VisibleMessageSlice<T> {
  items: readonly T[];
  hiddenCount: number;
  startIndex: number;
}

export function computeVisibleMessageSlice<T>(
  messages: readonly T[],
  visibleCount: number,
): VisibleMessageSlice<T> {
  const total = messages.length;
  if (total === 0) return { items: [], hiddenCount: 0, startIndex: 0 };
  const clamped = Math.max(INITIAL_VISIBLE_MESSAGES, Math.min(total, visibleCount));
  const startIndex = Math.max(0, total - clamped);
  return {
    items: messages.slice(startIndex),
    hiddenCount: startIndex,
    startIndex,
  };
}

export function computeNextVisibleCount(
  currentVisible: number,
  totalMessages: number,
  batchSize = LAZY_LOAD_BATCH_SIZE,
): number {
  return Math.min(totalMessages, Math.max(INITIAL_VISIBLE_MESSAGES, currentVisible) + batchSize);
}

/** Preserves the user's exact viewport reading position when older messages prepend above. */
export function computeAnchoredScrollTop(
  prevScrollTop: number,
  prevScrollHeight: number,
  nextScrollHeight: number,
): number {
  const delta = nextScrollHeight - prevScrollHeight;
  return Math.max(0, prevScrollTop + Math.max(0, delta));
}
