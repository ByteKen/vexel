import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BacktestConfig } from '@/lib/backtest/backtest.types';

interface BacktestSettingsPanelProps {
  config: BacktestConfig;
  onChange: (patch: Partial<BacktestConfig>) => void;
  onReset: () => void;
}

export function BacktestSettingsPanel({ config, onChange, onReset }: BacktestSettingsPanelProps) {
  const numChange = (key: keyof BacktestConfig, raw: string, min = 0) => {
    const val = Number(raw);
    if (Number.isFinite(val) && val >= min) onChange({ [key]: val });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-auto p-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        <NumField
          label="Initial Capital ($)"
          value={config.initialCapital}
          step={1000}
          min={100}
          onChange={(v) => numChange('initialCapital', v, 1)}
        />
        <NumField
          label="Default Qty / Lots"
          value={config.defaultLots}
          step={0.05}
          min={0.01}
          onChange={(v) => numChange('defaultLots', v, 0.0001)}
        />
        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Sizing Mode</span>
          <div className="flex h-[26px] rounded-[4px] border border-line bg-elevated p-0.5 font-num text-[10px]">
            {(['lots', 'units'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ sizingMode: m })}
                className={cn(
                  'flex-1 rounded-[2px] font-medium capitalize cursor-pointer',
                  config.sizingMode === m ? 'bg-white text-black font-semibold' : 'text-ink-muted hover:text-ink',
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </label>
        <NumField
          label="Spread (pips)"
          value={config.spreadPips}
          step={0.2}
          min={0}
          onChange={(v) => numChange('spreadPips', v, 0)}
        />
        <NumField
          label="Commission ($/lot)"
          value={config.commissionPerLot}
          step={0.5}
          min={0}
          onChange={(v) => numChange('commissionPerLot', v, 0)}
        />
        <NumField
          label="Slippage (pips)"
          value={config.slippagePips}
          step={0.1}
          min={0}
          onChange={(v) => numChange('slippagePips', v, 0)}
        />
        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">From Date (UTC)</span>
          <input
            type="date"
            value={config.fromDate}
            onChange={(e) => onChange({ fromDate: e.target.value })}
            className="h-[26px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">To Date (UTC)</span>
          <input
            type="date"
            value={config.toDate}
            onChange={(e) => onChange({ toDate: e.target.value })}
            className="h-[26px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line-muted pt-2 text-[10px] text-ink-muted">
        <span>
          Realism rules apply to both Strategy Tester and Bar Replay SIM: conservative SL-first tie-break on intrabar stops, gap-aware fills, round-trip commission per lot, and zero live MT5 order access.
        </span>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-line px-2 py-1 text-[10px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          Reset Defaults
        </button>
      </div>
    </div>
  );
}

function NumField({
  label, value, step, min, onChange,
}: {
  label: string; value: number; step: number; min: number; onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted truncate">{label}</span>
      <input
        type="number"
        value={value}
        step={step}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className="h-[26px] rounded-[4px] border border-line bg-elevated px-2 font-num text-[10.5px] text-ink outline-none focus:border-line-focus"
      />
    </label>
  );
}
