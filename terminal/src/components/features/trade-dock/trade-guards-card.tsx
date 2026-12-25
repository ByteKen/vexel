import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { tickBus } from '@/lib/market/tick-bus';
import { savePersistedRiskGuards } from '@/lib/persistence/risk-guards-storage';
import { cn } from '@/lib/utils';
import { useDailyDdLockout, useDdLockoutStore } from '@/stores/dd-lockout-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { RiskGuardConfig } from '@/lib/market/market.types';

export function TradeGuardsCard() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const guards = useWorkspaceStore((s) => s.riskGuards);
  const updateRiskGuards = useWorkspaceStore((s) => s.updateRiskGuards);
  const clearGuardError = useWorkspaceStore((s) => s.clearGuardError);
  const ddLockout = useDailyDdLockout();
  const setHardLockEnabled = useDdLockoutStore((s) => s.setHardLockEnabled);

  const [liveSpread, setLiveSpread] = useState<number | null>(
    () => tickBus.getLatest(symbol)?.spreadPips ?? null,
  );
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    setLiveSpread(tickBus.getLatest(symbol)?.spreadPips ?? null);
    return tickBus.subscribe(symbol, (q) => {
      setLiveSpread((prev) =>
        prev !== null && Math.abs(prev - q.spreadPips) < 0.05 ? prev : q.spreadPips,
      );
    });
  }, [symbol]);

  const spreadEnabled = guards.spreadGuardEnabled !== false;
  const spreadBlocked = spreadEnabled && liveSpread !== null && liveSpread > guards.maxSpreadPips;
  const ddUsedPct = ddLockout.liveDdPct;
  const ddBlocked = ddLockout.locked || (!ddLockout.overridden && ddUsedPct >= guards.maxDailyDrawdownPct);

  const apply = (patch: Partial<RiskGuardConfig>) => {
    const next: RiskGuardConfig = {
      ...guards,
      spreadGuardEnabled: spreadEnabled,
      ...patch,
    };
    updateRiskGuards(next);
    clearGuardError();
    savePersistedRiskGuards(next);
    void mt5Client.updateRiskGuards(next).catch(() => {});
    setSynced(true);
    window.setTimeout(() => setSynced(false), 1100);
  };

  return (
    <section className="flex flex-col gap-2.5 px-3 py-3 text-[10.5px]">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-ink-muted">
          {spreadBlocked || ddBlocked ? (
            <ShieldOff className="h-3 w-3 text-bear-bright" />
          ) : (
            <ShieldCheck className="h-3 w-3 text-bull-bright" />
          )}
          Execution Guards
        </span>
        {synced ? (
          <span className="font-num text-[9px] text-bull-bright">Saved ✓</span>
        ) : (
          <span
            className={cn(
              'rounded-[3px] border px-1.5 py-0.5 font-num text-[8.5px] font-medium',
              spreadBlocked || ddBlocked
                ? 'border-bear/60 bg-bear/15 text-bear-bright'
                : 'border-line bg-surface-deep text-ink-muted',
            )}
          >
            {spreadBlocked ? 'SPREAD BLOCK' : ddBlocked ? 'DD LOCKED' : 'READY'}
          </span>
        )}
      </div>

      {/* Spread Guard Row with Enable Switch + Live Readout */}
      <div
        className={cn(
          'flex flex-col gap-1.5 rounded-[4px] border bg-surface-deep p-2',
          spreadBlocked ? 'border-bear/60' : 'border-line',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-medium text-ink-secondary">Max Spread</span>
            <span
              className={cn(
                'font-num text-[9.5px]',
                spreadBlocked ? 'text-bear-bright' : 'text-ink-muted',
              )}
            >
              {liveSpread !== null ? `live ${liveSpread.toFixed(1)}p` : '—'}
            </span>
          </div>
          <button
            type="button" role="switch" aria-checked={spreadEnabled}
            onClick={() => apply({ spreadGuardEnabled: !spreadEnabled })}
            className="cursor-pointer"
          >
            <SwitchTrack checked={spreadEnabled} />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className={cn(
              'flex h-[28px] flex-1 items-center justify-between rounded-[4px] border border-line bg-elevated px-2 focus-within:border-line-focus',
              !spreadEnabled && 'opacity-45',
            )}
          >
            <input
              type="number"
              min={0.5}
              step={1}
              disabled={!spreadEnabled}
              aria-label="Max spread pips"
              value={guards.maxSpreadPips}
              onChange={(e) => {
                const v = Number.parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 0.5) apply({ maxSpreadPips: v });
              }}
              className="w-full bg-transparent font-num text-[11.5px] font-medium text-ink outline-none"
            />
            <span className="font-num text-[9px] text-ink-muted">PIPS</span>
          </div>
          {spreadBlocked && liveSpread !== null && (
            <button
              type="button"
              onClick={() => apply({ maxSpreadPips: Math.ceil(liveSpread + 2) })}
              className="h-[28px] shrink-0 rounded-[4px] bg-white px-2 font-num text-[9.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
            >
              Allow {Math.ceil(liveSpread + 2)}p
            </button>
          )}
        </div>
      </div>

      {/* Max Lots & Daily Drawdown */}
      <div className="grid grid-cols-2 gap-2">
        <CompactGuardInput
          label="Max Lots"
          suffix="LOT"
          min={0.01}
          step={0.5}
          value={guards.maxLots}
          onCommit={(maxLots) => apply({ maxLots })}
        />
        <CompactGuardInput
          label={`Daily DD (${ddUsedPct.toFixed(1)}%)`}
          suffix="%"
          min={0.5}
          step={0.5}
          value={guards.maxDailyDrawdownPct}
          onCommit={(maxDailyDrawdownPct) => apply({ maxDailyDrawdownPct })}
        />
      </div>

      <GuardSwitchRow
        label="Hard Daily DD Lockout"
        hint="Locks ticket & ⇧B/⇧S until 00:00 UTC on breach"
        checked={ddLockout.hardLockEnabled}
        onToggle={() => setHardLockEnabled(!ddLockout.hardLockEnabled)}
      />

      <GuardSwitchRow
        label="Confirm before sending order"
        hint="Prompts before ticket & ⇧B/⇧S execution"
        checked={guards.requireConfirmation}
        onToggle={() => apply({ requireConfirmation: !guards.requireConfirmation })}
      />
    </section>
  );
}

function GuardSwitchRow({
  label, hint, checked, onToggle,
}: {
  label: string; hint?: string; checked: boolean; onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-2 rounded-[4px] border border-line bg-surface-deep px-2.5 py-1.5 text-left text-[10px] transition-colors hover:border-line-focus cursor-pointer"
    >
      <span className="flex min-w-0 flex-col">
        <span className={checked ? 'font-medium text-ink' : 'text-ink-secondary'}>{label}</span>
        {hint && <span className="text-[9px] text-ink-muted">{hint}</span>}
      </span>
      <SwitchTrack checked={checked} />
    </button>
  );
}

function SwitchTrack({ checked }: { checked: boolean }) {
  return (
    <span className={cn('flex h-[18px] w-[32px] shrink-0 items-center rounded-full border p-0.5 transition-colors', checked ? 'border-white/50 bg-white justify-end' : 'border-line bg-elevated justify-start')}>
      <span className={cn('h-3 w-3 rounded-full transition-colors', checked ? 'bg-black' : 'bg-ink-muted')} />
    </span>
  );
}

function CompactGuardInput({
  label,
  suffix,
  min,
  step,
  value,
  onCommit,
}: {
  label: string;
  suffix: string;
  min: number;
  step: number;
  value: number;
  onCommit: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="truncate text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {label}
      </span>
      <div className="flex h-[28px] items-center justify-between rounded-[4px] border border-line bg-elevated px-2 focus-within:border-line-focus">
        <input
          type="number"
          min={min}
          step={step}
          value={value}
          onChange={(e) => {
            const v = Number.parseFloat(e.target.value);
            if (Number.isFinite(v) && v >= min) onCommit(v);
          }}
          className="w-full bg-transparent font-num text-[11px] font-medium text-ink outline-none"
        />
        <span className="font-num text-[8.5px] text-ink-muted">{suffix}</span>
      </div>
    </label>
  );
}
