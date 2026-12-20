import { useEffect, useRef, useState } from 'react';
import { advanceRevealCursor, computeRevealStepChars } from '@/lib/chat/chat-reveal-utils';

interface SmoothStreamRevealOpts {
  content: string;
  isStreaming: boolean;
  isLiveMessage: boolean;
  reducedMotion: boolean;
  onTick?: () => void;
}

/** Paces freshly arrived assistant text on rAF boundaries while leaving history instant. */
export function useSmoothStreamReveal({
  content,
  isStreaming,
  isLiveMessage,
  reducedMotion,
  onTick,
}: SmoothStreamRevealOpts): { displayedContent: string; isRevealing: boolean } {
  const wasLiveRef = useRef(isStreaming || isLiveMessage);
  if (isStreaming || isLiveMessage) wasLiveRef.current = true;

  const shouldAnimate = wasLiveRef.current && !reducedMotion;
  const contentRef = useRef(content);
  const onTickRef = useRef(onTick);
  const shownLenRef = useRef(shouldAnimate ? 0 : content.length);
  const [shownLen, setShownLen] = useState(shouldAnimate ? 0 : content.length);

  contentRef.current = content;
  onTickRef.current = onTick;

  useEffect(() => {
    if (!shouldAnimate) {
      shownLenRef.current = content.length;
      setShownLen(content.length);
      return;
    }
    if (shownLenRef.current > content.length) {
      shownLenRef.current = content.length;
      setShownLen(content.length);
    }
  }, [content.length, shouldAnimate]);

  const needsAdvance = shouldAnimate && shownLen < content.length;

  useEffect(() => {
    if (!needsAdvance) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const targetLen = contentRef.current.length;
      const cur = Math.min(shownLenRef.current, targetLen);
      const dt = ts - lastTs;
      lastTs = ts;
      const remaining = targetLen - cur;

      if (remaining > 0) {
        const next = advanceRevealCursor(
          contentRef.current,
          cur,
          computeRevealStepChars(remaining, dt),
        );
        if (next !== shownLenRef.current) {
          shownLenRef.current = next;
          setShownLen(next);
          onTickRef.current?.();
        }
        if (next < targetLen) {
          rafId = window.requestAnimationFrame(step);
        }
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [needsAdvance]);

  if (!shouldAnimate) {
    return { displayedContent: content, isRevealing: isStreaming };
  }
  const clampedLen = Math.min(shownLen, content.length);
  return {
    displayedContent: content.slice(0, clampedLen),
    isRevealing: isStreaming || clampedLen < content.length,
  };
}
