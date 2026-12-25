import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TvToolIcon } from './tv-tool-icons';
import type { DrawingToolId } from '@/lib/market/market.types';

export function RailTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  return (
    <span className="pointer-events-none absolute left-[48px] z-40 hidden items-center gap-2 rounded-[4px] border border-line bg-elevated px-2.5 py-1 text-[11.5px] font-medium text-ink shadow-lg whitespace-nowrap group-hover/slot:flex group-focus-within/slot:flex group-hover/btn:flex group-focus-visible/btn:flex">
      <span>{label}</span>
      {shortcut && <span className="font-num text-[10.5px] text-ink-muted">{shortcut}</span>}
    </span>
  );
}

export function RailIconBtn({
  active, label, shortcut, onClick, children,
}: {
  active: boolean; label: string; shortcut?: string; onClick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'group/btn relative flex h-[36px] w-[36px] items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
        active ? 'bg-active text-accent-bright' : 'text-ink-secondary hover:bg-hover hover:text-ink',
      )}
    >
      {children}
      <RailTooltip label={label} shortcut={shortcut} />
    </button>
  );
}

interface RailToolSlotProps {
  toolId: DrawingToolId;
  label: string;
  shortcut?: string;
  groupTitle: string;
  active: boolean;
  isOpen: boolean;
  hasFlyout: boolean;
  onPrimaryClick: (anchor: HTMLElement) => void;
  onFlyoutClick?: (anchor: HTMLElement) => void;
  onMouseEnter?: () => void;
}

export function RailToolSlot({
  toolId,
  label,
  shortcut,
  groupTitle,
  active,
  isOpen,
  hasFlyout,
  onPrimaryClick,
  onFlyoutClick,
  onMouseEnter,
}: RailToolSlotProps) {
  return (
    <div onMouseEnter={onMouseEnter} className="group/slot relative flex items-center">
      <button
        type="button"
        onClick={(e) => onPrimaryClick(e.currentTarget)}
        title={shortcut ? `${label} (${shortcut})` : label}
        aria-label={label}
        aria-pressed={active}
        className={cn(
          'relative flex h-[36px] w-[36px] items-center justify-center rounded-[5px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
          active || isOpen ? 'bg-active text-accent-bright' : 'text-ink-secondary hover:bg-hover hover:text-ink',
        )}
      >
        <TvToolIcon id={toolId} className="h-[20px] w-[20px]" />
        {hasFlyout && !isOpen && (
          <span className="pointer-events-none absolute bottom-[3px] right-[3px] h-0 w-0 border-b-[4px] border-l-[4px] border-b-ink-muted/70 border-l-transparent group-hover/slot:border-b-ink" />
        )}
      </button>

      {hasFlyout && onFlyoutClick && (
        <button
          type="button"
          aria-label={`Open ${groupTitle} tools`}
          aria-expanded={isOpen}
          onClick={(e) => onFlyoutClick(e.currentTarget)}
          className={cn(
            'absolute -right-[6px] top-1/2 flex h-[22px] w-[10px] -translate-y-1/2 items-center justify-center rounded-r-[3px] bg-active text-ink-secondary transition-opacity hover:bg-hover hover:text-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
            isOpen ? 'opacity-100 text-accent-bright' : 'opacity-0 group-hover/slot:opacity-100 group-focus-within/slot:opacity-100',
          )}
        >
          <ChevronRight className={cn('h-2.5 w-2.5 transition-transform', isOpen && 'rotate-180')} />
        </button>
      )}

      {!isOpen && <RailTooltip label={label} shortcut={shortcut} />}
    </div>
  );
}
