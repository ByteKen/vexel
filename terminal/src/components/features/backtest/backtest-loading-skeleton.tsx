import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

interface BacktestStageTransitionProps {
  stageKey: string;
  fadeLift?: boolean;
  children: ReactNode;
}

/** Smoothly transitions Idle/Skeleton states and unveils completed Backtest results with a directional curtain reveal. */
export function BacktestStageTransition({ stageKey, fadeLift = false, children }: BacktestStageTransitionProps) {
  const reducedMotion = useReducedMotion();
  const revealInitial = reducedMotion
    ? { opacity: 1 }
    : fadeLift
      ? { opacity: 0.35, clipPath: 'inset(0% 0% 100% 0% round 10px)', y: 8 }
      : { opacity: 0 };
  const revealAnimate = reducedMotion
    ? { opacity: 1 }
    : fadeLift
      ? { opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 0px)', y: 0 }
      : { opacity: 1 };
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={stageKey}
        initial={revealInitial}
        animate={revealAnimate}
        exit={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
        transition={fadeLift ? { duration: 0.46, ease: [0.16, 1, 0.3, 1] } : { duration: 0.16, ease: 'easeOut' }}
        className="relative h-full"
      >
        {children}
        {fadeLift && !reducedMotion && (
          <motion.div
            aria-hidden="true"
            initial={{ top: '0%', opacity: 0.85 }}
            animate={{ top: '100%', opacity: 0 }}
            transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-bull-bright/75 to-transparent"
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
}

interface BacktestLoadingSkeletonProps {
  scriptName: string | null;
  symbol: string;
  timeframe: string;
  barCount: number;
}

/** Layout-matched skeleton shown while Backtest evaluates Pine strategy bars off-thread. */
export function BacktestLoadingSkeleton({
  scriptName,
  symbol,
  timeframe,
  barCount,
}: BacktestLoadingSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Simulating ${barCount.toLocaleString()} ${symbol} ${timeframe} bars`}
      className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden bg-surface-deep/45 p-1.5 lg:flex-row"
    >
      {/* Left metrics column matching BacktestOverviewView */}
      <div className="flex w-full shrink-0 flex-col gap-1.5 lg:w-[348px] xl:w-[376px]">
        <div className="rounded-[6px] border border-line bg-surface px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="chat-skeleton-bar h-[8px] w-16 rounded-full" />
            <span className="chat-skeleton-bar h-[8px] w-20 rounded-full [animation-delay:80ms]" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="chat-skeleton-bar h-[16px] w-28 rounded-[4px] [animation-delay:120ms]" />
            <span className="chat-skeleton-bar h-[14px] w-14 rounded-[4px] [animation-delay:160ms]" />
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-surface-deep">
            <div className="chat-progress-indeterminate h-full w-[42%] rounded-full" />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="chat-skeleton-bar h-[7px] w-14 rounded-full" />
            <span className="chat-skeleton-bar h-[7px] w-16 rounded-full [animation-delay:100ms]" />
            <span className="chat-skeleton-bar h-[7px] w-14 rounded-full [animation-delay:180ms]" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {[0, 90, 180, 270].map((delay) => (
            <div key={delay} className="flex flex-col gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="chat-skeleton-bar h-[8px] w-16 rounded-full" style={{ animationDelay: `${delay}ms` }} />
                <span className="chat-skeleton-bar h-[3px] w-8 rounded-full" style={{ animationDelay: `${delay + 60}ms` }} />
              </div>
              <span className="chat-skeleton-bar h-[13px] w-20 rounded-[4px]" style={{ animationDelay: `${delay + 100}ms` }} />
              <span className="chat-skeleton-bar h-[8px] w-28 rounded-full" style={{ animationDelay: `${delay + 140}ms` }} />
            </div>
          ))}
        </div>

        <div className="rounded-[6px] border border-line bg-surface px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="chat-skeleton-bar h-[8px] w-20 rounded-full" />
            <span className="chat-skeleton-bar h-[8px] w-14 rounded-full [animation-delay:120ms]" />
            <span className="chat-skeleton-bar h-[8px] w-20 rounded-full [animation-delay:200ms]" />
          </div>
          <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-surface-deep">
            <div className="chat-skeleton-bar h-full w-full" />
          </div>
        </div>
      </div>

      {/* Right equity curve panel skeleton */}
      <div className="relative flex min-h-[168px] min-w-0 flex-1 flex-col justify-between overflow-hidden rounded-[6px] border border-line bg-surface p-3">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-surface-deep">
          <div className="chat-progress-indeterminate h-full w-[38%]" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-elevated/80 px-2.5 py-1 text-[10.5px] text-ink-secondary">
            <Loader2 className="h-3 w-3 animate-spin text-bull-bright" />
            <span className="chat-shimmer-text font-medium">
              Simulating {barCount.toLocaleString()} {symbol} {timeframe} bars…
            </span>
          </div>
          {scriptName && (
            <span className="max-w-[220px] truncate font-num text-[10px] text-ink-muted">
              {scriptName}
            </span>
          )}
        </div>

        <div className="my-auto flex flex-col gap-3 py-4 opacity-80">
          <div className="flex items-end gap-2 px-1">
            {[28, 36, 32, 44, 40, 54, 48, 62, 58, 70, 65, 78, 74, 86].map((h, i) => (
              <span
                key={i}
                className="chat-skeleton-bar flex-1 rounded-t-[3px]"
                style={{ height: `${Math.round(h * 0.72)}px`, animationDelay: `${(i % 6) * 110}ms` }}
              />
            ))}
          </div>
          <div className="flex items-center justify-between">
            <span className="chat-skeleton-bar h-[7px] w-16 rounded-full" />
            <span className="chat-skeleton-bar h-[7px] w-16 rounded-full [animation-delay:140ms]" />
            <span className="chat-skeleton-bar h-[7px] w-16 rounded-full [animation-delay:280ms]" />
          </div>
        </div>
      </div>
    </div>
  );
}
