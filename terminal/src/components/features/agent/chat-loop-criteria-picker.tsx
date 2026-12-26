import { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import {
  getCriterionMeta,
  LOOP_CRITERIA_CATALOG,
} from '@/lib/backtest/backtest-loop-criteria';
import { cn } from '@/lib/utils';
import type { LoopCriterionRule } from '@/lib/backtest/backtest-loop.types';

interface ChatLoopCriteriaPickerProps {
  criteria: readonly LoopCriterionRule[];
  onChange: (next: LoopCriterionRule[]) => void;
}

export function ChatLoopCriteriaPicker({ criteria, onChange }: ChatLoopCriteriaPickerProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selectedIds = useMemo(() => new Set(criteria.map((c) => c.id)), [criteria]);
  const available = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LOOP_CRITERIA_CATALOG.filter((item) => {
      if (selectedIds.has(item.id)) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q)
        || item.category.toLowerCase().includes(q)
        || item.hint.toLowerCase().includes(q)
      );
    });
  }, [search, selectedIds]);

  const updateThreshold = (idx: number, val: number) => {
    onChange(criteria.map((c, i) => (i === idx ? { ...c, threshold: val } : c)));
  };

  const toggleOp = (idx: number) => {
    onChange(criteria.map((c, i) => (i === idx ? { ...c, op: c.op === 'gte' ? 'lte' : 'gte' } : c)));
  };

  const removeRule = (idx: number) => {
    if (criteria.length <= 1) return;
    onChange(criteria.filter((_, i) => i !== idx));
  };

  const addRule = (id: LoopCriterionRule['id']) => {
    const meta = getCriterionMeta(id);
    onChange([...criteria, { id, op: meta.defaultOp, threshold: meta.defaultThreshold }]);
    setSearch('');
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        {criteria.map((rule, idx) => {
          const meta = getCriterionMeta(rule.id);
          return (
            <div
              key={rule.id}
              title={meta.hint}
              className="flex items-center justify-between gap-2 rounded-[8px] border border-white/[0.08] bg-surface-deep/90 px-2.5 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11.5px] font-medium text-ink">{meta.label}</div>
                <div className="truncate text-[9.5px] text-ink-muted">{meta.hint}</div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleOp(idx)}
                  title="Toggle >= / <="
                  className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] border border-white/[0.1] bg-elevated font-num text-[11px] font-semibold text-ink-secondary hover:text-white cursor-pointer"
                >
                  {rule.op === 'gte' ? '≥' : '≤'}
                </button>
                <NumberInput
                  value={rule.threshold}
                  step={meta.step}
                  min={meta.min}
                  max={meta.max}
                  onValueChange={(val) => updateThreshold(idx, val)}
                  className="h-[24px] w-[58px] rounded-[5px] border border-white/[0.12] bg-elevated px-1.5 text-right font-num text-[11px] text-white outline-none focus:border-white/40"
                />
                {meta.unit && <span className="w-3 font-num text-[10px] text-ink-muted">{meta.unit}</span>}
                <button
                  type="button"
                  disabled={criteria.length <= 1}
                  onClick={() => removeRule(idx)}
                  aria-label={`Remove ${meta.label}`}
                  className="flex h-5 w-5 items-center justify-center rounded-[4px] text-ink-muted hover:bg-white/[0.08] hover:text-bear-bright disabled:opacity-25 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setPickerOpen((v) => !v)}
        className={cn(
          'inline-flex h-[28px] items-center justify-between gap-2 rounded-[7px] border border-dashed px-2.5 text-[11px] font-medium transition-colors cursor-pointer',
          pickerOpen
            ? 'border-white/30 bg-white/[0.06] text-white'
            : 'border-white/[0.14] text-ink-secondary hover:border-white/28 hover:text-white',
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <Plus className="h-3 w-3" />
          <span>Add criterion</span>
        </span>
        <span className="font-num text-[10px] text-ink-muted">
          {LOOP_CRITERIA_CATALOG.length} available
        </span>
      </button>

      {pickerOpen && (
        <div className="overflow-hidden rounded-[8px] border border-white/[0.12] bg-surface-deep">
          <div className="flex items-center gap-1.5 border-b border-white/[0.07] px-2.5 py-1.5">
            <Search className="h-3 w-3 shrink-0 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter criteria (Ulcer, Monte Carlo, Sortino, Win rate…)"
              className="w-full bg-transparent text-[11px] text-ink placeholder:text-ink-muted outline-none"
            />
          </div>
          <div className="max-h-[146px] overflow-y-auto p-1">
            {available.length === 0 ? (
              <div className="px-2 py-3 text-center text-[10.5px] text-ink-muted">
                No more matching criteria.
              </div>
            ) : (
              available.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addRule(item.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-ink">{item.label}</div>
                    <div className="truncate text-[9.5px] text-ink-muted">{item.hint}</div>
                  </div>
                  <span className="shrink-0 rounded-[4px] border border-white/[0.08] bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-muted">
                    {item.category}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
