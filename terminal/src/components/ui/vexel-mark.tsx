import { cn } from '@/lib/utils';

interface VexelMarkProps {
  className?: string;
}

export function VexelMark({ className }: VexelMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('h-4 w-4 text-white', className)}
    >
      <path
        d="M3.5 5.25L12 19.5L20.5 5.25"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M8.5 5.25L12 11.25L15.5 5.25"
        stroke="#8e8e8e"
        strokeWidth="1.6"
        strokeLinecap="square"
      />
    </svg>
  );
}
