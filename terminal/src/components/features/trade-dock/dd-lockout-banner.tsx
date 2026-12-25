import { useEffect, useState } from 'react';
import { Lock, ShieldAlert, Unlock } from 'lucide-react';
import { useDdLockoutStore } from '@/stores/dd-lockout-state';
import type { LiveDdLockoutSnapshot } from '@/stores/dd-lockout-state';

interface DdLockoutBannerProps {
  lockout: LiveDdLockoutSnapshot;
  replayActive: boolean;
}

/** Crimson lockout card shown in OrderTicketCard when Daily DD hits cap, with 2-step override friction. */
export function DdLockoutBanner({ lockout, replayActive }: DdLockoutBannerProps) {
  const overrideForToday = useDdLockoutStore((s) => s.overrideForToday);
  const relockToday = useDdLockoutStore((s) => s.relockToday);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const id = window.setTimeout(() => setConfirming(false), 6000);
    return () => window.clearTimeout(id);
  }, [confirming]);

  if (replayActive) return null;

  if (lockout.overridden) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[4px] border border-amber-500/45 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <Unlock className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">DD Lockout overridden today ({lockout.liveDdPct.toFixed(1)}%)</span>
        </span>
        <button
          type="button"
          onClick={relockToday}
          className="shrink-0 rounded-[3px] border border-amber-400/40 px-1.5 py-0.5 font-num text-[9px] font-semibold text-amber-200 hover:bg-amber-400/15 cursor-pointer"
        >
          Re-lock
        </button>
      </div>
    );
  }

  if (!lockout.locked) return null;

  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-[5px] border border-bear/65 bg-bear/14 px-2.5 py-2 text-[10.5px]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-bear-bright">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          Daily DD Lockout Active
        </span>
        <span className="rounded-[3px] border border-bear/50 bg-bear/20 px-1.5 py-0.5 font-num text-[9px] font-semibold text-bear-bright">
          {lockout.effectiveDdPct.toFixed(1)}% / {lockout.maxDailyDrawdownPct.toFixed(1)}%
        </span>
      </div>

      <p className="text-[10px] leading-relaxed text-ink-secondary">
        Ticket execution and <kbd className="font-num text-ink">⇧B</kbd>/<kbd className="font-num text-ink">⇧S</kbd>{' '}
        hotkeys are locked until <span className="font-num text-ink">00:00 UTC</span>. Open positions can still be
        managed or closed.
      </p>

      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-[4px] border border-line bg-surface-deep/85 text-[10px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <ShieldAlert className="h-3 w-3" />
          Override Lock for Today…
        </button>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              overrideForToday();
            }}
            className="h-[26px] flex-1 rounded-[4px] border border-bear/70 bg-bear px-2 text-[10px] font-semibold text-white transition-colors hover:bg-sell-hover cursor-pointer"
          >
            Confirm Unlock Today
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="h-[26px] rounded-[4px] border border-line bg-surface-deep px-2.5 text-[10px] font-medium text-ink-secondary hover:text-ink cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
