import { useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, Crosshair, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { formatMoney, formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ReactNode } from 'react';
import type { ChatTicketSuggestion } from '@/lib/chat/chat.types';

interface ChatTicketCardProps {
  requestId: string;
  record: ChatTicketSuggestion;
  timeframe?: string;
  pager?: ReactNode;
}

function loadSuggestionIntoTicket(requestId: string, record: ChatTicketSuggestion) {
  const { proposal } = record;
  useWorkspaceStore.getState().loadTicketPreset({
    symbol: proposal.symbol,
    side: proposal.side,
    orderType: proposal.orderType,
    entry: proposal.entry,
    sl: proposal.sl,
    tp: proposal.tp,
    lots: proposal.lots,
  });
  useChatStore.getState().updateTicketSuggestionStatus(requestId, record.callId, 'loaded');
}

export function ChatTicketReceipt({ requestId, record }: { requestId: string; record: ChatTicketSuggestion }) {
  const [expanded, setExpanded] = useState(false);
  const { proposal, status } = record;
  if (status === 'pending') return null;

  const spec = getSymbolSpec(proposal.symbol);
  const stopPips = Math.abs(proposal.entry - proposal.sl) / spec.pipSize;
  const estRiskUsd = stopPips * spec.pipValuePerLot * proposal.lots;
  const isLoaded = status === 'loaded';

  return (
    <div className="my-1 w-full">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="inline-flex max-w-full items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-elevated px-2.5 py-1.5 text-[11.5px] text-ink-secondary transition-colors hover:border-white/15 hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 cursor-pointer"
      >
        {expanded ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
        {isLoaded ? <Check className="h-3 w-3 shrink-0 text-bull-bright" /> : <X className="h-3 w-3 shrink-0 text-ink-muted" />}
        <span className="truncate font-num">
          {isLoaded ? 'Ticket loaded' : 'Suggestion dismissed'} · {proposal.side} {proposal.orderType} {proposal.symbol} @{' '}
          {formatPrice(proposal.entry, spec.precision)} (1:{proposal.riskReward.toFixed(2)})
        </span>
      </button>

      {expanded && (
        <div className="mt-1.5 rounded-[8px] border border-white/[0.08] bg-elevated p-2.5">
          <PriceGrid proposal={proposal} precision={spec.precision} />
          {proposal.rationale && <p className="mt-2 text-[11.5px] leading-snug text-ink-secondary">{proposal.rationale}</p>}
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="font-num text-[10.5px] text-ink-muted">
              {proposal.lots.toFixed(2)} lots · {stopPips.toFixed(1)} pips · -{formatMoney(estRiskUsd)}
            </span>
            <button
              type="button"
              onClick={() => loadSuggestionIntoTicket(requestId, record)}
              className="inline-flex h-[26px] items-center gap-1 rounded-[5px] border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
            >
              <span>{isLoaded ? 'Load Again' : 'Load in Ticket'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatTicketFloatingCard({ requestId, record, timeframe, pager }: ChatTicketCardProps) {
  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const ghostVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const { proposal } = record;
  const spec = getSymbolSpec(proposal.symbol);
  const isLong = proposal.side === 'LONG';
  const stopPips = Math.abs(proposal.entry - proposal.sl) / spec.pipSize;
  const estRiskUsd = stopPips * spec.pipValuePerLot * proposal.lots;
  const isPreviewOn = Boolean(proposedGhost?.id === proposal.id && ghostVisible);

  const handleTogglePreview = () => {
    const ag = useAgentStore.getState();
    const ws = useWorkspaceStore.getState();
    if (isPreviewOn) {
      ws.toggleGhostSetup();
      return;
    }
    ag.setProposedGhost(proposal);
    if (!ws.ghostSetupVisible) ws.toggleGhostSetup();
  };

  const handleDismiss = () => {
    const ag = useAgentStore.getState();
    if (ag.proposedGhost?.id === proposal.id) {
      ag.setProposedGhost(null);
      void agentClient.clearGhost();
    }
    useChatStore.getState().updateTicketSuggestionStatus(requestId, record.callId, 'dismissed');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          <Crosshair className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
          <span className="truncate">Agent Suggests a Ticket</span>
          {proposal.citedIds && proposal.citedIds.length > 0 && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-[4px] border px-1.5 py-0.25 font-num text-[9.5px] tracking-normal',
                proposal.groundingVerified
                  ? 'border-bull/40 bg-bull/12 text-bull-bright'
                  : 'border-white/12 bg-white/[0.04] text-ink-muted',
              )}
            >
              <ShieldCheck className="h-2.5 w-2.5" />
              {proposal.groundingVerified ? 'GROUNDED' : 'CITED'}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-num text-[11px] font-medium text-ink">1:{proposal.riskReward.toFixed(2)}</span>
          {pager}
        </div>
      </div>

      <div className="space-y-2">
        <p className="m-0 flex flex-wrap items-baseline gap-x-1.5 text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-white">
          <span className="font-num">{proposal.symbol}{timeframe ? ` ${timeframe}` : ''}:</span>
          <span className={cn('font-num', isLong ? 'text-bull-bright' : 'text-bear-bright')}>
            {proposal.side} {proposal.orderType}
          </span>
          <span className="font-num text-ink">@ {formatPrice(proposal.entry, spec.precision)}</span>
        </p>

        <PriceGrid proposal={proposal} precision={spec.precision} />

        {proposal.rationale && (
          <p className="m-0 text-[12px] leading-[1.48] text-ink-secondary">
            {proposal.rationale}
          </p>
        )}

        <p className="m-0 font-num text-[11px] leading-[1.45] text-ink-muted">
          {proposal.lots.toFixed(2)} lots · {stopPips.toFixed(1)} pips (-{formatMoney(estRiskUsd)}) · Pre-fills your Order Ticket for manual confirm.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => loadSuggestionIntoTicket(requestId, record)}
          className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] bg-white px-3.5 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
        >
          <span>Load in Ticket</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleTogglePreview}
          title={isPreviewOn ? 'Hide dashed preview on chart' : 'Show dashed preview on chart'}
          className={cn(
            'inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
            isPreviewOn
              ? 'border-white/28 bg-white/[0.10] text-white'
              : 'border-white/[0.10] bg-white/[0.03] text-ink-secondary hover:border-white/20 hover:text-white',
          )}
        >
          {isPreviewOn ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{isPreviewOn ? 'Preview On' : 'Preview'}</span>
        </button>

        <button
          type="button"
          onClick={handleDismiss}
          className="inline-flex h-[32px] items-center justify-center rounded-[7px] px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

function PriceGrid({ proposal, precision }: { proposal: ChatTicketSuggestion['proposal']; precision: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 rounded-[7px] border border-white/[0.07] bg-surface-deep px-2.5 py-1.5 font-num">
      <div>
        <div className="text-[9.5px] uppercase tracking-wider text-ink-muted">Entry</div>
        <div className="mt-0.5 text-[12px] font-medium text-ink">{formatPrice(proposal.entry, precision)}</div>
      </div>
      <div>
        <div className="text-[9.5px] uppercase tracking-wider text-ink-muted">Stop Loss</div>
        <div className="mt-0.5 text-[12px] font-medium text-bear-bright">{formatPrice(proposal.sl, precision)}</div>
      </div>
      <div>
        <div className="text-[9.5px] uppercase tracking-wider text-ink-muted">Take Profit</div>
        <div className="mt-0.5 text-[12px] font-medium text-bull-bright">{formatPrice(proposal.tp, precision)}</div>
      </div>
    </div>
  );
}
