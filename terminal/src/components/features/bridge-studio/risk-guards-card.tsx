import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { savePersistedRiskGuards } from '@/lib/persistence/risk-guards-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function RttSparkline({ samples }: { samples: number[] }) {
  const data = samples.length >= 2 ? samples : [0.34, 0.34];
  const min = Math.min(...data);
  const max = Math.max(...data, min + 0.05);
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * 68;
      const y = 16 - ((v - min) / (max - min)) * 13;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 68 18" className="h-[18px] w-[68px] overflow-visible">
      <polyline
        fill="none"
        stroke="#089981"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function RiskGuardsCard() {
  const guards = useWorkspaceStore((s) => s.riskGuards);
  const updateRiskGuards = useWorkspaceStore((s) => s.updateRiskGuards);
  const [saved, setSaved] = useState(false);

  const apply = (patch: Partial<typeof guards>) => {
    const next = { ...guards, ...patch };
    updateRiskGuards(next);
    savePersistedRiskGuards(next);
    void mt5Client.updateRiskGuards(next);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1200);
  };

  return (
    <section className="rounded-[6px] border border-line bg-surface p-3.5">
      <div className="mb-3 flex items-center justify-between border-b border-line-muted pb-2">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          <ShieldAlert className="h-3.5 w-3.5 text-ink" />
          Pre-Trade Risk Guards (Rust Enforced)
        </div>
        {saved && <span className="font-num text-[9.5px] text-bull-bright">Synced ✓</span>}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <GuardField label="Max Lot Per Order" suffix="LOTS" step={0.1} value={guards.maxLots} onChange={(maxLots) => apply({ maxLots: Math.max(0.01, maxLots) })} />
        <GuardField label="Max Spread Guard" suffix="PIPS" step={0.5} value={guards.maxSpreadPips} onChange={(maxSpreadPips) => apply({ maxSpreadPips: Math.max(0.2, maxSpreadPips) })} />
        <GuardField label="Daily Drawdown Lock" suffix="%" step={0.5} value={guards.maxDailyDrawdownPct} onChange={(maxDailyDrawdownPct) => apply({ maxDailyDrawdownPct: Math.max(0.5, maxDailyDrawdownPct) })} />
      </div>

      <label className="mt-2 flex items-center justify-between rounded-[4px] border border-line bg-surface-deep px-3 py-2 text-[11px] cursor-pointer">
        <span className="text-ink-secondary">Enforce max spread guard before dispatching live orders</span>
        <input
          type="checkbox"
          checked={guards.spreadGuardEnabled !== false}
          onChange={(e) => apply({ spreadGuardEnabled: e.target.checked })}
          className="h-3.5 w-3.5 accent-white"
        />
      </label>
      <label className="mt-2 flex items-center justify-between rounded-[4px] border border-line bg-surface-deep px-3 py-2 text-[11px] cursor-pointer">
        <span className="text-ink-secondary">Require explicit confirmation before dispatching live orders</span>
        <input
          type="checkbox"
          checked={guards.requireConfirmation}
          onChange={(e) => apply({ requireConfirmation: e.target.checked })}
          className="h-3.5 w-3.5 accent-white"
        />
      </label>
    </section>
  );
}

function GuardField({
  label,
  suffix,
  step,
  value,
  onChange,
}: {
  label: string;
  suffix: string;
  step: number;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">{label}</span>
      <div className="flex h-[32px] items-center justify-between rounded-[4px] border border-line bg-elevated px-2.5 focus-within:border-line-focus">
        <input
          type="number"
          step={step}
          value={value}
          onChange={(e) => onChange(Number.parseFloat(e.target.value) || step)}
          className="w-full bg-transparent font-num text-[12px] font-medium text-ink outline-none"
        />
        <span className="font-num text-[9.5px] text-ink-muted">{suffix}</span>
      </div>
    </label>
  );
}
