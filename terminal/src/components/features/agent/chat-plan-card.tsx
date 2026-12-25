import { Check, Sparkles, X } from 'lucide-react';
import { agentClient } from '@/lib/bridge/agent-client';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { ReactNode } from 'react';
import type { ChatChartPlanRecord } from '@/lib/chat/chat.types';

interface ChatPlanCardProps {
  requestId: string;
  record: ChatChartPlanRecord;
  fallbackTimeframe?: string;
  pager?: ReactNode;
}

export function ChatPlanReceipt({ record }: { record: ChatChartPlanRecord }) {
  const { plan, status } = record;
  const drawings = useDrawingStore((s) => s.drawings);
  const liveCount = drawings.filter((d) => d.id.startsWith(`ai-${plan.id}-`)).length;
  if (status === 'pending') return null;

  const kept = status === 'kept';
  const activeKept = kept && liveCount > 0;
  const label = activeKept
    ? `Kept ${liveCount} chart ${liveCount === 1 ? 'drawing' : 'drawings'}`
    : kept
      ? 'Replaced or removed chart drawings'
      : 'Cleared chart drawings';
  return (
    <div className="my-1 inline-flex max-w-full items-center gap-1.5 rounded-[7px] border border-white/[0.08] bg-elevated px-2.5 py-1.5 text-[11.5px] text-ink-secondary">
      {activeKept ? <Check className="h-3 w-3 shrink-0 text-bull-bright" /> : <X className="h-3 w-3 shrink-0 text-ink-muted" />}
      <span className="truncate font-num">
        {label} · {plan.title}
      </span>
    </div>
  );
}

export function ChatPlanFloatingCard({ requestId, record, fallbackTimeframe, pager }: ChatPlanCardProps) {
  const { plan } = record;
  const drawings = useDrawingStore((s) => s.drawings);
  const planDrawings = drawings.filter((d) => d.id.startsWith(`ai-${plan.id}-`));
  const liveCount = planDrawings.length;
  const tf = plan.timeframe || fallbackTimeframe || '';

  const handleKeep = () => {
    const ag = useAgentStore.getState();
    if (ag.activeChartPlan?.id === plan.id) ag.detachChartPlan();
    void agentClient.clearAiChartPlan();
    useWorkspaceStore.getState().appendBridgeLog(
      'INFO',
      `Kept ${liveCount} editable AI drawings on ${plan.symbol}`,
    );
    useChatStore.getState().updateChartPlanStatus(requestId, record.callId, 'kept');
  };

  const handleClear = () => {
    const ag = useAgentStore.getState();
    const ids = planDrawings.length > 0
      ? planDrawings.map((d) => d.id)
      : (ag.activeChartPlan?.id === plan.id ? ag.activePlanDrawingIds : []);
    if (ids.length > 0) {
      useDrawingStore.getState().replaceDrawingsBatch(ids, []);
    }
    if (ag.activeChartPlan?.id === plan.id) ag.setActiveChartPlan(null);
    void agentClient.clearAiChartPlan();
    useChatStore.getState().updateChartPlanStatus(requestId, record.callId, 'cleared');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-ink-muted">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
          <span className="truncate">Chart Drawings Ready</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-num text-[10.5px] text-ink-muted">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                plan.bias === 'BULLISH' ? 'bg-bull' : plan.bias === 'BEARISH' ? 'bg-bear' : 'bg-zinc-400',
              )}
            />
            {liveCount} {liveCount === 1 ? 'drawing' : 'drawings'}
          </span>
          {pager}
        </div>
      </div>

      <div className="space-y-1">
        <p className="m-0 text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-white">
          <span className="font-num">{plan.symbol}{tf ? ` ${tf}` : ''}:</span> {plan.title}
        </p>
        {plan.summary && (
          <p className="m-0 text-[12px] leading-[1.48] text-ink-secondary">
            {plan.summary}
          </p>
        )}
        <p className="m-0 text-[11.5px] leading-[1.45] text-ink-muted">
          All drawings are editable on your chart. Keep to save them to {plan.symbol}, or Clear to remove them.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleKeep}
          className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] bg-white px-3.5 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Keep drawings</span>
        </button>

        <button
          type="button"
          onClick={handleClear}
          className="inline-flex h-[32px] items-center justify-center rounded-[7px] px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
