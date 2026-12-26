import { useEffect, useState } from 'react';
import {
  Activity, AlertCircle, ArrowRight, CheckCircle2, Loader2, RefreshCw, RotateCcw, Shield, Sparkles, Square, TrendingUp,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import type { LoopAttemptRecord, LoopConfig } from '@/lib/backtest/backtest-loop.types';

interface BacktestLoopPipelineProps {
  running: boolean;
  attempts: readonly LoopAttemptRecord[];
  plannedTotal: number | null;
  config: LoopConfig;
  statusText: string;
  error?: string | null;
  startedAtMs: number | null;
  elapsedMs: number;
  onStop: () => void;
  onNewLoop: () => void;
}

function fmtElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`;
}

function detectStageBadge(statusText: string, mode: LoopConfig['mode'], running: boolean, hasError: boolean): string {
  if (!running) return hasError ? 'Stopped' : 'Complete';
  if (mode === 'script_optimize') return 'Grid Sweep';
  const low = statusText.toLowerCase();
  if (low.includes('refining')) return 'Refining';
  if (low.includes('pivoting')) return 'Pivoting';
  if (low.includes('designing')) return 'Exploring';
  return 'Testing';
}

export function BacktestLoopPipeline({
  running,
  attempts,
  plannedTotal,
  config,
  statusText,
  error = null,
  startedAtMs,
  elapsedMs,
  onStop,
  onNewLoop,
}: BacktestLoopPipelineProps) {
  const reducedMotion = useReducedMotion();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running || !startedAtMs) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running, startedAtMs]);

  const liveMs = running && startedAtMs ? Math.max(0, now - startedAtMs) : elapsedMs;
  const total = attempts.length;
  const failedTrades = attempts.filter((a) => a.reachedGate === 0).length;
  const failedPerf = attempts.filter((a) => a.reachedGate === 1).length;
  const failedRisk = attempts.filter((a) => a.reachedGate === 2).length;
  const failedOos = attempts.filter((a) => a.reachedGate === 3).length;
  const passed = attempts.filter((a) => a.reachedGate === 4).length;

  const clearedTrades = total - failedTrades;
  const clearedPerf = clearedTrades - failedPerf;
  const clearedRisk = clearedPerf - failedRisk;
  const latest = attempts[attempts.length - 1] ?? null;

  const isGridSweep = config.mode === 'script_optimize';
  const targetWinners = Math.max(1, config.targetWinners || 2);
  const budgetMs = Math.max(5, config.timeBudgetMin || 30) * 60_000;
  const progressPct = !running
    ? 100
    : isGridSweep && plannedTotal && plannedTotal > 0
      ? Math.max(4, Math.min(96, Math.round((total / plannedTotal) * 100)))
      : Math.max(4, Math.min(96, Math.round(Math.max(passed / targetWinners, liveMs / budgetMs) * 100)));
  const stageBadge = detectStageBadge(statusText, config.mode, running, Boolean(error));

  const stages = [
    { gate: 0 as const, label: '1 · Activity', sub: 'Min trades & syntax', icon: Activity, cleared: clearedTrades, dropped: failedTrades, oos: false },
    { gate: 1 as const, label: '2 · Performance', sub: 'PF / Return / Win %', icon: TrendingUp, cleared: clearedPerf, dropped: failedPerf, oos: false },
    { gate: 2 as const, label: '3 · Risk & Stress', sub: 'DD / Ulcer / MC gates', icon: Shield, cleared: clearedRisk, dropped: failedRisk, oos: false },
    { gate: 3 as const, label: `4 · Never-Seen ${config.oosPct}%`, sub: 'Out-of-sample firewall', icon: Sparkles, cleared: passed, dropped: failedOos, oos: true },
  ];

  return (
    <div className={cn(running ? 'apple-ring-border rounded-[12px] p-[2px] shadow-[0_8px_28px_rgba(0,0,0,0.35)]' : 'rounded-[10px] border border-line')}>
      <div className={cn('bg-surface p-3 shadow-xs', running ? 'rounded-[10px]' : 'rounded-[9px]')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
              !running && error
                ? 'border-bear/45 bg-bear/12 text-bear-bright'
                : running || passed > 0 ? 'border-bull/45 bg-bull/12 text-bull-bright' : 'border-line bg-elevated text-ink-secondary',
            )}
          >
            {running ? <Loader2 className="h-3 w-3 animate-spin" /> : error ? <AlertCircle className="h-3 w-3" /> : passed > 0 ? <CheckCircle2 className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
            <span>{stageBadge}</span>
          </span>

          <div className="min-w-0 max-w-[360px] overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={statusText}
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="block truncate text-[11px] text-ink-secondary"
              >
                {statusText || 'Ready'}
              </motion.span>
            </AnimatePresence>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex items-center gap-2.5 font-num text-[10.5px]">
            <span className="text-ink-secondary">
              <strong className="text-ink">{total}</strong>{isGridSweep && plannedTotal ? `/${plannedTotal}` : ''} tested
            </span>
            <span className="text-bull-bright">
              <strong>{isGridSweep ? passed : `${passed}/${targetWinners}`}</strong> OOS
            </span>
            <span className="text-ink-muted">
              {fmtElapsed(liveMs)}{running && !isGridSweep ? ` / ${config.timeBudgetMin}m` : ''}
            </span>
          </div>

          {running ? (
            <button type="button" onClick={onStop} className="inline-flex h-[24px] items-center gap-1 rounded-[5px] border border-bear/50 bg-bear/14 px-2.5 text-[10px] font-semibold text-bear-bright transition-colors hover:bg-bear/22 cursor-pointer">
              <Square className="h-2.5 w-2.5 fill-current" /><span>Stop</span>
            </button>
          ) : (
            <button type="button" onClick={onNewLoop} className="inline-flex h-[24px] items-center gap-1 rounded-[5px] border border-line bg-elevated px-2.5 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer">
              <RotateCcw className="h-2.5 w-2.5" /><span>New Loop</span>
            </button>
          )}
        </div>
      </div>

      {/* Progress & time budget rail */}
      <div className="relative mt-2.5 h-[5px] w-full overflow-hidden rounded-full bg-surface-deep">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-bull/80 to-bull-bright"
          initial={false}
          animate={{ width: `${progressPct}%` }}
          transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 180, damping: 28 }}
        />
        {running && !reducedMotion && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            initial={{ x: '-30%' }}
            animate={{ x: '100%' }}
            transition={{ repeat: Infinity, duration: 2.0, ease: 'linear' }}
          >
            <div className="h-full w-[24%] bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          </motion.div>
        )}
      </div>

      {/* 4-Stage Qualification Pipeline */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {stages.map((st, idx) => {
          const Icon = st.icon;
          const isDropPulse = Boolean(latest && latest.reachedGate === st.gate);
          const isPassPulse = Boolean(latest && latest.reachedGate === 4 && st.oos);
          const ratio = total > 0 ? Math.round((st.cleared / total) * 100) : 0;

          return (
            <motion.div
              key={st.label}
              animate={
                reducedMotion
                  ? undefined
                  : isPassPulse
                    ? { borderColor: ['rgba(20,212,176,0.9)', 'rgba(20,212,176,0.35)'] }
                    : isDropPulse
                      ? { borderColor: ['rgba(245,80,94,0.65)', 'rgba(255,255,255,0.08)'] }
                      : undefined
              }
              transition={{ duration: 0.55 }}
              className={cn(
                'relative flex flex-col gap-1 rounded-[6px] border px-2.5 py-2',
                st.oos
                  ? 'border-bull/30 bg-bull/[0.05]'
                  : 'border-line-muted bg-surface-deep/80',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className={cn('inline-flex items-center gap-1 text-[10px] font-semibold', st.oos ? 'text-bull-bright' : 'text-ink')}>
                  <Icon className="h-3 w-3 shrink-0" />
                  <span className="truncate">{st.label}</span>
                </span>
                {idx < stages.length - 1 && (
                  <ArrowRight className="hidden h-2.5 w-2.5 shrink-0 text-ink-muted/60 lg:block" />
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2 font-num">
                <span className={cn('text-[12.5px] font-bold', st.oos && st.cleared > 0 ? 'text-bull-bright' : 'text-ink')}>
                  {st.cleared}
                  <span className="ml-1 font-sans text-[9.5px] font-normal text-ink-muted">
                    {st.oos ? 'passed' : 'cleared'}
                  </span>
                </span>
                <span className={cn('text-[10px]', st.dropped > 0 ? 'text-bear-bright/90' : 'text-ink-muted')}>
                  {st.dropped} drop
                </span>
              </div>

              <div className="h-[3px] w-full overflow-hidden rounded-full bg-elevated">
                <motion.div
                  className={cn('h-full rounded-full', st.oos ? 'bg-bull-bright' : 'bg-white/45')}
                  initial={false}
                  animate={{ width: `${ratio}%` }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.3 }}
                />
              </div>
              <span className="truncate text-[9px] text-ink-muted">{st.sub}</span>
            </motion.div>
          );
        })}
      </div>
    </div>
    </div>
  );
}
