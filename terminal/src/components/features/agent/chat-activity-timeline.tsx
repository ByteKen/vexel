import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { describeChatActivity, formatToolPillLabel } from '@/lib/chat/chat-stream-utils';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/lib/chat/chat.types';

interface ChatActivityTimelineProps {
  message: ChatMessage;
  isStreaming: boolean;
}

const ACCORDION_SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.8 };
const STEP_SPRING = { type: 'spring' as const, stiffness: 460, damping: 32, mass: 0.7 };

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return '';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function ChatActivityTimeline({ message, isStreaming }: ChatActivityTimelineProps) {
  const tools = message.tools ?? [];
  const thinking = message.thinking?.trim() ?? '';
  const hasSteps = tools.length > 0 || thinking.length > 0;
  const isWaiting = isStreaming && !message.content.trim();
  const isWorkingOnTools = isStreaming && tools.some((t) => t.status === 'running');
  const activePhase = isWaiting || isWorkingOnTools || (isStreaming && thinking.length > 0 && !message.content.trim());

  const [expanded, setExpanded] = useState(activePhase);
  const userToggledRef = useRef(false);
  const thinkScrollRef = useRef<HTMLDivElement>(null);
  const [liveMs, setLiveMs] = useState(0);

  // Auto-open while running tasks/thinking, auto-collapse smoothly once the answer finishes.
  useEffect(() => {
    if (userToggledRef.current) return;
    if (activePhase) setExpanded(true);
    else if (!isStreaming && hasSteps) setExpanded(false);
  }, [activePhase, isStreaming, hasSteps]);

  useEffect(() => {
    if (!isStreaming) return;
    const origin = message.startedAtMs ?? Date.now();
    const tick = () => setLiveMs(Math.max(0, Date.now() - origin));
    tick();
    const id = window.setInterval(tick, 120);
    return () => window.clearInterval(id);
  }, [isStreaming, message.startedAtMs]);

  useEffect(() => {
    const el = thinkScrollRef.current;
    if (el && isStreaming && expanded) el.scrollTop = el.scrollHeight;
  }, [thinking, isStreaming, expanded]);

  if (!isStreaming && !hasSteps) return null;

  const hasErrors = tools.some((t) => t.status === 'error');
  const doneCount = tools.filter((t) => t.status !== 'running').length;
  const elapsedLabel = formatDuration(isStreaming ? liveMs : message.thinkingMs);

  let headerText: string;
  if (isStreaming) {
    headerText = describeChatActivity(message);
  } else {
    const parts: string[] = [];
    if (thinking.length > 0) {
      parts.push(elapsedLabel ? `Thought for ${elapsedLabel}` : 'Thought');
    } else if (elapsedLabel && tools.length > 0) {
      parts.push(`Completed in ${elapsedLabel}`);
    }
    if (tools.length > 0) {
      parts.push(`${doneCount} ${doneCount === 1 ? 'task' : 'tasks'}`);
    }
    headerText = parts.join(' · ') || 'Activity';
  }

  return (
    <div className="my-1 w-full">
      <button
        type="button"
        onClick={() => {
          if (!hasSteps) return;
          userToggledRef.current = true;
          setExpanded((v) => !v);
        }}
        className={cn(
          'group/tl inline-flex max-w-full items-center gap-2 rounded-[6px] px-2 py-1 text-left transition-colors',
          hasSteps ? 'hover:bg-white/[0.05] cursor-pointer' : 'cursor-default',
          expanded && hasSteps && 'bg-white/[0.04]',
        )}
      >
        {isStreaming ? (
          <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/45 opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
          </span>
        ) : hasErrors ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        ) : (
          <Sparkles className="h-3 w-3 shrink-0 text-ink-muted transition-colors group-hover/tl:text-ink-secondary" />
        )}

        <span
          className={cn(
            'truncate text-[12px] font-medium tracking-[-0.005em]',
            isStreaming ? 'text-ink' : 'text-ink-secondary group-hover/tl:text-ink',
          )}
        >
          {headerText}
        </span>

        {isStreaming && elapsedLabel && (
          <span className="shrink-0 font-num text-[11px] text-ink-muted">{elapsedLabel}</span>
        )}

        {hasSteps && (
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={ACCORDION_SPRING}
            className="flex shrink-0 items-center text-ink-muted"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </motion.span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {expanded && hasSteps && (
          <motion.div
            key="timeline-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={ACCORDION_SPRING}
            className="overflow-hidden"
          >
            <div className="mt-1 ml-2.5 space-y-2 border-l border-white/12 pl-3 pb-1 pt-0.5">
              {thinking.length > 0 && (
                <div
                  ref={thinkScrollRef}
                  className="max-h-[168px] overflow-y-auto rounded-[6px] border border-white/8 bg-[#0b0b0e] px-2.5 py-2 text-[11.5px] leading-[1.55] whitespace-pre-wrap text-ink-muted select-text"
                >
                  {thinking}
                </div>
              )}

              {tools.length > 0 && (
                <div className="space-y-1.5">
                  {tools.map((t) => (
                    <motion.div
                      key={t.callId}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={STEP_SPRING}
                      title={t.summary || t.name}
                      className="flex items-start justify-between gap-2 text-[11.5px] leading-snug"
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        {t.status === 'running' ? (
                          <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-white/80" />
                        ) : t.status === 'error' ? (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bear-bright" />
                        ) : (
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bull-bright" />
                        )}
                        <div className="min-w-0">
                          <span className={cn('font-medium', t.status === 'error' ? 'text-bear-bright' : 'text-ink-secondary')}>
                            {formatToolPillLabel(t.name)}
                          </span>
                          {t.summary && (
                            <span className={cn('ml-1.5 break-words', t.status === 'error' ? 'text-bear-bright/80' : 'text-ink-muted')}>
                              {t.summary}
                            </span>
                          )}
                        </div>
                      </div>
                      {t.durationMs !== undefined && (
                        <span className="shrink-0 font-num text-[10.5px] text-ink-muted/80">
                          {formatDuration(t.durationMs)}
                        </span>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
