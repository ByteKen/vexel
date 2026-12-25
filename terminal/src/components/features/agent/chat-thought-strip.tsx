import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  formatLivePreviewText,
  getLiveThoughtSnapshot,
  subscribeLiveThought,
} from '@/lib/chat/chat-thought-preview';
import type { LiveThoughtMode } from '@/lib/chat/chat-thought-preview';

interface ChatThoughtStripProps {
  messageId: string;
  reducedMotion: boolean;
  onModeChange?: (mode: LiveThoughtMode | null) => void;
}

const STRIP_EASE = { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const };

/**
 * Renders a constant-memory rolling preview of live reasoning or prose drafting.
 * Subscribes via external store so parent message lists perform zero re-renders per token.
 */
export function ChatThoughtStrip({ messageId, reducedMotion, onModeChange }: ChatThoughtStripProps) {
  const snap = useSyncExternalStore(subscribeLiveThought, getLiveThoughtSnapshot, () => null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const onModeRef = useRef(onModeChange);
  onModeRef.current = onModeChange;

  const activeSnap = snap && snap.requestId === messageId ? snap : null;
  const displayText = useMemo(
    () => (activeSnap ? formatLivePreviewText(activeSnap.text) : ''),
    [activeSnap],
  );
  const isActive = displayText.length > 0;
  const liveMode: LiveThoughtMode | null = isActive && activeSnap ? activeSnap.mode : null;

  useEffect(() => {
    onModeRef.current?.(liveMode);
  }, [liveMode]);

  useEffect(() => () => {
    onModeRef.current?.(null);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isActive) return;
    if (reducedMotion) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    let rafId = 0;
    const easeScroll = () => {
      const target = Math.max(0, el.scrollHeight - el.clientHeight);
      const diff = target - el.scrollTop;
      if (diff > 0.75) {
        el.scrollTop += diff * 0.26;
        rafId = window.requestAnimationFrame(easeScroll);
      } else {
        el.scrollTop = target;
      }
    };
    rafId = window.requestAnimationFrame(easeScroll);
    return () => window.cancelAnimationFrame(rafId);
  }, [displayText, isActive, reducedMotion]);

  const modeLabel = activeSnap?.mode === 'drafting' ? 'Drafting' : 'Thinking';

  return (
    <AnimatePresence initial={false}>
      {isActive && activeSnap && (
        <motion.div
          key="thought-strip"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={reducedMotion ? { duration: 0.08 } : STRIP_EASE}
          className="overflow-hidden border-t border-white/[0.06] bg-elevated/85"
        >
          <div className="px-3 py-2">
            <div className="mb-1 flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={
                  reducedMotion
                    ? 'h-1.5 w-1.5 rounded-full bg-sky-300/80'
                    : 'h-1.5 w-1.5 rounded-full bg-sky-300/90 animate-heartbeat'
                }
              />
              <span className="text-[10px] font-medium uppercase tracking-[0.07em] text-ink-muted">
                {modeLabel}
              </span>
            </div>
            <div ref={scrollRef} className="chat-mask-top max-h-[44px] overflow-hidden">
              <p className="whitespace-pre-wrap break-words pt-0.5 pb-0.5 text-[11.5px] leading-[1.46] text-ink-secondary">
                {displayText}
                <span className="chat-caret-blink ml-0.5 inline-block h-[10px] w-[1.5px] translate-y-[1px] bg-sky-300/85 align-baseline" />
              </p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
