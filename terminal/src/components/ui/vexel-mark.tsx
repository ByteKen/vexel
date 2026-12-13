import vexelLogoUrl from '@/assets/vexel-logo.png';
import { cn } from '@/lib/utils';

interface VexelMarkProps {
  className?: string;
}

export function VexelMark({ className }: VexelMarkProps) {
  return (
    <img
      src={vexelLogoUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn('h-4 w-4 shrink-0 object-contain select-none', className)}
    />
  );
}
