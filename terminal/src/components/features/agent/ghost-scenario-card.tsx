import { ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { formatMoney, formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { GhostSetupProposal } from '@/lib/bridge/agent-client';
import type { SymbolSpec } from '@/lib/market/market.types';

interface GhostScenarioCardProps {
  ghost: GhostSetupProposal | null;
  spec: SymbolSpec;
  canDraft: boolean;
  ghostVisible: boolean;
  onToggleGhost: () => void;
  onLoadTicket: (ghost: GhostSetupProposal) => void;
  onDraftFromStructure: () => void;
  onDismiss: () => void;
}

export function GhostScenarioCard({
  ghost,
  spec,
  canDraft,
  ghostVisible,
  onToggleGhost,
  onLoadTicket,
  onDraftFromStructure,
  onDismiss,
}: GhostScenarioCardProps) {
  if (!ghost || ghost.symbol !== spec.code) {
    return (
      <div className="rounded-[5px] border border-dashed border-line-focus bg-surface-deep p-2.5">
        <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
          Ghost Setup Proposal · Read-Only Isolation
        </div>
        <p className="mt-1 text-[10px] leading-snug text-ink-muted">
          No active scenario for {spec.code}. External agents can call{' '}
          <code className="font-num text-[9.5px] text-ink-secondary">propose_ghost_setup</code> over MCP (:7420), or draft one locally from live structure.
        </p>
        <button
          type="button"
          disabled={!canDraft}
          onClick={onDraftFromStructure}
          className="mt-2 flex h-[28px] w-full items-center justify-center gap-1.5 rounded-[4px] border border-line bg-elevated px-2.5 text-[10px] font-medium text-ink transition-colors hover:border-line-focus hover:bg-hover disabled:opacity-40 cursor-pointer"
        >
          <Sparkles className="h-3 w-3" />
          <span>{canDraft ? 'Draft Setup from Live Structure' : 'Connect MT5 to Draft Setup'}</span>
        </button>
      </div>
    );
  }

  const stopPips = Math.abs(ghost.entry - ghost.sl) / spec.pipSize;
  const estRiskUsd = stopPips * spec.pipValuePerLot * ghost.lots;

  return (
    <div className="rounded-[5px] border border-dashed border-white/45 bg-elevated/90 p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink">
          {ghost.side} {ghost.orderType} · Human Confirm Required
        </span>
        <button
          type="button"
          aria-label="Dismiss ghost setup"
          onClick={onDismiss}
          className="flex h-4 w-4 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-[4px] border border-line bg-surface-deep px-2 py-1.5 font-num text-[10px]">
        <div>
          <div className="text-[8.5px] text-ink-muted">ENTRY</div>
          <div className="text-ink">{formatPrice(ghost.entry, spec.precision)}</div>
        </div>
        <div>
          <div className="text-[8.5px] text-ink-muted">SL</div>
          <div className="text-bear-bright">{formatPrice(ghost.sl, spec.precision)}</div>
        </div>
        <div>
          <div className="text-[8.5px] text-ink-muted">TP</div>
          <div className="text-bull-bright">{formatPrice(ghost.tp, spec.precision)}</div>
        </div>
        <div>
          <div className="text-[8.5px] text-ink-muted">R:R</div>
          <div className="text-ink">1:{ghost.riskReward.toFixed(2)}</div>
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-ink-muted">
        <span>
          <span className="font-num text-ink-secondary">{ghost.lots.toFixed(2)} lots</span> · -
          {formatMoney(estRiskUsd)}
        </span>
        <span className="font-num text-[9px] uppercase text-ink-muted">via {ghost.source}</span>
      </div>
      {ghost.rationale && (
        <p className="mt-1 text-[9.5px] leading-snug text-ink-secondary">{ghost.rationale}</p>
      )}

      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onToggleGhost}
          className={cn(
            'flex h-[28px] items-center justify-center gap-1 rounded-[4px] border px-2 text-[10px] font-medium transition-colors cursor-pointer',
            ghostVisible
              ? 'border-white/50 bg-white/10 text-ink'
              : 'border-line bg-surface-deep text-ink-secondary hover:text-ink',
          )}
        >
          {ghostVisible && <Check className="h-3 w-3" />}
          <span>{ghostVisible ? 'Ghost Visible' : 'Show Ghost'}</span>
        </button>

        <button
          type="button"
          onClick={() => onLoadTicket(ghost)}
          className="flex h-[28px] items-center justify-center gap-1 rounded-[4px] bg-white px-2 text-[10px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
        >
          <span>Load Ticket</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
