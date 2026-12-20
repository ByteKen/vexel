import { Brain } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ReasoningEffort } from '@/lib/chat/chat.types';

interface ChatReasoningBarProps {
  value: ReasoningEffort;
  onChange: (next: ReasoningEffort) => void;
}

const EFFORT_OPTIONS: ReadonlyArray<{ id: ReasoningEffort; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto', hint: 'Model default' },
  { id: 'low', label: 'Low', hint: 'Faster replies' },
  { id: 'medium', label: 'Med', hint: 'Balanced' },
  { id: 'high', label: 'High', hint: 'Deep analysis' },
];

export function formatReasoningBadge(effort: ReasoningEffort): string | null {
  if (effort === 'low') return 'Low';
  if (effort === 'medium') return 'Med';
  if (effort === 'high') return 'High';
  return null;
}

export function ChatReasoningBar({ value, onChange }: ChatReasoningBarProps) {
  const activeHint = EFFORT_OPTIONS.find((o) => o.id === value)?.hint ?? 'Model default';

  return (
    <div className="border-t border-white/[0.08] bg-[#101016] px-2.5 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
        <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#8a8e9c]">
          <Brain className="h-3 w-3 shrink-0 text-[#969aa8]" />
          <span>Reasoning</span>
        </span>
        <span className="text-[10.5px] text-[#828694]">{activeHint}</span>
      </div>
      <div
        role="radiogroup"
        aria-label="Reasoning effort"
        className="grid grid-cols-4 gap-1 rounded-[7px] bg-black/45 p-0.5 ring-1 ring-inset ring-white/[0.06]"
      >
        {EFFORT_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={cn(
                'rounded-[5px] py-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
                active
                  ? 'bg-white/[0.12] font-medium text-white ring-1 ring-inset ring-white/[0.14]'
                  : 'text-[#9296a4] hover:bg-white/[0.04] hover:text-[#e6e8f0]',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
