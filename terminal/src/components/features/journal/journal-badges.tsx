import { cn } from '@/lib/utils';
import type { JournalEntry, JournalOutcome } from '@/lib/drawings/drawing.types';

export function outcomeToneClass(outcome: JournalOutcome): string {
  if (outcome === 'WIN') return 'border-bull/40 bg-bull/16 text-bull-bright';
  if (outcome === 'LOSS') return 'border-bear/40 bg-bear/16 text-bear-bright';
  if (outcome === 'BE') return 'border-line-focus bg-elevated text-ink-secondary';
  if (outcome === 'MISSED') return 'border-amber-500/35 bg-amber-500/12 text-amber-300';
  return 'border-line bg-surface text-ink-muted';
}

export function biasToneClass(bias: JournalEntry['bias']): string {
  if (bias === 'BULLISH') return 'border-bull/35 bg-bull/12 text-bull-bright';
  if (bias === 'BEARISH') return 'border-bear/35 bg-bear/12 text-bear-bright';
  return 'border-line bg-elevated text-ink-secondary';
}

export function JournalOutcomeBadge({ outcome = 'OPEN', className }: { outcome?: JournalOutcome; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-[2px] border px-1.5 py-0.2 font-num text-[8.5px] font-semibold uppercase tracking-[0.04em]', outcomeToneClass(outcome), className)}>
      {outcome}
    </span>
  );
}

export function JournalBiasBadge({ bias, className }: { bias: JournalEntry['bias']; className?: string }) {
  const label = bias === 'BULLISH' ? 'Bull' : bias === 'BEARISH' ? 'Bear' : 'Neutral';
  return (
    <span className={cn('inline-flex items-center rounded-[2px] border px-1.5 py-0.2 font-num text-[8.5px] font-medium uppercase tracking-[0.04em]', biasToneClass(bias), className)}>
      {label}
    </span>
  );
}
