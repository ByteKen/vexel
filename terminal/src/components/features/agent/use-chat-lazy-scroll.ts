import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_VISIBLE_MESSAGES,
  LOAD_OLDER_THRESHOLD_PX,
  PINNED_BOTTOM_THRESHOLD_PX,
  computeAnchoredScrollTop,
  computeNextVisibleCount,
  computeVisibleMessageSlice,
} from '@/lib/chat/chat-window-utils';
import type { ChatMessage } from '@/lib/chat/chat.types';

export function useChatLazyScroll(messages: readonly ChatMessage[], streaming: boolean) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_MESSAGES);
  const [showJumpDown, setShowJumpDown] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedBottomRef = useRef(true);
  const prevMsgCountRef = useRef(messages.length);
  const initialIdsRef = useRef<Set<string>>(new Set(messages.map((m) => m.id)));
  const pendingAnchorRef = useRef<{ scrollTop: number; scrollHeight: number } | null>(null);
  const loadingOlderRef = useRef(false);

  const { items: visibleMessages, hiddenCount } = useMemo(
    () => computeVisibleMessageSlice(messages, visibleCount),
    [messages, visibleCount],
  );

  // Instant bottom positioning BEFORE first paint when opening AI Chat — zero scroll-down flash.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    pinnedBottomRef.current = true;
    setShowJumpDown(false);
  }, []);

  // Preserve exact reading position when older messages prepend above.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const el = scrollRef.current;
    if (!anchor || !el) return;
    pendingAnchorRef.current = null;
    loadingOlderRef.current = false;
    el.scrollTop = computeAnchoredScrollTop(anchor.scrollTop, anchor.scrollHeight, el.scrollHeight);
  }, [visibleMessages.length]);

  const loadOlderMessages = useCallback(() => {
    if (hiddenCount <= 0 || loadingOlderRef.current) return;
    const el = scrollRef.current;
    if (el) {
      pendingAnchorRef.current = { scrollTop: el.scrollTop, scrollHeight: el.scrollHeight };
    }
    loadingOlderRef.current = true;
    setVisibleCount((cur) => computeNextVisibleCount(cur, messages.length));
  }, [hiddenCount, messages.length]);

  const handleFeedScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const pinned = el.scrollHeight - el.scrollTop - el.clientHeight < PINNED_BOTTOM_THRESHOLD_PX;
    pinnedBottomRef.current = pinned;
    setShowJumpDown(!pinned && el.scrollHeight > el.clientHeight + 80);
    if (el.scrollTop <= LOAD_OLDER_THRESHOLD_PX && hiddenCount > 0 && !loadingOlderRef.current) {
      loadOlderMessages();
    }
  }, [hiddenCount, loadOlderMessages]);

  const scrollToLatest = useCallback((smooth: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedBottomRef.current = true;
    setShowJumpDown(false);
    if (smooth) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    else el.scrollTop = el.scrollHeight;
  }, []);

  const pinToBottom = useCallback(() => {
    pinnedBottomRef.current = true;
  }, []);

  const followIfPinned = useCallback(() => {
    if (!pinnedBottomRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const lastMsg = messages[messages.length - 1];
  const lastContentLen = lastMsg?.content.length ?? 0;
  const lastThinkingLen = lastMsg?.thinking?.length ?? 0;
  const lastToolCount = lastMsg?.tools?.length ?? 0;
  const lastPlanCount = lastMsg?.planSteps?.length ?? 0;
  const lastQuestionCount = lastMsg?.questions?.length ?? 0;

  useLayoutEffect(() => {
    const delta = messages.length - prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;
    if (messages.length === 0) {
      setVisibleCount(INITIAL_VISIBLE_MESSAGES);
      initialIdsRef.current = new Set();
      return;
    }
    if (delta > 0) setVisibleCount((cur) => Math.max(INITIAL_VISIBLE_MESSAGES, cur + delta));
    if (!pinnedBottomRef.current && delta <= 0) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, lastContentLen, lastThinkingLen, lastToolCount, lastPlanCount, lastQuestionCount, streaming]);

  const isFreshMessage = useCallback(
    (id: string) => !initialIdsRef.current.has(id),
    [],
  );

  return {
    scrollRef,
    visibleMessages,
    hiddenCount,
    showJumpDown,
    loadOlderMessages,
    handleFeedScroll,
    scrollToLatest,
    pinToBottom,
    followIfPinned,
    isFreshMessage,
  };
}
