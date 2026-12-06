import { Check, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FibColorPopover } from './fib-color-popover';
import type { FibLevelConfig } from '@/lib/drawings/fib.types';

export function BoxCheck({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        'flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[3px] border transition-colors cursor-pointer',
        checked ? 'border-white bg-white text-black' : 'border-[#4a4a4a] bg-transparent text-transparent hover:border-[#787878]',
      )}
    >
      <Check className="h-[11px] w-[11px]" strokeWidth={3} />
    </button>
  );
}

interface FibLevelsGridProps {
  levels: FibLevelConfig[];
  allowAddRemove: boolean;
  onUpdate: (idx: number, patch: Partial<FibLevelConfig>) => void;
  onRemove: (idx: number) => void;
  onAdd: () => void;
}

export function FibLevelsGrid({ levels, allowAddRemove, onUpdate, onRemove, onAdd }: FibLevelsGridProps) {
  return (
    <div className="pt-1">
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-2">
        {levels.map((lvl, idx) => (
          <div key={idx} className="group flex items-center gap-1.5">
            <BoxCheck
              checked={lvl.enabled}
              onToggle={() => onUpdate(idx, { enabled: !lvl.enabled })}
              label={`Toggle level ${lvl.ratio}`}
            />
            <input
              type="number"
              step="0.01"
              value={lvl.ratio}
              aria-label={`Level ${idx + 1} ratio`}
              onChange={(e) => {
                const num = Number.parseFloat(e.target.value);
                if (Number.isFinite(num)) onUpdate(idx, { ratio: num });
              }}
              className={cn(
                'h-[28px] min-w-0 flex-1 rounded-[5px] border bg-[#121212] px-2 font-num text-[11.5px] outline-none transition-colors focus:border-[#2962ff]',
                lvl.enabled ? 'border-[#333333] text-ink' : 'border-[#252525] text-[#666666]',
              )}
            />
            <FibColorPopover
              color={lvl.color}
              disabled={!lvl.enabled}
              onChange={(c) => onUpdate(idx, { color: c })}
              ariaLabel={`Level ${lvl.ratio} color`}
            />
            {allowAddRemove && levels.length > 1 && (
              <button
                type="button"
                title="Remove level"
                onClick={() => onRemove(idx)}
                className="flex h-[18px] w-[14px] shrink-0 items-center justify-center rounded text-[#5c5c5c] opacity-0 transition-opacity hover:text-bear-bright group-hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      {allowAddRemove && (
        <button
          type="button"
          onClick={onAdd}
          className="mt-2.5 inline-flex h-[26px] items-center gap-1 rounded-[4px] border border-dashed border-[#343434] px-2.5 text-[11px] text-[#9b9b9b] transition-colors hover:border-[#666666] hover:text-white cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          <span>Add level</span>
        </button>
      )}
    </div>
  );
}
