import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, CheckCircle2, ChevronRight, Circle, FileCode2, Layers, Loader2, MinusCircle, RefreshCw, Terminal } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildMessageSteps, extractStreamingCodePreview, formatElapsedCompact,
  formatScriptLangBadge, formatStepDuration,
} from '@/lib/chat/chat-activity-utils';
import { describeChatActivity } from '@/lib/chat/chat-stream-utils';
import { cn } from '@/lib/utils';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChatScriptStreamStage } from './chat-script-stage';
import { ChatThoughtStrip } from './chat-thought-strip';
import type { ChatActivityStep } from '@/lib/chat/chat-activity-utils';
import type { LiveThoughtMode } from '@/lib/chat/chat-thought-preview';
import type { ChatMessage } from '@/lib/chat/chat.types';

interface ChatWorkbenchCardProps {
  message: ChatMessage;
  aiLabel: string;
  symbol: string;
  timeframe: string;
  isStreaming: boolean;
  reducedMotion: boolean;
  onScriptComplete?: () => void;
}

const ACTIVE_PILL_SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.78 };
const STEP_EASE = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

function StepIcon({ status, reducedMotion }: { status: ChatActivityStep['status']; reducedMotion: boolean }) {
  if (status === 'running') return <Loader2 className={cn('h-3.5 w-3.5 shrink-0 text-ink', !reducedMotion && 'animate-spin')} />;
  if (status === 'error') return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-bear-bright" />;
  if (status === 'skipped') return <MinusCircle className="h-3.5 w-3.5 shrink-0 text-ink-muted" />;
  if (status === 'pending') return <Circle className="h-3.5 w-3.5 shrink-0 text-ink-muted" />;
  return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ink-secondary/80" />;
}

function sliceActiveWindow(steps: ChatActivityStep[], maxCount = 5): ChatActivityStep[] {
  if (steps.length <= maxCount) return steps;
  const activeIdx = steps.findIndex((s) => s.status === 'running');
  if (activeIdx < 0) return steps.slice(-maxCount);
  const start = Math.max(0, Math.min(steps.length - maxCount, activeIdx - 2));
  return steps.slice(start, start + maxCount);
}

function findPrimaryActiveId(steps: ChatActivityStep[]): string | null {
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    if (steps[i].status === 'running') return steps[i].id;
  }
  const tail = steps[steps.length - 1];
  if (tail && tail.status !== 'done' && tail.status !== 'pending' && tail.status !== 'skipped') return tail.id;
  return null;
}

function stepTextTone(status: ChatActivityStep['status'], isActive: boolean): string {
  if (isActive) return 'text-ink';
  if (status === 'done') return 'text-ink-muted';
  if (status === 'skipped') return 'text-ink-muted line-through';
  if (status === 'pending') return 'text-ink-muted';
  return 'text-bear-bright';
}

export function ChatWorkbenchCard({
  message, aiLabel, symbol, timeframe, isStreaming, reducedMotion, onScriptComplete,
}: ChatWorkbenchCardProps) {
  const [liveMs, setLiveMs] = useState(0);
  const [typedLines, setTypedLines] = useState(0);
  const [thoughtMode, setThoughtMode] = useState<LiveThoughtMode | null>(null);
  const thoughtActive = thoughtMode !== null;

  useEffect(() => {
    const origin = message.startedAtMs ?? Date.now();
    const tick = () => {
      const pauseOffset = (message.pausedMs ?? 0) + (message.questionPausedAtMs ? Math.max(0, Date.now() - message.questionPausedAtMs) : 0);
      setLiveMs(Math.max(0, Date.now() - origin - pauseOffset));
    };
    tick();
    if (!isStreaming) return;
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [message.startedAtMs, message.pausedMs, message.questionPausedAtMs, isStreaming]);

  const codePreview = useMemo(() => extractStreamingCodePreview(message.content), [message.content]);
  const steps = useMemo(() => buildMessageSteps(message, true, thoughtMode), [message, thoughtMode]);
  const isCodeMode = Boolean(codePreview && (codePreview.isOpen || codePreview.rawBody.trim().length > 0));
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const hasRunning = steps.some((s) => s.status === 'running');
  const progressPct = steps.length > 0
    ? Math.min(100, Math.max(8, Math.round(((doneCount + (hasRunning ? 0.35 : 0)) / steps.length) * 100)))
    : 0;
  const visibleSteps = useMemo(() => sliceActiveWindow(steps, thoughtActive ? 4 : 5), [steps, thoughtActive]);
  const primaryActiveId = useMemo(() => findPrimaryActiveId(visibleSteps), [visibleSteps]);
  const hasExplicitPlan = Boolean(message.planSteps?.length);
  const isLoopTurn = Boolean(message.tools?.some((t) => t.name === 'start_backtest_loop' || t.name.startsWith('loop_')));
  const headerRoot = isCodeMode ? 'Scripts' : aiLabel;
  const headerLeaf = isCodeMode && codePreview ? codePreview.title : isLoopTurn ? 'Backtest Loop' : hasExplicitPlan ? 'Plan' : 'Activity';
  const shownLineCount = isCodeMode && codePreview ? Math.max(1, typedLines || (reducedMotion ? codePreview.totalLines : 1)) : 0;
  const headerMeta = isCodeMode
    ? `${shownLineCount} ${shownLineCount === 1 ? 'line' : 'lines'}`
    : steps.length > 0 ? `${doneCount}/${steps.length} ${steps.length === 1 ? 'step' : 'steps'}` : `${symbol} ${timeframe}`;
  const HeaderIcon = isCodeMode ? FileCode2 : isLoopTurn ? RefreshCw : hasExplicitPlan ? Terminal : Layers;
  const elapsedLabel = !isStreaming && message.thinkingMs ? formatElapsedCompact(message.thinkingMs, true) : formatElapsedCompact(liveMs, true);
  const initialLabel = symbol ? `Reviewing ${symbol} ${timeframe} context` : 'Reviewing request';
  const pillLayoutId = reducedMotion ? undefined : `wb-active-${message.id}`;

  return (
    <div className="w-full overflow-hidden rounded-[10px] border border-line bg-surface-deep shadow-[0_8px_24px_rgba(0,0,0,0.42)]">
      <div className="relative flex h-[32px] items-center justify-between gap-2 border-b border-line-muted bg-elevated px-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${isCodeMode ? 'code' : headerLeaf}-${headerRoot}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }} className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
            <HeaderIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <span className="truncate text-ink-muted">{headerRoot}</span>
            <ChevronRight className="h-3 w-3 shrink-0 text-ink-muted" />
            <span className="truncate font-medium text-ink">{headerLeaf}</span>
          </motion.div>
        </AnimatePresence>
        <span className="shrink-0 font-num text-[10.5px] text-ink-muted">{headerMeta}</span>

        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden">
          {isCodeMode || steps.length === 0 ? (
            !reducedMotion && <div className="chat-progress-indeterminate h-full w-2/5 rounded-full" />
          ) : (
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-white/25 via-white/60 to-white/95"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 28 }}
            />
          )}
        </div>
      </div>

      {isCodeMode && codePreview ? (
        <ChatScriptStreamStage
          fenceIndex={codePreview.fenceIndex}
          rawBody={codePreview.rawBody}
          lang={codePreview.lang}
          isStreaming={isStreaming}
          reducedMotion={reducedMotion}
          onLineCountChange={setTypedLines}
          onComplete={onScriptComplete}
        />
      ) : (
        <div className="flex flex-col">
          <div className="px-2.5 py-2">
            {visibleSteps.length === 0 ? (
              <motion.div
                key="initial-stage"
                initial={reducedMotion ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={STEP_EASE}
                className="flex flex-col gap-1.5"
              >
                <div className="relative flex items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] text-ink">
                  <motion.span
                    layoutId={pillLayoutId}
                    aria-hidden="true"
                    transition={ACTIVE_PILL_SPRING}
                    className="pointer-events-none absolute inset-0 rounded-[7px] bg-white/[0.045] ring-1 ring-inset ring-white/[0.08]"
                  />
                  <Loader2 className={cn('relative z-10 h-3.5 w-3.5 shrink-0 text-ink', !reducedMotion && 'animate-spin')} />
                  <span className="relative z-10 truncate font-medium">{initialLabel}</span>
                </div>
                {!thoughtActive && (
                  <div aria-hidden="true" className="space-y-2 px-2.5 pt-1 pb-0.5">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full border border-white/[0.11]" />
                      <span className="chat-skeleton-bar h-[6px] w-[58%] rounded-full" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full border border-white/[0.09]" />
                      <span className="chat-skeleton-bar h-[6px] w-[42%] rounded-full [animation-delay:180ms]" />
                    </div>
                  </div>
                )}
              </motion.div>
            ) : (
              <div className="flex flex-col gap-0.5">
                {visibleSteps.map((step, idx) => {
                  const isPrimary = step.id === primaryActiveId;
                  const isActive = step.status === 'running' || isPrimary;
                  const dur = formatStepDuration(step.durationMs);
                  return (
                    <motion.div
                      key={step.id}
                      layout={reducedMotion ? false : 'position'}
                      initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={reducedMotion ? { duration: 0 } : { ...STEP_EASE, delay: Math.min(idx * 0.03, 0.12) }}
                      className={cn(
                        'relative flex items-center justify-between gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] leading-snug transition-colors duration-200',
                        stepTextTone(step.status, isActive),
                      )}
                    >
                      {isPrimary ? (
                        <motion.span
                          layoutId={pillLayoutId}
                          aria-hidden="true"
                          transition={ACTIVE_PILL_SPRING}
                          className="pointer-events-none absolute inset-0 rounded-[7px] bg-white/[0.05] ring-1 ring-inset ring-white/[0.08]"
                        />
                      ) : isActive ? (
                        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[7px] bg-white/[0.035] ring-1 ring-inset ring-white/[0.06]" />
                      ) : null}
                      <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2">
                        <StepIcon status={step.status} reducedMotion={reducedMotion} />
                        <span className={cn('truncate', isActive && 'font-medium')}>{step.label}</span>
                      </span>
                      {dur && <span className="relative z-10 shrink-0 font-num text-[10.5px] text-ink-muted">{dur}</span>}
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
          <ChatThoughtStrip messageId={message.id} reducedMotion={reducedMotion} onModeChange={setThoughtMode} />
        </div>
      )}

      <div className="flex h-[32px] items-center justify-between gap-2 border-t border-line-muted bg-elevated px-3 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="chat-status-orb" aria-hidden="true" />
          <span className="chat-shimmer-text truncate font-medium">
            {thoughtMode === 'thinking' && !isCodeMode && !message.tools?.some((t) => t.status === 'running')
              ? `${message.planFocus?.trim() || message.planSteps?.find((s) => s.status === 'in_progress')?.title || 'Thinking'}…`
              : describeChatActivity(message)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-num text-[11px] text-ink-muted">
          {isLoopTurn && (
            <button type="button" onClick={() => { useBacktestLoopStore.getState().requestBacktestLoopTab(); useWorkspaceStore.getState().setBlotterTab('backtest'); }} className="inline-flex items-center gap-0.5 font-sans text-[10.5px] font-medium text-ink-secondary transition-colors hover:text-white cursor-pointer">
              <span>Backtest</span><ArrowUpRight className="h-3 w-3" />
            </button>
          )}
          {isCodeMode && codePreview && <span className="text-ink-muted">{formatScriptLangBadge(codePreview.lang)}</span>}
          <span>{elapsedLabel}</span>
        </div>
      </div>
    </div>
  );
}
