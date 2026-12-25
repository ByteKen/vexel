import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  badge?: string | number;
  dot?: boolean;
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutGroup: string;
  variant?: 'underline' | 'pill';
  className?: string;
  itemClassName?: string;
}

const SPRING_TRANSITION = { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.6 };

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  layoutGroup,
  variant = 'underline',
  className,
  itemClassName,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        'relative flex items-center',
        variant === 'pill' && 'rounded-[4px] bg-surface-deep p-0.5 border border-line',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative z-10 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
              variant === 'underline'
                ? 'px-2.5 py-2 text-[11px] font-medium'
                : 'flex-1 rounded-[3px] px-2 py-1 text-[11px] font-medium',
              active ? 'text-ink' : 'text-ink-secondary hover:text-ink',
              itemClassName,
            )}
          >
            {active && variant === 'pill' && (
              <motion.span
                layoutId={`${layoutGroup}-pill`}
                transition={SPRING_TRANSITION}
                className="absolute inset-0 -z-10 rounded-[3px] bg-hover border border-line-focus/80"
              />
            )}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={cn(
                  'font-num text-[10px]',
                  active ? 'text-accent-bright' : 'text-ink-muted',
                )}
              >
                ({item.badge})
              </span>
            )}
            {item.dot && (
              <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
            )}
            {active && variant === 'underline' && (
              <motion.span
                layoutId={`${layoutGroup}-line`}
                transition={SPRING_TRANSITION}
                className="absolute inset-x-0 bottom-0 h-[2px] bg-accent"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
