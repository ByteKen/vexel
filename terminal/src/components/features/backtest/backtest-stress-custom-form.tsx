import { NumberInput } from '@/components/ui/number-input';
import type { PropFirmRule } from '@/lib/backtest/backtest-stress.types';

interface BacktestStressCustomFormProps {
  rule: PropFirmRule;
  onChange: (patch: Partial<PropFirmRule>) => void;
}

export function BacktestStressCustomForm({ rule, onChange }: BacktestStressCustomFormProps) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-[6px] border border-line bg-surface p-2.5 sm:grid-cols-4 lg:grid-cols-7">
      <Field label="Account ($)" value={rule.accountSize} step={10000} min={5000} max={1_000_000} integer onCommit={(accountSize) => onChange({ accountSize })} />
      <Field label="Target (%)" value={rule.targetPct} step={0.5} min={1} max={50} onCommit={(targetPct) => onChange({ targetPct })} />
      <Field label="Daily DD (%)" value={rule.dailyDdPct} step={0.5} min={0.5} max={25} onCommit={(dailyDdPct) => onChange({ dailyDdPct })} />
      <Field label="Max DD (%)" value={rule.maxDdPct} step={0.5} min={1} max={50} onCommit={(maxDdPct) => onChange({ maxDdPct })} />
      <Field label="Min Days" value={rule.minTradingDays} step={1} min={1} max={60} integer onCommit={(minTradingDays) => onChange({ minTradingDays })} />
      <Field label="Fee ($)" value={rule.feeUsd} step={25} min={0} max={10_000} onCommit={(feeUsd) => onChange({ feeUsd })} />
      <div className="flex flex-col justify-between gap-1">
        <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">DD Mode</span>
        <button
          type="button"
          onClick={() => onChange({ trailingDd: !rule.trailingDd })}
          className="h-[24px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10px] font-medium text-ink hover:border-line-focus cursor-pointer"
        >
          {rule.trailingDd ? 'Trailing' : 'Static'}
        </button>
      </div>
    </div>
  );
}

function Field({
  label, value, step, min, max, integer, onCommit,
}: {
  label: string; value: number; step: number; min: number; max: number; integer?: boolean; onCommit: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">{label}</span>
      <NumberInput
        step={step}
        min={min}
        max={max}
        integer={integer}
        value={value}
        onValueChange={onCommit}
        className="h-[24px] w-full rounded-[4px] border border-line bg-surface-deep px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
      />
    </label>
  );
}
