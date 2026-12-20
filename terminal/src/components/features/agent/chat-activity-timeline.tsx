import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronRight, Circle, MinusCircle } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { buildCompletedWorkSummary, buildMessageSteps, formatStepDuration } from '@/lib/chat/chat-activity-utils';
import { cn } from '@/lib/utils';
import { ChatWorkbenchCard } from './chat-workbench-card';
import type { ChatMessage } from '@/lib/chat/chat.types';

interface ChatActivityTimelineProps {
  message: ChatMessage;
  aiLabel: string;
  symbol: string;
  timeframe: string;
  isStreaming: boolean;
  pausedForInput?: boolean;
  holdLiveWorkbench?: boolean;
  onScriptComplete?: () => void;
}

const EXPAND_SPRING = { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.8 };
const COLLAPSE_EASE = { duration: 0.24, ease: [0.16, 1, 0.3, 1] as const };

export function ChatActivityTimeline({
  message,
  aiLabel,
  symbol,
  timeframe,
  isStreaming,
  pausedForInput = false,
  holdLiveWorkbench = false,
  onScriptComplete,
}: ChatActivityTimelineProps) {
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);

  const showLive = (isStreaming || holdLiveWorkbench) && !pausedForInput;
  const steps = useMemo(() => (showLive ? [] : buildMessageSteps(message, false)), [showLive, message]);
  const summary = buildCompletedWorkSummary(message);
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const hasErrors = steps.some((s) => s.status === 'error');
  const spring = reducedMotion ? { duration: 0 } : EXPAND_SPRING;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {showLive ? (
        <motion.div
          key="live-workbench"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, height: 'auto' }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, scale: 0.985 }}
          transition={reducedMotion ? { duration: 0.1 } : COLLAPSE_EASE}
          className="my-1.5 w-full overflow-hidden"
        >
          <ChatWorkbenchCard
            message={message}
            aiLabel={aiLabel}
            symbol={symbol}
            timeframe={timeframe}
            isStreaming={isStreaming}
            reducedMotion={Boolean(reducedMotion)}
            onScriptComplete={onScriptComplete}
          />
        </motion.div>
      ) : steps.length === 0 ? (
        summary ? (
          <motion.div
            key="completed-quiet"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0.08 } : COLLAPSE_EASE}
            className="my-0.5 px-1 text-[11.5px] font-medium text-[#8d8d98]"
          >
            {summary}
          </motion.div>
        ) : null
      ) : (
        <motion.div
          key="completed-summary"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0.08 } : COLLAPSE_EASE}
          className="my-0.5 w-full"
        >
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className={cn(
              'group/tl inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1 py-0.5 text-left text-[11.5px] transition-colors cursor-pointer',
              'text-[#8d8d98] hover:bg-white/[0.04] hover:text-[#e4e4ec] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45',
            )}
          >
            <span className="truncate font-medium">{summary || 'Worked'}</span>
            <motion.span
              animate={{ rotate: expanded ? 90 : 0 }}
              transition={spring}
              className="flex shrink-0 items-center text-[#7c7c88] group-hover/tl:text-[#c8c8d4]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </motion.span>
            {hasErrors ? (
              <AlertCircle className="h-3 w-3 shrink-0 text-amber-300" />
            ) : (
              <CheckCircle2 className="h-3 w-3 shrink-0 text-[#9a9aa6]" />
            )}
            <span className="shrink-0 font-num text-[11px] text-[#9e9eaa]">
              {doneCount}/{steps.length} {steps.length === 1 ? 'step' : 'steps'}
            </span>
          </button>

          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                key="steps-checklist"
                initial={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                animate={reducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                transition={spring}
                className="overflow-hidden pt-1.5"
              >
                <div className="space-y-1.5 rounded-[12px] border border-white/[0.09] bg-[#0b0b0f] px-3 py-2.5">
                  {steps.map((step) => {
                    const dur = formatStepDuration(step.durationMs);
                    return (
                      <div key={step.id} title={step.label} className="flex items-center justify-between gap-2 text-[12px] leading-snug">
                      <span className="flex min-w-0 items-center gap-2">
                        {step.status === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-bear-bright" />
                        ) : step.status === 'skipped' ? (
                          <MinusCircle className="h-3.5 w-3.5 shrink-0 text-[#6c707e]" />
                        ) : step.status === 'pending' ? (
                          <Circle className="h-3.5 w-3.5 shrink-0 text-[#6e7280]" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#6e8f80]" />
                        )}
                        <span
                          className={cn(
                            'truncate transition-colors',
                            step.status === 'error'
                              ? 'text-bear-bright'
                              : step.status === 'skipped'
                                ? 'text-[#767a88] line-through'
                                : step.status === 'pending'
                                  ? 'text-[#848896]'
                                  : 'text-[#969aa8] hover:text-[#dce0ec]',
                          )}
                        >
                          {step.label}
                        </span>
                      </span>
                      {dur && <span className="shrink-0 font-num text-[10.5px] text-[#828694]">{dur}</span>}
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
