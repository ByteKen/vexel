import { RotateCcw, ShieldAlert } from 'lucide-react';
import { formatMoney, formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useReplayStore } from '@/stores/replay-state';

export function ReplaySimBanner() {
  const status = useReplayStore((s) => s.status);
  const paper = useReplayStore((s) => s.paper);
  const config = useReplayStore((s) => s.config);
  const resetPaperAccount = useReplayStore((s) => s.resetPaperAccount);

  if (status !== 'active') return null;
  const netPnl = paper.equity - paper.initialCapital;

  return (
    <div className="shrink-0 border-b border-amber-500/45 bg-amber-500/10 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-num text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          Replay Sim · Paper Only
        </span>
        <button
          type="button"
          onClick={resetPaperAccount}
          title="Reset simulated paper balance & trades"
          className="inline-flex items-center gap-1 rounded-[3px] border border-amber-500/40 px-1.5 py-0.5 font-num text-[9.5px] text-amber-200 hover:bg-amber-500/20 cursor-pointer"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          Reset
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 font-num text-[10.5px]">
        <span className="text-ink-muted">
          Eq <span className="font-semibold text-ink">{formatMoney(paper.equity)}</span>
        </span>
        <span className={cn('font-semibold', netPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright')}>
          {formatSignedMoney(netPnl)}
        </span>
        <span className="text-[9.5px] text-ink-muted">
          Spr {config.spreadPips}p · ${config.commissionPerLot}/lot
        </span>
      </div>
    </div>
  );
}
