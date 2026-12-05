import { cn } from '@/lib/utils';

type DotTone = 'bull' | 'accent' | 'bear' | 'warn' | 'muted';

interface StatusDotProps {
  tone?: DotTone;
  pulse?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<DotTone, string> = {
  bull: 'bg-bull-bright',
  accent: 'bg-white',
  bear: 'bg-bear-bright',
  warn: 'bg-ink-secondary',
  muted: 'bg-ink-muted',
};

export function StatusDot({ tone = 'bull', pulse = false, className }: StatusDotProps) {
  return (
    <span
      className={cn(
        'inline-block h-1.5 w-1.5 shrink-0 rounded-full',
        TONE_CLASSES[tone],
        pulse && 'animate-heartbeat',
        className,
      )}
    />
  );
}
