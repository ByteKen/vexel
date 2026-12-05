import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { RISK_PRESETS } from '@/constants/symbols';
import { formatMoney, roundLots } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';

interface LotSizingViewProps {
  riskPct: number | null;
  effectiveLots: number;
  effectiveMargin: number;
  onToggleRiskPct: (pct: number) => void;
  onManualLots: (lots: number) => void;
}

export function LotSizingView({
  riskPct,
  effectiveLots,
  effectiveMargin,
  onToggleRiskPct,
  onManualLots,
}: LotSizingViewProps) {
  const [draft, setDraft] = useState(() => effectiveLots.toFixed(2));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(effectiveLots.toFixed(2));
  }, [effectiveLots, focused]);

  const stepBy = (dir: 1 | -1, shift: boolean) => {
    const delta = shift ? 0.1 : 0.01;
    const next = roundLots(Math.max(0.01, effectiveLots + dir * delta));
    setDraft(next.toFixed(2));
    onManualLots(next);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          {riskPct !== null ? `Risk ${riskPct}%` : 'Lot Size'}
        </span>
        <div className="flex items-center gap-1" title="Optional: click a risk % to auto-size using Stop Loss (click again to turn off)">
          {RISK_PRESETS.map((pct) => {
            const active = riskPct === pct;
            return (
              <button
                key={pct}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleRiskPct(pct)}
                className={cn(
                  'rounded-[3px] border px-1.5 py-0.5 font-num text-[9.5px] font-medium transition-colors cursor-pointer',
                  active
                    ? 'border-accent bg-accent/18 text-accent-bright'
                    : 'border-line bg-surface-deep text-ink-muted hover:border-line-focus hover:text-ink-secondary',
                )}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex h-[34px] items-center justify-between rounded-[4px] border border-line bg-elevated px-1.5 focus-within:border-line-focus">
        <button
          type="button"
          aria-label="Decrease lot size"
          title="−0.01 lot (Shift: −0.10)"
          onClick={(e) => stepBy(-1, e.shiftKey)}
          className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
        >
          <Minus className="h-3 w-3" />
        </button>
        <div className="flex items-baseline gap-1.5">
          <input
            type="text"
            inputMode="decimal"
            aria-label="Lot size"
            value={draft}
            onFocus={(e) => { setFocused(true); e.currentTarget.select(); }}
            onChange={(e) => {
              const raw = e.target.value;
              if (!/^\d*\.?\d{0,2}$/.test(raw)) return;
              setDraft(raw);
              const parsed = Number.parseFloat(raw);
              if (Number.isFinite(parsed) && parsed >= 0.01) onManualLots(roundLots(parsed));
            }}
            onBlur={() => {
              setFocused(false);
              const parsed = Number.parseFloat(draft);
              const safe = Number.isFinite(parsed) && parsed >= 0.01 ? roundLots(parsed) : effectiveLots;
              onManualLots(safe);
              setDraft(safe.toFixed(2));
            }}
            className="w-16 bg-transparent text-right font-num text-[13px] font-semibold text-ink outline-none"
          />
          <span className="font-num text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">
            LOTS
          </span>
        </div>
        <button
          type="button"
          aria-label="Increase lot size"
          title="+0.01 lot (Shift: +0.10)"
          onClick={(e) => stepBy(1, e.shiftKey)}
          className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>

      <input
        type="range"
        min="0.01"
        max="3"
        step="0.01"
        aria-label="Lot size slider"
        value={Math.min(3, effectiveLots)}
        onChange={(e) => {
          const next = roundLots(Number.parseFloat(e.target.value));
          setDraft(next.toFixed(2));
          onManualLots(next);
        }}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-line accent-white"
      />
      <div className="flex items-center justify-between text-[10px] text-ink-muted">
        <span>Est. Margin</span>
        <span className="font-num text-ink-secondary">{formatMoney(effectiveMargin)}</span>
      </div>
    </div>
  );
}
