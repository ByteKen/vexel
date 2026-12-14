import type { CSSProperties } from 'react';
import { ArrowUpRight, Check, RotateCcw, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { agentClient } from '@/lib/bridge/agent-client';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { usePositionBarStore } from './position-bar-state';
import type { AiChartPlan } from '@/lib/bridge/agent-client';

function resolveBeamPalette(plan: AiChartPlan): { accent: string; glow: string } {
  if (plan.verdict === 'WAIT') {
    return { accent: 'rgba(245, 184, 75, 0.88)', glow: 'rgba(245, 184, 75, 0.18)' };
  }
  if (plan.verdict === 'SETUP' && plan.bias === 'BULLISH') {
    return { accent: 'rgba(15, 179, 151, 0.9)', glow: 'rgba(15, 179, 151, 0.2)' };
  }
  if (plan.verdict === 'SETUP' && plan.bias === 'BEARISH') {
    return { accent: 'rgba(245, 80, 94, 0.9)', glow: 'rgba(245, 80, 94, 0.2)' };
  }
  return { accent: 'rgba(220, 224, 236, 0.78)', glow: 'rgba(255, 255, 255, 0.12)' };
}

export function AiChartPlanBar() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);
  const appendBridgeLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const plan = useAgentStore((s) => s.activeChartPlan);
  const planDrawingIds = useAgentStore((s) => s.activePlanDrawingIds);
  const replayChartPlan = useAgentStore((s) => s.replayChartPlan);
  const detachChartPlan = useAgentStore((s) => s.detachChartPlan);
  const setActiveChartPlan = useAgentStore((s) => s.setActiveChartPlan);

  const drawings = useDrawingStore((s) => s.drawings);
  const selectedDrawingId = useDrawingStore((s) => s.selectedId);
  const replaceDrawingsBatch = useDrawingStore((s) => s.replaceDrawingsBatch);
  const selectedPositionId = usePositionBarStore((s) => s.selectedId);
  const replayActive = useReplayStore((s) => s.status === 'active');

  const active = plan && plan.symbol.toUpperCase() === symbol.toUpperCase() ? plan : null;
  const planIdSet = new Set(planDrawingIds);
  const livePosDrawing = active
    ? drawings.find(
        (d) =>
          planIdSet.has(d.id) &&
          (d.kind === 'long-position' || d.kind === 'short-position' || d.kind === 'position-rr') &&
          d.slPrice !== undefined &&
          d.tpPrice !== undefined,
      )
    : undefined;
  const remainingDrawings = active ? drawings.filter((d) => planIdSet.has(d.id)) : [];
  const remainingCount = remainingDrawings.length;
  const hasBottomBar = Boolean(selectedDrawingId || selectedPositionId || replayActive);

  const handleLoadTicket = () => {
    if (!active) return;
    if (livePosDrawing && livePosDrawing.slPrice !== undefined && livePosDrawing.tpPrice !== undefined) {
      const entry = livePosDrawing.p1.price;
      const side = livePosDrawing.tpPrice >= entry ? 'LONG' : 'SHORT';
      loadTicketPreset({
        symbol: active.symbol,
        side,
        orderType: active.tradeBox?.orderType ?? 'LIMIT',
        entry,
        sl: livePosDrawing.slPrice,
        tp: livePosDrawing.tpPrice,
        lots: active.tradeBox?.lots ?? 0.25,
      });
      return;
    }
    if (!active.tradeBox) return;
    const tb = active.tradeBox;
    loadTicketPreset({
      symbol: active.symbol,
      side: tb.side,
      orderType: tb.orderType,
      entry: tb.entry,
      sl: tb.sl,
      tp: tb.tp,
      lots: tb.lots,
    });
  };

  const handleKeepAndDismiss = () => {
    if (!active) return;
    detachChartPlan();
    void agentClient.clearAiChartPlan();
    appendBridgeLog('INFO', `Kept ${remainingCount} editable AI drawings on ${active.symbol}`);
  };

  const handleClear = () => {
    if (planDrawingIds.length > 0) {
      replaceDrawingsBatch(planDrawingIds, []);
    }
    setActiveChartPlan(null);
    void agentClient.clearAiChartPlan();
  };

  const beam = active ? resolveBeamPalette(active) : null;
  const beamStyle = beam
    ? ({
        '--beam-accent': beam.accent,
        boxShadow: `0 12px 34px rgba(0, 0, 0, 0.88), 0 0 22px ${beam.glow}`,
      } as CSSProperties)
    : undefined;

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key={active.id}
          layout
          initial={{ opacity: 0, y: 10, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.75 }}
          onPointerDown={(e) => e.stopPropagation()}
          style={beamStyle}
          className={cn(
            'ai-plan-beam pointer-events-auto absolute left-1/2 z-25 max-w-[92%] -translate-x-1/2 rounded-[7px] p-[1px] transition-[bottom] duration-150',
            hasBottomBar ? 'bottom-[94px]' : 'bottom-9',
          )}
        >
          <div className="flex items-center gap-1.5 rounded-[6px] bg-[#0b0b0e]/96 px-2.5 py-1 text-[10px] backdrop-blur-md">
            <Sparkles className="h-3 w-3 shrink-0 text-white" />
            <span
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                active.bias === 'BULLISH' ? 'bg-bull' : active.bias === 'BEARISH' ? 'bg-bear' : 'bg-zinc-400',
              )}
            />
            <span className="max-w-[200px] truncate font-semibold text-ink" title={active.summary || active.title}>
              {active.title}
            </span>
            <span
              className={cn(
                'shrink-0 rounded-[2px] border px-1 py-0.25 font-num text-[8.5px] font-semibold uppercase',
                active.verdict === 'SETUP'
                  ? 'border-bull/45 bg-bull/14 text-bull-bright'
                  : active.verdict === 'WAIT'
                    ? 'border-amber-500/45 bg-amber-500/14 text-amber-200'
                    : 'border-line bg-surface text-ink-muted',
              )}
            >
              {active.verdict === 'NO_SETUP' ? 'NO SETUP' : active.verdict}
            </span>
            <span className="hidden sm:inline font-num text-[9px] text-ink-muted">
              {remainingCount} editable
            </span>

            <div className="mx-0.5 h-3 w-[1px] bg-line" />

            <button
              type="button"
              onClick={() => replayChartPlan(remainingDrawings)}
              title="Replay procedural AI drawing build"
              className="inline-flex h-[20px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Replay</span>
            </button>

            {(livePosDrawing || active.tradeBox) && (
              <button
                type="button"
                onClick={handleLoadTicket}
                title="Pre-fill manual Order Ticket using your live chart Entry / SL / TP (never auto-executes)"
                className="inline-flex h-[20px] items-center gap-1 rounded-[3px] bg-white px-2 text-[9.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
              >
                <span>Ticket</span>
                <ArrowUpRight className="h-2.5 w-2.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleKeepAndDismiss}
              title="Keep drawings permanently & hide this bar"
              className="inline-flex h-[20px] items-center gap-1 rounded-[3px] border border-line px-1.5 text-[9.5px] text-ink-secondary hover:border-bull/55 hover:text-bull-bright cursor-pointer"
            >
              <Check className="h-2.5 w-2.5" />
              <span>Keep</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              title="Remove this AI plan's drawings from chart"
              className="flex h-[20px] w-[20px] items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-bear-bright cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
