import taviLogoUrl from '@/assets/tavi-logo.png';
import { cn } from '@/lib/utils';

interface TaviMarkProps {
  className?: string;
}

export function TaviMark({ className }: TaviMarkProps) {
  return (
    <img
      src={taviLogoUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn('h-4 w-4 shrink-0 object-contain select-none', className)}
    />
  );
}
